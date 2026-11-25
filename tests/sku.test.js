import { describe, it, expect } from 'vitest';
import { parseSku, sortLabels, countBySku } from '../src/core/sku.js';

describe('parseSku', () => {
  it('table ki pehli row se SKU nikalta hai', () => {
    const t = 'SKU ID | Description QTY\n1 Lycra Palazzo Beige 4XL | RICHHMEN Straight Fit Women 1\nBeige Trousers 4XL';
    expect(parseSku(t)).toBe('Lycra Palazzo Beige 4XL');
  });
  it('SKU na mile to khali string', () => {
    expect(parseSku('kuch aur text')).toBe('');
  });
});

describe('sortLabels', () => {
  it('SKU A-Z, bina SKU last, same SKU me original order', () => {
    const items = [
      { id: 1, sku: 'Pant B' }, { id: 2, sku: '' }, { id: 3, sku: 'Pant A' }, { id: 4, sku: 'Pant B' },
    ];
    expect(sortLabels(items).map((i) => i.id)).toEqual([3, 1, 4, 2]);
  });
  it('numbers sahi order me (2 pehle, 10 baad me)', () => {
    const out = sortLabels([{ sku: 'S10' }, { sku: 'S2' }]);
    expect(out.map((i) => i.sku)).toEqual(['S2', 'S10']);
  });
});

describe('countBySku', () => {
  it('count deta hai', () => {
    expect(countBySku([{ sku: 'A' }, { sku: 'A' }, { sku: '' }])).toEqual([
      { sku: 'A', count: 2 }, { sku: '(SKU not found)', count: 1 },
    ]);
  });
});
