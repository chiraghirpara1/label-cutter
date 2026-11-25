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
