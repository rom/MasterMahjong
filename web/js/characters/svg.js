// Small SVG helpers for the character rigs.

export const NS = 'http://www.w3.org/2000/svg';

/** Create an SVG element with attributes and optional children. */
export function s(tag, attrs = {}, children = []) {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) {
    const v = attrs[k];
    if (v === undefined || v === null || v === false) continue;
    e.setAttribute(k, String(v));
  }
  for (const c of children) if (c) e.appendChild(c);
  return e;
}

export const g = (attrs, children) => s('g', attrs, children);
export const path = (d, attrs = {}) => s('path', { d, ...attrs });

/** Linear gradient: stops = [[offset, color, opacity?], ...] */
export function linear(id, stops, x1 = 0, y1 = 0, x2 = 0, y2 = 1, extra = {}) {
  return s('linearGradient', { id, x1, y1, x2, y2, ...extra },
    stops.map(([o, c, op]) => s('stop', { offset: o, 'stop-color': c, 'stop-opacity': op ?? 1 })));
}

export function radial(id, stops, cx = 0.5, cy = 0.5, r = 0.5, extra = {}) {
  return s('radialGradient', { id, cx, cy, r, ...extra },
    stops.map(([o, c, op]) => s('stop', { offset: o, 'stop-color': c, 'stop-opacity': op ?? 1 })));
}

/** Colour arithmetic on #rrggbb strings. amt -1..1 darkens / lightens. */
export function shade(hex, amt) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  let r = (n >> 16) & 255, gg = (n >> 8) & 255, b = n & 255;
  if (amt >= 0) { r += (255 - r) * amt; gg += (255 - gg) * amt; b += (255 - b) * amt; }
  else { r *= 1 + amt; gg *= 1 + amt; b *= 1 + amt; }
  const h = (v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0');
  return '#' + h(r) + h(gg) + h(b);
}

export function mix(a, b, t) {
  const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
  const ch = (p, sh) => (p >> sh) & 255;
  const h = (v) => Math.round(v).toString(16).padStart(2, '0');
  return '#' + [16, 8, 0].map((sh) => h(ch(pa, sh) + (ch(pb, sh) - ch(pa, sh)) * t)).join('');
}

export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
export const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
export const f = (n) => Math.round(n * 10) / 10;

/** Seeded pseudo random for deterministic decoration. */
export function prng(seed) {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A cloud scroll motif (xiangyun) centred at x,y of size r. */
export function cloudScroll(x, y, r) {
  const k = r;
  return `M${f(x - k)},${f(y)} c${f(-0.1 * k)},${f(-0.6 * k)} ${f(0.6 * k)},${f(-0.8 * k)} ${f(0.8 * k)},${f(-0.3 * k)}`
    + ` c${f(0.1 * k)},${f(-0.5 * k)} ${f(0.8 * k)},${f(-0.6 * k)} ${f(1 * k)},${f(-0.1 * k)}`
    + ` c${f(0.5 * k)},${f(-0.2 * k)} ${f(0.8 * k)},${f(0.3 * k)} ${f(0.5 * k)},${f(0.55 * k)}`
    + ` M${f(x - 0.35 * k)},${f(y - 0.32 * k)} a${f(0.18 * k)},${f(0.18 * k)} 0 1 1 ${f(0.25 * k)},${f(0.12 * k)}`
    + ` M${f(x + 0.45 * k)},${f(y - 0.42 * k)} a${f(0.2 * k)},${f(0.2 * k)} 0 1 1 ${f(0.25 * k)},${f(0.2 * k)}`;
}

/** Five petal blossom path centred at x,y. */
export function blossomPath(x, y, r, petals = 5, rot = 0) {
  let d = '';
  for (let i = 0; i < petals; i++) {
    const a = rot + (i / petals) * Math.PI * 2;
    const a1 = a - Math.PI / petals * 0.9, a2 = a + Math.PI / petals * 0.9;
    const tx = x + Math.cos(a) * r * 1.15, ty = y + Math.sin(a) * r * 1.15;
    d += `M${f(x)},${f(y)} Q${f(x + Math.cos(a1) * r * 1.3)},${f(y + Math.sin(a1) * r * 1.3)} ${f(tx)},${f(ty)}`
      + ` Q${f(x + Math.cos(a2) * r * 1.3)},${f(y + Math.sin(a2) * r * 1.3)} ${f(x)},${f(y)} `;
  }
  return d;
}
