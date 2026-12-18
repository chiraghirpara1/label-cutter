import { requireLogin } from '../auth/guard.js';
await requireLogin();

import * as db from '../accounts/storage.js';
import { processScan, returnFor, dispatchFor, createUnknownReturn, createUnknownDispatch, dayOf } from '../accounts/scan.js';
import { esc, inr, PNAME } from '../accounts/views.js';

const $ = (s) => document.querySelector(s);
const state = {
  mode: 'dispatch', type: 'returned', cond: 'good', platform: 'auto',
  orders: [], costs: {}, prices: {}, charges: { meesho: { returned: 0, rto: 0 }, flipkart: { returned: 0, rto: 0 } },
  log: [], last: null,
};

const seg = (name, value, items) =>
  `<div class="seg">${items.map(([v, l]) => `<button type="button" data-seg="${name}" data-v="${v}" class="${value === v ? 'on' : ''}">${l}</button>`).join('')}</div>`;

// strict: jo parcel upload ki hui labels me nahi hai, uski entry apne aap nahi banti.
const ctx = () => { const now = new Date().toISOString(); return { ...state, now, today: dayOf(now), strict: true }; };

function toast(text, type = 'ok') {
  const t = $('#toast');
  t.textContent = text; t.className = `toast show ${type}`;
  clearTimeout(toast.t); toast.t = setTimeout(() => (t.className = 'toast'), 3000);
}

let ac;
function beep(ok) {
  try {
    ac ||= new AudioContext();
    const o = ac.createOscillator(); const g = ac.createGain();
    o.frequency.value = ok ? 880 : 220; g.gain.value = 0.15;
    o.connect(g); g.connect(ac.destination); o.start(); o.stop(ac.currentTime + (ok ? 0.12 : 0.35));
  } catch { /* sound optional */ }
  navigator.vibrate?.(ok ? 40 : [80, 60, 80]);
}

/* ---------- render ---------- */
function renderControls() {
  $('#modeBar').innerHTML = seg('mode', state.mode, [['dispatch', '✅ Delivered (parcel ready)'], ['return', '↩️ Return']]) +
    seg('platform', state.platform, [['auto', 'Auto platform'], ['meesho', 'Meesho'], ['flipkart', 'Flipkart']]);
  $('#opts').innerHTML = state.mode === 'return'
    ? `<div class="toolbar"><span class="lbl">Type</span>${seg('type', state.type, [['returned', 'Customer return'], ['rto', 'RTO']])}
       <span class="lbl">Condition</span>${seg('cond', state.cond, [['good', 'Good'], ['damaged', 'Damaged'], ['missing', 'Missing item']])}</div>
       <p class="note">Damaged / missing adds the product cost as a loss, on top of the return charge.</p>`
    : '';
}

function renderToday() {
  const today = dayOf(new Date().toISOString());
  const dispatched = state.orders.filter((o) => o.dispatchedAt && dayOf(o.dispatchedAt) === today).length;
  const returned = state.orders.filter((o) => o.returnedAt && dayOf(o.returnedAt) === today);
  const charges = returned.reduce((t, o) => t + (o.returnCharge || 0) + (o.returnLoss || 0), 0);
  const waiting = state.orders.filter((o) => o.status === 'pending' && !o.dispatchedAt).length;
  const sales = state.orders.filter((o) => o.dispatchedAt && o.status === 'delivered' && dayOf(o.dispatchedAt) === today).reduce((t, o) => t + (o.amount || 0), 0);
  const k = (ic, l, v) => `<div class="kpi"><div class="ic">${ic}</div><div><small>${l}</small><b>${v}</b></div></div>`;
  $('#today').innerHTML = k('✅', 'Delivered today', dispatched) + k('💰', 'Sales today', inr(sales)) + k('⏳', 'Pending (not scanned)', waiting) + k('↩️', 'Returns today', returned.length) + k('💸', 'Return charges today', inr(charges));
}

function renderLog() {
  $('#log').innerHTML = state.log.length
    ? `<ul class="loglist">${state.log.slice(0, 40).map((e, i) => `<li class="${e.undone ? 'undone' : ''}"><span class="t">${esc(e.time)}</span><span>${e.kind === 'ok' ? '✅' : e.kind === 'warn' ? '⚠️' : '❌'}</span><span class="m">${esc(e.text)} · ${esc(e.msg)}</span>${e.kind === 'ok' && !e.undone ? `<button data-undo="${i}">Undo</button>` : ''}</li>`).join('')}</ul>`
    : '<p class="note">Nothing scanned yet.</p>';
}

function renderCharges() {
  const f = (p, t, label) => `<label class="field">${PNAME[p]} · ${label}<input type="number" min="0" step="1" inputmode="decimal" data-charge="${p}.${t}" value="${state.charges[p][t] || ''}" placeholder="₹ 0"></label>`;
  $('#charges').innerHTML = `<div class="chargegrid">${f('flipkart', 'returned', 'customer return')}${f('flipkart', 'rto', 'RTO')}${f('meesho', 'returned', 'customer return')}${f('meesho', 'rto', 'RTO')}</div>
    <p class="note">Enter the fee you actually pay per returned parcel (see your platform payment report). It is added automatically on every return scan. Once the real settlement report is imported for an order, that report is used instead.</p>`;
}

function renderResult() {
  const r = state.last;
  if (!r) { $('#result').innerHTML = ''; return; }
  const o = r.order;
  const bits = o ? [`Order <b>${esc(o.orderId)}</b>`, PNAME[o.platform], o.sku ? `<b>${esc(o.sku)}</b>` : 'SKU unknown', o.qty > 1 ? `Qty ${o.qty}` : '', esc(o.payment || '')].filter(Boolean) : [];
  const detail = o ? `<p>${bits.join(' · ')}</p>${o.awb ? `<p>AWB ${esc(o.awb)}${o.pincode ? ` · Pincode ${esc(o.pincode)}` : ''}${o.cpd ? ` · Deliver by ${esc(o.cpd)}` : ''}</p>` : ''}` : '';
  const scanned = r.kind === 'notfound' || r.kind === 'err' ? `<p>Scanned code: <b>${esc(r.text)}</b></p>` : '';
  let extra = '';
  if (r.kind === 'ok' && r.fee != null) extra = `<p>Return charge <b>${inr(r.fee)}</b>${r.loss ? ` + product loss <b>${inr(r.loss)}</b>` : ''} = <b>${inr(r.fee + r.loss)}</b></p>`;
  if (r.kind === 'ok' && r.price !== undefined) extra = r.price != null ? `<p>Price <b>${inr(r.price)}</b> applied</p>` : '<p>No price set for this SKU. Add it in Accounts → More → Prices & cost.</p>';
  if (r.kind === 'ok' && r.isNew && !o.sku) extra += '<p>This order was not in the system. Upload its label PDF in Label Cutter to fill the SKU.</p>';
  let actions = '';
  if (r.kind === 'notfound') {
    const c = r.candidates.map((x) => `<button class="btn ghost" data-link="${esc(x.key)}">${esc(x.orderId)}${x.sku ? ' · ' + esc(x.sku) : ''}</button>`).join('');
    const label = state.mode === 'return' ? 'Create return entry anyway' : 'Create order and mark Delivered anyway';
    actions = `${r.candidates.length ? '<p>Is it one of these? Tap to link this code to it:</p>' : ''}<div class="row">${c}</div>
      <div class="row">${r.plat || state.platform !== 'auto' ? `<button class="btn" data-create="1">${label}</button>` : '<span class="note">Choose Meesho or Flipkart above to create a new entry.</span>'}</div>
      <p class="note">Tip: type the last 4+ digits of the Order ID or AWB in the box and press Enter to find it.</p>`;
  }
  const icon = { ok: '✅', warn: '⚠️', err: '❌', notfound: '🔍' }[r.kind];
  $('#result').innerHTML = `<div class="card res ${r.kind}"><div class="ico">${icon}</div><div><h3>${esc(r.msg)}</h3>${detail}${scanned}${extra}${actions}</div></div>`;
}

function renderAll() { renderControls(); renderToday(); renderLog(); renderCharges(); renderResult(); }

/* ---------- logic glue ---------- */
async function commit(order) {
  await db.replaceOrder(order);
  const i = state.orders.findIndex((o) => o.key === order.key);
  if (i >= 0) state.orders[i] = order; else state.orders.push(order);
}

async function finish(r, text) {
  if (r.kind === 'ok') await commit(r.order);
  state.last = { ...r, text };
  if (r.kind !== 'notfound') state.log.unshift({ time: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' }), text, kind: r.kind, msg: r.msg, order: r.order, prev: r.prev, undone: false });
  beep(r.kind === 'ok');
  renderAll();
}

async function handle(raw) {
  const text = String(raw || '').trim();
  if (!text) return;
  try {
    const r = processScan(ctx(), text);
    if (r.kind !== 'ignore') await finish(r, text);
  } catch (e) { console.error(e); toast(e.message || 'Something went wrong', 'err'); }
}

async function undo(i) {
  const e = state.log[i];
  if (!e || e.undone) return;
  if (e.prev) await commit(e.prev);
  else { await db.deleteOrders([e.order.key]); state.orders = state.orders.filter((o) => o.key !== e.order.key); }
  e.undone = true; state.last = null;
  renderAll(); toast('Undone');
}

/* ---------- camera ---------- */
let stream, timer, lastCode = '', lastAt = 0;
async function toggleCam() {
  if (stream) { stream.getTracks().forEach((t) => t.stop()); clearInterval(timer); stream = null; $('#cam').hidden = true; $('#camBtn').textContent = '📷 Camera'; return; }
  if (!('BarcodeDetector' in window)) return toast('Camera scan needs Chrome on Android or desktop. On iPhone use a Bluetooth scanner or type the code.', 'err');
  try {
    const detector = new BarcodeDetector();
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
    const v = $('#cam'); v.srcObject = stream; v.hidden = false; await v.play();
    $('#camBtn').textContent = '⏹ Stop camera';
    timer = setInterval(async () => {
      try {
        const [c] = await detector.detect(v);
        if (c && (c.rawValue !== lastCode || Date.now() - lastAt > 4000)) { lastCode = c.rawValue; lastAt = Date.now(); handle(c.rawValue); }
      } catch { /* frame not ready */ }
    }, 300);
  } catch (e) { console.error(e); toast('Could not open the camera. Allow camera permission.', 'err'); }
}

/* ---------- events ---------- */
document.addEventListener('click', async (e) => {
  const sg = e.target.closest('[data-seg]');
  if (sg) { state[sg.dataset.seg] = sg.dataset.v; state.last = null; renderAll(); $('#scanInput').focus(); return; }
  const u = e.target.closest('[data-undo]'); if (u) return undo(+u.dataset.undo);
  const link = e.target.closest('[data-link]');
  if (link) {
    const order = state.orders.find((o) => o.key === link.dataset.link);
    const make = state.mode === 'return' ? returnFor : dispatchFor;
    return order && finish(make(order, ctx(), state.last.text), state.last.text);
  }
  if (e.target.closest('[data-create]')) {
    const plat = state.last.plat || state.platform;
    const make = state.mode === 'return' ? createUnknownReturn : createUnknownDispatch;
    return finish(make(ctx(), state.last.text, plat), state.last.text);
  }
  if (e.target.id === 'addBtn') { const i = $('#scanInput'); const v = i.value; i.value = ''; i.focus(); return handle(v); }
  if (e.target.id === 'camBtn') return toggleCam();
  if (!e.target.closest('input,select,button,a,label,video')) $('#scanInput').focus();
});

$('#scanInput').addEventListener('keydown', (e) => {
  if (e.key !== 'Enter') return;
  e.preventDefault();
  const v = e.target.value; e.target.value = '';
  handle(v);
});

document.addEventListener('change', async (e) => {
  const c = e.target.dataset.charge;
  if (!c) return;
  const [p, t] = c.split('.');
  state.charges[p][t] = Math.max(0, parseFloat(e.target.value) || 0);
  await db.kvSet('charges', state.charges); toast('Charge saved');
});

/* ---------- start ---------- */
(async () => {
  try {
    state.orders = await db.allOrders();
    state.costs = (await db.kvGet('costs')) || {};
    state.prices = (await db.kvGet('prices')) || {};
    const saved = await db.kvGet('charges');
    if (saved) for (const p of ['meesho', 'flipkart']) state.charges[p] = { ...state.charges[p], ...(saved[p] || {}) };
  } catch (e) { console.error(e); toast('Browser storage is not available', 'err'); }
  renderAll();
  $('#scanInput').focus();
})();