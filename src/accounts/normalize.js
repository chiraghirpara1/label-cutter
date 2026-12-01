const norm = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

// Order matters: settlement is checked before the generic "amount".
export const FIELDS = ['orderId', 'date', 'sku', 'qty', 'status', 'settlement', 'amount'];
export const FIELD_LABELS = {
  orderId: 'Order ID *',
  date: 'Order date',
  sku: 'SKU',
  qty: 'Quantity',
  status: 'Status',
  settlement: 'Settlement / payout',
  amount: 'Selling price',
};
const HINTS = {
  orderId: ['order item id', 'sub order no', 'sub order number', 'suborder no', 'order id', 'order no', 'order number'],
  date: ['order date', 'ordered on', 'order placed on', 'order created date', 'created date', 'date'],
  sku: ['seller sku', 'sku id', 'sku', 'product sku'],
  qty: ['quantity', 'qty', 'units'],
  status: ['order status', 'item status', 'shipment status', 'return type', 'return status', 'status'],
  settlement: ['settlement amount', 'bank settlement', 'net settlement', 'settlement', 'payout', 'net amount'],
  amount: ['selling price', 'sale amount', 'order value', 'invoice amount', 'item price', 'listing price', 'price', 'amount'],
};

/** Header names me se best guess mapping banata hai: { orderId: 'Order ID', ... } */
export function guessMapping(headers) {
  const normed = headers.map(norm);
  const used = new Set();
  const out = {};
  for (const field of FIELDS) {
    let idx = -1;
    for (const h of HINTS[field]) {
      idx = normed.findIndex((n, i) => n === h && !used.has(i));
      if (idx >= 0) break;
    }
    if (idx < 0) {
      for (const h of HINTS[field]) {
        idx = normed.findIndex((n, i) => n.includes(h) && !used.has(i));
        if (idx >= 0) break;
      }
    }
    if (idx >= 0) used.add(idx);
    out[field] = idx >= 0 ? headers[idx] : '';
  }
  return out;
}

export const STATUS_RANK = { pending: 0, delivered: 1, cancelled: 2, returned: 3, rto: 3 };
export const STATUS_LABELS = {
  delivered: 'Delivered', returned: 'Returned', rto: 'RTO', cancelled: 'Cancelled', pending: 'Pending',
};

export function normalizeStatus(v) {
  const s = String(v ?? '').toLowerCase().trim();
  if (!s) return '';
  if (/\brto\b|return to origin|undeliver|rts\b|delivery failed/.test(s)) return 'rto';
  if (/return|rvp|refund|exchange/.test(s)) return 'returned';
  if (/cancel/.test(s)) return 'cancelled';
  if (/deliver/.test(s)) return 'delivered';
  return 'pending';
}

const pad = (n) => String(n).padStart(2, '0');
const iso = (y, m, d) => (m >= 1 && m <= 12 && d >= 1 && d <= 31 ? `${y}-${pad(m)}-${pad(d)}` : '');
const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };

/** Date / Excel serial / text ko 'YYYY-MM-DD' banata hai. Text me day pehle maana jata hai (India). */
export function parseDate(v) {
  if (v == null || v === '') return '';
  if (v instanceof Date) return isNaN(v) ? '' : iso(v.getFullYear(), v.getMonth() + 1, v.getDate());
  if (typeof v === 'number') {
    if (v < 20000 || v > 80000) return '';
    const d = new Date(Math.round((v - 25569) * 86400000));
    return iso(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
  }
  const s = String(v).trim();
  let m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (m) return iso(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
  if (m) return iso(+m[3], +m[2], +m[1]);
  m = s.match(/^(\d{1,2})[-/ ]([A-Za-z]{3})[a-z]*[-/ ,]*(\d{4})/);
  if (m && MONTHS[m[2].toLowerCase()]) return iso(+m[3], MONTHS[m[2].toLowerCase()], +m[1]);
  return '';
}

export function toNumber(v) {
  if (v == null || String(v).trim() === '') return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const n = Number(String(v).replace(/[₹,\s]/g, '').replace(/^\((.*)\)$/, '-$1'));
  return Number.isFinite(n) ? n : null;
}

/** Table rows (objects) ko order records me badalta hai. forceStatus: poori report ka status set karne ke liye. */
export function rowsToOrders(rows, mapping, platform, forceStatus = '') {
  const get = (r, f) => (mapping[f] ? r[mapping[f]] : undefined);
  const out = [];
  for (const r of rows) {
    const orderId = String(get(r, 'orderId') ?? '').trim();
    if (!orderId) continue;
    const o = { key: `${platform}|${orderId}`, platform, orderId };
    const date = parseDate(get(r, 'date'));
    if (date) o.date = date;
    const sku = String(get(r, 'sku') ?? '').trim();
    if (sku) o.sku = sku;
    const qty = toNumber(get(r, 'qty'));
    if (qty != null) o.qty = qty;
    const status = forceStatus || normalizeStatus(get(r, 'status'));
    if (status) o.status = status;
    const amount = toNumber(get(r, 'amount'));
    if (amount != null) o.amount = amount;
    const settlement = toNumber(get(r, 'settlement'));
    if (settlement != null) o.settlement = settlement;
    out.push(o);
  }
  return out;
}

/** Purane record me naya data jodta hai. Status kabhi "peeche" nahi jata (returned ke baad delivered nahi). */
export function mergeOrder(old, neu) {
  if (!old) return { qty: 1, status: 'pending', ...neu };
  const m = { ...old, ...neu };
  if (old.status && neu.status && STATUS_RANK[old.status] > STATUS_RANK[neu.status]) m.status = old.status;
  return m;
}

/** Sheet ki rows (arrays) me se header row dhundh ke objects banata hai. */
export function matrixToTable(matrix) {
  const filled = (r) => r.filter((c) => String(c ?? '').trim() !== '').length;
  const hi = matrix.findIndex((r) => filled(r) >= 3);
  if (hi < 0) return { headers: [], rows: [] };
  const seen = {};
  const headers = matrix[hi].map((h, i) => {
    let n = String(h ?? '').trim() || `Column ${i + 1}`;
    if (seen[n]) { seen[n]++; n = `${n} (${seen[n]})`; } else seen[n] = 1;
    return n;
  });
  const rows = matrix
    .slice(hi + 1)
    .filter((r) => filled(r) > 0)
    .map((r) => Object.fromEntries(headers.map((h, i) => [h, r[i]])));
  return { headers, rows };
}
