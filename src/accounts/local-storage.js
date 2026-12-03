import { mergeOrder } from './normalize.js';

let dbp;
let dbName = 'accounts-db';

/** Is browser me pehla login karne wale ka purana data 'accounts-db' me hi rehta hai; baaki accounts ka alag database. */
export function dbNameFor(owner, uid) {
  return !owner || owner === uid ? 'accounts-db' : `accounts-db-${uid}`;
}

export function setStorageUser(uid) {
  const owner = localStorage.getItem('ownerUid');
  if (!owner) localStorage.setItem('ownerUid', uid);
  dbName = dbNameFor(owner, uid);
  dbp = null;
}

function open() {
  dbp ||= new Promise((resolve, reject) => {
    const r = indexedDB.open(dbName, 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore('orders', { keyPath: 'key' });
      r.result.createObjectStore('kv');
    };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
  return dbp;
}
const req = (r) =>
  new Promise((res, rej) => {
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
const done = (tx) =>
  new Promise((res, rej) => {
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
    tx.onabort = () => rej(tx.error);
  });

export async function allOrders() {
  return req((await open()).transaction('orders').objectStore('orders').getAll());
}

/** Naye orders add karta hai, purane (same key) update karta hai. */
export async function saveOrders(list) {
  const db = await open();
  const existing = new Map((await allOrders()).map((o) => [o.key, o]));
  const tx = db.transaction('orders', 'readwrite');
  const st = tx.objectStore('orders');
  let added = 0,
    updated = 0;
  for (const o of list) {
    const old = existing.get(o.key);
    const merged = mergeOrder(old, o);
    st.put(merged);
    existing.set(o.key, merged);
    old ? updated++ : added++;
  }
  await done(tx);
  return { added, updated };
}

export async function deleteOrders(keys) {
  const tx = (await open()).transaction('orders', 'readwrite');
  keys.forEach((k) => tx.objectStore('orders').delete(k));
  await done(tx);
}

export async function clearOrders() {
  const tx = (await open()).transaction('orders', 'readwrite');
  tx.objectStore('orders').clear();
  await done(tx);
}

export async function kvGet(key) {
  return req((await open()).transaction('kv').objectStore('kv').get(key));
}
export async function kvSet(key, value) {
  const tx = (await open()).transaction('kv', 'readwrite');
  tx.objectStore('kv').put(value, key);
  await done(tx);
}

export async function exportAll() {
  const db = await open();
  const st = db.transaction('kv').objectStore('kv');
  const [keys, vals] = await Promise.all([req(st.getAllKeys()), req(st.getAll())]);
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    orders: await allOrders(),
    kv: Object.fromEntries(keys.map((k, i) => [k, vals[i]])),
  };
}

export async function importAll(data) {
  if (!data || !Array.isArray(data.orders)) throw new Error('This is not a valid backup file');
  const res = await saveOrders(data.orders);
  for (const [k, v] of Object.entries(data.kv || {})) await kvSet(k, mergeKv(await kvGet(k), v));
  return res;
}

/** Backup restore: expenses id se jodte hain, costs/mappings ko milate hain, baaki overwrite. */
export function mergeKv(old, neu) {
  if (Array.isArray(old) && Array.isArray(neu)) {
    const m = new Map(old.map((x) => [x.id, x]));
    neu.forEach((x) => m.set(x.id, x));
    return [...m.values()];
  }
  if (
    old &&
    neu &&
    typeof old === 'object' &&
    typeof neu === 'object' &&
    !Array.isArray(old) &&
    !Array.isArray(neu)
  )
    return { ...old, ...neu };
  return neu;
}

/** Ek order ko seedha replace karta hai (merge nahi). Scan aur undo ke liye. */
export async function replaceOrder(o) {
  const tx = (await open()).transaction('orders', 'readwrite');
  tx.objectStore('orders').put(o);
  await done(tx);
}
    