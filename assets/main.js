// Viewer page: ?p=PART-ID&r=REV  (also accepts #p=PART-ID)
import { ModelViewer } from './viewer3d.js';
import { renderInfo, normalizePart, TYPE_LABEL } from './part-view.js';
import { esc, len, getUnit, setUnit } from './format.js';
import { SHOP_NAME, SHOP_LINE, LOGO, LOGO_DARK } from './config.js';

const app = document.getElementById('app');
const ICON = {
  measure: '<svg viewBox="0 0 24 24"><path d="M3 17 17 3l4 4L7 21z"/><path d="m7 13 2 2m1-5 2 2m1-5 2 2"/></svg>',
  iso: '<svg viewBox="0 0 24 24"><path d="m12 3 8 4.5v9L12 21l-8-4.5v-9z"/><path d="m4 7.5 8 4.5 8-4.5M12 12v9"/></svg>',
  front: '<svg viewBox="0 0 24 24"><rect x="5" y="5" width="14" height="14"/><path d="M5 12h14" opacity=".35"/></svg>',
  top: '<svg viewBox="0 0 24 24"><path d="m3 9 9-5 9 5-9 5z"/></svg>',
  side: '<svg viewBox="0 0 24 24"><rect x="8" y="4" width="8" height="16"/></svg>',
  expand: '<svg viewBox="0 0 24 24"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>',
  play: '<svg viewBox="0 0 24 24"><path d="M7 4v16l13-8z"/></svg>',
};

function params() {
  const q = new URLSearchParams(location.search);
  const h = new URLSearchParams(location.hash.replace(/^#/, ''));
  return { id: (q.get('p') || h.get('p') || '').trim(), rev: (q.get('r') || h.get('r') || '').trim() };
}

function partPath(id) { return `parts/${encodeURIComponent(id)}/`; }

function topBar(extra = '') {
  const logo = LOGO
    ? `<img class="logo-light" src="${esc(LOGO)}" alt="${esc(SHOP_NAME)}" width="97" height="30">${LOGO_DARK ? `<img class="logo-dark" src="${esc(LOGO_DARK)}" alt="" width="97" height="30">` : ''}`
    : esc(SHOP_NAME);
  return `<header class="topbar"><a class="brand" href="./" aria-label="${esc(SHOP_NAME)} home">${logo}</a><div class="topbar-r">${extra}</div></header>`;
}

function unitToggle() {
  const u = getUnit();
  return `<div class="seg" role="group" aria-label="Units"><button data-unit="in" aria-pressed="${u === 'in'}">in</button><button data-unit="mm" aria-pressed="${u === 'mm'}">mm</button></div>`;
}

// ---------------- home / lookup ----------------
async function showHome(message = '') {
  document.title = SHOP_NAME;
  app.innerHTML = `${topBar()}
    <section class="home">
      <h1>Find a part</h1>
      <p class="lead">Scan the QR code on the drawing with your phone camera, or type the part number.</p>
      ${message ? `<p class="alert">${message}</p>` : ''}
      <form class="lookup" id="lookup"><label class="sr" for="q">Part number</label><input id="q" name="q" autocomplete="off" autocapitalize="characters" placeholder="Item code, e.g. ECO-T05" enterkeyhint="go"><button class="btn">Open</button></form>
      <ul class="plist" id="plist"><li class="hint">Loading parts…</li></ul>
    </section>
    <footer class="foot"><span class="foot-co"><b>${esc(SHOP_NAME)}</b>${SHOP_LINE ? ` · ${esc(SHOP_LINE)}` : ''}</span><a href="editor.html">Add or edit a part</a></footer>`;
  const list = document.getElementById('plist');
  const q = document.getElementById('q');
  let parts = [];
  try {
    const r = await fetch('parts/index.json', { cache: 'no-cache' });
    parts = r.ok ? await r.json() : [];
  } catch { parts = []; }
  const draw = () => {
    const s = q.value.trim().toLowerCase();
    const hits = parts.filter(p => !s || `${p.id} ${p.title}`.toLowerCase().includes(s));
    list.innerHTML = hits.length ? hits.map(p => `<li><a href="?p=${encodeURIComponent(p.id)}"><b>${esc(p.id)}</b><span>${esc(p.title || '')}</span><em>${p.rev ? 'Rev ' + esc(p.rev) : ''}</em><span class="chev">›</span></a></li>`).join('')
      : `<li class="hint">${parts.length ? 'No match. Press Open to try that part number.' : 'No part list yet.'}</li>`;
  };
  q.addEventListener('input', draw);
  document.getElementById('lookup').addEventListener('submit', e => {
    e.preventDefault();
    const v = q.value.trim();
    if (v) location.search = `?p=${encodeURIComponent(v)}`;
  });
  draw();
}

// ---------------- part page ----------------
async function showPart(id, drawingRev) {
  app.innerHTML = `${topBar()}<p class="loading">Loading ${esc(id)}…</p>`;
  let raw;
  try {
    const r = await fetch(partPath(id) + 'part.json', { cache: 'no-cache' });
    if (!r.ok) throw new Error(r.status);
    raw = await r.json();
  } catch {
    return showHome(`Part <b>${esc(id)}</b> was not found. Check the number or ask the office to upload it.`);
  }
  const part = normalizePart(raw);
  const base = partPath(id);
  const files = {
    drawing: part.drawing ? base + encodeURI(part.drawing) : '',
    model: part.model ? base + encodeURI(part.model) : '',
  };
  document.title = `${part.id || id}${part.rev ? ' Rev ' + part.rev : ''} · ${part.title || SHOP_NAME}`;

  const revWarn = drawingRev && part.rev && drawingRev.toUpperCase() !== String(part.rev).toUpperCase()
    ? `<div class="revwarn" role="alert"><b>Revision mismatch.</b> Your drawing is Rev ${esc(drawingRev)}, but the latest is Rev ${esc(part.rev)}. Check with the office before building.</div>` : '';

  app.innerHTML = `${topBar(unitToggle())}
    <div class="part">
      <div class="part-head">
        <div class="tb-row">
          <div class="tb-cell tb-code"><span class="tb-label">Item code</span><h1 class="pn">${esc(part.id || id)}</h1></div>
          ${part.qty ? `<div class="tb-cell"><span class="tb-label">Qty</span><b class="tb-val">${esc(part.qty)}</b></div>` : ''}
          ${part.rev ? `<div class="tb-cell"><span class="tb-label">Rev</span><span class="rev">${esc(part.rev)}</span></div>` : ''}
        </div>
        ${part.title ? `<div class="tb-title"><span class="tb-label">Title</span><p class="ptitle">${esc(part.title)}</p></div>` : ''}
        ${TYPE_LABEL[part.type] ? `<p class="pmeta">${esc(TYPE_LABEL[part.type])}</p>` : ''}
        ${revWarn}
      </div>
      <div class="stage" id="stage">
        <div class="viewport" id="viewport">
          <div class="vp-size" id="vpSize"></div>
          <div class="mbar" id="mbar" hidden></div>
          <div class="vp-msg" id="vpMsg">${files.model ? 'Loading 3D model…' : 'No 3D model uploaded for this part.'}</div>
          ${part.animation ? `<div class="anim" id="anim" hidden><video id="video" src="${esc(base + encodeURI(part.animation))}" playsinline muted loop controls preload="none"></video></div>` : ''}
        </div>
        <div class="tools" role="toolbar" aria-label="3D view">
          <button class="tool" id="tMeasure" aria-pressed="false">${ICON.measure}<span>Measure</span></button>
          <button class="tool" data-view="iso">${ICON.iso}<span>3D</span></button>
          <button class="tool" data-view="front">${ICON.front}<span>Front</span></button>
          <button class="tool" data-view="top">${ICON.top}<span>Top</span></button>
          <button class="tool" data-view="right">${ICON.side}<span>Side</span></button>
          ${part.animation ? `<button class="tool" id="tAnim" aria-pressed="false">${ICON.play}<span>Video</span></button>` : ''}
          <button class="tool" id="tExpand" aria-pressed="false">${ICON.expand}<span>Full</span></button>
        </div>
      </div>
      <div class="info" id="info"></div>
    </div>`;

  const info = document.getElementById('info');
  const drawInfo = () => { info.innerHTML = renderInfo(raw, { files }); };
  drawInfo();

  const vp = document.getElementById('viewport');
  const mbar = document.getElementById('mbar');
  const sizeEl = document.getElementById('vpSize');
  let size = null;
  const drawSize = () => { if (size) sizeEl.innerHTML = `Overall <b>${len(size.x)} × ${len(size.z)} × ${len(size.y)}</b>`; };

  let viewer;
  try {
    viewer = new ModelViewer(vp, { format: d => len(d), onMeasureChange: s => drawMeasure(s) });
    window.fabViewer = viewer; // handy for debugging from the browser console
  } catch (e) {
    document.getElementById('vpMsg').textContent = '3D view is not supported on this device.';
  }

  function drawMeasure(s) {
    const btn = document.getElementById('tMeasure');
    btn.setAttribute('aria-pressed', s.measuring);
    mbar.hidden = !s.measuring && !s.count;
    let text;
    if (s.measuring && s.waitingFor === 2) text = '<span class="mb-step">Now tap the second point</span>';
    else if (s.last) {
      const L = s.last;
      text = `<span class="mb-val">${len(L.distance)}</span><span class="mb-sub">${getUnit() === 'mm' ? (L.distance).toFixed(3) + '"' : (L.distance * 25.4).toFixed(1) + ' mm'} · X ${len(L.dx)} · Y ${len(L.dy)} · Z ${len(L.dz)}</span>`;
    } else text = '<span class="mb-step">Tap a corner or edge to start</span>';
    mbar.innerHTML = `<div class="mb-text">${text}</div><div class="mb-btns">${s.count || s.waitingFor === 2 ? '<button data-m="undo">Undo</button><button data-m="clear">Clear</button>' : ''}<button data-m="done" class="mb-done">${s.measuring ? 'Done' : 'Hide'}</button></div>`;
  }

  mbar.addEventListener('click', e => {
    const m = e.target.closest('button')?.dataset.m;
    if (m === 'undo') viewer.undo();
    if (m === 'clear') viewer.clearMeasures();
    if (m === 'done') { if (viewer.measuring) viewer.setMeasuring(false); else viewer.clearMeasures(); }
  });

  if (viewer && files.model) {
    viewer.load(files.model, { name: part.model, modelUnits: part.modelUnits || 'in', upAxis: part.upAxis || 'y' })
      .then(r => { size = r.size; drawSize(); document.getElementById('vpMsg').remove(); })
      .catch(e => { document.getElementById('vpMsg').textContent = e.message; });
  }

  document.querySelector('.tools').addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b || !viewer) return;
    if (b.dataset.view) { closeAnim(); viewer.setView(b.dataset.view); }
    if (b.id === 'tMeasure') { closeAnim(); viewer.setMeasuring(!viewer.measuring); }
    if (b.id === 'tExpand') {
      const on = document.body.classList.toggle('expanded');
      b.setAttribute('aria-pressed', on);
      setTimeout(() => viewer.setView('iso', false), 60);
    }
    if (b.id === 'tAnim') {
      const a = document.getElementById('anim'), v = document.getElementById('video');
      a.hidden = !a.hidden; b.setAttribute('aria-pressed', !a.hidden);
      if (!a.hidden) { viewer.setMeasuring(false); v.play().catch(() => {}); } else v.pause();
    }
  });
  function closeAnim() {
    const a = document.getElementById('anim');
    if (a && !a.hidden) { a.hidden = true; document.getElementById('video').pause(); document.getElementById('tAnim').setAttribute('aria-pressed', 'false'); }
  }

  document.querySelector('.seg').addEventListener('click', e => {
    const u = e.target.closest('button')?.dataset.unit;
    if (!u) return;
    setUnit(u);
    document.querySelectorAll('.seg button').forEach(b => b.setAttribute('aria-pressed', b.dataset.unit === u));
    drawInfo(); drawSize();
    if (viewer) { viewer.redrawLabels(); viewer._emit(); }
  });
}

const { id, rev } = params();
if (id) showPart(id, rev); else showHome();
window.addEventListener("hashchange", () => { const p = params(); if (p.id) showPart(p.id, p.rev); else showHome(); });
