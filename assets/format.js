// Shared formatting helpers: inch fractions, mm, escaping, unit preference.

const MM = 25.4;

export function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function gcd(a, b) { return b ? gcd(b, a % b) : a; }

// 12.375 -> { text: '12 3/8"', exact: true }. Rounds to nearest 1/denom.
export function fraction(inches, denom = 16) {
  if (inches == null || isNaN(inches)) return { text: '—', exact: true };
  const neg = inches < 0;
  const v = Math.abs(inches);
  let whole = Math.floor(v);
  let n = Math.round((v - whole) * denom);
  if (n === denom) { whole++; n = 0; }
  const g = gcd(n, denom) || 1;
  const fr = n ? `${n / g}/${denom / g}` : '';
  let text = whole ? String(whole) : '';
  if (fr) text += (text ? ' ' : '') + fr;
  if (!text) text = '0';
  const exact = Math.abs(v - (whole + n / denom)) < 0.0015;
  return { text: (neg ? '-' : '') + text + '"', exact };
}

export function decimal(inches, places = 3) {
  if (inches == null || isNaN(inches)) return '—';
  return (+inches).toFixed(places).replace(/^0\./, '.').replace(/^-0\./, '-.');
}

export function mm(inches, places = 1) {
  if (inches == null || isNaN(inches)) return '—';
  return (inches * MM).toFixed(places) + ' mm';
}

// Preferred display unit for this phone ('in' or 'mm'), remembered per device.
export function getUnit() { try { return localStorage.getItem('fab.unit') === 'mm' ? 'mm' : 'in'; } catch { return 'in'; } }
export function setUnit(u) { try { localStorage.setItem('fab.unit', u); } catch { /* private mode */ } }

// Main length string in the chosen unit. Fractions are prefixed with ≈ when rounded.
export function len(inches, unit = getUnit()) {
  if (inches == null || inches === '' || isNaN(inches)) return '—';
  if (unit === 'mm') return mm(inches);
  const f = fraction(+inches);
  return (f.exact ? '' : '≈ ') + f.text;
}

// Secondary string shown small under a length (the other unit / decimal).
export function lenSub(inches, unit = getUnit()) {
  if (inches == null || inches === '' || isNaN(inches)) return '';
  return unit === 'mm' ? `${fraction(+inches).text} · ${decimal(+inches)}"` : `${decimal(+inches)}" · ${mm(+inches)}`;
}

export function toInches(value, units) {
  if (value == null || value === '' || isNaN(value)) return null;
  return units === 'mm' ? +value / MM : +value;
}

// Common steel / stainless / aluminum sheet gauges (inches).
export const GAUGES = {
  steel: { '7': 0.1793, '8': 0.1644, '10': 0.1345, '11': 0.1196, '12': 0.1046, '13': 0.0897, '14': 0.0747, '16': 0.0598, '18': 0.0478, '20': 0.0359, '22': 0.0299, '24': 0.0239, '26': 0.0179 },
  stainless: { '7': 0.1875, '8': 0.1719, '10': 0.1406, '11': 0.125, '12': 0.1094, '14': 0.0781, '16': 0.0625, '18': 0.05, '20': 0.0375, '22': 0.0312, '24': 0.025, '26': 0.0187 },
  aluminum: { '8': 0.1285, '10': 0.1019, '11': 0.0907, '12': 0.0808, '14': 0.0641, '16': 0.0508, '18': 0.0403, '20': 0.032, '22': 0.0253, '24': 0.0201 },
};

export function guessGaugeTable(material = '') {
  const m = material.toLowerCase();
  if (/stainless|\bss\b|304|316/.test(m)) return 'stainless';
  if (/alum|5052|6061|3003/.test(m)) return 'aluminum';
  return 'steel';
}
