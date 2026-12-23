// Storage adapter. The interface (all async), which a hosted backend must also implement:
//   listUsers()  listOrders()  addUser(user)  addOrder(order)  cancelOrder(id, at)
//   currentUserId()  setCurrentUserId(id|null)  exportPlayer(userId)  importPlayer(file)
export const KEY = 'jerrymundi:v1';
export const SAMPLE_KEY = 'jerrymundi:sample:v1';

const isStr = (x, max = 80) => typeof x === 'string' && x.length > 0 && x.length <= max;
const isTime = (x) => isStr(x) && !Number.isNaN(Date.parse(x)) && new Date(x).toISOString() === x;
const validUser = (u) => u && isStr(u.id) && isStr(u.name, 30) && isTime(u.createdAt);
const validOrder = (o) =>
  o && isStr(o.id) && isStr(o.userId) && isStr(o.symbol, 20) && ['buy', 'sell'].includes(o.side) &&
  (o.amount == null ? Number.isFinite(o.qty) && o.qty > 0 : Number.isFinite(o.amount) && o.amount > 0) &&
  isTime(o.placedAt) && (o.cancelledAt == null || isTime(o.cancelledAt));

export function localAdapter(store = globalThis.localStorage, key = KEY) {
  const load = () => JSON.parse(store.getItem(key)) ?? { users: [], orders: [], current: null };
  const save = (db) => store.setItem(key, JSON.stringify(db));
  const change = (fn) => { const db = load(); fn(db); save(db); };

  return {
    async listUsers() { return load().users; },
    async listOrders() { return load().orders; },
    async currentUserId() { return load().current; },
    async setCurrentUserId(id) { change((db) => { db.current = id; }); },
    async addUser(user) {
      change((db) => {
        if (db.users.some((u) => u.name.toLowerCase() === user.name.toLowerCase()))
          throw new Error('nameTaken');
        db.users.push(user);
      });
    },
    async addOrder(order) { change((db) => db.orders.push(order)); },
    async cancelOrder(id, at) {
      change((db) => { const o = db.orders.find((x) => x.id === id); if (o) o.cancelledAt ??= at; });
    },
    async exportPlayer(userId) {
      const db = load();
      return { version: 1, user: db.users.find((u) => u.id === userId), orders: db.orders.filter((o) => o.userId === userId) };
    },
    /** Merge a player file. Existing orders are never edited, apart from gaining a cancellation. */
    async importPlayer(file) {
      const { version, user, orders } = file ?? {};
      if (version !== 1 || !validUser(user) || !Array.isArray(orders) ||
          !orders.every((o) => validOrder(o) && o.userId === user.id))
        throw new Error('badFile');
      change((db) => {
        if (!db.users.some((u) => u.id === user.id)) db.users.push(user);
        for (const o of orders) {
          const old = db.orders.find((x) => x.id === o.id);
          if (!old) db.orders.push(o);
          else if (old.userId === o.userId && o.cancelledAt) old.cancelledAt ??= o.cancelledAt;
        }
      });
      return user;
    },
  };
}
