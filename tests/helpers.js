import { PDFDocument, rgb } from 'pdf-lib';

/** A4 pages jinme Flipkart wali jagah par kuch draw hai. */
export async function makePdf(pages) {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pages; i++) {
    doc.addPage([595, 842]).drawRectangle({ x: 200, y: 500, width: 50, height: 50, color: rgb(0, 0, 0) });
  }
  return doc.save();
}
