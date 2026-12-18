import { requireLogin } from './auth/guard.js';
await requireLogin();

import { buildLabels } from './core/labels.js';
import { readPages } from './core/reader.js';
import { downloadPdf } from './utils/download.js';
import { filterFiles, fmtSize } from './utils/files.js';
import { setupDropzone } from './ui/dropzone.js';
import { saveOrders } from './accounts/storage.js';
import { labelToOrder } from './accounts/scan.js';

const $ = (id) => document.getElementById(id);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let files = [];
const reads = new Map(); // File -> { state, rows, added, existed, missing, error }

function status(msg, type = '') {
  $('status').textContent = msg;
  $('status').className = `status ${type}`;
}

function chip(e) {
  if (!e) return '';
  if (e.state === 'reading') return '<span class="chip">⏳ Reading…</span>';
  if (e.state === 'error') return `<span class="chip err">❌ ${esc(e.error)}</span>`;
  const warn = e.missing ? ` <span class="chip warn">⚠️ ${e.missing} without Order ID / AWB</span>` : '';
  return `<span class="chip ok">✅ ${e.added} new · ${e.existed} already recorded</span>${warn}`;
}

function renderList() {
  const list = $('fileList');
  list.innerHTML = '';
  files.forEach((f, i) => {
    const li = document.createElement('li');
    const name = document.createElement('span');
    name.textContent = `📄 ${f.name}`;
    const size = document.createElement('small');
    size.textContent = fmtSize(f.size);
    const state = document.createElement('span');
    state.innerHTML = chip(reads.get(f));
    const rm = document.createElement('button');
    rm.type = 'button';
    rm.textContent = '✕';
    rm.title = 'Remove from this list (recorded orders stay)';
    rm.onclick = () => { reads.delete(f); files.splice(i, 1); renderList(); renderPanel(); };
    li.append(name, size, state, rm);
    list.append(li);
  });
  $('go').disabled = files.length === 0;
}

function renderPanel() {
  const all = files.map((f) => reads.get(f)).filter((e) => e && e.state === 'done');
  const panel = $('readPanel');
  if (!all.length) { panel.hidden = true; return; }
  const rows = all.flatMap((e) => e.rows);
  const added = all.reduce((t, e) => t + e.added, 0);
  const existed = all.reduce((t, e) => t + e.existed, 0);
  const first = rows.find((r) => r.raw);
  panel.innerHTML = `<h3>${rows.length} labels read · ${added} new orders recorded${existed ? ` · ${existed} were already recorded` : ''}</h3>
    <p>These orders are now in <a href="./accounts.html">Accounts → Orders</a> as Pending. Scan a parcel to mark it Delivered.</p>
    <div class="tw"><table><tr><th>#</th><th>Order ID</th><th>AWB</th><th>SKU</th><th>Qty</th><th>Pay</th><th>Pincode</th><th>Deliver by</th></tr>
    ${rows.slice(0, 100).map((r, i) => `<tr><td>${i + 1}</td><td>${esc(r.orderId || '—')}</td><td>${esc(r.awb || '—')}</td><td>${esc(r.sku || '—')}</td><td>${r.qty || '—'}</td><td>${esc(r.payment || '—')}</td><td>${esc(r.pincode || '—')}</td><td>${esc(r.cpd || '—')}</td></tr>`).join('')}
    </table></div>${rows.length > 100 ? `<p>Showing 100 of ${rows.length}.</p>` : ''}
    ${first ? `<details><summary>Check the raw text read from the first label</summary><p>Contains customer details. Only shown on your screen, never saved.</p><pre>${esc(first.raw)}</pre></details>` : ''}`;
  panel.hidden = false;
}

function renderSummary(r) {
  const box = $('summary');
  box.innerHTML = '';
  const h = document.createElement('p');
  h.className = 'total';
  h.textContent = `${r.total} labels ready` + (r.skipped ? ` (${r.skipped} pages without a label removed)` : '');
  box.append(h);
  if ($('sortSku').checked) {
    const ul = document.createElement('ul');
    for (const { sku, count } of r.counts) {
      const li = document.createElement('li');
      const a = document.createElement('span');
      a.textContent = sku;
      const b = document.createElement('b');
      b.textContent = `× ${count}`;
      li.append(a, b);
      ul.append(li);
    }
    box.append(ul);
  }
  box.hidden = false;
}

/** PDF aate hi uske saare labels padho aur orders record karo (dobara upload karne par duplicate nahi banta). */
async function ingest(file) {
  const e = { state: 'reading', rows: [], added: 0, existed: 0, missing: 0, error: '' };
  reads.set(file, e);
  renderList();
  try {
    const pages = await readPages(await file.arrayBuffer());
    const anyLabel = pages.some((p) => p.hasLabel);
    const orders = [];
    pages.forEach((p, i) => {
      if (anyLabel && !p.hasLabel) return; // label ke bina page (jaise alag invoice page)
      const o = labelToOrder(p);
      if (o) orders.push(o); else e.missing++;
      e.rows.push({ page: i + 1, ...p });
    });
    if (orders.length) {
      const r = await saveOrders(orders);
      e.added = r.added;
      e.existed = r.updated;
    }
    e.state = 'done';
  } catch (err) {
    console.error(err);
    e.state = 'error';
    e.error = err.message || 'Could not read this file';
  }
  renderList();
  renderPanel();
}

setupDropzone($('dropzone'), $('file'), (picked) => {
  const { valid, rejected } = filterFiles(picked);
  files.push(...valid);
  renderList();
  status(rejected.join(' | '), rejected.length ? 'err' : '');
  (async () => { for (const f of valid) await ingest(f); })();
});

$('go').addEventListener('click', async () => {
  $('go').disabled = true;
  $('summary').hidden = true;
  try {
    const buffers = [];
    for (const f of files) buffers.push(await f.arrayBuffer());
    const r = await buildLabels(buffers, {
      sortBySku: $('sortSku').checked,
      readPages,
      onProgress: (i, n) => status(`Processing... ${i}/${n}`),
    });
    if (!r.total) throw new Error('No label found. Is this a Flipkart PDF?');
    downloadPdf(r.bytes, `flipkart-labels-${Date.now()}.pdf`);
    renderSummary(r);
    status('Done! Your download has started.', 'ok');
  } catch (e) {
    console.error(e);
    status(`Error: ${e.message}`, 'err');
  } finally {
    $('go').disabled = files.length === 0;
  }
});