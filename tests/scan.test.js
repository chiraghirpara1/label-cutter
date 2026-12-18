import { describe, it, expect } from 'vitest';
import { extractIds, findOrder, processScan, returnFor, createUnknownReturn, labelToOrder, applyReturn, suggest } from '../src/accounts/scan.js';
import { parseLabelInfo } from '../src/core/sku.js';
import { summarize } from '../src/accounts/stats.js';

const NOW = '2026-11-27T10:15:00.000Z';
const base = (over = {}) => ({
  orders: [], mode: 'dispatch', type: 'returned', cond: 'good', platform: 'auto',
  charges: { flipkart: { returned: 60, rto: 40 }, meesho: { returned: 0, rto: 0 } }, costs: { 'Lycra Palazzo Beige 4XL': 200 },
  now: NOW, today: '2026-11-27', ...over,
});
const order = { key: 'flipkart|OD338914625844806100', platform: 'flipkart', orderId: 'OD338914625844806100', awb: 'FMPC6645315989', sku: 'Lycra Palazzo Beige 4XL', qty: 1, status: 'pending', date: '2026-10-19' };

describe('label text parsing', () => {
  it('order id, awb aur print date nikalta hai', () => {
    const t = 'E-Kart Logistics OD338914625844806100 COD ... WB No. FMPC6645315989 ... Not for resale. Printed at 0928 hrs, 19/10/26';
    expect(parseLabelInfo(t)).toMatchObject({ orderId: 'OD338914625844806100', awb: 'FMPC6645315989', date: '2026-10-19' });
  });
  it('label entry se order record', () => {
    expect(labelToOrder({ orderId: 'OD1234567890123', awb: 'FMPC1234567890', date: '2026-10-19', sku: 'X' }))
      .toEqual({ key: 'flipkart|OD1234567890123', platform: 'flipkart', orderId: 'OD1234567890123', awb: 'FMPC1234567890', date: '2026-10-19', sku: 'X' });
    expect(labelToOrder({})).toBeNull();
  });
});

describe('dispatch scan', () => {
  it('known order: dispatchedAt lagta hai', () => {
    const r = processScan(base({ orders: [order] }), ' fmpc6645315989 ');
    expect(r.kind).toBe('ok');
    expect(r.order.dispatchedAt).toBe(NOW);
    expect(r.isNew).toBe(false);
  });
  it('dobara scan = warning', () => {
    const r = processScan(base({ orders: [{ ...order, dispatchedAt: NOW }] }), 'FMPC6645315989');
    expect(r.kind).toBe('warn');
  });
  it('naya Flipkart AWB: order bana deta hai', () => {
    const r = processScan(base(), 'FMPC1111111111');
    expect(r.kind).toBe('ok');
    expect(r.order).toMatchObject({ platform: 'flipkart', awb: 'FMPC1111111111', status: 'delivered', date: '2026-11-27', source: 'scan' });
    expect(r.isNew).toBe(true);
  });
  it('platform pata na chale to error, chunne par ban jata hai', () => {
    expect(processScan(base(), 'VL0012345678').kind).toBe('err');
    const r = processScan(base({ platform: 'meesho' }), 'VL0012345678');
    expect(r.order).toMatchObject({ platform: 'meesho', orderId: 'VL0012345678', awb: 'VL0012345678' });
  });
  it('lambe data-matrix text me se OD id pakadta hai', () => {
    expect(findOrder([order], 'xx|OD338914625844806100|yy')).toBe(order);
    expect(extractIds('abc FMPC6645315989 def').awb).toBe('FMPC6645315989');
  });
  it('already returned order dispatch nahi hota', () => {
    expect(processScan(base({ orders: [{ ...order, status: 'returned' }] }), 'FMPC6645315989').kind).toBe('warn');
  });
});

describe('return scan + charge', () => {
  const ctx = (o = {}) => base({ mode: 'return', orders: [order], ...o });
  it('customer return: fee lagti hai', () => {
    const r = processScan(ctx(), 'FMPC6645315989');
    expect(r).toMatchObject({ kind: 'ok', fee: 60, loss: 0 });
    expect(r.order).toMatchObject({ status: 'returned', returnCharge: 60, returnLoss: 0, returnCondition: 'good' });
  });
  it('RTO: RTO wali fee', () => {
    const r = processScan(ctx({ type: 'rto' }), 'FMPC6645315989');
    expect(r.order.status).toBe('rto');
    expect(r.fee).toBe(40);
  });
  it('damaged: fee + product cost', () => {
    const r = processScan(ctx({ cond: 'damaged' }), 'FMPC6645315989');
    expect(r.fee + r.loss).toBe(260);
  });
  it('dobara return scan par charge dobara nahi lagta', () => {
    const done = processScan(ctx(), 'FMPC6645315989').order;
    expect(processScan(ctx({ orders: [done] }), 'FMPC6645315989').kind).toBe('warn');
  });
  it('unknown parcel: notfound + suggestions, phir link', () => {
    const r = processScan(ctx(), 'RET0000005989');
    expect(r.kind).toBe('notfound');
    const s = suggest([order], '5989');
    expect(s).toHaveLength(1);
    const linked = returnFor(s[0], ctx(), 'RET0000005989');
    expect(linked.order.returnAwb).toBe('RET0000005989');
    expect(processScan(ctx({ orders: [linked.order] }), 'RET0000005989').kind).toBe('warn');
  });
  it('unknown parcel se naya return entry', () => {
    const r = createUnknownReturn(ctx(), 'FMPC9999999999', 'flipkart');
    expect(r).toMatchObject({ kind: 'ok', isNew: true, fee: 60 });
    expect(r.order.status).toBe('returned');
  });
  it('applyReturn chhota check', () => {
    expect(applyReturn({ ...order, returnedAt: NOW }, { now: NOW }).outcome).toBe('duplicate');
  });
});

describe('profit me return charge', () => {
  it('settlement na ho to return charge profit se kat-ta hai', () => {
    const s = summarize([{ ...order, status: 'returned', returnCharge: 60, returnLoss: 200 }]);
    expect(s.returnCost).toBe(260);
    expect(s.profit).toBe(-260);
  });
  it('settlement aa gayi ho to double nahi ginta', () => {
    const s = summarize([{ ...order, status: 'returned', returnCharge: 60, returnLoss: 0, settlement: -70 }]);
    expect(s.returnCost).toBe(0);
    expect(s.profit).toBe(-70);
  });
});