import { CONFIG } from './config.js';
import { ROASTS, STRINGS, translate } from './i18n.js';
import { icon } from './icons.js';
import { loadData } from './prices.js';
import { KEY, SAMPLE_KEY, localAdapter } from './storage/local.js';
import { supabaseAdapter } from './storage/supabase.js';
import { canCancel, cancelDeadline, eligibleDate, expectedFill } from './engine/calendar.js';
import { availableToInvest, buyWarnings, byAmountClass, classOf, closeOn, derive, leaderboard, ratesFor, sellableQty, tradesDaily } from './engine/portfolio.js';
import { charges } from './engine/charges.js';

const LANG_KEY = 'jerrymundi:lang';
const main = document.querySelector('main');
const openInfo = new Set(); // (i) notes the reader has opened
const OPEN_KEY = 'jerrymundi:open';
const openPanels = new Set(JSON.parse(localStorage.getItem(OPEN_KEY) ?? '[]')); // sections left open
let lang = localStorage.getItem(LANG_KEY) === 'hi' ? 'hi' : 'en';
let store; // set once we know whether prices are sample or real
let data;
let notice = null; // { key, vars }, so it re-translates on a language switch
let roasting; // timer that changes the roast on the sign-in screen
let picked = null; // the sign-in tile tapped, kept so a wrong PIN stays on it
let busy = false; // stops a double tap placing two orders over a slow connection

// randomUUID is missing over plain http on a LAN address.
const newId = () => crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`;
const t = (key, vars) => translate(lang, key, vars);
const rules = () => ({ days: CONFIG.minHoldDays, cap: CONFIG.maxStockWeight * 100 });
const className = (cls) => t(`class${cls[0].toUpperCase()}${cls.slice(1)}`);
const inr = (x) => x.toLocaleString('en-IN', { style: 'currency', currency: 'INR' });
const whole = (x) => x.toLocaleString('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 0, maximumFractionDigits: 0 });
const pct = (x) => `${x >= 0 ? '+' : ''}${(x * 100).toFixed(2)}%`;
const rupees = (x) => `₹${x.toLocaleString('en-IN')}`; // round sums, no paise
const day = (iso) => iso.split('-').reverse().join('/');
const moment = (when) => new Date(when).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'short', timeStyle: 'short' });
const units = (x) => x.toLocaleString('en-IN', { maximumFractionDigits: 8 });
const isFund = (symbol) => classOf(symbol, CONFIG) === 'mf';
const label = (symbol) => (isFund(symbol) ? data.symbols[symbol] ?? symbol : symbol); // fund codes mean nothing to readers
// "12.5 units", "0.0015 BTC", or a bare number of shares.
const held = (symbol, qty) =>
  `${units(qty)}${isFund(symbol) ? ` ${t('unitsWord')}` : byAmountClass(symbol, CONFIG) ? ` ${symbol}` : ''}`;
const what = (o) => `${t(o.side)} ${o.qty ? held(o.symbol, o.qty) : inr(o.amount)}${o.qty && o.symbol === 'BTC' ? '' : ` · ${label(o.symbol)}`}`;
// A name with its asset class's icon and colour.
const tag = (cls, text) => h('span', { class: 'tag', 'data-cls': cls }, icon(cls), h('span', {}, text));
const weekday = (iso) =>
  `${new Date(`${iso}T00:00:00Z`).toLocaleDateString(`${lang}-IN`, { weekday: 'long', timeZone: 'UTC' })} ${day(iso)}`;
// Mutual fund and bitcoin prices come out too late for the evening runs.
const fillFor = (symbol, placedAt) => expectedFill(placedAt, {
  holidays: CONFIG.holidays, everyDay: tradesDaily(symbol, CONFIG), nextMorning: byAmountClass(symbol, CONFIG),
});

// What happens to a pending order: the price it gets, when to look, and until when it can be cancelled.
function whenText({ symbol, placedAt }, now = new Date()) {
  const { date, check, due } = fillFor(symbol, placedAt);
  const daily = tradesDaily(symbol, CONFIG);
  const last = now >= due ? t('priceLate', { date: weekday(date) })
    : t(byAmountClass(symbol, CONFIG) ? 'fillsMorning' : 'fillsEvening', { date: weekday(date), check: weekday(check) });
  if (!canCancel({ placedAt }, now, daily)) return last;
  const until = cancelDeadline(placedAt, daily).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  return `${last} ${t('cancelUntil', { date: weekday(until) })}`;
}

const tone = (x) => (x > 0 ? 'up' : x < 0 ? 'down' : '');

// All text goes in as text nodes, never HTML: imported player files are untrusted.
function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) el.setAttribute(k, v);
  }
  el.append(...kids.flat(Infinity).filter((c) => c != null && c !== false));
  return el;
}

// An (i) button and the note it shows. Tapping works on phones, where hover tooltips do not.
function info(key, vars) {
  const note = h('p', { class: 'note', id: `note-${key}` }, t(key, vars));
  note.hidden = !openInfo.has(key);
  const button = h('button', {
    type: 'button', class: 'info', 'aria-label': t('about'), 'aria-controls': note.id, 'aria-expanded': String(!note.hidden),
    onclick: () => {
      note.hidden = !note.hidden;
      button.setAttribute('aria-expanded', String(!note.hidden));
      openInfo[note.hidden ? 'delete' : 'add'](key);
    },
  }, 'i');
  return [button, note];
}

const section = (title, infoKey, ...body) =>
  h('section', {}, h('div', { class: 'head' }, h('h2', {}, t(title)), infoKey && info(infoKey, rules())), body);

// A section that opens and closes on tap. It stays as it was left, across redraws and visits.
function panel(id, title, infoKey, ...body) {
  const el = h('details', { class: 'panel', open: openPanels.has(id) && '' },
    h('summary', {}, title),
    infoKey && h('div', { class: 'head about' }, info(infoKey, rules())), body);
  el.addEventListener('toggle', () => {
    openPanels[el.open ? 'add' : 'delete'](id);
    localStorage.setItem(OPEN_KEY, JSON.stringify([...openPanels]));
  });
  return el;
}

const part = (title, infoKey, ...body) =>
  h('div', { class: 'part' }, h('div', { class: 'head' }, h('h3', {}, t(title)), info(infoKey, rules())), body);

// On narrow screens each row becomes a card, labelled from data-label.
const table = (heads, rows, empty) =>
  rows.length
    ? h('table', {},
        h('thead', {}, h('tr', {}, heads.map((k) => h('th', {}, t(k))))),
        h('tbody', {}, rows.map((r) => h('tr', {}, r.map((c, i) => h('td', { 'data-label': t(heads[i]) }, c))))))
    : h('p', { class: 'muted' }, t(empty));

const stat = (label, value, { cls = '', note = '', infoKey, wide } = {}) =>
  h('div', { class: wide ? 'stat wide' : 'stat' },
    h('div', { class: 'head' }, h('span', {}, t(label)), infoKey && info(infoKey)),
    h('b', { class: cls }, value), note && h('small', {}, note));

const fail = (key, vars) => Object.assign(new Error(key), { vars });

// Run an action, show its message or error, redraw.
const act = (fn) => async (event) => {
  event?.preventDefault();
  if (busy) return;
  busy = true;
  try {
    notice = (await fn(event)) ?? null;
  } catch (e) {
    notice = { key: e instanceof SyntaxError ? 'badFile' : e.message, vars: e.vars };
  }
  await render();
  busy = false;
};

function loginView(users) {
  const join = act(async (e) => {
    const name = e.target.elements.playerName.value.trim();
    if (!name) throw fail('errName');
    const user = { id: newId(), name, createdAt: new Date().toISOString() };
    await store.addUser(user);
    await store.setCurrentUserId(user.id);
  });
  return [
    users.length > 0 && section('continueAs', null,
      h('div', { class: 'players' }, users.map((u) => h('button', { class: 'plain', onclick: act(() => store.setCurrentUserId(u.id)) }, u.name)))),
    (users.length ? (...args) => panel('signup', t('newSignUp'), 'joinInfo', ...args) : (...args) => section('join', 'joinInfo', ...args))(
      h('p', {}, t('joinIntro', { amount: inr(CONFIG.startingCash) })),
      h('form', { onsubmit: join },
        h('label', {}, t('yourName'), h('input', { name: 'playerName', maxlength: 30, required: '', autocomplete: 'nickname' })),
        h('button', {}, t('joinButton')))),
    CONFIG.showFiles && importSection(),
  ];
}

const input = (label, name, attrs) => h('label', {}, t(label), h('input', { name, required: '', ...attrs }));

// Shared mode: the owner creates the logins (docs/supabase.md), so there is nothing to join.
function sharedLoginView(signedIn) {
  // A login with no player row means the setup is unfinished.
  if (signedIn) {
    return [section('signIn', null, h('p', {}, t('noPlayerYet')),
      h('button', { class: 'plain', onclick: act(() => store.signOut()) }, t('signOut')))];
  }
  const signIn = act((e) => store.signIn(picked, e.target.elements.pin.value));
  const pin = h('input', {
    name: 'pin', type: 'password', inputmode: 'numeric', pattern: '[0-9]{6}', maxlength: 6, required: '', autocomplete: 'current-password',
    oninput: () => { if (/^[0-9]{6}$/.test(pin.value)) pin.form.requestSubmit(); },
  });
  const form = h('form', { onsubmit: signIn }, h('label', {}, t('pin'), pin), h('button', {}, t('signInButton')),
    h('button', { type: 'button', class: 'plain', onclick: () => { pick(null); } }, t('notYou')));
  const tiles = CONFIG.players.map((name) =>
    h('button', { type: 'button', class: 'tile', onclick: () => { pick(name); pin.focus(); } }, name.toUpperCase()));
  const grid = h('div', { class: 'tiles' }, tiles);
  const roast = h('p', { class: 'roast', lang: 'hi' });
  // One line at a time, in a shuffled order.
  function startRoast(name) {
    clearInterval(roasting);
    const lines = [...(ROASTS[name] ?? [])].sort(() => Math.random() - 0.5);
    let n = 0;
    roast.textContent = lines[0] ?? '';
    if (lines.length > 1) {
      roasting = setInterval(() => {
        if (!roast.isConnected) return clearInterval(roasting);
        roast.textContent = lines[++n % lines.length];
      }, 8000);
    }
  }
  // Changed in place, not redrawn, so that the phone opens the keypad on the same tap.
  function pick(name) {
    picked = name;
    pin.value = '';
    tiles.forEach((tile, n) => { tile.hidden = name != null && CONFIG.players[n] !== name; });
    grid.classList.toggle('one', name != null);
    form.hidden = name == null;
    roast.hidden = name == null;
    startRoast(name);
  }
  pick(picked);
  return [section('signIn', null, grid, roast, form)];
}

// The "How to play" page: what this is, three steps with pictures, then the rules.
function helpView() {
  const vars = {
    ...rules(), amount: rupees(CONFIG.startingCash), wait: CONFIG.maxWaitDays,
    capAmount: rupees(CONFIG.startingCash * CONFIG.maxStockWeight),
  };
  const list = (keys) => h('ul', {}, keys.map((k) => h('li', {}, t(k, vars))));
  const block = (title, ...body) => h('section', {}, h('h2', {}, t(title)), body);
  return [
    h('p', {}, h('a', { href: '#portfolio' }, `← ${t('helpBack')}`)),
    block('helpWhatTitle', h('p', {}, t('helpWhat', vars)), h('p', {}, t('helpWhy'))),
    block('helpStepsTitle', h('ol', {}, [1, 2, 3].map((n) => h('li', {}, t(`helpStep${n}`, vars))))),
    block('helpPriceTitle', list(['helpPrice', 'helpTime', 'helpPending', 'helpCancel'])),
    block('helpRulesTitle', list(['helpHold', 'helpCap', 'helpReject', 'helpAmounts', 'helpCharges'])),
    block('helpOtherTitle', list(['helpPrivacy', 'helpNotCounted', 'helpNoFno'])),
  ];
}

function orderForm(user, p) {
  const { symbols, prices } = data;
  const sideButton = (value) =>
    h('label', {}, h('input', { type: 'radio', name: 'side', value, checked: value === 'buy' && '' }), h('span', {}, t(value)));
  const sides = h('div', { class: 'sides' }, sideButton('buy'), sideButton('sell'));
  const side = () => sides.querySelector('input:checked').value;
  const types = h('div', { class: 'sides' });
  const type = () => types.querySelector('input:checked')?.value;
  const symbol = h('select', { name: 'symbol' });
  const qty = h('input', { name: 'qty', type: 'number', min: 0, value: 1, required: '' });
  const qtyText = h('span');
  const hint = h('p', { class: 'muted' });
  const warning = h('p', { class: 'warn', role: 'alert' });
  const submit = h('button', {}, t('placeButton'));
  const fraction = () => byAmountClass(symbol.value, CONFIG);
  const byAmount = () => side() === 'buy'; // every buy is entered in rupees
  const sharesFor = (rupeeAmount) => Math.floor(rupeeAmount / closeOn(prices.closes[symbol.value])) || 0;
  const unit = () => (isFund(symbol.value) ? t('unitsWord') : symbol.value);
  let mode = null;

  // Buys are in rupees (shares round down to whole ones); sales are in shares or units.
  const setQty = () => {
    const next = byAmount() ? 'amount' : fraction() ? 'fraction' : 'whole';
    qtyText.textContent = next === 'amount' ? t('amount') : next === 'fraction' ? t('quantityUnits', { unit: unit() }) : t('quantity');
    if (next === mode && symbol.value === qty.dataset.symbol) return;
    if (next === mode && next !== 'fraction') return;
    mode = next;
    qty.dataset.symbol = symbol.value;
    qty.step = mode === 'whole' ? 1 : 'any';
    qty.inputMode = mode === 'whole' ? 'numeric' : 'decimal';
    qty.value = mode === 'amount' ? 100000
      : mode === 'fraction' ? p.holdings.find((x) => x.symbol === symbol.value)?.qty ?? '' : 1;
  };

  const tradable = () => (side() === 'buy' ? Object.keys(symbols) : p.holdings.map((x) => x.symbol));
  const fillSymbols = () => {
    const list = tradable().filter((s) => classOf(s, CONFIG) === type());
    const option = (s) => h('option', { value: s }, isFund(s) ? label(s) : `${s} · ${symbols[s] ?? s}`);
    // Nothing is preselected among several names, so no one buys the first in the list by accident.
    const choose = side() === 'buy' && list.length > 1 && h('option', { value: '' }, t('chooseName'));
    symbol.replaceChildren(...[choose, ...list.map(option)].filter(Boolean));
    symbol.disabled = submit.disabled = list.length === 0;
  };
  const fillTypes = () => {
    const have = CONFIG.classes.filter((cls) => tradable().some((s) => classOf(s, CONFIG) === cls));
    const chosen = have.includes(type()) ? type() : have[0];
    types.replaceChildren(...have.map((cls) => h('label', { 'data-cls': cls },
      h('input', { type: 'radio', name: 'cls', value: cls, checked: cls === chosen && '' }), h('span', {}, icon(cls), className(cls)))));
    fillSymbols();
  };
  const estimate = () => {
    setQty();
    const last = closeOn(prices.closes[symbol.value]);
    const n = Number(qty.value);
    const shares = byAmount() && !fraction() && last != null ? sharesFor(n) : null;
    warning.textContent = side() === 'buy' && symbol.value
      ? buyWarnings(p, symbol.value, shares ?? n, prices, CONFIG, fraction() ? n : undefined)
          .map((w) => t(w.code, { ...rules(), symbol: w.symbol, amount: inr(w.available ?? 0) })).join(' ')
      : '';
    if (!symbol.value) hint.textContent = symbol.disabled ? t('nothingToSell') : '';
    else if (last == null) hint.textContent = t('noPriceYet');
    else if (shares === 0) hint.textContent = t('oneShare', { price: inr(last) });
    else {
      const value = shares != null ? shares * last : byAmount() ? n : last * n;
      hint.textContent = t(shares != null ? 'estimateShares' : byAmount() ? 'estimateAmount' : 'estimate', {
        price: inr(last), value: inr(value), qty: units(shares ?? Math.floor((n / last) * 1e8) / 1e8), unit: unit(),
        fee: inr(charges(side(), value, ratesFor(symbol.value, CONFIG))), date: weekday(fillFor(symbol.value, new Date()).date),
      });
    }
  };
  sides.addEventListener('change', () => { fillTypes(); estimate(); });
  types.addEventListener('change', () => { fillSymbols(); estimate(); });
  symbol.addEventListener('change', estimate);
  qty.addEventListener('input', estimate);

  const place = act(async () => {
    const n = Number(qty.value);
    if (!symbol.value) throw fail('errPick');
    if (!(n > 0) || (!byAmount() && !fraction() && !Number.isInteger(n))) throw fail('errQty');
    if (byAmount() && fraction() && n < 100) throw fail('errAmount');
    const last = closeOn(prices.closes[symbol.value]);
    if (byAmount() && !fraction() && last == null) throw fail('noPriceYet');
    if (byAmount() && !fraction() && sharesFor(n) < 1) throw fail('oneShare', { price: inr(last) });
    if (side() === 'sell') {
      const lots = p.holdings.find((x) => x.symbol === symbol.value)?.lots ?? [];
      const queued = p.orders
        .filter((o) => o.status === 'pending' && o.side === 'sell' && o.symbol === symbol.value)
        .reduce((sum, o) => sum + o.qty, 0);
      const free = Math.round((sellableQty(lots, eligibleDate(new Date()), CONFIG.minHoldDays) - queued) * 1e8) / 1e8;
      if (n > free) throw fail('errSellable', { qty: units(Math.max(free, 0)), ...rules() });
    }
    const size = !byAmount() ? { qty: fraction() ? Math.round(n * 1e8) / 1e8 : n }
      : fraction() ? { amount: Math.round(n * 100) / 100 } : { qty: sharesFor(n) };
    const order = { id: newId(), userId: user.id, side: side(), symbol: symbol.value, ...size, placedAt: new Date().toISOString() };
    await store.addOrder(order);
    return { key: 'orderPlaced', vars: order };
  });

  const first = p.orders.length === 0;
  if (first) openPanels.add('trade'); // a new player starts on the form, not on closed sections
  const placed = notice?.key === 'orderPlaced' && h('p', { class: 'done', role: 'status' }, `${t('orderPlaced')} ${whenText(notice.vars)}`);
  const form = h('form', { onsubmit: place }, first && h('p', {}, t('firstBuy')), sides, types,
    h('label', {}, t('stock'), symbol), h('label', {}, qtyText, qty), hint, warning, submit, placed);
  fillTypes();
  estimate();
  return panel('trade', t('placeOrder'), 'orderInfo', form);
}

// A pending order has no fill price yet, so show what it would be at the last close.
function approxPrice(order) {
  const series = data.prices.closes[order.symbol];
  const last = closeOn(series);
  if (last == null) return t('noData');
  return t('approx', { value: inr(order.amount ?? last * order.qty), price: inr(last), date: day(Object.keys(series).sort().at(-1)) });
}

function statusText(o) {
  if (o.status === 'pending') return h('span', {}, t('pending'), h('small', { class: 'when' }, whenText(o)));
  return o.status === 'rejected' ? `${t('rejected')}: ${t(o.reason, rules())}` : t(o.status);
}

const holdingsPart = (p) =>
  part('holdings', 'holdingsInfo',
    table(['stock', 'qty', 'cost', 'lastClose', 'value', 'pnl'],
      p.holdings.map((x) => [tag(classOf(x.symbol, CONFIG), label(x.symbol)), held(x.symbol, x.qty), whole(x.cost), inr(x.last), whole(x.value), h('span', { class: tone(x.pnl) }, whole(x.pnl))]),
      'noHoldings'));

const filledAt = (o) => t('filledAt', { date: day(o.date), price: inr(o.price), fee: inr(o.fee) });

// The split as one coloured bar; the table below it carries the names and numbers.
const allocationBar = (p) =>
  h('div', { class: 'bar', 'aria-hidden': 'true' },
    [...p.classes.map((c) => [c.cls, c.share]), ['cash', p.cash / p.equity]]
      .filter(([, share]) => share > 0)
      .map(([cls, share]) => h('span', { 'data-cls': cls, style: `flex-grow:${share}` })));

const allocationTable = (p) => [allocationBar(p),
    table(['assetClass', 'share', 'returnPart'],
      [
        ...p.classes.filter((c) => c.share > 0 || Math.abs(c.returnPart) >= 0.00005).map((c) => [tag(c.cls, className(c.cls)), `${(c.share * 100).toFixed(1)}%`, h('span', { class: tone(c.returnPart) }, pct(c.returnPart))]),
        [t('cash'), `${((p.cash / p.equity) * 100).toFixed(1)}%`, '—'],
      ])];

// Another player's page: totals and the split by asset class. No names, quantities or trades.
// This hides them on screen only; the orders themselves can still be read from the database.
function playerView(player, orders) {
  const back = h('p', {}, h('a', { href: '#leaderboard' }, `← ${t('back')}`));
  if (!player) return [back, h('p', {}, t('noPlayer'))];
  const p = derive(player, orders, data.prices, CONFIG);
  return [
    back,
    h('div', { class: 'head' }, h('h2', {}, player.name), info('playerInfo')),
    h('div', { class: 'stats' },
      stat('portfolioValue', whole(p.equity), { wide: true }),
      stat('cash', whole(p.cash)),
      stat('returnLabel', pct(p.returnPct), { cls: tone(p.returnPct) }),
      stat('drawdown', `${(p.maxDrawdown * 100).toFixed(2)}%`)),
    section('allocation', 'allocationInfo', allocationTable(p)),
  ];
}

function portfolioView(user, orders) {
  const p = derive(user, orders, data.prices, CONFIG);
  const now = new Date();
  const { reserved, available } = availableToInvest(p, data.prices, CONFIG);
  const pending = p.orders.filter((o) => o.status === 'pending').length;
  return [
    h('div', { class: 'stats' }, stat('portfolioValue', whole(p.equity), { wide: true })),
    panel('overview', t('overview'), null,
      h('div', { class: 'stats' },
        stat('cash', whole(p.cash)),
        stat('returnLabel', pct(p.returnPct), { cls: tone(p.returnPct) }),
        stat('available', whole(available), { infoKey: 'availableInfo', note: reserved ? t('setAside', { amount: whole(reserved) }) : '' }),
        stat('drawdown', `${(p.maxDrawdown * 100).toFixed(2)}%`, { infoKey: 'drawdownInfo' }))),
    orderForm(user, p),
    panel('assets', t('myAssets'), null, holdingsPart(p), part('allocation', 'allocationInfo', allocationTable(p))),
    panel('orders', pending ? t('ordersPending', { count: pending }) : t('orders'), 'ordersInfo',
      table(['order', 'status', 'price', 'placed', 'action'],
        [...p.orders].reverse().map((o) => [
          tag(classOf(o.symbol, CONFIG), what(o)),
          statusText(o),
          o.status === 'filled' ? filledAt(o)
            : o.status === 'pending' ? approxPrice(o) : null,
          moment(o.placedAt),
          o.status === 'pending' && canCancel(o, now, tradesDaily(o.symbol, CONFIG)) &&
            h('button', {
              class: 'plain', title: moment(cancelDeadline(o.placedAt, tradesDaily(o.symbol, CONFIG))),
              onclick: act(async () => {
                if (!canCancel(o, new Date(), tradesDaily(o.symbol, CONFIG))) throw fail('errLate');
                if ((await store.cancelOrder(o.id, new Date().toISOString())) === false) throw fail('errLate');
              }),
            }, t('cancel')),
        ]),
        'noOrders')),
  ];
}

function leaderboardView(users, orders) {
  return [section('leaderboard', store.remote ? 'leaderboardSharedInfo' : 'leaderboardInfo',
    table(['rank', 'player', 'value', 'returnLabel', 'drawdown', 'trades'],
      leaderboard(users, orders, data.prices, CONFIG).map((r, i) => [
        i + 1, h('a', { href: `#player/${encodeURIComponent(r.user.id)}` }, r.user.name), whole(r.equity), h('span', { class: tone(r.returnPct) }, pct(r.returnPct)),
        `${(r.maxDrawdown * 100).toFixed(2)}%`, r.trades,
      ]),
      'noPlayers'))];
}

function importSection() {
  const onchange = act(async (e) => {
    const file = e.target.files[0];
    if (!file) return null;
    const user = await store.importPlayer(JSON.parse(await file.text()));
    return { key: 'imported', vars: { name: user.name } };
  });
  // The native file control cannot be translated, so it is hidden behind a label.
  return section('importTitle', 'importInfo',
    h('label', { class: 'button' }, t('chooseFile'), h('input', { type: 'file', accept: '.json', class: 'hidden-file', onchange })));
}

function filesView(user) {
  const download = act(async () => {
    const blob = new Blob([JSON.stringify(await store.exportPlayer(user.id), null, 1)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    h('a', { href: url, download: `jerrymundi-${user.name}.json` }).click();
    URL.revokeObjectURL(url);
  });
  return [section('exportTitle', 'exportInfo', h('button', { onclick: download }, t('download'))), importSection()];
}

async function render() {
  let users = [];
  let orders = [];
  let id = null;
  let failed = null;
  try {
    [users, orders, id] = await Promise.all([store.listUsers(), store.listOrders(), store.currentUserId()]);
  } catch (e) {
    failed = e.message;
    id = await store.currentUserId(); // null if the session has ended
    if (!id) notice = { key: failed };
  }
  const user = users.find((u) => u.id === id);
  const pages = ['portfolio', 'leaderboard', ...(CONFIG.showFiles && !store.remote ? ['files'] : [])];
  const [route, param] = location.hash.slice(1).split('/');
  const viewing = route === 'player' ? decodeURIComponent(param ?? '') : null;
  const help = route === 'help';
  const page = viewing != null ? 'leaderboard' : pages.includes(route) ? route : 'portfolio';

  document.documentElement.lang = lang;
  const button = (label, onclick) => h('button', { class: 'plain', onclick }, label);
  document.querySelector('#tools').replaceChildren(...[
    h('a', { class: 'button plain', href: '#help' }, t('helpTitle')),
    button(t('switchLang'), () => { lang = lang === 'en' ? 'hi' : 'en'; localStorage.setItem(LANG_KEY, lang); render(); }),
    user && button(`${user.name} · ${t(store.remote ? 'signOut' : 'switchPlayer')}`,
      act(() => { picked = null; return store.remote ? store.signOut() : store.setCurrentUserId(null); })),
  ].filter(Boolean));
  document.querySelector('nav').replaceChildren(...(user
    ? pages.map((n) => h('a', { href: `#${n}`, 'aria-current': n === page && 'page' }, t(`nav${n[0].toUpperCase()}${n.slice(1)}`)))
    : []));

  const { prices } = data;
  const latest = Object.keys(prices.index).sort().at(-1);
  document.querySelector('#status').textContent =
    (prices.sample ? `${t('samplePrices')} ` : '') + (latest ? t('pricesUpTo', { date: day(latest) }) : t('noPrices'));
  document.querySelector('#notice').textContent = notice && notice.key !== 'orderPlaced' ? t(notice.key, notice.vars) : ''; // that one sits by the order button
  document.querySelector('#tagline').textContent = t('tagline');
  document.querySelector('footer').textContent = t('footer');

  const view = help ? helpView()
    : failed && id ? [h('p', {}, t(failed)), h('button', { onclick: () => render() }, '↻')]
    : !user ? (store.remote ? sharedLoginView(Boolean(id)) : loginView(users))
    : viewing != null ? playerView(users.find((u) => u.id === viewing), orders)
    : page === 'leaderboard' ? leaderboardView(users, orders)
    : page === 'files' ? filesView(user)
    : portfolioView(user, orders);
  main.replaceChildren(...view.filter(Boolean));
}

window.addEventListener('hashchange', () => { notice = null; if (store) render(); });
main.textContent = STRINGS[lang].loading;
loadData()
  .then((d) => {
    data = d;
    // Shared if Supabase is configured. Sample mode always stays on this device, separate from real.
    const { url, anonKey } = CONFIG.supabase;
    store = !d.prices.sample && url && anonKey
      ? supabaseAdapter(CONFIG.supabase)
      : localAdapter(localStorage, d.prices.sample ? SAMPLE_KEY : KEY);
    return render();
  })
  .catch((e) => { console.error(e); main.textContent = t('loadError'); });
