/** Label ke text me se SKU nikalta hai ("SKU ID | Description" table ki pehli row). */
export function parseSku(text) {
  const flat = String(text).replace(/\s+/g, ' ');
  const m = flat.match(/SKU ID\s*\|\s*Description\s*QTY\s*(.*)$/i);
  if (!m) return '';
  const row = m[1].match(/^\d+\s+(.+?)\s*\|/);
  return row ? row[1].trim() : '';
}

/** SKU ke hisab se sort (A-Z, numbers sahi order me). Bina SKU wale last me. Stable. */
export function sortLabels(items) {
  return items
    .map((it, i) => ({ it, i }))
    .sort((a, b) => {
      const x = a.it.sku.toLowerCase();
      const y = b.it.sku.toLowerCase();
      if (!x !== !y) return x ? -1 : 1;
      const c = x.localeCompare(y, undefined, { numeric: true });
      return c || a.i - b.i;
    })
    .map((o) => o.it);
}

/** [{ sku, count }] list, jis order me labels aaye. */
export function countBySku(items) {
  const map = new Map();
  for (const { sku } of items) map.set(sku || '(SKU not found)', (map.get(sku || '(SKU not found)') || 0) + 1);
  return [...map].map(([sku, count]) => ({ sku, count }));
}

/* ---------- poora label data ---------- */
const COURIERS = /(E-?Kart Logistics|Delhivery|Xpress ?Bees|Shadowfax|Ecom Express|Valmo|Blue ?Dart|DTDC)/i;
const STOP = /^(FM[A-Z]{1,2}\d|Use Transparent|Not for resale|Printed at)/i;

// HBD / CPD me sirf din-mahina hota hai; saal print date se nikalte hain.
function dayMonth(day, month, ref) {
  if (!ref || month < 1 || month > 12 || day < 1 || day > 31) return '';
  const d = new Date(Date.UTC(+ref.slice(0, 4), month - 1, day));
  if (d.getTime() < Date.parse(`${ref}T00:00:00Z`) - 60 * 86400000) d.setUTCFullYear(d.getUTCFullYear() + 1);
  return d.toISOString().slice(0, 10);
}

/** Label ki table se saare items: [{ sku, name, qty }]. */
export function parseLabelItems(text) {
  const lines = String(text).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const h = lines.findIndex((l) => /SKU ID\s*\|\s*Description/i.test(l));
  if (h < 0) return [];
  const items = [];
  for (const line of lines.slice(h + 1)) {
    if (STOP.test(line)) break;
    const row = line.match(/^(\d{1,2})\s+(.+?)\s*\|\s*(.*)$/);
    if (row) {
      let name = row[3];
      let qty = 1;
      const q = name.match(/^(.*?)\s+(\d{1,3})$/);
      if (q) { name = q[1]; qty = +q[2]; }
      items.push({ sku: row[2].trim(), name: name.trim(), qty });
    } else if (items.length) {
      items.at(-1).name = `${items.at(-1).name} ${line}`.trim();
    }
  }
  return items;
}

/**
 * Label text se sab kuch: Order ID, AWB, SKU, naam, qty, COD/Prepaid, courier, pincode, state, district, HBD, CPD, seller, print date.
 * Customer ka naam, address aur phone jaan-boojh kar nahi liye jate.
 */
export function parseLabelInfo(text) {
  const t = String(text);
  const out = { orderId: '', awb: '', date: '', payment: '', courier: '', pincode: '', state: '', district: '', hbd: '', cpd: '', seller: '', title: '', sku: '', qty: 0, items: [] };
  out.orderId = t.match(/\bOD\d{12,25}\b/)?.[0] || '';
  out.awb = t.match(/\bFM[A-Z]{1,2}\d{8,}\b/)?.[0] || '';

  const pd = t.match(/Printed at\s*\d{3,4}\s*hrs,?\s*(\d{1,2})\/(\d{1,2})\/(\d{2,4})/i);
  if (pd) out.date = `${pd[3].length === 2 ? `20${pd[3]}` : pd[3]}-${pd[2].padStart(2, '0')}-${pd[1].padStart(2, '0')}`;

  const pay = t.match(/\b(COD|PREPAID|PRE-PAID)\b/i);
  if (pay) out.payment = /cod/i.test(pay[1]) ? 'COD' : 'Prepaid';
  out.courier = t.match(COURIERS)?.[0] || '';

  const pin = t.match(/(\d{6})\s*,\s*IN-([A-Z]{2})/);
  if (pin) { out.pincode = pin[1]; out.state = pin[2]; }
  out.district = t.match(/([A-Za-z][A-Za-z .]+?)\s+District\s*-\s*\d{6}/)?.[1].trim() || '';

  const hbd = t.match(/HBD:\s*(\d{1,2})\s*-\s*(\d{1,2})/i);
  if (hbd) out.hbd = dayMonth(+hbd[1], +hbd[2], out.date);
  const cpd = t.match(/CPD:\s*(\d{1,2})\s*-\s*(\d{1,2})/i);
  if (cpd) out.cpd = dayMonth(+cpd[1], +cpd[2], out.date);

  out.seller = t.match(/Sold By:\s*([^,\n]+?)\s*,/i)?.[1] || '';

  out.items = parseLabelItems(t);
  if (!out.items.length) {
    const sku = parseSku(t);
    if (sku) out.items = [{ sku, name: '', qty: 1 }];
  }
  out.sku = out.items[0]?.sku || '';
  out.title = out.items[0]?.name || '';
  out.qty = out.items.reduce((s, i) => s + i.qty, 0);
  return out;
}