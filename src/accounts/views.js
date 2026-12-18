import { FIELDS, FIELD_LABELS, STATUS_LABELS, rowsToOrders } from './normalize.js';
import {
  filterOrders,
  summarize,
  rangeDates,
  previousRange,
  delta,
  expenseTotal,
  expensesByCategory,
  monthly,
  PLATFORMS,
} from './stats.js';

export const PNAME = { meesho: 'Meesho', flipkart: 'Flipkart' };
export const CATEGORIES = [
  'Packaging',
  'Ads / Marketing',
  'Delivery / Courier',
  'Stock / Fabric',
  'Salary / Labour',
  'Rent / Bills',
  'Other',
];
export const RANGES = [
  ['today', 'Today'],
  ['7', '7 days'],
  ['30', '30 days'],
  ['month', 'This month'],
  ['all', 'All time'],
  ['custom', 'Custom'],
];
const COLORS = {
  delivered: '#16a34a',
  returned: '#ef4444',
  rto: '#f97316',
  cancelled: '#9ca3af',
  pending: '#f59e0b',
};

export const esc = (v) =>
  String(v ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
export const inr = (n) => (n < 0 ? '-₹' : '₹') + Math.abs(Math.round(n)).toLocaleString('en-IN');
export const monthLabel = (m) =>
  new Date(`${m}-01T00:00:00Z`).toLocaleString('en-IN', {
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });

/* ---------- small building blocks ---------- */
const seg = (name, value, items) =>
  `<div class="seg" role="group">${items.map(([v, l]) => `<button type="button" data-seg="${name}" data-v="${v}" aria-pressed="${value === v}" class="${value === v ? 'on' : ''}">${l}</button>`).join('')}</div>`;

function deltaTag(d, goodUp = true) {
  if (!d) return '';
  const tone = d.dir === 0 ? 'flat' : d.dir > 0 === goodUp ? 'good' : 'bad';
  const arrow = d.dir > 0 ? '▲' : d.dir < 0 ? '▼' : '•';
  return `<em class="delta ${tone}">${arrow} ${d.text}</em>`;
}

function kpi(icon, label, value, { dlt = '', tone = '', sub = '' } = {}) {
  return `<div class="kpi ${tone}"><div class="ic">${icon}</div><div><small>${label}</small><b>${value}</b>${dlt}${sub ? `<span class="sub">${sub}</span>` : ''}</div></div>`;
}

function donut(parts, total) {
  let acc = 0;
  const arcs = parts
    .filter((p) => p.v > 0 && total > 0)
    .map((p) => {
      const pct = (p.v / total) * 100;
      const el = `<circle r="15.9155" cx="21" cy="21" fill="none" stroke="${p.c}" stroke-width="5" stroke-dasharray="${pct.toFixed(2)} ${(100 - pct).toFixed(2)}" stroke-dashoffset="${(25 - acc).toFixed(2)}"/>`;
      acc += pct;
      return el;
    })
    .join('');
  return `<svg viewBox="0 0 42 42" class="donut" role="img" aria-label="Order status split"><circle r="15.9155" cx="21" cy="21" fill="none" stroke="var(--soft2)" stroke-width="5"/>${arcs}<text x="21" y="21" text-anchor="middle" dominant-baseline="central" class="dtxt">${total}</text></svg>`;
}

function barChart(days) {
  const max = Math.max(1, ...days.map((d) => d.total));
  const cols = days
    .map((d) => {
      const ok = d.total - d.returned;
      return `<div class="col" title="${d.date}: ${d.total} orders, ${d.returned} returned / RTO"><div class="stack" style="height:${(d.total / max) * 100}%"><i class="r" style="flex:${d.returned}"></i><i class="g" style="flex:${ok}"></i></div></div>`;
    })
    .join('');
  return `<div class="chartbox"><div class="ymax">${max}</div><div class="chart">${cols}</div></div>
    <div class="xaxis"><span>${days[0].date}</span><span>${days.at(-1).date}</span></div>
    <div class="legend"><span><i class="dot g"></i>Orders</span><span><i class="dot r"></i>Returned / RTO</span></div>`;
}

/* ---------- Dashboard ---------- */
export function dashboardView(state, today) {
  if (!state.orders.length) {
    return `<div class="card empty"><div class="big">📊</div><h2>Your dashboard is empty</h2>
      <p>Import your Meesho / Flipkart reports to see orders, returns and profit here. Want a quick look first? Load fake sample data.</p>
      <div class="row center"><button class="btn" data-tab="import">Import a report</button><button class="btn ghost" data-act="sample">Load sample data</button></div></div>`;
  }
  const { platform, range, from, to } = state.f;
  const d = rangeDates(range, today, from, to);
  const list = filterOrders(state.orders, { platform, ...d });
  const s = summarize(list, state.costs);
  const pr = previousRange(d.from, d.to);
  const p = pr ? summarize(filterOrders(state.orders, { platform, ...pr }), state.costs) : null;
  const exp = expenseTotal(state.expenses, d.from, d.to);
  const net = s.profit - exp;
  const hasProfit = s.settledOrders > 0 || exp > 0 || s.returnCost > 0;
  const days = s.byDate.slice(-45);
  const rets = s.returned + s.rto;
  const shareTotal = s.byPlatform.meesho.total + s.byPlatform.flipkart.total;
  const worst = s.bySku
    .filter((x) => x.total >= 3 && x.returned + x.rto > 0)
    .sort((a, b) => b.returnPct - a.returnPct || b.total - a.total)
    .slice(0, 5);
  const maxSku = Math.max(1, ...s.bySku.map((x) => x.total));

  return `
  <div class="toolbar">
    ${seg('range', range, RANGES)}
    ${seg('platform', platform, [
      ['all', 'All'],
      ['meesho', 'Meesho'],
      ['flipkart', 'Flipkart'],
    ])}
  </div>
  ${range === 'custom' ? `<div class="row"><label class="field">From<input type="date" data-f="from" value="${esc(from)}"></label><label class="field">To<input type="date" data-f="to" value="${esc(to)}"></label></div>` : ''}

  <div class="hero ${hasProfit && net < 0 ? 'neg' : ''}">
    <div><small>Net profit${d.from ? ` · ${esc(d.from)} → ${esc(d.to)}` : ' · all time'}</small>
      <b>${hasProfit ? inr(net) : '—'}</b>
      ${hasProfit ? '' : '<span class="sub">Import a payment / settlement report to see profit</span>'}</div>
    <div class="parts">
      <div><small>Money received</small><b>${s.settledOrders ? inr(s.settlement) : '—'}</b></div>
      <div><small>Product cost</small><b>${s.cost ? '−' + inr(s.cost) : '—'}</b></div>
            <div><small>Return charges</small><b>${s.returnCost ? '−' + inr(s.returnCost) : '—'}</b></div>
      <div><small>Expenses</small><b>${exp ? '−' + inr(exp) : '—'}</b></div>
    </div>
  </div>

  <div class="kpis">
    ${kpi('📦', 'Total orders', s.total, { dlt: p ? deltaTag(delta(s.total, p.total)) : '' })}
    ${kpi('⏳', 'Pending (not scanned)', s.pending, { dlt: p ? deltaTag(delta(s.pending, p.pending), false) : '' })}
    ${kpi('↩️', 'Customer returns', s.returned, { tone: 'bad', dlt: p ? deltaTag(delta(s.returned, p.returned), false) : '' })}
    ${kpi('🚚', 'RTO', s.rto, { tone: 'bad', dlt: p ? deltaTag(delta(s.rto, p.rto), false) : '' })}
    ${kpi('📉', 'Return rate', s.returnPct + '%', { tone: s.returnPct > 20 ? 'bad' : '', sub: `${rets} of ${s.delivered + rets} concluded` })}
    ${kpi('💰', 'Sales (delivered)', s.revenue ? inr(s.revenue) : '—')}
  </div>

  <div class="grid2">
    <div class="card"><h2>Order status</h2>
      <div class="donutrow">${donut(
        ['delivered', 'returned', 'rto', 'cancelled', 'pending'].map((k) => ({
          v: s[k],
          c: COLORS[k],
        })),
        s.total,
      )}
        <ul class="legendlist">${['delivered', 'returned', 'rto', 'cancelled', 'pending'].map((k) => `<li><i class="dot" style="background:${COLORS[k]}"></i>${STATUS_LABELS[k]}<b>${s[k]}</b></li>`).join('')}</ul></div></div>
    <div class="card"><h2>Meesho vs Flipkart</h2>
      <div class="share">${PLATFORMS.map((k) => `<i class="${k}" style="width:${shareTotal ? (s.byPlatform[k].total / shareTotal) * 100 : 50}%"></i>`).join('')}</div>
      <div class="plats">${PLATFORMS.map((k) => {
        const c = s.byPlatform[k];
        return `<div class="plat ${k}"><span class="pn">${PNAME[k]}</span><b>${c.total}</b><small>orders</small><div class="pm"><span>✅ ${c.delivered}</span><span>↩️ ${c.returned + c.rto}</span><span>${c.returnPct}% returns</span></div></div>`;
      }).join('')}</div></div>
  </div>

  <div class="card"><h2>Orders per day</h2>${days.length ? barChart(days) : '<p class="note">No dated orders in this range.</p>'}</div>

  <div class="grid2">
    <div class="card"><h2>Highest return rate</h2>
      ${worst.length ? `<ul class="bars">${worst.map((x) => `<li><div class="lbl"><span>${esc(x.sku)}</span><b>${x.returnPct}%</b></div><div class="track"><i class="red" style="width:${Math.min(100, x.returnPct)}%"></i></div><small>${x.returned + x.rto} of ${x.total} orders</small></li>`).join('')}</ul>` : '<p class="note">Not enough returns yet (SKUs need at least 3 orders).</p>'}</div>
    <div class="card"><h2>Best selling SKUs</h2>
      <ul class="bars">${s.bySku
        .slice(0, 5)
        .map(
          (x) =>
            `<li><div class="lbl"><span>${esc(x.sku)}</span><b>${x.total}</b></div><div class="track"><i style="width:${(x.total / maxSku) * 100}%"></i></div></li>`,
        )
        .join('')}</ul></div>
  </div>

  <div class="card"><h2>All SKUs</h2><div class="tablewrap"><table>
    <tr><th>SKU</th><th class="n">Orders</th><th class="n">Delivered</th><th class="n">Returned + RTO</th><th class="n">Return %</th></tr>
    ${s.bySku
      .slice(0, 40)
      .map(
        (x) =>
          `<tr><td>${esc(x.sku)}</td><td class="n">${x.total}</td><td class="n">${x.delivered}</td><td class="n">${x.returned + x.rto}</td><td class="n ${x.returnPct > 20 ? 'badtxt' : ''}">${x.returnPct}%</td></tr>`,
      )
      .join('')}
  </table></div>${s.bySku.length > 40 ? `<p class="note">Showing 40 of ${s.bySku.length} SKUs.</p>` : ''}</div>
  <p class="note">Return rate = (returned + RTO) ÷ (delivered + returned + RTO). Profit = settlement − product cost − expenses; it only counts orders that have a settlement amount. Arrows compare with the previous period of the same length.</p>`;
}

/* ---------- Orders ---------- */
export function ordersRows(state) {
  const list = filterOrders(state.orders, state.o).sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const shown = list.slice(0, 200);
  if (!shown.length) return '<p class="note">No orders match.</p>';
  return `<div class="tablewrap"><table>
    <tr><th>Date</th><th>Platform</th><th>Order ID</th><th>AWB</th><th>SKU</th><th class="n">Qty</th><th>Pay</th><th>Pincode</th><th>Status</th><th class="n">Amount</th></tr>
    ${shown.map((o) => `<tr><td>${esc(o.date || '—')}</td><td><span class="pill ${o.platform}">${PNAME[o.platform] || esc(o.platform)}</span></td><td>${esc(o.orderId)}</td><td>${esc(o.awb || '—')}</td><td title="${esc(o.title || '')}">${esc(o.sku || '—')}</td><td class="n">${o.qty ?? 1}</td><td>${esc(o.payment || '—')}</td><td>${esc(o.pincode || '—')}</td><td><span class="badge ${o.status}">${STATUS_LABELS[o.status] || esc(o.status)}</span></td><td class="n">${o.amount != null ? inr(o.amount) : '—'}</td></tr>`).join('')}
  </table></div><p class="note">Showing ${shown.length} of ${list.length} orders.</p>`;
}

export function ordersView(state) {
  return `<div class="card"><h2>All orders <span class="count">${state.orders.length}</span></h2><div class="toolbar">
    <input type="search" id="oq" placeholder="🔍 Search order ID or SKU" value="${esc(state.o.q)}">
    ${seg('o-platform', state.o.platform, [
      ['all', 'All'],
      ['meesho', 'Meesho'],
      ['flipkart', 'Flipkart'],
    ])}
    <select data-o="status"><option value="all">All statuses</option>${Object.entries(STATUS_LABELS)
      .map(
        ([v, l]) => `<option value="${v}" ${state.o.status === v ? 'selected' : ''}>${l}</option>`,
      )
      .join('')}</select>
  </div><div id="ordersTable">${ordersRows(state)}</div></div>`;
}

/* ---------- Import ---------- */
export function importView(state) {
  const i = state.imp;
  const step = !i.rows.length ? 1 : 2;
  const opts = (sel) =>
    `<option value="">— none —</option>${i.headers.map((h) => `<option value="${esc(h)}" ${h === sel ? 'selected' : ''}>${esc(h)}</option>`).join('')}`;
  let preview = '';
  if (i.rows.length) {
    const orders = rowsToOrders(i.rows, i.mapping, i.platform, i.force);
    preview = `<p class="note"><b>${orders.length}</b> valid orders found in ${i.rows.length} rows. First 3:</p><div class="tablewrap"><table>
      <tr><th>Order ID</th><th>Date</th><th>SKU</th><th>Status</th><th class="n">Amount</th><th class="n">Settlement</th></tr>
      ${orders
        .slice(0, 3)
        .map(
          (o) =>
            `<tr><td>${esc(o.orderId)}</td><td>${esc(o.date || '—')}</td><td>${esc(o.sku || '—')}</td><td>${esc(o.status || '—')}</td><td class="n">${o.amount ?? '—'}</td><td class="n">${o.settlement ?? '—'}</td></tr>`,
        )
        .join('')}
    </table></div>`;
  }
  return `<div class="card"><h2>Import a report</h2>
    <ol class="steps"><li class="${step === 1 ? 'on' : 'done'}"><b>1</b>Choose file</li><li class="${step === 2 ? 'on' : ''}"><b>2</b>Match columns</li><li><b>3</b>Import</li></ol>
    <div class="row"><span class="lbl">Platform</span>${seg('imp-platform', i.platform, [
      ['meesho', 'Meesho'],
      ['flipkart', 'Flipkart'],
    ])}
      ${i.sheets.length > 1 ? `<select id="impSheet" aria-label="Sheet">${i.sheets.map((s) => `<option ${s === i.sheet ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select>` : ''}</div>
    <label id="impZone" class="drop" for="impFile"><input type="file" id="impFile" accept=".xlsx,.csv" hidden>
      <div class="big">⬆️</div><strong>${i.file ? esc(i.file.name) : 'Drop a report here'}</strong><span>${i.file ? 'Click to choose a different file' : 'or click to choose · .xlsx or .csv · Orders, Returns or Payments report'}</span></label>
    <p class="note">The same order uploaded again is updated, not duplicated. Customer name, address and phone are never read.</p>
    ${i.error ? `<div class="msg err">${esc(i.error)}</div>` : ''}
    ${
      i.rows.length
        ? `
      <h3>Match the columns</h3><p class="note">Columns are guessed automatically. Check them once; your choice is remembered for ${PNAME[i.platform]}.</p>
      <div class="map">${FIELDS.map((f) => `<label class="field">${FIELD_LABELS[f]}<select data-map="${f}">${opts(i.mapping[f])}</select></label>`).join('')}
        <label class="field">Status for the whole report<select id="impForce"><option value="">Use the Status column</option>${Object.entries(
          STATUS_LABELS,
        )
          .map(
            ([v, l]) =>
              `<option value="${v}" ${i.force === v ? 'selected' : ''}>Mark all as ${l}</option>`,
          )
          .join('')}</select></label></div>
      ${preview}
      <div class="row"><button class="btn" data-act="doImport" ${i.mapping.orderId ? '' : 'disabled'}>Import orders</button>${i.mapping.orderId ? '' : '<span class="note">Pick the Order ID column first.</span>'}</div>`
        : ''
    }
  </div>`;
}

/* ---------- Expenses ---------- */
export function expensesView(state, today) {
  const month = today.slice(0, 7);
  const mFrom = `${month}-01`;
  const monthTotal = expenseTotal(state.expenses, mFrom, today);
  const cats = expensesByCategory(state.expenses, mFrom, today);
  const list = [...state.expenses]
    .sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.id.localeCompare(a.id))
    .slice(0, 100);
  return `<div class="card"><h2>Add an expense</h2>
    <div class="map">
      <label class="field">Date<input type="date" id="expDate" value="${today}"></label>
      <label class="field">Category<select id="expCat">${CATEGORIES.map((c) => `<option>${esc(c)}</option>`).join('')}</select></label>
      <label class="field">Amount (₹)<input type="number" id="expAmt" min="0" step="1" inputmode="decimal" placeholder="0"></label>
      <label class="field">Note (optional)<input type="text" id="expNote" placeholder="e.g. 500 poly bags"></label>
    </div><div class="row"><button class="btn" data-act="addExpense">Add expense</button></div></div>
  <div class="grid2">
    <div class="card"><h2>This month · ${monthLabel(month)}</h2><div class="bigval">${inr(monthTotal)}</div>
      ${cats.length ? `<ul class="bars">${cats.map((c) => `<li><div class="lbl"><span>${esc(c.category)}</span><b>${inr(c.amount)}</b></div><div class="track"><i style="width:${(c.amount / monthTotal) * 100}%"></i></div></li>`).join('')}</ul>` : '<p class="note">No expenses this month yet.</p>'}</div>
    <div class="card"><h2>Recent</h2>${list.length ? `<div class="tablewrap"><table>${list.map((e) => `<tr><td>${esc(e.date)}</td><td>${esc(e.category)}<br><small class="note">${esc(e.note || '')}</small></td><td class="n">${inr(e.amount)}</td><td><button class="icon" data-del="${esc(e.id)}" aria-label="Delete expense">🗑️</button></td></tr>`).join('')}</table></div>` : '<p class="note">Nothing added yet.</p>'}</div>
  </div>`;
}

/* ---------- Monthly report ---------- */
export function reportRows(state) {
  return monthly(state.orders, state.costs, state.expenses);
}

export function reportsView(state) {
  const rows = reportRows(state);
  if (!rows.length)
    return '<div class="card empty"><div class="big">🗓️</div><h2>No data yet</h2><p>Your month-by-month report appears here after you import orders.</p></div>';
  const tot = rows.reduce(
    (t, r) => {
      for (const k of [
        'orders',
        'delivered',
        'returns',
        'sales',
        'settlement',
        'cost',
        'expenses',
        'net',
      ])
        t[k] += r[k];
      return t;
    },
    { orders: 0, delivered: 0, returns: 0, sales: 0, settlement: 0, cost: 0, expenses: 0, net: 0 },
  );
  const tr = (label, r, cls = '') =>
    `<tr class="${cls}"><td>${label}</td><td class="n">${r.orders}</td><td class="n">${r.delivered}</td><td class="n">${r.returns}</td><td class="n">${r.returnPct != null ? r.returnPct + '%' : ''}</td><td class="n">${inr(r.sales)}</td><td class="n">${inr(r.settlement)}</td><td class="n">${inr(r.cost)}</td><td class="n">${inr(r.expenses)}</td><td class="n ${r.net < 0 ? 'badtxt' : 'goodtxt'}"><b>${inr(r.net)}</b></td></tr>`;
  return `<div class="card"><div class="row between"><h2>Monthly report</h2><button class="btn ghost" data-act="csv">⬇️ Download CSV</button></div>
    <div class="tablewrap"><table>
    <tr><th>Month</th><th class="n">Orders</th><th class="n">Delivered</th><th class="n">Returns</th><th class="n">Return %</th><th class="n">Sales</th><th class="n">Settlement</th><th class="n">Cost</th><th class="n">Expenses</th><th class="n">Net profit</th></tr>
    ${rows.map((r) => tr(monthLabel(r.month), r)).join('')}${tr('Total', tot, 'total')}</table></div>
    <p class="note">Orders are grouped by order date. Net profit = settlement − product cost − expenses. Set product costs in More → Cost price.</p></div>`;
}

/* ---------- More ---------- */
export function moreView(state) {
  const prices = state.prices || {};
  const skus = [
    ...new Set([
      ...state.orders.map((o) => o.sku).filter(Boolean),
      ...Object.keys(prices),
      ...Object.keys(state.costs),
    ]),
  ].sort();
  const hasSample = state.orders.some((o) => o.orderId.startsWith('SAMPLE-'));
  return `
  <div class="card"><h2>Store name</h2><div class="row"><input type="text" id="storeInput" value="${esc(state.store)}" size="30"><button class="btn ghost" data-act="saveStore">Save</button></div></div>
  <div class="card"><h2>Prices & cost per SKU</h2>
    <p class="note">Price = the amount you get for one piece. It is applied automatically when you scan a parcel. Paste many at once, one SKU per line: <b>SKU, Flipkart price, Meesho price, cost</b>. Cost is optional. One price alone applies to both platforms.</p>
    <textarea id="priceBulk" rows="5" placeholder="Lycra Palazzo Black S, 450, 430, 210"></textarea>
    <div class="row"><button class="btn" data-act="savePrices">Save prices</button><button class="btn ghost" data-act="fillPrices">Apply prices to delivered orders without a price</button></div>
    ${
      skus.length
        ? `<div class="tablewrap"><table><tr><th>SKU</th><th class="n">Flipkart ₹</th><th class="n">Meesho ₹</th><th class="n">Cost ₹</th></tr>${skus
            .map(
              (s) => `<tr><td>${esc(s)}</td>
      <td class="n"><input type="number" min="0" step="1" inputmode="decimal" data-price="flipkart|${esc(s)}" value="${prices[s]?.flipkart ?? ''}" style="width:84px"></td>
      <td class="n"><input type="number" min="0" step="1" inputmode="decimal" data-price="meesho|${esc(s)}" value="${prices[s]?.meesho ?? ''}" style="width:84px"></td>
      <td class="n"><input type="number" min="0" step="1" inputmode="decimal" data-cost="${esc(s)}" value="${state.costs[s] ?? ''}" style="width:84px"></td></tr>`,
            )
            .join('')}</table></div>`
        : '<p class="note">SKUs appear here after you cut labels or add prices above.</p>'
    }</div>
  <div class="card"><h2>Sample & reset</h2>
    <div class="row"><button class="btn ghost" data-act="sample">Load fake sample data</button>${hasSample ? '<button class="btn ghost" data-act="removeSample">Remove sample data</button>' : ''}<button class="btn danger" data-act="clearAll">Delete ALL data</button></div></div>`;
}

export const VIEWS = {
  dashboard: dashboardView,
  orders: ordersView,
  import: importView,
  expenses: expensesView,
  reports: reportsView,
  more: moreView,
};
