import { describe, it, expect } from 'vitest';
import { guessMapping, normalizeStatus, parseDate, toNumber, rowsToOrders, mergeOrder, matrixToTable } from '../src/accounts/normalize.js';
import { summarize, filterOrders, rangeDates, counts } from '../src/accounts/stats.js';
import { makeSampleOrders } from '../src/accounts/sample.js';

describe('guessMapping', () => {
  it('common header names pehchanta hai', () => {
    const m = guessMapping(['Order Date', 'Sub Order No', 'SKU', 'Quantity', 'Order Status', 'Settlement Amount', 'Selling Price']);
    expect(m).toEqual({ orderId: 'Sub Order No', date: 'Order Date', sku: 'SKU', qty: 'Quantity', status: 'Order Status', settlement: 'Settlement Amount', amount: 'Selling Price' });
  });
  it('ek header do fields ko nahi milta', () => {
    const m = guessMapping(['Order ID', 'Amount']);
    expect(m.settlement).toBe('');
    expect(m.amount).toBe('Amount');
  });
});

describe('normalizeStatus', () => {
  it.each([
    ['Delivered', 'delivered'], ['RTO Delivered', 'rto'], ['Return to origin', 'rto'], ['Undelivered', 'rto'],
    ['Customer Return', 'returned'], ['RVP Completed', 'returned'], ['Cancelled', 'cancelled'], ['Shipped', 'pending'], ['', ''],
  ])('%s -> %s', (i, o) => expect(normalizeStatus(i)).toBe(o));
});

describe('parseDate / toNumber', () => {
  it('formats', () => {
    expect(parseDate('19/10/2026')).toBe('2026-10-19');
    expect(parseDate('19-10-2026 09:28')).toBe('2026-10-19');
    expect(parseDate('2026-10-19T09:28:00')).toBe('2026-10-19');
    expect(parseDate('19-Oct-2026')).toBe('2026-10-19');
    expect(parseDate(new Date(2026, 9, 19))).toBe('2026-10-19');
    expect(parseDate(46314)).toBe('2026-10-19');
    expect(parseDate('garbage')).toBe('');
  });
  it('numbers', () => {
    expect(toNumber('₹1,234.50')).toBe(1234.5);
    expect(toNumber('(50)')).toBe(-50);
    expect(toNumber('')).toBeNull();
    expect(toNumber('abc')).toBeNull();
  });
});

describe('rowsToOrders + mergeOrder', () => {
  const mapping = { orderId: 'id', date: 'd', sku: 's', qty: '', status: 'st', amount: 'a', settlement: '' };
  it('rows ko orders me badalta hai, bina id wali row chhodta hai', () => {
    const rows = [{ id: 'A1', d: '19/10/2026', s: 'X', st: 'Delivered', a: '400' }, { id: '', d: '' }];
    const o = rowsToOrders(rows, mapping, 'meesho');
    expect(o).toHaveLength(1);
    expect(o[0]).toMatchObject({ key: 'meesho|A1', date: '2026-10-19', sku: 'X', status: 'delivered', amount: 400 });
  });
  it('forceStatus poori report ka status set karta hai', () => {
    expect(rowsToOrders([{ id: 'A1' }], mapping, 'flipkart', 'returned')[0].status).toBe('returned');
  });
  it('status peeche nahi jata, khali fields purane ko nahi mitate', () => {
    const old = { key: 'k', status: 'returned', amount: 400, sku: 'X' };
    expect(mergeOrder(old, { key: 'k', status: 'delivered' }).status).toBe('returned');
    expect(mergeOrder(old, { key: 'k', settlement: 300 })).toMatchObject({ amount: 400, settlement: 300 });
  });
});

describe('matrixToTable', () => {
  it('title rows chhod ke header dhundhta hai', () => {
    const t = matrixToTable([['Report'], [], ['Order ID', 'SKU', 'Status'], ['A', 'X', 'Delivered'], [null, null, null]]);
    expect(t.headers).toEqual(['Order ID', 'SKU', 'Status']);
    expect(t.rows).toEqual([{ 'Order ID': 'A', SKU: 'X', Status: 'Delivered' }]);
  });
});

describe('stats', () => {
  const list = [
    { platform: 'meesho', date: '2026-10-01', sku: 'A', status: 'delivered', amount: 400, settlement: 330, qty: 1 },
    { platform: 'meesho', date: '2026-10-01', sku: 'A', status: 'returned', settlement: -30 },
    { platform: 'flipkart', date: '2026-10-02', sku: 'B', status: 'rto' },
    { platform: 'flipkart', date: '2026-10-02', sku: 'B', status: 'cancelled' },
  ];
  it('counts aur return %', () => {
    const c = counts(list);
    expect(c).toMatchObject({ total: 4, delivered: 1, returned: 1, rto: 1, cancelled: 1 });
    expect(c.returnPct).toBe(66.7);
  });
  it('profit = settlement - cost (sirf delivered par cost)', () => {
    const s = summarize(list, { A: 200 });
    expect(s.revenue).toBe(400);
    expect(s.profit).toBe(330 - 200 - 30);
    expect(s.byPlatform.meesho.total).toBe(2);
    expect(s.byDate.map((d) => d.total)).toEqual([2, 2]);
    expect(s.bySku[0].total).toBe(2);
  });
  it('filter aur range', () => {
    expect(filterOrders(list, { platform: 'flipkart' })).toHaveLength(2);
    expect(filterOrders(list, { from: '2026-10-02' })).toHaveLength(2);
    expect(rangeDates('7', '2026-10-10')).toEqual({ from: '2026-10-04', to: '2026-10-10' });
    expect(rangeDates('month', '2026-10-10')).toEqual({ from: '2026-10-01', to: '2026-10-10' });
  });
  it('sample data sahi banta hai', () => {
    const s = makeSampleOrders(new Date(2026, 10, 27));
    expect(s).toHaveLength(400);
    expect(s.every((o) => o.orderId.startsWith('SAMPLE-'))).toBe(true);
  });
});

import { previousRange, delta, expenseTotal, expensesByCategory, monthly, toCsv } from '../src/accounts/stats.js';
import { mergeKv } from '../src/accounts/storage.js';
import { VIEWS, ordersRows, reportRows } from '../src/accounts/views.js';

describe('naye stats', () => {
  it('previousRange same lambai ka pichla period deta hai', () => {
    expect(previousRange('2026-10-04', '2026-10-10')).toEqual({ from: '2026-09-27', to: '2026-10-03' });
    expect(previousRange('', '')).toBeNull();
  });
  it('delta', () => {
    expect(delta(12, 10)).toEqual({ text: '20%', dir: 1 });
    expect(delta(5, 10)).toEqual({ text: '50%', dir: -1 });
    expect(delta(5, 0)).toEqual({ text: 'new', dir: 1 });
    expect(delta(0, 0)).toBeNull();
    expect(delta(1, null)).toBeNull();
  });
  const exps = [
    { id: '1', date: '2026-10-05', category: 'Packaging', amount: 500 },
    { id: '2', date: '2026-10-20', category: 'Ads / Marketing', amount: 1500 },
    { id: '3', date: '2026-11-02', category: 'Packaging', amount: 300 },
  ];
  it('kharche', () => {
    expect(expenseTotal(exps)).toBe(2300);
    expect(expenseTotal(exps, '2026-10-01', '2026-10-31')).toBe(2000);
    expect(expensesByCategory(exps)[0]).toEqual({ category: 'Ads / Marketing', amount: 1500 });
  });
  it('monthly: net = settlement - cost - expenses', () => {
    const orders = [
      { platform: 'meesho', date: '2026-10-03', sku: 'A', status: 'delivered', amount: 400, settlement: 330, qty: 1 },
      { platform: 'meesho', date: '2026-10-04', sku: 'A', status: 'returned', settlement: -30 },
    ];
    const m = monthly(orders, { A: 200 }, exps);
    expect(m.map((x) => x.month)).toEqual(['2026-11', '2026-10']);
    expect(m[1]).toMatchObject({ orders: 2, delivered: 1, returns: 1, sales: 400, cost: 200, expenses: 2000, net: 330 - 200 - 30 - 2000 });
    expect(m[0].net).toBe(-300);
  });
  it('csv quoting', () => {
    expect(toCsv([['a', 'b,c'], [1, 'x"y']])).toBe('a,"b,c"\n1,"x""y"');
  });
  it('mergeKv', () => {
    expect(mergeKv({ a: 1 }, { b: 2 })).toEqual({ a: 1, b: 2 });
    expect(mergeKv([{ id: '1', v: 1 }], [{ id: '1', v: 2 }, { id: '2', v: 3 }])).toHaveLength(2);
    expect(mergeKv('x', 'y')).toBe('y');
  });
});

describe('views (HTML banta hai, XSS escape hota hai)', () => {
  const orders = makeSampleOrders(new Date(2026, 10, 27));
  orders.push({ key: 'x|1', platform: 'meesho', orderId: '<img onerror=x>', sku: '<b>bad</b>', status: 'delivered', date: '2026-11-20', qty: 1 });
  const state = {
    tab: 'dashboard', orders, costs: { 'Lycra Palazzo Black S': 200 }, store: 'CA Enterprise (Shriji Fashion)',
    expenses: [{ id: '1', date: '2026-11-05', category: 'Packaging', amount: 500, note: '<script>' }],
    f: { platform: 'all', range: 'all', from: '', to: '' }, o: { q: '', status: 'all', platform: 'all' },
    imp: { platform: 'meesho', file: null, sheets: [], sheet: '', headers: [], rows: [], mapping: {}, force: '', error: '' },
  };
  it.each(Object.keys(VIEWS))('%s view bina error ke banta hai', (name) => {
    const html = VIEWS[name](state, '2026-11-27');
    expect(html.length).toBeGreaterThan(50);
    expect(html).not.toContain('<img onerror');
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('undefined');
    expect(html).not.toContain('NaN');
  });
  it('khali state par dashboard empty screen dikhata hai', () => {
    expect(VIEWS.dashboard({ ...state, orders: [] }, '2026-11-27')).toContain('Your dashboard is empty');
  });
  it('7 days range me deltas aur hero dikhte hain', () => {
    const html = VIEWS.dashboard({ ...state, f: { platform: 'meesho', range: '30', from: '', to: '' } }, '2026-11-27');
    expect(html).toContain('Net profit');
    expect(html).toContain('delta');
  });
  it('orders rows aur report rows', () => {
    expect(ordersRows(state)).toContain('Showing 200 of');
    expect(reportRows(state).length).toBeGreaterThan(0);
  });
});
