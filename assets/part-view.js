// Renders the fabrication info for a part (used by the viewer page and the editor preview).
import { esc, len, lenSub, decimal, toInches, getUnit } from './format.js';

const num = v => v !== null && v !== undefined && v !== '' && !isNaN(v);

// Normalise a part.json object so every length is in inches.
export function normalizePart(raw) {
  const p = structuredClone(raw || {});
  const u = p.units === 'mm' ? 'mm' : 'in';
  const L = v => toInches(v, u);
  p.thickness = L(p.thickness);
  if (p.blank) p.blank = { length: L(p.blank.length), width: L(p.blank.width) };
  p.bends = (p.bends || []).map(b => ({ ...b, radius: L(b.radius) }));
  p.cutList = (p.cutList || []).map(c => ({ ...c, length: L(c.length) }));
  p.components = p.components || [];
  // Size variants of the same base code: [{ code, models: [...], blank: {length, width} | null, current }]
  p.sizes = (p.sizes || []).map(s => ({ ...s, models: s.models || [], blank: s.blank ? { length: L(s.blank.length), width: L(s.blank.width) } : null }));
  p.notes = Array.isArray(p.notes) ? p.notes : String(p.notes || '').split('\n');
  p.notes = p.notes.map(s => String(s).trim()).filter(Boolean);
  return p;
}

export const TYPE_LABEL = { sheet: 'Sheet metal part', weldment: 'Weldment', part: 'Part', assembly: 'Assembly' };

function tile(label, main, sub = '', cls = '') {
  return `<div class="tile ${cls}"><div class="tile-label">${esc(label)}</div><div class="tile-main">${main}</div>${sub ? `<div class="tile-sub">${sub}</div>` : ''}</div>`;
}

// A little drawing of a saw-cut piece with its end angles.
function cutSketch(a1, a2) {
  const W = 132, H = 18, k = H; // 45° = one bar-height of run
  const r1 = num(a1) && +a1 ? Math.tan(+a1 * Math.PI / 180) * k : 0;
  const r2 = num(a2) && +a2 ? Math.tan(+a2 * Math.PI / 180) * k : 0;
  const x1 = Math.min(r1, 40), x2 = Math.min(r2, 40);
  return `<svg class="cut-sketch" viewBox="-2 -2 ${W + 4} ${H + 4}" aria-hidden="true"><path d="M${x1} 0 L${W - x2} 0 L${W} ${H} L0 ${H} Z"/></svg>`;
}

function angleText(a1, a2) {
  const a = num(a1) ? +a1 : 0, b = num(a2) ? +a2 : 0;
  if (!a && !b) return 'Square cuts both ends';
  return `Cut ${a ? a + '°' : 'square'} / ${b ? b + '°' : 'square'}`;
}

export function renderInfo(raw, { unit = getUnit(), partHref = id => `?p=${encodeURIComponent(id)}`, files = {} } = {}) {
  const p = normalizePart(raw);
  const out = [];

  // ---- key facts ----
  const tiles = [];
  if (p.material) tiles.push(tile('Material', esc(p.material)));
  if (p.gauge || num(p.thickness)) {
    const main = p.gauge ? esc(p.gauge) : `${decimal(p.thickness)}"`;
    const sub = p.gauge && num(p.thickness) ? `${decimal(p.thickness)}" thick` : '';
    tiles.push(tile('Gauge / thickness', main, sub));
  }
  if (p.blank && (num(p.blank.length) || num(p.blank.width))) {
    const main = `${len(p.blank.length, unit)} <span class="x">×</span> ${len(p.blank.width, unit)}`;
    const sub = unit === 'mm' ? '' : `${decimal(p.blank.length)}" × ${decimal(p.blank.width)}"`;
    tiles.push(tile('Shear (blank size)', main, sub, 'tile-wide tile-accent'));
  }
  if (p.cutList.length) {
    const pcs = p.cutList.reduce((s, c) => s + (+c.qty || 1), 0);
    tiles.push(tile('Pieces to cut', String(pcs), `${p.cutList.length} line${p.cutList.length > 1 ? 's' : ''} on cut list`));
  }
  if (p.finish) tiles.push(tile('Finish', esc(p.finish)));
  if (tiles.length) out.push(`<section class="sec"><div class="tiles">${tiles.join('')}</div></section>`);

  // ---- drawing ----
  if (files.drawing) out.push(`<section class="sec sec-files"><a class="btn btn-wide" href="${esc(files.drawing)}" target="_blank" rel="noopener">Open the drawing (PDF)</a></section>`);

  // ---- sizes (same base code in every ECO model) ----
  if (p.sizes.length) {
    const rows = p.sizes.map(s => `<tr${s.current ? ' class="is-cur"' : ''}><th scope="row">${esc(s.code || '')}${s.current ? '<span class="cur-tag">this page</span>' : ''}</th><td>${esc(s.models.join(', '))}</td><td>${s.blank ? `${len(s.blank.length, unit)} <span class="x">×</span> ${len(s.blank.width, unit)}` : '<span class="na">not modelled yet</span>'}</td></tr>`).join('');
    out.push(`<section class="sec"><h2>Sizes</h2><div class="sizes-wrap"><table class="sizes"><thead><tr><th scope="col">Item code</th><th scope="col">ECO models</th><th scope="col">Shear</th></tr></thead><tbody>${rows}</tbody></table></div><p class="hint">Same code = same piece.</p></section>`);
  }

  // ---- notes ----
  if (p.notes.length) out.push(`<section class="sec"><h2>Notes</h2><ul class="notes">${p.notes.map(n => `<li>${esc(n)}</li>`).join('')}</ul></section>`);

  // ---- bends ----
  if (p.bends.length) {
    const rows = p.bends.map((b, i) => `<li><span class="bend-n">${i + 1}</span><span class="bend-a">${esc(b.angle ?? '')}°</span><span class="bend-d bend-${esc(String(b.direction || '').toLowerCase())}">${esc(b.direction || '')}</span>${num(b.radius) ? `<span class="bend-r">R ${decimal(b.radius)}"</span>` : ''}${b.note ? `<span class="bend-note">${esc(b.note)}</span>` : ''}</li>`).join('');
    out.push(`<section class="sec"><h2>Bends <span class="count">${p.bends.length}</span></h2><ol class="bends">${rows}</ol></section>`);
  }

  // ---- cut list ----
  if (p.cutList.length) {
    const rows = p.cutList.map((c, i) => `
      <li class="cut">
        <div class="cut-qty"><b>${esc(c.qty || 1)}</b><span>pcs</span></div>
        <div class="cut-body">
          <div class="cut-desc">${c.item ? `<span class="cut-item">#${esc(c.item)}</span> ` : ''}${esc(c.description || '')}</div>
          <div class="cut-len">${len(c.length, unit)} <small>${lenSub(c.length, unit)}</small></div>
          <div class="cut-angles">${cutSketch(c.angle1, c.angle2)}<span>${angleText(c.angle1, c.angle2)}</span></div>
          ${c.note ? `<div class="cut-note">${esc(c.note)}</div>` : ''}
        </div>
      </li>`).join('');
    out.push(`<section class="sec"><h2>Cut list</h2><ol class="cuts">${rows}</ol><p class="hint">Lengths are long point to long point.</p></section>`);
  }

  // ---- components ----
  if (p.components.length) {
    const rows = p.components.map(c => {
      const name = `${c.id ? `<b>${esc(c.id)}</b> ` : ''}${esc(c.description || '')}`;
      const link = c.id && c.link !== false ? `<a class="comp" href="${esc(partHref(c.id))}">` : '<div class="comp">';
      return `<li>${link}<span class="comp-qty">${esc(c.qty || 1)}×</span><span class="comp-name">${name}${c.note ? `<small>${esc(c.note)}</small>` : ''}</span>${c.id && c.link !== false ? '<span class="chev">›</span></a>' : '</div>'}</li>`;
    }).join('');
    out.push(`<section class="sec"><h2>Parts in this ${p.type === 'weldment' ? 'weldment' : 'assembly'}</h2><ul class="comps">${rows}</ul></section>`);
  }

  // ---- weld ----
  if (p.weld) out.push(`<section class="sec"><h2>Welding</h2><p class="weld">${esc(p.weld).replace(/\n/g, '<br>')}</p></section>`);

  if (!out.length) out.push('<section class="sec"><p class="hint">No fabrication details entered yet.</p></section>');
  return out.join('');
}
