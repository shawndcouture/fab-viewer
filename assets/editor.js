// Part editor: builds part.json, previews the model, makes the QR code and a zip to upload.
import { ModelViewer } from './viewer3d.js';
import { renderInfo } from './part-view.js';
import { esc, len, GAUGES, guessGaugeTable, decimal } from './format.js';
import { SHOP_NAME, SITE_URL } from './config.js';

const $ = id => document.getElementById(id);
const form = $('form');
$('brand').setAttribute('aria-label', `${SHOP_NAME} home`);
$('brand').querySelector('img').alt = SHOP_NAME;

const LISTS = {
  bends: { cols: [['angle', 'num', '90'], ['direction', ['UP', 'DOWN']], ['radius', 'len', '.125'], ['note', 'text', '']], blank: () => ({ angle: 90, direction: 'UP', radius: '', note: '' }) },
  cutList: { cols: [['item', 'num', ''], ['qty', 'num', '1'], ['description', 'text', '2 x 2 x 11 GA sq tube'], ['length', 'len', '24'], ['angle1', 'num', '0'], ['angle2', 'num', '0'], ['note', 'text', '']], blank: () => ({ item: '', qty: 1, description: '', length: '', angle1: 0, angle2: 0, note: '' }) },
  components: { cols: [['qty', 'num', '1'], ['id', 'text', 'BRK-1001'], ['description', 'text', ''], ['note', 'text', '']], blank: () => ({ qty: 1, id: '', description: '', note: '' }) },
};

let part = blankPart();
let files = { model: null, animation: null, drawing: null };   // new File objects to include in the zip
let existing = false;                                           // loaded from the site?

function blankPart() {
  return { id: '', title: '', rev: 'A', type: 'sheet', qty: '', units: 'in', model: '', modelUnits: 'in', upAxis: 'y', material: '', gauge: '', thickness: '', blank: { length: '', width: '' }, bends: [], cutList: [], components: [], weld: '', finish: '', notes: '', animation: '', drawing: '' };
}

// ---------- length parsing: 6.79 · 6 13/16 · 6-13/16 · 13/16 · 172.5mm · 6.5" ----------
export function parseLen(s) {
  if (s == null) return '';
  let t = String(s).trim().replace(/["”″]|in(ch(es)?)?$/gi, '').trim();
  if (!t) return '';
  const mm = /^(-?[\d.]+)\s*mm$/i.exec(t);
  if (mm) return round(+mm[1] / 25.4);
  const fr = /^(?:(\d+)[\s-]+)?(\d+)\/(\d+)$/.exec(t);
  if (fr) return round((+(fr[1] || 0)) + +fr[2] / +fr[3]);
  const n = parseFloat(t);
  return isNaN(n) ? '' : round(n);
}
const round = v => Math.round(v * 10000) / 10000;
const numOrBlank = v => (v === '' || v == null || isNaN(v) ? '' : +v);

// ---------- form <-> state ----------
function getPath(o, path) { return path.split('.').reduce((a, k) => (a ? a[k] : undefined), o); }
function setPath(o, path, v) { const ks = path.split('.'); const last = ks.pop(); const t = ks.reduce((a, k) => (a[k] ??= {}), o); t[last] = v; }

function fillForm() {
  form.querySelectorAll('[data-k]').forEach(el => {
    let v = getPath(part, el.dataset.k);
    if (el.dataset.k === 'notes' && Array.isArray(v)) v = v.join('\n');
    el.value = v ?? '';
  });
  for (const name of Object.keys(LISTS)) drawList(name);
}

function drawList(name) {
  const tb = $(name + 'Tbl').querySelector('tbody');
  const { cols } = LISTS[name];
  tb.innerHTML = part[name].map((row, i) => `<tr>${name === 'bends' ? `<td class="n">${i + 1}</td>` : ''}${cols.map(([k, type, ph]) => {
    const v = row[k] ?? '';
    if (Array.isArray(type)) return `<td><select data-list="${name}" data-i="${i}" data-c="${k}">${type.map(o => `<option${o === v ? ' selected' : ''}>${o}</option>`).join('')}</select></td>`;
    return `<td class="c-${k}"><input data-list="${name}" data-i="${i}" data-c="${k}" ${type === 'text' ? '' : 'inputmode="decimal"'} ${type === 'len' ? 'data-len' : ''} value="${esc(v)}" placeholder="${esc(ph)}"></td>`;
  }).join('')}<td><button type="button" class="x-btn" data-del="${name}" data-i="${i}" aria-label="Remove row">×</button></td></tr>`).join('')
    || `<tr><td colspan="${cols.length + 2}" class="empty">None</td></tr>`;
}

form.addEventListener('input', e => {
  const el = e.target;
  if (el.dataset.k) {
    setPath(part, el.dataset.k, el.value);
    if (el.dataset.k === 'gauge' || el.dataset.k === 'material') autoThickness(el.dataset.k === 'gauge');
  } else if (el.dataset.list) {
    part[el.dataset.list][+el.dataset.i][el.dataset.c] = el.value;
  } else return;
  schedule();
});

// Tidy fractions / mm into decimal inches when leaving a length box.
form.addEventListener('change', e => {
  const el = e.target;
  if (!el.hasAttribute('data-len') || el.value.trim() === '') return;
  const v = parseLen(el.value);
  if (v === '') { el.classList.add('bad'); return; }
  el.classList.remove('bad');
  el.value = v;
  el.dispatchEvent(new Event('input', { bubbles: true }));
});

form.addEventListener('click', e => {
  const add = e.target.closest('[data-add]')?.dataset.add;
  const del = e.target.closest('[data-del]');
  if (add) { part[add].push(LISTS[add].blank()); drawList(add); schedule(); $(add + 'Tbl').querySelector('tbody tr:last-child input')?.focus(); }
  if (del) { part[del.dataset.del].splice(+del.dataset.i, 1); drawList(del.dataset.del); schedule(); }
});

function autoThickness(fromGauge) {
  const m = /^(\d+)\s*(ga|gauge)?$/i.exec(String(part.gauge).trim());
  const plate = /^([\d\s/.-]+)"?\s*plate/i.exec(String(part.gauge).trim());
  let t = '';
  if (m) t = GAUGES[guessGaugeTable(part.material)][m[1]] ?? '';
  else if (plate) t = parseLen(plate[1]);
  if (t !== '' && (fromGauge || part.thickness === '' || part.thickness == null || Object.values(GAUGES).some(g => Object.values(g).includes(+part.thickness)))) {
    part.thickness = t;
    form.querySelector('[data-k="thickness"]').value = t;
  }
}

// ---------- cut list paste ----------
$('pasteBtn').addEventListener('click', () => {
  const rows = parseCutList($('pasteBox').value);
  if (!rows.length) { $('pasteStatus').textContent = 'Could not find any rows. Copy the table cells from Excel and paste again.'; return; }
  part.cutList = rows; drawList('cutList'); schedule();
  $('pasteStatus').textContent = `Imported ${rows.length} line${rows.length > 1 ? 's' : ''}. Check the lengths below.`;
});

export function parseCutList(text) {
  const lines = String(text).split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  if (!lines.length) return [];
  const split = l => (l.includes('\t') ? l.split('\t') : l.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/)).map(c => c.replace(/^"|"$/g, '').trim());
  let cols = { item: 0, qty: 1, description: 2, length: 3, angle1: 4, angle2: 5 };
  const head = split(lines[0]).map(h => h.toUpperCase());
  let start = 0;
  if (head.some(h => /QTY|QUANTITY|LENGTH|DESCRIPTION/.test(h))) {
    start = 1; cols = {};
    head.forEach((h, i) => {
      if (/ITEM/.test(h)) cols.item ??= i;
      else if (/QTY|QUANTITY/.test(h)) cols.qty ??= i;
      else if (/DESC/.test(h)) cols.description ??= i;
      else if (/LENGTH/.test(h)) cols.length ??= i;
      else if (/ANGLE\s*1/.test(h)) cols.angle1 ??= i;
      else if (/ANGLE\s*2/.test(h)) cols.angle2 ??= i;
    });
  }
  const out = [];
  for (const l of lines.slice(start)) {
    const c = split(l);
    const g = k => (cols[k] != null ? c[cols[k]] ?? '' : '');
    const row = { item: g('item'), qty: parseFloat(g('qty')) || 1, description: g('description'), length: parseLen(g('length')), angle1: parseFloat(g('angle1')) || 0, angle2: parseFloat(g('angle2')) || 0, note: '' };
    if (row.description || row.length !== '') out.push(row);
  }
  return out;
}

// ---------- the part.json we publish ----------
function cleanId(s) { return String(s || '').trim().replace(/[\\/:*?"<>|#%&\s]+/g, '-').replace(/^-+|-+$/g, ''); }

function buildJson() {
  const p = part;
  const o = { id: cleanId(p.id), title: p.title.trim(), rev: String(p.rev).trim(), type: p.type };
  if (p.qty !== '') o.qty = +p.qty || p.qty;
  o.units = 'in';
  if (p.model) { o.model = p.model; o.modelUnits = p.modelUnits; if (p.upAxis !== 'y') o.upAxis = p.upAxis; }
  if (p.material) o.material = p.material.trim();
  if (p.gauge) o.gauge = p.gauge.trim();
  if (p.thickness !== '') o.thickness = numOrBlank(parseLen(p.thickness));
  const bl = numOrBlank(parseLen(p.blank?.length)), bw = numOrBlank(parseLen(p.blank?.width));
  if (bl !== '' || bw !== '') o.blank = { length: bl, width: bw };
  const bends = p.bends.filter(b => b.angle !== '').map(b => ({ angle: +b.angle, direction: b.direction, ...(parseLen(b.radius) !== '' ? { radius: parseLen(b.radius) } : {}), ...(b.note ? { note: b.note } : {}) }));
  if (bends.length) o.bends = bends;
  const cuts = p.cutList.filter(c => c.description || c.length !== '').map(c => ({ ...(c.item !== '' ? { item: isNaN(c.item) ? c.item : +c.item } : {}), qty: +c.qty || 1, description: c.description, length: numOrBlank(parseLen(c.length)), angle1: +c.angle1 || 0, angle2: +c.angle2 || 0, ...(c.note ? { note: c.note } : {}) }));
  if (cuts.length) o.cutList = cuts;
  const comps = p.components.filter(c => c.id || c.description).map(c => ({ qty: +c.qty || 1, ...(c.id ? { id: cleanId(c.id) } : {}), description: c.description, ...(c.note ? { note: c.note } : {}) }));
  if (comps.length) o.components = comps;
  if (p.weld?.trim()) o.weld = p.weld.trim();
  if (p.finish?.trim()) o.finish = p.finish.trim();
  const notes = (Array.isArray(p.notes) ? p.notes : String(p.notes).split('\n')).map(s => s.trim()).filter(Boolean);
  if (notes.length) o.notes = notes;
  if (p.animation) o.animation = p.animation;
  if (p.drawing) o.drawing = p.drawing;
  o.updated = new Date().toISOString().slice(0, 10);
  return o;
}

// ---------- preview ----------
let viewer = null, timer = 0;
function schedule() { clearTimeout(timer); timer = setTimeout(update, 150); }

function update() {
  const j = buildJson();
  $('pvId').textContent = j.id || '—';
  $('pvRev').hidden = !j.rev; $('pvRev').textContent = 'Rev ' + j.rev;
  $('pvTitle').textContent = j.title;
  $('pvInfo').innerHTML = renderInfo(j, { partHref: () => '#' });
  drawQr();
}

async function loadModel(source, name) {
  try {
    viewer ??= new ModelViewer($('pvViewport'), { format: d => len(d) });
    $('pvMsg').hidden = false; $('pvMsg').textContent = 'Loading model…';
    const r = await viewer.load(source, { name, modelUnits: part.modelUnits, upAxis: part.upAxis });
    $('pvMsg').hidden = true;
    const s = r.size;
    $('pvSize').innerHTML = `Overall <b>${len(s.x)} × ${len(s.z)} × ${len(s.y)}</b>`;
    const big = Math.max(s.x, s.y, s.z);
    let warn = '';
    if (big > 400) warn = ' This looks too big. Was it exported in mm? Change "Exported in".';
    if (big < 0.3) warn = ' This looks too small. Check "Exported in".';
    $('modelStatus').innerHTML = `Model size <b>${decimal(s.x)} × ${decimal(s.z)} × ${decimal(s.y)} in</b> (${r.triangles.toLocaleString()} triangles). Check this matches your part.${warn ? `<br><span class="warn">${warn}</span>` : ''}`;
  } catch (e) {
    $('pvMsg').hidden = false; $('pvMsg').textContent = e.message;
    $('modelStatus').textContent = e.message;
  }
}

let modelSource = null; // { buf, name } or { url, name }
$('modelFile').addEventListener('change', async e => {
  const f = e.target.files[0];
  if (!f) return;
  const ext = f.name.split('.').pop().toLowerCase();
  files.model = f;
  part.model = 'model.' + ext;
  const buf = await f.arrayBuffer();
  modelSource = { buf, name: f.name };
  const isBinaryStl = buf.byteLength >= 84 && 84 + 50 * new DataView(buf).getUint32(80, true) === buf.byteLength;
  const asciiTip = ext === 'stl' && !isBinaryStl;
  if (f.size > 40e6) alertStatus('modelStatus', `This file is ${(f.size / 1e6).toFixed(0)} MB, which is slow on phones. Try a coarser STL resolution.`);
  await loadModel(buf.slice(0), f.name);
  if (asciiTip) $('modelStatus').insertAdjacentHTML('beforeend', '<br>Tip: this is a text (ASCII) STL. Exporting as Binary makes it about 5× smaller.');
  update();
});
form.querySelector('[data-k="modelUnits"]').addEventListener('change', reloadModel);
form.querySelector('[data-k="upAxis"]').addEventListener('change', reloadModel);
function reloadModel() {
  if (!modelSource) return;
  if (modelSource.buf) loadModel(modelSource.buf.slice(0), modelSource.name); else loadModel(modelSource.url, modelSource.name);
}
function alertStatus(id, msg) { $(id).innerHTML = `<span class="warn">${esc(msg)}</span>`; }

$('animFile').addEventListener('change', e => {
  const f = e.target.files[0]; if (!f) return;
  files.animation = f; part.animation = 'animation.' + f.name.split('.').pop().toLowerCase();
  $('extraStatus').textContent = `Video: ${f.name} (${(f.size / 1e6).toFixed(1)} MB)` + (f.size > 25e6 ? ' — large; GitHub web upload is limited to 25 MB per file.' : '');
  update();
});
$('pdfFile').addEventListener('change', e => {
  const f = e.target.files[0]; if (!f) return;
  files.drawing = f; part.drawing = 'drawing.pdf';
  $('extraStatus').textContent = `Drawing: ${f.name}`;
  update();
});

// ---------- load / new ----------
$('loadBtn').addEventListener('click', async () => {
  const id = cleanId($('loadId').value);
  if (!id) return;
  const st = $('loadStatus');
  st.textContent = 'Loading…';
  try {
    const r = await fetch(`parts/${encodeURIComponent(id)}/part.json`, { cache: 'no-cache' });
    if (!r.ok) throw new Error();
    const j = await r.json();
    part = { ...blankPart(), ...j, blank: { length: j.blank?.length ?? '', width: j.blank?.width ?? '' }, notes: (j.notes || []).join('\n'), bends: j.bends || [], cutList: j.cutList || [], components: j.components || [] };
    if (j.units === 'mm') st.textContent = 'Note: this part was saved in mm; values are shown as saved.';
    files = { model: null, animation: null, drawing: null };
    existing = true;
    fillForm(); update();
    st.textContent = `Loaded ${id}. Change what you need, bump the revision, then download the package. Existing model and files are kept unless you pick new ones.`;
    if (j.model) { modelSource = { url: `parts/${encodeURIComponent(id)}/${encodeURI(j.model)}`, name: j.model }; loadModel(modelSource.url, j.model); }
  } catch {
    st.textContent = `Couldn't find ${id} on this site. (Loading only works when the editor is opened from your website.)`;
  }
});
$('newBtn').addEventListener('click', () => {
  part = blankPart(); files = { model: null, animation: null, drawing: null }; existing = false; modelSource = null;
  form.querySelectorAll('input[type=file]').forEach(i => { i.value = ''; });
  if (viewer) viewer.clearModel();
  $('pvMsg').hidden = false; $('pvMsg').textContent = 'Add a model file to see it here.'; $('pvSize').textContent = '';
  $('modelStatus').textContent = ''; $('loadStatus').textContent = 'Started a new blank part.';
  fillForm(); update();
});

// ---------- QR ----------
function siteBase() {
  let b = $('siteUrl').value.trim();
  if (!b) return '';
  if (!/^https?:\/\//i.test(b)) b = 'https://' + b;
  if (!b.endsWith('/')) b = b.replace(/\/[^/]*\.html?$/i, '/');
  if (!b.endsWith('/')) b += '/';
  return b;
}
function partUrl(j) {
  const base = siteBase();
  if (!base || !j.id) return '';
  return `${base}?p=${encodeURIComponent(j.id)}${j.rev ? `&r=${encodeURIComponent(j.rev)}` : ''}`;
}

function drawQr() {
  const j = buildJson();
  const url = partUrl(j);
  const c = $('qr'), x = c.getContext('2d');
  const W = c.width, H = c.height;
  x.fillStyle = '#fff'; x.fillRect(0, 0, W, H);
  $('qrUrl').textContent = url || (j.id ? 'Enter your site address above.' : 'Enter a part number to make the QR code.');
  $('dlQr').disabled = !url; $('dlZip').disabled = !j.id;
  if (!url) { x.fillStyle = '#c8cdd3'; x.font = '600 28px Barlow, sans-serif'; x.textAlign = 'center'; x.fillText('QR code appears here', W / 2, W / 2); return; }
  const qr = qrcode(0, 'Q');
  qr.addData(url); qr.make();
  const n = qr.getModuleCount(), quiet = 4;
  const cell = Math.floor(W / (n + quiet * 2));
  const off = Math.floor((W - cell * n) / 2);
  x.fillStyle = '#000';
  for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (qr.isDark(r, k)) x.fillRect(off + k * cell, off + r * cell, cell, cell);
  x.textAlign = 'center';
  x.font = '700 50px "Barlow Condensed", Barlow, Arial, sans-serif';
  const label = `${j.id}${j.rev ? '  REV ' + j.rev.toUpperCase() : ''}`;
  fitText(x, label, W / 2, W + 26, W - 40, 50);
  x.font = '600 26px Barlow, Arial, sans-serif';
  x.fillText('SCAN FOR 3D MODEL', W / 2, W + 68);
}
function fitText(x, text, cx, y, maxW, size) {
  let s = size;
  while (s > 18 && x.measureText(text).width > maxW) { s -= 2; x.font = x.font.replace(/\d+px/, s + 'px'); }
  x.fillText(text, cx, y);
}

function canvasBlob() { return new Promise(r => $('qr').toBlob(r, 'image/png')); }
function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

$('dlQr').addEventListener('click', async () => {
  const j = buildJson();
  download(await canvasBlob(), `qr-${j.id}${j.rev ? '-rev' + j.rev : ''}.png`);
});

$('dlZip').addEventListener('click', async () => {
  const j = buildJson();
  const st = $('pubStatus');
  if (!j.id) { st.textContent = 'Enter a part number first.'; return; }
  if (!j.model && !files.model) st.textContent = 'No 3D model added — the page will show info only.';
  const zip = new JSZip();
  const dir = zip.folder('parts').folder(j.id);
  dir.file('part.json', JSON.stringify(j, null, 2));
  if (files.model) dir.file(j.model, files.model);
  if (files.animation) dir.file(j.animation, files.animation);
  if (files.drawing) dir.file(j.drawing, files.drawing);
  if (partUrl(j)) dir.file(`qr-${j.id}${j.rev ? '-rev' + j.rev : ''}.png`, await canvasBlob());
  // keep the site's part list up to date
  let index = [];
  try { const r = await fetch('parts/index.json', { cache: 'no-cache' }); if (r.ok) index = await r.json(); } catch { /* opened from disk */ }
  index = index.filter(e => e.id !== j.id);
  index.push({ id: j.id, title: j.title, rev: j.rev, type: j.type, updated: j.updated });
  index.sort((a, b) => String(a.id).localeCompare(String(b.id), undefined, { numeric: true }));
  zip.folder('parts').file('index.json', JSON.stringify(index, null, 2));
  const blob = await zip.generateAsync({ type: 'blob' });
  download(blob, `${j.id}${j.rev ? '-rev' + j.rev : ''}.zip`);
  st.textContent = `Saved ${j.id}${j.rev ? '-rev' + j.rev : ''}.zip. Upload its "parts" folder to your site.` + (existing && !files.model ? ' (Existing model kept on the site.)' : '');
});

// ---------- start ----------
let defaultSite = SITE_URL;
try { defaultSite = localStorage.getItem('fab.site') || SITE_URL; } catch { /* ignore */ }
if (!defaultSite && /^https?:/.test(location.protocol) && !/^(localhost|127\.)/.test(location.hostname)) defaultSite = location.href.replace(/[^/]*$/, '');
$('siteUrl').value = defaultSite;
$('siteUrl').addEventListener('input', () => { try { localStorage.setItem('fab.site', $('siteUrl').value.trim()); } catch { /* ignore */ } drawQr(); });
fillForm(); update();
const pre = new URLSearchParams(location.search).get('p');
if (pre) { $('loadId').value = pre; $('loadBtn').click(); }
document.fonts?.ready.then(drawQr);
