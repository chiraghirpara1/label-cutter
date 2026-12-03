import { mergeOrder } from './normalize.js';
import * as local from './local-storage.js';

// Local database ka naam / merge helpers purane jagah se hi aate hain (login guard aur tests inhe use karte hain).
export { dbNameFor, mergeKv, setStorageUser } from './local-storage.js';

let client = null;
let userId = null;

/** Sirf tests ke liye: fake client daalne ka rasta. */
export function setCloudClient(c, uid) { client = c; userId = uid; }

async function sb() {
  if (!client) client = (await import('../auth/supabase.js')).supabase;
  if (!client) throw new Error('Cloud is not configured');
  return client;
}

async function uid() {
  if (userId) return userId;
  const { data } = await (await sb()).auth.getSession();
  userId = data?.session?.user?.id;
  if (!userId) throw new Error('Please log in again');
  return userId;
}

const check = ({ error }) => { if (error) throw new Error(error.message || 'Cloud error'); };
const chunks = (arr, n) => Array.from({ length: Math.ceil(arr.length / n) }, (_, i) => arr.slice(i * n, i * n + n));

/** Saare orders (1000-1000 ke pages me laata hai). */
export async function allOrders() {
  const c = await sb();
  const out = [];
  let from = 0;
  for (;;) {
    const { data, error } = await c.from('orders').select('data').order('key').range(from, from + 999);
    if (error) throw new Error(error.message);
    if (!data.length) break;
    out.push(...data.map((r) => r.data));
    from += data.length;
  }
  return out;
}

/** Naye orders add karta hai, purane (same key) update karta hai. */
export async function saveOrders(list) {
  const c = await sb();
  const id = await uid();
  const existing = new Map();
  for (const part of chunks([...new Set(list.map((o) => o.key))], 100)) {
    const { data, error } = await c.from('orders').select('data').in('key', part);
    if (error) throw new Error(error.message);
    data.forEach((r) => existing.set(r.data.key, r.data));
  }
  let added = 0, updated = 0;
  const merged = new Map();
  for (const o of list) {
    const old = existing.get(o.key);
    const m = mergeOrder(old, o);
    merged.set(o.key, m);
    existing.set(o.key, m);
    old ? updated++ : added++;
  }
  const now = new Date().toISOString();
  for (const part of chunks([...merged.values()], 500)) {
    check(await c.from('orders').upsert(part.map((m) => ({ user_id: id, key: m.key, data: m, updated_at: now })), { onConflict: 'user_id,key' }));
  }
  return { added, updated };
}

/** Ek order ko seedha replace karta hai (merge nahi). Scan aur undo ke liye. */
export async function replaceOrder(o) {
  const c = await sb();
  check(await c.from('orders').upsert({ user_id: await uid(), key: o.key, data: o, updated_at: new Date().toISOString() }, { onConflict: 'user_id,key' }));
}

export async function deleteOrders(keys) {
  const c = await sb();
  for (const part of chunks(keys, 100)) check(await c.from('orders').delete().in('key', part));
}

export async function clearOrders() {
  check(await (await sb()).from('orders').delete().neq('key', ''));
}

export async function kvGet(key) {
  const { data, error } = await (await sb()).from('kv').select('value').eq('k', key).maybeSingle();
  if (error) throw new Error(error.message);
  return data ? data.value : undefined;
}

export async function kvSet(key, value) {
  check(await (await sb()).from('kv').upsert({ user_id: await uid(), k: key, value }, { onConflict: 'user_id,k' }));
}

export async function exportAll() {
  const { data, error } = await (await sb()).from('kv').select('k,value');
  if (error) throw new Error(error.message);
  return { version: 1, exportedAt: new Date().toISOString(), orders: await allOrders(), kv: Object.fromEntries(data.map((r) => [r.k, r.value])) };
}

export async function importAll(data) {
  if (!data || !Array.isArray(data.orders)) throw new Error('This is not a valid backup file');
  const res = await saveOrders(data.orders);
  for (const [k, v] of Object.entries(data.kv || {})) await kvSet(k, local.mergeKv(await kvGet(k), v));
  return res;
}

/** Is browser me purane (cloud se pehle ke) data ko ek baar cloud par chadhata hai. Dobara chalane par duplicate nahi banta. */
export async function uploadLocalToCloud(reader = local) {
  const snap = await reader.exportAll();
  const res = await saveOrders(snap.orders);
  for (const [k, v] of Object.entries(snap.kv || {})) await kvSet(k, local.mergeKv(await kvGet(k), v));
  return res;
}