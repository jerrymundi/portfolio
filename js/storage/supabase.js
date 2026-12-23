// Shared storage over Supabase's REST API with plain fetch. Privacy and order times are enforced
// by the database (docs/supabase.sql), not by this file.
const SESSION_KEY = 'jerrymundi:session';
const PAGE = 1000;

function errorKey(body) {
  const text = `${body?.error_code} ${body?.code} ${body?.message} ${body?.msg} ${body?.error_description}`;
  if (text.includes('wrong_code')) return 'errCode';
  if (text.includes('23505')) return 'nameTaken';
  if (/invalid_credentials|Invalid login/.test(text)) return 'errSignIn';
  if (/user_already_exists|already registered/.test(text)) return 'errExists';
  if (text.includes('weak_password')) return 'errPassword';
  return 'errServer';
}

export function supabaseAdapter({ url, anonKey }, { fetcher = (...a) => fetch(...a), store = globalThis.localStorage } = {}) {
  const base = url.replace(/\/+$/, '');
  let refreshing = null;

  const session = () => JSON.parse(store.getItem(SESSION_KEY));
  const keep = (s) => store.setItem(SESSION_KEY, JSON.stringify({
    access: s.access_token, refresh: s.refresh_token, userId: s.user.id,
    expires: Math.floor(Date.now() / 1000) + s.expires_in,
  }));
  const forget = () => store.removeItem(SESSION_KEY);

  async function call(path, { body, token } = {}) {
    let res;
    try {
      res = await fetcher(base + path, {
        method: body ? 'POST' : 'GET',
        headers: { apikey: anonKey, 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
        ...(body && { body: JSON.stringify(body) }),
      });
    } catch {
      throw new Error('errNetwork');
    }
    const text = await res.text();
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch { /* not JSON */ }
    if (!res.ok) throw Object.assign(new Error(errorKey(json)), { status: res.status });
    return json;
  }

  async function token() {
    const s = session();
    if (!s) throw new Error('errSignedOut');
    if (s.expires - 60 > Date.now() / 1000) return s.access;
    // One refresh at a time: a refresh token is single-use.
    refreshing ??= call('/auth/v1/token?grant_type=refresh_token', { body: { refresh_token: s.refresh } })
      .then(keep)
      .catch((e) => {
        if ([400, 401, 403].includes(e.status)) { forget(); throw new Error('errSignedOut'); }
        throw e;
      })
      .finally(() => { refreshing = null; });
    await refreshing;
    return session().access;
  }

  const api = async (path, body) => call(path, { body, token: await token() });

  async function all(path) {
    const rows = [];
    for (;;) {
      const page = await api(`${path}&limit=${PAGE}&offset=${rows.length}`);
      rows.push(...page);
      if (page.length < PAGE) return rows;
    }
  }
  const iso = (x) => (x == null ? null : new Date(x).toISOString());

  return {
    remote: true,
    async currentUserId() { return session()?.userId ?? null; },
    async listUsers() {
      if (!session()) return [];
      const rows = await all('/rest/v1/players?select=id,name,created_at&order=created_at,id');
      return rows.map((r) => ({ id: r.id, name: r.name, createdAt: iso(r.created_at) }));
    },
    async listOrders() {
      if (!session()) return [];
      const rows = await all('/rest/v1/orders?select=*&order=placed_at,id');
      return rows.map((r) => ({
        id: r.id, userId: r.user_id, symbol: r.symbol, side: r.side,
        ...(r.amount != null ? { amount: Number(r.amount) } : { qty: Number(r.qty) }),
        placedAt: iso(r.placed_at), cancelledAt: iso(r.cancelled_at),
      }));
    },
    async signUp(email, password) {
      const s = await call('/auth/v1/signup', { body: { email, password } });
      if (!s?.access_token) throw new Error('errConfirm');
      keep(s);
    },
    async signIn(email, password) {
      keep(await call('/auth/v1/token?grant_type=password', { body: { email, password } }));
    },
    async signOut() {
      try { await api('/auth/v1/logout?scope=local', {}); } catch { /* sign out locally regardless */ }
      forget();
    },
    async join(name, code) { await api('/rest/v1/rpc/join_game', { invite_code: code, player_name: name }); },
    async addOrder({ symbol, side, qty, amount }) { await api('/rest/v1/orders', { symbol, side, qty, amount }); },
    async cancelOrder(id) { return api('/rest/v1/rpc/cancel_order', { order_id: id }); },
  };
}
