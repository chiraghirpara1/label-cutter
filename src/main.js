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
let files = [];

function status(msg, type = '') {
  $('status').textContent = msg;
  $('status').className = `status ${type}`;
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
    const rm = document.createElement('button');
    rm.type = 'button';
    rm.textContent = '✕';
    rm.title = 'Remove';
    rm.onclick = () => { files.splice(i, 1); renderList(); };
    li.append(name, size, rm);
    list.append(li);
  });
  $('go').disabled = files.length === 0;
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

setupDropzone($('dropzone'), $('file'), (picked) => {
  const { valid, rejected } = filterFiles(picked);
  files.push(...valid);
  renderList();
  status(rejected.join(' | '), rejected.length ? 'err' : '');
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
    let recorded = 0;
    try {
      const res = await saveOrders(r.entries.map(labelToOrder).filter(Boolean));
      recorded = res.added;
    } catch (err) { console.error(err); }
    status(`Done! Your download has started. ${recorded} new orders recorded in Accounts.`, 'ok');
  } catch (e) {
    console.error(e);
    status(`Error: ${e.message}`, 'err');
  } finally {
    $('go').disabled = files.length === 0;
  }
});
