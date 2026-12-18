// Scan se order / return ki entry ka poora logic (DOM nahi, isliye test ho sakta hai).
const norm = (s) => String(s ?? '').trim().toUpperCase().replace(/\s+/g, '');
const OD = /\bOD\d{12,25}\b/;
const FK = /\bFM[A-Z]{1,2}\d{8,}\b/;

export const dayOf = (iso) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const hhmm = (iso) => new Date(iso).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });

/** Scan hue text me se Flipkart Order ID (OD...) aur AWB (FMPC...) nikalta hai. */
export function extractIds(text) {
  const t = String(text ?? '').toUpperCase();
  return { orderId: t.match(OD)?.[0], awb: t.match(FK)?.[0], raw: norm(text) };
}

export function guessPlatform(text) {
  const ids = extractIds(text);
  return ids.awb || ids.orderId ? 'flipkart' : null;
}

const idsOf = (o) => [o.orderId, o.awb, o.returnAwb, o.scanCode].filter(Boolean).map(norm);

export function findOrder(orders, text) {
  const ids = extractIds(text);
  const keys = [ids.orderId, ids.awb, ids.raw].filter(Boolean);
  return orders.find((o) => idsOf(o).some((k) => keys.includes(k))) || null;
}

/** Scan ka code order ke kisi bhi known code se nahi milta ho to wahi naya code (alias) lautata hai. */
function aliasFor(o, scanned) {
  if (!scanned) return '';
  const ids = extractIds(scanned);
  const known = idsOf(o);
  return [ids.orderId, ids.awb, ids.raw].filter(Boolean).some((k) => known.includes(k)) ? '' : ids.awb || ids.raw;
}

/** Scan ka code alag ho to last digits se milte-julte orders. */
export function suggest(orders, text) {
  const t = norm(text);
  if (t.length < 4) return [];
  return orders.filter((o) => idsOf(o).some((k) => k.endsWith(t) || (t.length >= 6 && k.includes(t))))
    .sort((a, b) => (b.date || '').localeCompare(a.date || '')).slice(0, 5);
}

export const feeFor = (charges, platform, type) => Number(charges?.[platform]?.[type]) || 0;

export function newScannedOrder(ids, platform, today) {
  const id = ids.orderId || ids.awb || ids.raw;
  const o = { key: `${platform}|${id}`, platform, orderId: id, qty: 1, status: 'pending', date: today, source: 'scan' };
  const awb = ids.awb || (!ids.orderId ? ids.raw : '');
  if (awb) o.awb = awb;
  return o;
}

const LABEL_FIELDS = ['awb', 'date', 'sku', 'title', 'payment', 'courier', 'pincode', 'state', 'district', 'hbd', 'cpd', 'seller'];

/** Label ka poora data (reader se) ko order record banata hai. Status nahi lagata: naya order pending ban jata hai. */
export function labelToOrder(e) {
  const id = e.orderId || e.awb;
  if (!id) return null;
  const o = { key: `flipkart|${id}`, platform: 'flipkart', orderId: id };
  for (const k of LABEL_FIELDS) if (e[k]) o[k] = e[k];
  if (e.qty) o.qty = e.qty;
  if (e.items?.length > 1) o.items = e.items;
  return o;
}

/** Is platform ke is SKU ka price (prices = { SKU: { flipkart: 450, meesho: 430 } }). Na ho to null. */
export function priceFor(prices, platform, sku) {
  const v = prices?.[sku]?.[platform];
  return typeof v === 'number' && v >= 0 ? v : null;
}

/** Parcel scan = Delivered. Price pehle se na ho to SKU ke hisab se apne aap lagta hai. */
export function applyDispatch(o, now, prices = {}, scanned = '') {
  if (o.status === 'returned' || o.status === 'rto') return { outcome: 'duplicate', msg: 'This order is already marked as returned.' };
  if (o.dispatchedAt) return { outcome: 'duplicate', msg: `Already scanned today at ${hhmm(o.dispatchedAt)}.` };
  const next = { ...o, dispatchedAt: now, status: 'delivered' };
  const price = o.amount == null ? priceFor(prices, o.platform, o.sku) : null;
  if (price != null) next.amount = price;
  const alias = aliasFor(o, scanned);
  if (alias) next.scanCode = alias;
  return { outcome: 'dispatched', order: next, price: next.amount ?? null };
}

/** Delivered orders jinme price nahi hai unme ab ka price bharta hai. Sirf badle hue orders lautata hai. */
export function fillPrices(orders, prices) {
  const out = [];
  for (const o of orders) {
    if (o.status !== 'delivered' || o.amount != null) continue;
    const price = priceFor(prices, o.platform, o.sku);
    if (price != null) out.push({ ...o, amount: price });
  }
  return out;
}

/** Paste ki hui list padhta hai. Har line: SKU, Flipkart price, Meesho price, cost. Ek hi price ho to dono platform par lagta hai. */
export function parsePriceList(text) {
  const prices = {};
  const costs = {};
  const skipped = [];
  for (const raw of String(text ?? '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const parts = line.split(/\t|\||,/).map((s) => s.trim());
    const sku = parts[0];
    const nums = parts.slice(1).map((s) => (s === '' ? null : Number(s.replace(/[₹\s]/g, ''))));
    if (!sku || !nums.length || nums.some((n) => n !== null && !Number.isFinite(n))) { skipped.push(line); continue; }
    const [a, b, c] = nums;
    const entry = {};
    if (nums.length === 1) { if (a != null) { entry.flipkart = a; entry.meesho = a; } }
    else { if (a != null) entry.flipkart = a; if (b != null) entry.meesho = b; }
    if (!Object.keys(entry).length && c == null) { skipped.push(line); continue; }
    if (Object.keys(entry).length) prices[sku] = { ...prices[sku], ...entry };
    if (c != null) costs[sku] = c;
  }
  return { prices, costs, skipped };
}

/** type: returned | rto. condition: good | damaged | missing. Charge = platform fee + (kharab/missing ho to maal ka cost). */
export function applyReturn(o, { type = 'returned', condition = 'good', charges = {}, costs = {}, now, scanned = '' }) {
  if (o.returnedAt || o.status === 'returned' || o.status === 'rto') {
    return { outcome: 'duplicate', msg: 'This order is already marked as returned. No charge added again.' };
  }
  const fee = feeFor(charges, o.platform, type);
  const loss = condition === 'good' ? 0 : (costs[o.sku] || 0) * (o.qty || 1);
  const next = { ...o, status: type, returnType: type, returnCondition: condition, returnedAt: now, returnCharge: fee, returnLoss: loss };
  const alias = aliasFor(o, scanned);
  if (alias) next.returnAwb = alias;
  return { outcome: 'returned', order: next, fee, loss };
}

function returnResult(found, ctx, text, isNew = false) {
  const r = applyReturn(found, { type: ctx.type, condition: ctx.cond, charges: ctx.charges, costs: ctx.costs, now: ctx.now, scanned: text });
  if (r.outcome === 'duplicate') return { kind: 'warn', msg: r.msg, order: found };
  return { kind: 'ok', msg: isNew ? 'Return recorded · new order created' : 'Return recorded', order: r.order, prev: isNew ? null : found, isNew, fee: r.fee, loss: r.loss };
}

function dispatchResult(base, ctx, text, isNew, prev) {
  const r = applyDispatch(base, ctx.now, ctx.prices, text);
  if (r.outcome === 'duplicate') return { kind: 'warn', msg: r.msg, order: base, text };
  return { kind: 'ok', msg: isNew ? 'Delivered · new order created' : 'Delivered', order: r.order, prev: isNew ? null : prev, isNew, price: r.price, text };
}

/** Candidate order par return lagao (jab return parcel ka code alag ho). */
export const returnFor = (order, ctx, text) => returnResult(order, ctx, text);
/** Candidate order ko Delivered karo (jab scan ka code label ke AWB se alag ho). */
export const dispatchFor = (order, ctx, text) => dispatchResult(order, ctx, text, false, order);

export function createUnknownReturn(ctx, text, platform) {
  return returnResult(newScannedOrder(extractIds(text), platform, ctx.today), ctx, text, true);
}
export function createUnknownDispatch(ctx, text, platform) {
  return dispatchResult(newScannedOrder(extractIds(text), platform, ctx.today), ctx, text, true, null);
}

/**
 * ctx = { orders, mode: 'dispatch'|'return', type, cond, platform: 'auto'|'meesho'|'flipkart', charges, costs, prices, strict, now, today }
 * strict = true: jo parcel uploaded orders me nahi hai uski entry apne aap nahi banti (pehle puchhta hai).
 * Result kind: ok | warn | err | notfound | ignore
 */
export function processScan(ctx, raw) {
  const text = String(raw ?? '').trim();
  if (!text) return { kind: 'ignore' };
  const ids = extractIds(text);
  const found = findOrder(ctx.orders, text);
  const plat = ctx.platform !== 'auto' ? ctx.platform : guessPlatform(text);

  if (!found && (ctx.mode === 'return' || ctx.strict)) {
    const msg = ctx.mode === 'return' ? 'This parcel is not in your orders yet.' : 'This parcel is not in your uploaded orders. Upload its label PDF in Label Cutter first.';
    return { kind: 'notfound', msg, text, candidates: suggest(ctx.orders, text), plat };
  }

  if (ctx.mode === 'dispatch') {
    let base = found;
    if (!base) {
      if (!plat) return { kind: 'err', msg: 'Platform not detected. Choose Meesho or Flipkart above and scan again.', text };
      base = newScannedOrder(ids, plat, ctx.today);
    }
    return dispatchResult(base, ctx, text, !found, found);
  }

  return { ...returnResult(found, ctx, text), text };
}