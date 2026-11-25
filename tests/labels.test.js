import { describe, it, expect } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { buildLabels } from '../src/core/labels.js';
import { makePdf } from './helpers.js';

const fake = (infos) => async () => infos;

describe('buildLabels', () => {
  it('page size 238x365 hota hai', async () => {
    const r = await buildLabels([await makePdf(1)], { readPages: fake([{ hasLabel: true, sku: 'A' }]) });
    const { width, height } = (await PDFDocument.load(r.bytes)).getPage(0).getSize();
    expect([width, height]).toEqual([238, 365]);
  });

  it('label ke bina pages hata deta hai', async () => {
    const infos = [{ hasLabel: true, sku: 'A' }, { hasLabel: false, sku: '' }, { hasLabel: true, sku: 'B' }];
    const r = await buildLabels([await makePdf(3)], { readPages: fake(infos) });
    expect(r.total).toBe(2);
    expect(r.skipped).toBe(1);
  });

  it('SKU sort chalu ho to counts sorted order me aate hain', async () => {
    const infos = [{ hasLabel: true, sku: 'B' }, { hasLabel: true, sku: 'A' }, { hasLabel: true, sku: 'B' }];
    const r = await buildLabels([await makePdf(3)], { sortBySku: true, readPages: fake(infos) });
    expect(r.counts).toEqual([{ sku: 'A', count: 1 }, { sku: 'B', count: 2 }]);
    expect((await PDFDocument.load(r.bytes)).getPageCount()).toBe(3);
  });

  it('kai files ek me jud jati hain', async () => {
    const info = [{ hasLabel: true, sku: 'A' }];
    const r = await buildLabels([await makePdf(1), await makePdf(1)], { readPages: fake(info) });
    expect(r.total).toBe(2);
  });
});
