const STATUSES = ['delivered', 'returned', 'rto', 'cancelled', 'pending'];
export const PLATFORMS = ['meesho', 'flipkart'];

export function counts(list) {
  const c = { total: list.length, delivered: 0, returned: 0, rto: 0, cancelled: 0, pending: 0 };
  for (const o of list) c[STATUSES.includes(o.status) ? o.status : 'pending']++;
  const concluded = c.delivered + c.returned + c.rto;
  c.returnPct = concluded ? Math.round(((c.returned + c.rto) / concluded) * 1000) / 10 : 0;
  return c;
}

export function filterOrders(list, { platform = 'all', from = '', to = '', status = 'all', q = '' } = {}) {
  const needle = q.trim().toLowerCase();
  return list.filter((o) => {
    if (platform !== 'all' && o.platform !== platform) return false;
    if (status !== 'all' && o.status !== status) return false;
    if ((from || to) && !o.date) return false;
    if (from && o.date < from) return false;
    if (to && o.date > to) return false;
    if (needle && !`${o.orderId} ${o.sku || ''}`.toLowerCase().includes(needle)) return false;
    return true;
  });
}

/** Totals, platform split, date series, SKU table, paisa aur estimated profit. */
export function summarize(list, costs = {}) {
  const base = counts(list);
    let revenue = 0, settlement = 0, cost = 0, profit = 0, settledOrders = 0, returnCost = 0;
  for (const o of list) {
    if (o.status === 'delivered' && o.amount != null) revenue += o.amount;
    const rc = (o.returnCharge || 0) + (o.returnLoss || 0);
    // settlement aa gayi ho to charge uske andar pehle se kat chuka hota hai, isliye alag se nahi ginte
    if (o.settlement == null && rc) { returnCost += rc; profit -= rc; }
    // Asli settlement ho to wahi, nahi to delivered order ka price (estimate) maante hain.
    const income = o.settlement != null ? o.settlement : (o.status === 'delivered' && o.amount != null ? o.amount : null);
    if (income != null) {
      settledOrders++;
      settlement += income;
      const c = o.status === 'delivered' ? (costs[o.sku] || 0) * (o.qty || 1) : 0;
      cost += c;
      profit += income - c;
    }
  }
  const byPlatform = Object.fromEntries(PLATFORMS.map((p) => [p, counts(list.filter((o) => o.platform === p))]));

  const days = new Map();
  for (const o of list) {
    if (!o.date) continue;
    const d = days.get(o.date) || { date: o.date, total: 0, returned: 0 };
    d.total++;
    if (o.status === 'returned' || o.status === 'rto') d.returned++;
    days.set(o.date, d);
  }
  const byDate = [...days.values()].sort((a, b) => a.date.localeCompare(b.date));

  const skus = new Map();
  for (const o of list) {
    const k = o.sku || '(no SKU)';
    if (!skus.has(k)) skus.set(k, []);
    skus.get(k).push(o);
  }
  const bySku = [...skus].map(([sku, l]) => ({ sku, ...counts(l) })).sort((a, b) => b.total - a.total);

  return { ...base, revenue, settlement, cost, profit, settledOrders, returnCost, byPlatform, byDate, bySku };
}

const addDays = (iso, n) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/** range: today | 7 | 30 | month | all | custom */
export function rangeDates(range, today, from = '', to = '') {
  if (range === 'today') return { from: today, to: today };
  if (range === '7') return { from: addDays(today, -6), to: today };
  if (range === '30') return { from: addDays(today, -29), to: today };
  if (range === 'month') return { from: `${today.slice(0, 7)}-01`, to: today };
  if (range === 'custom') return { from, to };
  return { from: '', to: '' };
}

/** Pichla period (same lambai) jo 'from' se theek pehle khatam hota hai. */
export function previousRange(from, to) {
  if (!from || !to) return null;
  const n = Math.round((new Date(`${to}T00:00:00Z`) - new Date(`${from}T00:00:00Z`)) / 86400000) + 1;
  const pTo = addDays(from, -1);
  return { from: addDays(pTo, -(n - 1)), to: pTo };
}

/** cur vs prev ka farak. dir: 1 badha, -1 ghata, 0 same. */
export function delta(cur, prev) {
  if (prev == null) return null;
  if (!prev) return cur ? { text: 'new', dir: 1 } : null;
  const p = Math.round(((cur - prev) / prev) * 100);
  return { text: `${Math.abs(p)}%`, dir: Math.sign(p) };
}

export function expenseTotal(expenses, from = '', to = '') {
  return expenses.reduce((t, e) => (!e.date || (from && e.date < from) || (to && e.date > to) ? t : t + e.amount), 0);
}

export function expensesByCategory(expenses, from = '', to = '') {
  const m = new Map();
  for (const e of expenses) {
    if ((from && e.date < from) || (to && e.date > to)) continue;
    m.set(e.category, (m.get(e.category) || 0) + e.amount);
  }
  return [...m].map(([category, amount]) => ({ category, amount })).sort((a, b) => b.amount - a.amount);
}

/** Mahine wise hisab: orders, returns, sales, settlement, cost, kharcha, net profit. */
export function monthly(list, costs = {}, expenses = []) {
  const months = new Map();
  const get = (m) => months.get(m) || months.set(m, { month: m, list: [], exp: 0 }).get(m);
  for (const o of list) if (o.date) get(o.date.slice(0, 7)).list.push(o);
  for (const e of expenses) if (e.date) get(e.date.slice(0, 7)).exp += e.amount;
  return [...months.values()]
    .sort((a, b) => b.month.localeCompare(a.month))
    .map(({ month, list: l, exp }) => {
      const s = summarize(l, costs);
      return {
        month, orders: s.total, delivered: s.delivered, returns: s.returned + s.rto, returnPct: s.returnPct,
        sales: s.revenue, settlement: s.settlement, cost: s.cost, expenses: exp, net: s.profit - exp,
      };
    });
}

export function toCsv(rows) {
  const q = (c) => { const s = String(c ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return rows.map((r) => r.map(q).join(',')).join('\n');
}
