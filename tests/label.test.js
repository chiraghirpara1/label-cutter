import { describe, it, expect } from 'vitest';
import { parseLabelInfo, parseLabelItems } from '../src/core/sku.js';
import { labelToOrder } from '../src/accounts/scan.js';

// Nakli customer data. Asli label jaisi hi line-by-line banawat.
const LABEL = `STD E-Kart Logistics E
OD338914625844806100 COD
Ordered through
AWB No.
(N)
FMPC6645315989
LUH/BRN
Shipping/Customer address:
Name: Test Customer,
Sample Street, House no 8 Sample Town
Sample Village, Sample Post,
Barnala District - 148107 , IN-PB
HBD: 19 - 10
CPD: 24 - 10
Sold By: CA ENTERPRISE, Shop no 4 , Tulsi row house Scoiety , opp.yogi
darshan society , Yogichowk to bapa sitaram chowk road , Yogichowk - 395010,
SURAT - 395011
GSTIN: 24XXXXXXXXXXXXX
SKU ID | Description QTY
1 Lycra Palazzo Beige 4XL | RICHHMEN Straight Fit Women 1
Beige Trousers 4XL
FMPC6645315989 Use Transparent Packaging
zon
Not for resale. Printed at 0928 hrs, 19/10/26`;

describe('label ka poora data', () => {
  const r = parseLabelInfo(LABEL);
  it('order, awb, date, payment, courier', () => {
    expect(r).toMatchObject({
      orderId: 'OD338914625844806100',
      awb: 'FMPC6645315989',
      date: '2026-10-19',
      payment: 'COD',
      courier: 'E-Kart Logistics',
    });
  });
  it('pincode, state, district, dates, seller', () => {
    expect(r).toMatchObject({
      pincode: '148107',
      state: 'PB',
      district: 'Barnala',
      hbd: '2026-10-19',
      cpd: '2026-10-24',
      seller: 'CA ENTERPRISE',
    });
  });
  it('item: sku, poora naam, qty', () => {
    expect(r.items).toHaveLength(1);
    expect(r).toMatchObject({
      sku: 'Lycra Palazzo Beige 4XL',
      title: 'RICHHMEN Straight Fit Women Beige Trousers 4XL',
      qty: 1,
    });
  });
  it('customer ka naam / address result me nahi aata', () => {
    const s = JSON.stringify(r);
    expect(s.includes('Test Customer')).toBe(false);
    expect(s.includes('Sample Street')).toBe(false);
  });
  it('prepaid label', () => {
    expect(parseLabelInfo(LABEL.replace('COD', 'PREPAID')).payment).toBe('Prepaid');
  });
  it('2 items wala label: qty jud jati hai, pehla SKU primary', () => {
    const t = LABEL.replace(
      'Beige Trousers 4XL\n',
      'Beige Trousers 4XL\n2 Khadi Cotton White M | Khadi Pant White 2\n',
    );
    const m = parseLabelInfo(t);
    expect(m.items).toHaveLength(2);
    expect(m.qty).toBe(3);
    expect(m.sku).toBe('Lycra Palazzo Beige 4XL');
    expect(parseLabelItems(t)[1]).toEqual({
      sku: 'Khadi Cotton White M',
      name: 'Khadi Pant White',
      qty: 2,
    });
  });
  it('saal badalne par CPD agle saal ki date', () => {
    const t = LABEL.replace('19/10/26', '28/12/26')
      .replace('CPD: 24 - 10', 'CPD: 02 - 01')
      .replace('HBD: 19 - 10', 'HBD: 29 - 12');
    expect(parseLabelInfo(t)).toMatchObject({
      date: '2026-12-28',
      hbd: '2026-12-29',
      cpd: '2027-01-02',
    });
  });
  it('table na ho to sku khali, crash nahi', () => {
    const m = parseLabelInfo('OD338914625844806100 COD\nFMPC6645315989');
    expect(m).toMatchObject({ orderId: 'OD338914625844806100', sku: '', qty: 0 });
    expect(m.items).toHaveLength(0);
  });
  it('order record: sab fields, status nahi', () => {
    const o = labelToOrder(r);
    expect(o).toMatchObject({
      key: 'flipkart|OD338914625844806100',
      awb: 'FMPC6645315989',
      sku: 'Lycra Palazzo Beige 4XL',
      qty: 1,
      payment: 'COD',
      pincode: '148107',
      cpd: '2026-10-24',
    });
    expect(o.status).toBe(undefined);
    expect(o.items).toBe(undefined);
    expect(labelToOrder({})).toBeNull();
  });
});
