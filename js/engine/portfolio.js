// Pure engine: (user, orders, prices, config) -> everything shown on screen. Nothing derived is stored.
import { addDays, canCancel, eligibleDate, istDate } from './calendar.js';
import { charges } from './charges.js';

const round2 = (x) => Math.round(x * 100) / 100;

export const classOf = (symbol, config) => config.assetClass[symbol] ?? 'stocks';
export const ratesFor = (symbol, config) => ({ ...config.charges, ...config.classCharges[classOf(symbol, config)] });

/** First date >= `from` with a close for this series, or null. */
function firstDateFrom(series, from) {
  let best = null;
  for (const d in series) if (d >= from && (best === null || d < best)) best = d;
  return best;
}

/**
 * The date an order eligible from `from` fills at, or null while it has to wait.
 * It is the first trading day in the data, even if this symbol's close for that day has not arrived:
 * filling at a later close would move the fill once the missing one turned up. After `maxWait` more
 * trading days the close is taken as never coming, and the symbol's next one is used.
 */
function fillDate(series = {}, days, from, maxWait) {
  const i = days.findIndex((d) => d >= from);
  if (i < 0) return null;
  if (series[days[i]] != null) return days[i];
  return days.length - 1 - i < maxWait ? null : firstDateFrom(series, days[i]);
}

/** Latest close on or before `date`, or null. */
export function closeOn(series = {}, date = '9999-12-31') {
  let best = null;
  for (const d in series) if (d <= date && (best === null || d > best)) best = d;
  return best === null ? null : series[best];
}

export const sellableQty = (lots, date, minHoldDays) =>
  lots.filter((l) => addDays(l.date, minHoldDays) <= date).reduce((n, l) => n + l.qty, 0);

export function derive(user, orders, prices, config) {
  const start = istDate(user.createdAt);
  const mine = orders
    .filter((o) => o.userId === user.id)
    .sort((a, b) => a.placedAt.localeCompare(b.placedAt) || a.id.localeCompare(b.id));

  // A day any series has a close for counts as a trading day.
  const tradingDays = [...new Set([prices.index ?? {}, ...Object.values(prices.closes)].flatMap(Object.keys))].sort();

  const results = new Map();
  const due = new Map(); // fill date -> orders
  for (const o of mine) {
    // A cancellation stamped after the deadline is ignored.
    if (o.cancelledAt && canCancel(o, o.cancelledAt)) {
      results.set(o.id, { ...o, status: 'cancelled' });
      continue;
    }
    const date = fillDate(prices.closes[o.symbol], tradingDays, eligibleDate(o.placedAt), config.maxWaitDays);
    if (!date) {
      results.set(o.id, { ...o, status: 'pending' });
      continue;
    }
    if (!due.has(date)) due.set(date, []);
    due.get(date).push(o);
  }

  let cash = config.startingCash;
  const lots = {}; // symbol -> FIFO [{date, qty, price, cost}]
  const curve = [];
  const flow = {}; // class -> rupees received from sales minus rupees spent on buys, charges included
  const addFlow = (symbol, amount) => { const c = classOf(symbol, config); flow[c] = (flow[c] ?? 0) + amount; };
  const marketDates = new Set([...Object.keys(prices.index ?? {}), ...due.keys()]);
  const held = (symbol) => (lots[symbol] ?? []).reduce((n, l) => n + l.qty, 0);
  const equityOn = (date) =>
    Object.keys(lots).reduce((sum, s) => sum + held(s) * (closeOn(prices.closes[s], date) ?? 0), cash);

  for (const date of [...marketDates].filter((d) => d >= start).sort()) {
    // Sells first, so their proceeds can fund buys on the same day.
    const today = (due.get(date) ?? []).sort((a, b) => (a.side === 'buy') - (b.side === 'buy'));
    const dpCharged = new Set();
    for (const o of today) {
      const price = prices.closes[o.symbol][date];
      const value = round2(price * o.qty);
      const reject = (reason) => results.set(o.id, { ...o, status: 'rejected', date, price, reason });
      lots[o.symbol] ??= [];

      if (o.side === 'buy') {
        const fee = charges('buy', value, ratesFor(o.symbol, config));
        if (value + fee > cash) { reject('reasonCash'); continue; }
        if (held(o.symbol) * price + value > config.maxStockWeight * equityOn(date) + 0.005) {
          reject('reasonCap');
          continue;
        }
        cash = round2(cash - value - fee);
        addFlow(o.symbol, -(value + fee));
        lots[o.symbol].push({ date, qty: o.qty, price, cost: value + fee });
        results.set(o.id, { ...o, status: 'filled', date, price, fee });
      } else {
        if (sellableQty(lots[o.symbol], date, config.minHoldDays) < o.qty) {
          reject('reasonHold');
          continue;
        }
        const fee = charges('sell', value, ratesFor(o.symbol, config), { dp: !dpCharged.has(o.symbol) });
        dpCharged.add(o.symbol);
        let left = o.qty;
        let cost = 0;
        while (left > 0) { // FIFO: the oldest lot is always old enough if any are
          const lot = lots[o.symbol][0];
          const take = Math.min(left, lot.qty);
          const part = (lot.cost * take) / lot.qty;
          cost += part;
          lot.cost -= part;
          lot.qty -= take;
          left -= take;
          if (lot.qty === 0) lots[o.symbol].shift();
        }
        cash = round2(cash + value - fee);
        addFlow(o.symbol, value - fee);
        results.set(o.id, { ...o, status: 'filled', date, price, fee, realised: round2(value - fee - cost) });
      }
    }
    curve.push({ date, equity: round2(equityOn(date)) });
  }

  const holdings = Object.entries(lots)
    .filter(([s]) => held(s) > 0)
    .map(([symbol, ls]) => {
      const qty = held(symbol);
      const cost = ls.reduce((n, l) => n + l.cost, 0);
      const last = closeOn(prices.closes[symbol]);
      return { symbol, qty, cost: round2(cost), last, value: round2(qty * last), pnl: round2(qty * last - cost), lots: ls };
    });

  const equity = round2(holdings.reduce((n, h) => n + h.value, cash));
  // `gain` over all classes adds up to equity minus starting cash.
  const classes = config.classes.map((cls) => {
    const value = holdings.filter((h) => classOf(h.symbol, config) === cls).reduce((n, h) => n + h.value, 0);
    const share = equity > 0 ? value / equity : 0;
    const gain = value + (flow[cls] ?? 0);
    return { cls, value: round2(value), share, gain: round2(gain), returnPart: gain / config.startingCash };
  });

  let peak = config.startingCash;
  let maxDrawdown = 0;
  for (const p of curve) {
    peak = Math.max(peak, p.equity);
    maxDrawdown = Math.max(maxDrawdown, (peak - p.equity) / peak);
  }

  return {
    cash,
    equity,
    holdings,
    classes,
    curve,
    maxDrawdown,
    returnPct: equity / config.startingCash - 1,
    orders: mine.map((o) => results.get(o.id) ?? { ...o, status: 'pending' }),
  };
}

/** Estimated cost of pending buys at last closes, and the cash left after them. Cash itself is unchanged. */
export function availableToInvest(portfolio, prices, config) {
  let reserved = 0;
  for (const o of portfolio.orders) {
    const price = closeOn(prices.closes[o.symbol]);
    if (o.status !== 'pending' || o.side !== 'buy' || price == null) continue;
    reserved += price * o.qty + charges('buy', price * o.qty, ratesFor(o.symbol, config));
  }
  return { reserved: round2(reserved), available: round2(Math.max(portfolio.cash - reserved, 0)) };
}

/**
 * Advisory only, shown before placing a buy. Uses last closes, so the real check at fill time can differ.
 * Pending buys are counted as already spent.
 */
export function buyWarnings(portfolio, symbol, qty, prices, config) {
  const last = closeOn(prices.closes[symbol]);
  if (last == null || !(qty > 0)) return [];
  const { available } = availableToInvest(portfolio, prices, config);
  let pendingSame = 0;
  for (const o of portfolio.orders) {
    const price = closeOn(prices.closes[o.symbol]);
    if (o.status !== 'pending' || o.side !== 'buy' || price == null) continue;
    if (o.symbol === symbol) pendingSame += price * o.qty;
  }
  const value = last * qty;
  const warnings = [];
  if (value + charges('buy', value, ratesFor(symbol, config)) > available) {
    warnings.push({ code: 'warnCash', available: Math.floor(available) });
  }
  const held = portfolio.holdings.find((h) => h.symbol === symbol)?.value ?? 0;
  if (held + pendingSame + value > config.maxStockWeight * portfolio.equity) {
    warnings.push({ code: 'warnCap', symbol });
  }
  return warnings;
}

export const leaderboard = (users, orders, prices, config) =>
  users
    .map((user) => {
      const p = derive(user, orders, prices, config);
      return { user, ...p, trades: p.orders.filter((o) => o.status === 'filled').length };
    })
    .sort((a, b) => b.returnPct - a.returnPct || a.maxDrawdown - b.maxDrawdown);
