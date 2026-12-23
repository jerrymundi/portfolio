import test from 'node:test';
import assert from 'node:assert/strict';
import { SAMPLE_KEY, localAdapter } from '../js/storage/local.js';

const memory = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
};
const T = '2026-12-01T04:00:00.000Z';
const user = { id: 'u', name: 'A', createdAt: T };
const order = { id: 'o', userId: 'u', symbol: 'X', side: 'buy', qty: 1, placedAt: T };

test('export then import round-trips without duplicates or edits', async () => {
  const a = localAdapter(memory());
  await a.addUser(user);
  await a.addOrder(order);
  const b = localAdapter(memory());
  const file = await a.exportPlayer('u');
  await b.importPlayer(file);
  await b.importPlayer({ ...file, orders: [{ ...order, qty: 99 }] });
  assert.deepEqual(await b.listOrders(), [order]);
  assert.equal((await b.listUsers()).length, 1);
});

test('rejects bad files and duplicate names', async () => {
  const a = localAdapter(memory());
  await a.addUser(user);
  await assert.rejects(a.addUser({ ...user, id: 'v', name: 'a' }), /nameTaken/);
  await assert.rejects(a.importPlayer({ version: 1, user, orders: [{ ...order, qty: -5 }] }), /badFile/);
  await assert.rejects(a.importPlayer({ version: 1, user, orders: [{ ...order, userId: 'z' }] }), /badFile/);
});

test('sample and real storage stay separate', async () => {
  const shared = memory();
  await localAdapter(shared, SAMPLE_KEY).addUser(user);
  assert.deepEqual(await localAdapter(shared).listUsers(), []);
});
