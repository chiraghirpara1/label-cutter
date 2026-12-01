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

/** Label text se Order ID, AWB aur print date nikalta hai. */
export function parseLabelInfo(text) {
  const t = String(text);
  const orderId = t.match(/\bOD\d{12,25}\b/)?.[0] || '';
  const awb = t.match(/\bFM[A-Z]{1,2}\d{8,}\b/)?.[0] || '';
  const m = t.match(/Printed at\s*\d{3,4}\s*hrs,?\s*(\d{1,2})\/(\d{1,2})\/(\d{2,4})/i);
  let date = '';
  if (m) {
    const y = m[3].length === 2 ? `20${m[3]}` : m[3];
    date = `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  }
  return { orderId, awb, date };
} 