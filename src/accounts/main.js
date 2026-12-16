import { requireLogin } from '../auth/guard.js';
await requireLogin();
import { guessMapping, FIELDS, rowsToOrders } from './normalize.js';
import { parsePriceList, fillPrices } from './scan.js';
import { toCsv } from './stats.js';
import { makeSampleOrders } from './sample.js';
import { readSheets, readTable } from './parse-file.js';
import { VIEWS, ordersRows, reportRows, monthLabel } from './views.js';
import * as db from './storage.js';

const DEFAULT_STORE = 'CA Enterprise (Shriji Fashion)';
const $ = (s) => document.querySelector(s);

const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const state = {
  tab: 'dashboard',
  orders: [],
  costs: {},
  prices: {},
  expenses: [],
  store: DEFAULT_STORE,
  f: { platform: 'all', range: '30', from: '', to: '' },
  o: { q: '', status: 'all', platform: 'all' },
  imp: {
    platform: 'meesho',
    file: null,
    sheets: [],
    sheet: '',
    headers: [],
    rows: [],
    mapping: {},
    force: '',
    error: '',
  },
};

function toast(text, type = 'ok') {
  const t = $('#toast');
  t.textContent = text;
  t.className = `toast show ${type}`;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => (t.className = 'toast'), 3500);
}

function render() {
  $('#storeName').textContent = state.store;
  document.title = `${state.store} · Accounts`;
  document
    .querySelectorAll('#tabs button')
    .forEach((b) => b.classList.toggle('on', b.dataset.tab === state.tab));
  $('#view').innerHTML = VIEWS[state.tab](state, todayISO());
}

async function reload() {
  state.orders = await db.allOrders();
  render();
}

/* ---------- import ---------- */

async function loadTable(file, sheet) {
  const i = state.imp;
  const t = await readTable(file, sheet);

  i.headers = t.headers;
  i.rows = t.rows;

  const guessed = guessMapping(t.headers);
  const saved = (await db.kvGet(`mapping:${i.platform}`)) || {};

  i.mapping = Object.fromEntries(
    FIELDS.map((f) => [f, saved[f] && t.headers.includes(saved[f]) ? saved[f] : guessed[f]]),
  );
}

async function onFile(file) {
  const i = state.imp;
  i.error = '';

  try {
    i.file = file;
    i.sheets = await readSheets(file);
    i.sheet = i.sheets[0] || '';

    await loadTable(file, i.sheet);

    if (!i.rows.length) {
      i.error = 'No data rows found in this file / sheet. Try another sheet.';
    }
  } catch (e) {
    console.error(e);
    i.rows = [];
    i.headers = [];
    i.error = e.message || 'Could not read this file';
  }

  render();
}

/* ---------- actions ---------- */

const actions = {
  async sample() {
    await db.saveOrders(makeSampleOrders());
    state.f.range = 'all';
    await reload();
    toast('Sample data loaded');
  },

  async removeSample() {
    await db.deleteOrders(
      state.orders.filter((o) => o.orderId.startsWith('SAMPLE-')).map((o) => o.key),
    );

    await reload();
    toast('Sample data removed');
  },

  async clearAll() {
    if (!confirm('Delete ALL orders? Expenses and costs stay. This cannot be undone.')) return;

    await db.clearOrders();
    await reload();
    toast('All orders deleted');
  },

    async savePrices() {
    const { prices, costs, skipped } = parsePriceList($('#priceBulk').value);
    const n = Object.keys(prices).length;
    if (!n && !Object.keys(costs).length) return toast('Nothing to save. Write: SKU, Flipkart price, Meesho price', 'err');
    for (const sku of Object.keys(prices)) state.prices[sku] = { ...state.prices[sku], ...prices[sku] };
    Object.assign(state.costs, costs);
    await db.kvSet('prices', state.prices);
    await db.kvSet('costs', state.costs);
    render();
    toast(`Saved ${n} prices${skipped.length ? `, skipped ${skipped.length} line(s)` : ''}`, skipped.length ? 'err' : 'ok');
  },
  async fillPrices() {
    const list = fillPrices(state.orders, state.prices);
    if (!list.length) return toast('No delivered order is missing a price');
    await db.saveOrders(list);
    await reload();
    toast(`Price applied on ${list.length} orders`);
  },
  // NEW: Upload old browser data to cloud
  async migrate() {
    const r = await db.uploadLocalToCloud();
    await reload();

    toast(
      r.added + r.updated
        ? `Uploaded: ${r.added} new, ${r.updated} updated`
        : 'No old data found in this browser',
    );
  },

  async saveStore() {
    state.store = $('#storeInput').value.trim() || DEFAULT_STORE;
    await db.kvSet('store', state.store);
    render();
    toast('Saved');
  },

  async backup() {
    const blob = new Blob([JSON.stringify(await db.exportAll())], { type: 'application/json' });

    download(blob, `accounts-backup-${todayISO()}.json`);
  },

  csv() {
    const head = [
      'Month',
      'Orders',
      'Delivered',
      'Returns (incl. RTO)',
      'Return %',
      'Sales',
      'Settlement',
      'Product cost',
      'Expenses',
      'Net profit',
    ];

    const rows = reportRows(state).map((r) => [
      monthLabel(r.month),
      r.orders,
      r.delivered,
      r.returns,
      r.returnPct,
      r.sales,
      r.settlement,
      r.cost,
      r.expenses,
      Math.round(r.net),
    ]);

    download(
      new Blob([toCsv([head, ...rows])], { type: 'text/csv' }),
      `monthly-report-${todayISO()}.csv`,
    );
  },

  async addExpense() {
    const date = $('#expDate').value;
    const amount = parseFloat($('#expAmt').value);

    if (!date || !Number.isFinite(amount) || amount <= 0) {
      return toast('Enter a date and an amount above 0', 'err');
    }

    state.expenses.push({
      id: `${Date.now()}${Math.random().toString(36).slice(2, 6)}`,
      date,
      category: $('#expCat').value,
      amount,
      note: $('#expNote').value.trim(),
    });

    await db.kvSet('expenses', state.expenses);
    render();
    toast('Expense added');
  },

  async doImport() {
    const i = state.imp;
    const orders = rowsToOrders(i.rows, i.mapping, i.platform, i.force);

    if (!orders.length) {
      return toast('No valid orders found. Check the Order ID column.', 'err');
    }

    await db.kvSet(`mapping:${i.platform}`, i.mapping);

    const r = await db.saveOrders(orders);
    state.orders = await db.allOrders();

    Object.assign(i, {
      file: null,
      sheets: [],
      sheet: '',
      headers: [],
      rows: [],
      mapping: {},
      force: '',
      error: '',
    });

    state.f.range = 'all';
    state.tab = 'dashboard';
    render();

    toast(`${r.added} new orders added, ${r.updated} updated`);
  },
};

/* ---------- download ---------- */

function download(blob, name) {
  const a = Object.assign(document.createElement('a'), {
    href: URL.createObjectURL(blob),
    download: name,
  });

  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/* ---------- events ---------- */

document.addEventListener('click', async (e) => {
  const seg = e.target.closest('[data-seg]');

  if (seg) {
    const v = seg.dataset.v;
    const n = seg.dataset.seg;

    if (n === 'range') state.f.range = v;
    else if (n === 'platform') state.f.platform = v;
    else if (n === 'o-platform') state.o.platform = v;
    else if (n === 'imp-platform') {
      state.imp.platform = v;
      if (state.imp.file) return onFile(state.imp.file);
    }

    return render();
  }

  const tab = e.target.closest('[data-tab]');

  if (tab) {
    state.tab = tab.dataset.tab;
    window.scrollTo(0, 0);
    return render();
  }

  const del = e.target.closest('[data-del]');

  if (del) {
    state.expenses = state.expenses.filter((x) => x.id !== del.dataset.del);

    await db.kvSet('expenses', state.expenses);
    render();
    return toast('Expense deleted');
  }

  const act = e.target.closest('[data-act]')?.dataset.act;

  if (!act || !actions[act]) return;

  try {
    await actions[act]();
  } catch (err) {
    console.error(err);
    toast(err.message || 'Something went wrong', 'err');
  }
});

document.addEventListener('change', async (e) => {
  const t = e.target;

  try {
    if (t.dataset.f) {
      state.f[t.dataset.f] = t.value;
      render();
    } else if (t.dataset.o) {
      state.o[t.dataset.o] = t.value;
      render();
    } else if (t.id === 'impFile' && t.files[0]) {
      await onFile(t.files[0]);
    } else if (t.id === 'impSheet') {
      state.imp.sheet = t.value;
      await loadTable(state.imp.file, t.value);
      render();
    } else if (t.id === 'impForce') {
      state.imp.force = t.value;
      render();
    } else if (t.dataset.map) {
      state.imp.mapping[t.dataset.map] = t.value;
      render();
    }     else if (t.dataset.price !== undefined) {
      const [plat, ...rest] = t.dataset.price.split('|');
      const sku = rest.join('|');
      const v = parseFloat(t.value);
      state.prices[sku] = { ...state.prices[sku] };
      if (Number.isFinite(v)) state.prices[sku][plat] = v; else delete state.prices[sku][plat];
      await db.kvSet('prices', state.prices); toast('Price saved');
    } else if (t.dataset.cost !== undefined) {
      const v = parseFloat(t.value);

      if (Number.isFinite(v)) {
        state.costs[t.dataset.cost] = v;
      } else {
        delete state.costs[t.dataset.cost];
      }

      await db.kvSet('costs', state.costs);
      toast('Cost saved');
    } else if (t.id === 'restoreFile' && t.files[0]) {
      const r = await db.importAll(JSON.parse(await t.files[0].text()));

      state.costs = (await db.kvGet('costs')) || {};
      state.expenses = (await db.kvGet('expenses')) || [];
      state.store = (await db.kvGet('store')) || DEFAULT_STORE;

      await reload();
      toast(`Restored: ${r.added} new, ${r.updated} updated`);
    }
  } catch (err) {
    console.error(err);
    toast(err.message || 'Something went wrong', 'err');
  }
});

document.addEventListener('input', (e) => {
  if (e.target.id === 'oq') {
    state.o.q = e.target.value;
    $('#ordersTable').innerHTML = ordersRows(state);
  }
});

['dragover', 'dragleave', 'drop'].forEach((ev) =>
  document.addEventListener(ev, (e) => {
    const zone = e.target.closest?.('#impZone');
    if (!zone) return;

    e.preventDefault();
    zone.classList.toggle('over', ev === 'dragover');

    if (ev === 'drop' && e.dataTransfer.files[0]) {
      onFile(e.dataTransfer.files[0]);
    }
  }),
);

/* ---------- start ---------- */

(async () => {
  $('#view').innerHTML = '<div class="card empty"><p>Loading your data…</p></div>';
  try {
    state.prices = (await db.kvGet('prices')) || {};
    state.expenses = (await db.kvGet('expenses')) || [];
    state.store = (await db.kvGet('store')) || DEFAULT_STORE;
    state.orders = await db.allOrders();
  } catch (e) {
    console.error(e);
    toast('Browser storage is not available (private mode?)', 'err');
  }

  render();
})();
