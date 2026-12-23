import test from 'node:test';
import assert from 'node:assert/strict';
import { canCancel, eligibleDate, expectedFill } from '../js/engine/calendar.js';
import { charges } from '../js/engine/charges.js';
import { availableToInvest, buyWarnings, derive, leaderboard } from '../js/engine/portfolio.js';
import { CONFIG as APP_CONFIG } from '../js/config.js';

const CONFIG = { ...APP_CONFIG, startingCash: 100000 };

const at = (s) => new Date(s + '+05:30').toISOString();
const user = { id: 'u', name: 'A', createdAt: at('2026-12-01T10:00:00') };
let n = 0;
const order = (side, qty, when, extra = {}) =>
  ({ id: `o${String(++n).padStart(3, '0')}`, userId: 'u', symbol: 'X', side, qty, placedAt: at(when), ...extra });
const series = {
  '2026-12-01': 100, '2026-12-02': 110, '2026-12-04': 120, '2026-12-07': 90,
  '2026-12-09': 100, '2026-12-11': 130,
};
const prices = { index: series, closes: { X: series } };
const run = (...orders) => derive(user, orders, prices, CONFIG);

test('15:30 IST is the cutoff', () => {
  assert.equal(eligibleDate(at('2026-12-01T15:29:59')), '2026-12-01');
  assert.equal(eligibleDate(at('2026-12-01T15:30:00')), '2026-12-02');
});

test('fills at the first close on or after the eligible date', () => {
  const p = run(
    order('buy', 1, '2026-12-01T09:00:00'),
    order('buy', 1, '2026-12-01T16:00:00'),
    order('buy', 1, '2026-12-05T11:00:00'), // Saturday
    order('buy', 1, '2026-12-02T18:00:00'), // next day is a holiday
  );
  assert.deepEqual(p.orders.map((o) => o.date).sort(), ['2026-12-01', '2026-12-02', '2026-12-04', '2026-12-07']);
});

test('stays pending until the close is published', () => {
  const p = run(order('buy', 1, '2026-12-11T16:00:00'));
  assert.equal(p.orders[0].status, 'pending');
  assert.equal(p.cash, 100000);
});

test('a missing close is waited for, so a late arrival cannot move a fill', () => {
  const days = (...d) => Object.fromEntries(d.map((x) => [`2026-12-${x}`, 100]));
  const week = ['01', '02', '03', '04', '07', '08', '09'];
  const fill = (x, index = week) => {
    const data = { index: days(...index), closes: { X: x } };
    return derive(user, [order('buy', 1, '2026-12-01T09:00:00')], data, CONFIG).orders[0];
  };
  assert.equal(fill(days('02', '03'), week.slice(0, 5)).status, 'pending'); // 01 may still arrive
  assert.equal(fill(days('01', '02', '03')).date, '2026-12-01');
  assert.equal(fill(days('08', '09')).date, '2026-12-08'); // 5 trading days on: given up
});

test('cancellation works before the deadline only', () => {
  const early = order('buy', 1, '2026-12-01T09:00:00', { cancelledAt: at('2026-12-01T15:00:00') });
  const late = order('buy', 1, '2026-12-01T09:00:00', { cancelledAt: at('2026-12-01T15:45:00') });
  assert.deepEqual(run(early, late).orders.map((o) => o.status), ['cancelled', 'filled']);
  // Saturday order: still open on Monday morning.
  assert.ok(canCancel(order('buy', 1, '2026-12-05T11:00:00'), at('2026-12-07T10:00:00')));
});

test('expected fill skips weekends and holidays, except for bitcoin', () => {
  const holidays = ['2026-12-25'];
  const placed = at('2026-12-24T16:00:00'); // Thursday, after the cutoff
  assert.equal(expectedFill(placed, { holidays }).date, '2026-12-28');
  assert.equal(expectedFill(placed, { holidays, everyDay: true }).date, '2026-12-25');
  assert.equal(expectedFill(placed, { holidays, nextMorning: true }).check, '2026-12-29');
  assert.equal(expectedFill(at('2026-12-24T15:00:00'), { holidays }).date, '2026-12-24');
});

test('rejects buys over cash or over the 25% cap', () => {
  const p = run(order('buy', 2000, '2026-12-01T09:00:00'), order('buy', 251, '2026-12-01T09:01:00'));
  assert.match(p.orders[0].reason, /reasonCash/);
  assert.match(p.orders[1].reason, /reasonCap/);
  assert.equal(run(order('buy', 249, '2026-12-01T09:00:00')).orders[0].status, 'filled');
});

test('7 day hold, FIFO, charges and cash', () => {
  const p = run(
    order('buy', 10, '2026-12-01T09:00:00'), // 100
    order('buy', 10, '2026-12-04T09:00:00'), // 120
    order('sell', 5, '2026-12-07T09:00:00'), // 6 days: too soon
    order('sell', 15, '2026-12-09T09:00:00'), // only the first lot is old enough
    order('sell', 5, '2026-12-09T09:00:00'), // fills at 100
  );
  assert.deepEqual(p.orders.map((o) => o.status), ['filled', 'filled', 'rejected', 'rejected', 'filled']);
  const buys = 1000 + charges('buy', 1000, CONFIG.charges) + 1200 + charges('buy', 1200, CONFIG.charges);
  assert.ok(Math.abs(p.cash - (100000 - buys + 500 - charges('sell', 500, CONFIG.charges))) < 0.01);
  assert.equal(p.holdings[0].qty, 15);
  assert.deepEqual(p.holdings[0].lots.map((l) => l.qty), [5, 10]);
});

test('delivery charges', () => {
  assert.equal(charges('buy', 100000, CONFIG.charges), 118.62);
  assert.equal(charges('sell', 100000, CONFIG.charges), 118.96);
});

test('drawdown and leaderboard ranking', () => {
  const buyer = order('buy', 200, '2026-12-04T09:00:00'); // 120 -> 90 -> 130
  const p = run(buyer);
  assert.ok(p.maxDrawdown > 0.06 && p.maxDrawdown < 0.061);
  const idle = { ...user, id: 'v', name: 'B' };
  assert.deepEqual(leaderboard([idle, user], [buyer], prices, CONFIG).map((r) => r.user.name), ['A', 'B']);
});

test('warns when a buy looks unaffordable or over the cap, counting pending buys', () => {
  const flat = { index: { '2026-12-01': 100 }, closes: { X: { '2026-12-01': 100 }, Y: { '2026-12-01': 100 } } };
  const warn = (qty, ...orders) => buyWarnings(derive(user, orders, flat, CONFIG), 'X', qty, flat, CONFIG).map((w) => w.code).join();
  assert.equal(warn(200), '');
  assert.equal(warn(1000), 'warnCash,warnCap');
  const queued = order('buy', 100, '2026-12-01T16:00:00');
  assert.equal(warn(200, queued), 'warnCap');
  assert.match(warn(950, { ...queued, symbol: 'Y' }), /warnCash/);
});

test('gold has the same 25% cap as a stock, and no STT', () => {
  const flat = { index: { '2026-12-01': 100 }, closes: { X: { '2026-12-01': 100 }, GOLDBEES: { '2026-12-01': 100 } } };
  const buy = (symbol, qty) => derive(user, [order('buy', qty, '2026-12-01T09:00:00', { symbol })], flat, CONFIG).orders[0];
  assert.equal(buy('GOLDBEES', 249).status, 'filled');
  assert.equal(buy('GOLDBEES', 251).reason, 'reasonCap');
  assert.ok(buy('GOLDBEES', 100).fee < buy('X', 100).fee);
});

test('bitcoin: bought by rupee amount, in fractions, at weekends too', () => {
  const week = { '2026-12-04': 100, '2026-12-07': 100 };
  const btc = { '2026-12-04': 7e6, '2026-12-05': 7e6, '2026-12-06': 7e6, '2026-12-07': 7e6, '2026-12-14': 8e6 };
  const data = { index: week, closes: { X: week, BTC: btc } };
  const saturday = '2026-12-05T11:00:00';
  const buy = order('buy', undefined, saturday, { symbol: 'BTC', amount: 20000 });
  const stock = order('buy', 1, saturday);
  const p = derive(user, [buy, stock], data, CONFIG);
  const [b, s] = p.orders;
  assert.deepEqual([b.date, b.qty, b.fee, s.date], ['2026-12-05', 0.00285714, 200, '2026-12-07']);
  const sell = order('sell', 0.00285714, '2026-12-14T09:00:00', { symbol: 'BTC' });
  assert.equal(derive(user, [buy, sell], data, CONFIG).holdings.length, 0);
  // Its cancel deadline is the same day, weekend or not.
  const late = { ...buy, cancelledAt: at('2026-12-05T16:00:00') };
  assert.equal(derive(user, [late], data, CONFIG).orders[0].status, 'filled');
});

test('mutual funds: bought by amount, 25% cap, own class', () => {
  const data = { index: { '2026-12-01': 100 }, closes: { MF1: { '2026-12-01': 40 } } };
  const buy = (amount) => derive(user, [order('buy', undefined, '2026-12-01T09:00:00', { symbol: 'MF1', amount })], data, CONFIG);
  const p = buy(10000);
  assert.deepEqual([p.orders[0].qty, p.orders[0].fee, p.classes[1].cls, p.classes[1].value], [250, 0.5, 'mf', 10000]);
  assert.equal(buy(26000).orders[0].reason, 'reasonCap');
  assert.equal(charges('sell', 100000, { ...CONFIG.charges, ...CONFIG.classCharges.mf }), 1);
});

test('class split: shares, and gains that add up to the total', () => {
  const gold = order('buy', 100, '2026-12-01T09:00:00', { symbol: 'GOLDBEES' });
  const sold = order('sell', 100, '2026-12-09T09:00:00', { symbol: 'GOLDBEES' });
  const moving = { index: series, closes: { X: series, GOLDBEES: series } };
  const p = derive(user, [order('buy', 100, '2026-12-01T09:00:00'), gold, sold], moving, CONFIG);
  const [stocks, , bullion] = p.classes; // stocks, funds, gold, bitcoin
  assert.deepEqual([stocks.cls, bullion.cls, bullion.value], ['stocks', 'gold', 0]);
  assert.ok(Math.abs(stocks.gain + bullion.gain - (p.equity - CONFIG.startingCash)) < 0.05);
});

test('available to invest sets aside pending buys only, and never goes negative', () => {
  const flat = { index: { '2026-12-01': 100 }, closes: { X: { '2026-12-01': 100 } } };
  const view = (...orders) => {
    const p = derive(user, orders, flat, CONFIG);
    return { cash: p.cash, ...availableToInvest(p, flat, CONFIG) };
  };
  const later = '2026-12-01T16:00:00';
  const reserved = Math.round((10000 + charges('buy', 10000, CONFIG.charges)) * 100) / 100;
  assert.deepEqual(view(order('buy', 100, later), order('sell', 5, later)),
    { cash: 100000, reserved, available: Math.round((100000 - reserved) * 100) / 100 });
  assert.equal(view(order('buy', 5000, later)).available, 0);
  assert.equal(view(order('buy', 100, later, { cancelledAt: at(later) })).reserved, 0);
});
