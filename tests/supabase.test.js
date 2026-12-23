import test from 'node:test';
import assert from 'node:assert/strict';
import { supabaseAdapter } from '../js/storage/supabase.js';

const memory = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) };
};
const auth = (expires_in) => ({ access_token: 'T', refresh_token: 'R', expires_in, user: { id: 'u' } });

function setup(route) {
  const calls = [];
  const fetcher = async (url, init) => {
    const call = { url: url.replace('https://x.test', ''), ...init, body: init.body && JSON.parse(init.body) };
    calls.push(call);
    const [status, body] = route(call);
    return { ok: status < 300, status, text: async () => JSON.stringify(body) };
  };
  const api = supabaseAdapter({ url: 'https://x.test/', anonKey: 'K' }, { fetcher, store: memory() });
  return { api, calls };
}

test('sends only symbol, side and qty: the server sets who and when', async () => {
  const { api, calls } = setup((c) => [200, c.url.startsWith('/auth') ? auth(3600) : null]);
  await api.signIn('Asha', '123456');
  await api.addOrder({ id: 'x', userId: 'z', placedAt: 'then', symbol: 'X', side: 'buy', qty: 2 });
  assert.deepEqual(calls[1].body, { symbol: 'X', side: 'buy', qty: 2 });
  assert.equal(calls[1].headers.Authorization, 'Bearer T');
  assert.equal(calls[1].headers.apikey, 'K');
});

test('signed out: no requests at all', async () => {
  const { api, calls } = setup(() => [200, []]);
  assert.deepEqual(await api.listUsers(), []);
  assert.deepEqual(await api.listOrders(), []);
  assert.equal(calls.length, 0);
});

test('refreshes an expiring session once, and reads all pages', async () => {
  const row = { id: 'o', user_id: 'u', symbol: 'X', side: 'buy', qty: 1, placed_at: '2026-12-01T09:30:00.123456+05:30', cancelled_at: null };
  const { api, calls } = setup((c) => {
    if (c.url.includes('grant_type=password')) return [200, auth(0)];
    if (c.url.includes('grant_type=refresh_token')) return [200, auth(3600)];
    if (c.url.includes('/orders')) return [200, c.url.endsWith('offset=0') ? Array(1000).fill(row) : [row]];
    return [200, []];
  });
  await api.signIn('Asha', '123456');
  const [orders] = await Promise.all([api.listOrders(), api.listUsers()]);
  assert.equal(orders.length, 1001);
  assert.equal(orders[0].placedAt, '2026-12-01T04:00:00.123Z');
  assert.equal(calls.filter((c) => c.url.includes('refresh_token')).length, 1);
});

test('turns server errors into message keys', async () => {
  const { api } = setup((c) => (c.url.startsWith('/auth') ? [200, auth(3600)] : [409, { code: '23505' }]));
  await api.signIn('A', '123456');
  await assert.rejects(api.addOrder({}), /nameTaken/);
});

test('signs in with a name and PIN', async () => {
  const { api, calls } = setup(() => [200, auth(3600)]);
  await api.signIn('  Asha K ', '123456');
  assert.deepEqual(calls[0].body, { email: 'ashak@example.com', password: '123456' });
});
