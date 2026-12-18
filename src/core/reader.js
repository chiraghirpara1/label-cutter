import * as pdfjs from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { FLIPKART_BOX as B } from './flipkart.js';
import { parseLabelInfo } from './sku.js';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

const inBox = (x, y) => x >= B.x - 5 && x <= B.x + B.w + 5 && y >= B.y - 5 && y <= B.y + B.h + 5;

function toText(items) {
  const lines = [];
  for (const it of [...items].sort((a, b) => b.transform[5] - a.transform[5])) {
    const y = it.transform[5];
    let line = lines.find((l) => Math.abs(l.y - y) < 3);
    if (!line) lines.push((line = { y, parts: [] }));
    line.parts.push(it);
  }
  return lines
    .map((l) => l.parts.sort((a, b) => a.transform[4] - b.transform[4]).map((p) => p.str).join(' '))
    .join('\n');
}

/** Har page ke liye label ka poora data deta hai: { hasLabel, orderId, awb, sku, qty, payment, ..., raw } */
export async function readPages(bytes) {
  const doc = await pdfjs.getDocument({ data: new Uint8Array(bytes).slice() }).promise;
  const res = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const { items } = await page.getTextContent();
    const mine = items.filter((i) => i.str.trim() && inBox(i.transform[4], i.transform[5]));
    const text = toText(mine);
    res.push({ ...parseLabelInfo(text), hasLabel: mine.length > 0, raw: text });
    page.cleanup();
  }
  await doc.destroy();
  return res;
}