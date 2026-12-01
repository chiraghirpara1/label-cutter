import { PDFDocument } from 'pdf-lib';
import { FLIPKART_BOX as B } from './flipkart.js';
import { sortLabels, countBySku } from './sku.js';

/**
 * buffers: PDF files ke bytes. Output: sirf labels (invoice nahi), 238x365 pt, ek page par ek label.
 * readPages: har page ka { hasLabel, sku } batata hai (inject hota hai, taaki test ho sake).
 */
export async function buildLabels(buffers, { sortBySku = false, readPages, onProgress = () => {} }) {
  const docs = [];
  const items = [];
  let skipped = 0;

  for (const [fi, buf] of buffers.entries()) {
    onProgress(fi + 1, buffers.length);
    const doc = await PDFDocument.load(buf);
    const info = await readPages(buf);
    const anyLabel = info.some((p) => p.hasLabel);
    doc.getPages().forEach((_, pi) => {
      const p = info[pi] || { hasLabel: true, sku: '' };
      if (anyLabel && !p.hasLabel) return void skipped++; // label ke bina page (jaise alag invoice page)
      items.push({ fi, pi, sku: p.sku, orderId: p.orderId, awb: p.awb, date: p.date });
    });
    docs.push(doc);
  }

  const ordered = sortBySku ? sortLabels(items) : items;
  const out = await PDFDocument.create();
  for (const it of ordered) {
    const emb = await out.embedPage(docs[it.fi].getPage(it.pi), {
      left: B.x, bottom: B.y, right: B.x + B.w, top: B.y + B.h,
    });
    out.addPage([B.w, B.h]).drawPage(emb);
  }
  return { bytes: await out.save(), total: ordered.length, skipped, counts: countBySku(ordered), entries: ordered };
}
