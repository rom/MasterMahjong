// Shared drawing helpers and the scene runner.
//
// A scene definition is an object:
//   { id, palette, chars,
//     setup(env) -> state      build the cached static layers (on resize)
//     draw(ctx, state, f)      draw one frame (f: { W, H, t, dt, q, focus }) }
// The runner owns the canvas, the device-pixel scaling, the quality level,
// the animation loop (paused while the page is hidden) and reduced motion.

import { rng } from '../core/rng.js';

export const TAU = Math.PI * 2;

// --- quality -------------------------------------------------------------------

const QUALITY = {
  high: { maxPixels: 3.7e6, dprCap: 2, particles: 1, glow: true, fps: 60 },
  medium: { maxPixels: 2.4e6, dprCap: 1.5, particles: 0.6, glow: true, fps: 60 },
  low: { maxPixels: 1.0e6, dprCap: 1, particles: 0.3, glow: false, fps: 30 },
};
export function qualityOf(q) { return QUALITY[q] || QUALITY.high; }

// --- canvases ------------------------------------------------------------------

export function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
  return c;
}

/**
 * A cached layer of css size w x h (plus margin m on every side for
 * parallax), rendered at scale. paint(ctx) draws in css units with the
 * origin at the top-left of the visible area.
 */
export function makeLayer(w, h, scale, paint, m = 0) {
  const c = makeCanvas((w + 2 * m) * scale, (h + 2 * m) * scale);
  const ctx = c.getContext('2d');
  ctx.scale(scale, scale);
  ctx.translate(m, m);
  paint(ctx);
  c.cssW = w; c.cssH = h; c.margin = m;
  return c;
}

/** Draw a layer made by makeLayer, shifted by (dx, dy) css px. */
export function drawLayer(ctx, layer, dx = 0, dy = 0) {
  const m = layer.margin;
  ctx.drawImage(layer, -m + dx, -m + dy, layer.cssW + 2 * m, layer.cssH + 2 * m);
}

const spriteCache = new Map();
/** A soft round sprite (radial falloff) of a colour, 64 px. */
export function softSprite(color, hard = 0) {
  const key = color + '|' + hard;
  let c = spriteCache.get(key);
  if (c) return c;
  c = makeCanvas(64, 64);
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, color);
  if (hard > 0) gr.addColorStop(Math.min(0.95, hard), color);
  gr.addColorStop(1, color.replace(/rgba?\(([^,]+),([^,]+),([^,)]+).*$/, 'rgba($1,$2,$3,0)'));
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  spriteCache.set(key, c);
  return c;
}

// --- colour ---------------------------------------------------------------------

export function rgba(hex, a) {
  const n = parseInt(hex.replace('#', ''), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

export function mix(h1, h2, t) {
  const a = parseInt(h1.replace('#', ''), 16), b = parseInt(h2.replace('#', ''), 16);
  const r = ((a >> 16) & 255) * (1 - t) + ((b >> 16) & 255) * t;
  const g = ((a >> 8) & 255) * (1 - t) + ((b >> 8) & 255) * t;
  const bl = (a & 255) * (1 - t) + (b & 255) * t;
  return '#' + ((1 << 24) | (r << 16) | (g << 8) | bl).toString(16).slice(1);
}

export function lin(ctx, x0, y0, x1, y1, stops) {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  for (const [o, c] of stops) g.addColorStop(o, c);
  return g;
}

export function rad(ctx, x, y, r0, r1, stops, x1 = x, y1 = y) {
  const g = ctx.createRadialGradient(x, y, r0, x1, y1, r1);
  for (const [o, c] of stops) g.addColorStop(o, c);
  return g;
}

/** An additive glow. color must be an rgba()/rgb() string. */
export function glow(ctx, x, y, r, color, alpha = 1) {
  if (r <= 0 || alpha <= 0) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = Math.min(1, alpha);
  ctx.drawImage(softSprite(color), x - r, y - r, r * 2, r * 2);
  ctx.restore();
}

/** Edge vignette plus a soft darkening behind the board in the centre. */
export function vignette(ctx, W, H, edge = 0.65, center = 0.22, color = '0,0,0') {
  const r = Math.hypot(W, H) / 2;
  ctx.fillStyle = rad(ctx, W / 2, H / 2, r * 0.35, r * 1.05, [[0, `rgba(${color},0)`], [1, `rgba(${color},${edge})`]]);
  ctx.fillRect(0, 0, W, H);
  if (center > 0) {
    ctx.save();
    ctx.translate(W / 2, H * 0.54);
    ctx.scale(1, Math.min(H / W, 1) * 0.7 + 0.3);
    const rr = Math.max(W, H) * 0.45;
    ctx.fillStyle = rad(ctx, 0, 0, 0, rr, [[0, `rgba(${color},${center})`], [0.6, `rgba(${color},${center * 0.55})`], [1, `rgba(${color},0)`]]);
    ctx.fillRect(-rr, -rr, rr * 2, rr * 2);
    ctx.restore();
  }
}

// --- shapes ---------------------------------------------------------------------

export function roundRect(ctx, x, y, w, h, r) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Text with the CJK sign font. vertical draws one character under another. */
export function signText(ctx, text, x, y, size, opts = {}) {
  const { vertical = false, color = '#fff', font = 'serif', glowColor = null, glowBlur = 0, align = 'center', stroke = null } = opts;
  const fam = font === 'brush' ? "'MM Brush', 'MM Serif', serif" : font === 'latin' ? "'Cinzel', serif" : "'MM Serif', serif";
  const weight = font === 'brush' ? 400 : 700;
  ctx.save();
  ctx.font = `${weight} ${size}px ${fam}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  if (glowColor && glowBlur > 0) { ctx.shadowColor = glowColor; ctx.shadowBlur = glowBlur; }
  const chars = [...text];
  const put = (ch, px, py) => {
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = size * 0.08; ctx.strokeText(ch, px, py); }
    ctx.fillText(ch, px, py);
  };
  if (vertical) chars.forEach((ch, i) => put(ch, x, y + i * size * 1.05));
  else put(text, x, y);
  ctx.restore();
}

/**
 * A red paper lantern. Its top hangs at (x, y); swing is the angle in
 * radians. lit 0..1 controls the inner glow.
 */
export function lantern(ctx, x, y, size, opts = {}) {
  const { color = '#d4231c', swing = 0, lit = 1, gold = '#e8b84a', tassel = true, glowOn = true, char = null, string = 0, glowAlpha = 0.3 } = opts;
  const top = size * 0.12;
  const h = size * 0.86;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(swing);
  const w = size;
  if (string > 0) {
    ctx.strokeStyle = 'rgba(30,20,10,0.8)';
    ctx.lineWidth = Math.max(1, size * 0.03);
    ctx.beginPath(); ctx.moveTo(0, -string); ctx.lineTo(0, top); ctx.stroke();
  }
  const cy = top + h / 2;
  ctx.beginPath();
  ctx.ellipse(0, cy, w / 2, h / 2, 0, 0, TAU);
  const body = ctx.createRadialGradient(-w * 0.12, cy - h * 0.1, w * 0.05, 0, cy, w * 0.6);
  body.addColorStop(0, mix(color, '#ffe9a8', 0.75 * lit));
  body.addColorStop(0.45, mix(color, '#ff9a3c', 0.35 * lit));
  body.addColorStop(1, mix(color, '#2a0505', 0.45));
  ctx.fillStyle = body;
  ctx.fill();
  if (size > 10) {
    ctx.save();
    ctx.clip();
    ctx.strokeStyle = 'rgba(80,10,5,0.35)';
    ctx.lineWidth = Math.max(0.6, size * 0.018);
    for (let i = 1; i <= 3; i++) {
      ctx.beginPath(); ctx.ellipse(0, cy, (i * w) / 7, h / 2, 0, 0, TAU); ctx.stroke();
    }
    for (let i = 1; i < 6; i++) {
      const yy = top + (h * i) / 6;
      ctx.beginPath(); ctx.moveTo(-w / 2, yy); ctx.lineTo(w / 2, yy); ctx.stroke();
    }
    ctx.restore();
  }
  if (char && size > 18) signText(ctx, char, 0, cy + size * 0.02, size * 0.42, { color: 'rgba(40,5,0,0.8)', font: 'brush' });
  ctx.fillStyle = gold;
  roundRect(ctx, -w * 0.24, top - size * 0.06, w * 0.48, size * 0.1, size * 0.03); ctx.fill();
  roundRect(ctx, -w * 0.24, top + h - size * 0.04, w * 0.48, size * 0.1, size * 0.03); ctx.fill();
  if (tassel && size > 8) {
    ctx.strokeStyle = mix(color, '#000000', 0.15);
    ctx.lineWidth = Math.max(0.6, size * 0.02);
    const ty = top + h + size * 0.06;
    ctx.beginPath(); ctx.moveTo(0, ty); ctx.lineTo(0, ty + size * 0.1); ctx.stroke();
    ctx.fillStyle = gold;
    ctx.beginPath(); ctx.arc(0, ty + size * 0.12, size * 0.04, 0, TAU); ctx.fill();
    ctx.strokeStyle = color;
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath(); ctx.moveTo(i * size * 0.015, ty + size * 0.14); ctx.lineTo(i * size * 0.03, ty + size * 0.42); ctx.stroke();
    }
  }
  ctx.restore();
  if (glowOn && lit > 0) {
    const d = top + h / 2;
    glow(ctx, x - Math.sin(swing) * d, y + Math.cos(swing) * d, size * 1.9, 'rgba(255,110,40,1)', glowAlpha * lit);
  }
}

// --- people -----------------------------------------------------------------------

/**
 * A walking person silhouette, feet at (x, y), height h. phase animates
 * the stride. facing 1 = right, -1 = left. kind picks the outline.
 */
export function person(ctx, x, y, h, phase, color, facing = 1, kind = 0) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(facing * h / 110, h / 110);
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const s = Math.sin(phase), c = Math.cos(phase);
  const bob = Math.abs(c) * 1.5;
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.moveTo(0, -46 + bob); ctx.lineTo(s * 10, -23 + bob * 0.5); ctx.lineTo(s * 15, 0);
  ctx.moveTo(0, -46 + bob); ctx.lineTo(-s * 10, -23 + bob * 0.5); ctx.lineTo(-s * 15, 0);
  ctx.stroke();
  ctx.beginPath();
  if (kind === 1) {
    ctx.moveTo(-8, -82 + bob); ctx.lineTo(8, -82 + bob); ctx.lineTo(15, -30 + bob); ctx.lineTo(-15, -30 + bob);
  } else {
    ctx.moveTo(-10, -84 + bob); ctx.lineTo(10, -84 + bob); ctx.lineTo(9, -44 + bob); ctx.lineTo(-9, -44 + bob);
  }
  ctx.closePath(); ctx.fill();
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(0, -80 + bob); ctx.lineTo(-s * 9, -60 + bob); ctx.lineTo(-s * 12, -44 + bob);
  ctx.moveTo(0, -80 + bob); ctx.lineTo(s * 9, -60 + bob); ctx.lineTo(s * 12, -44 + bob);
  ctx.stroke();
  ctx.beginPath(); ctx.ellipse(1, -95 + bob, 8, 9, 0, 0, TAU); ctx.fill();
  if (kind === 2) {
    ctx.beginPath(); ctx.ellipse(1, -102 + bob, 16, 3.5, 0, 0, TAU); ctx.fill();
    ctx.fillRect(-6, -111 + bob, 14, 9);
  } else if (kind === 3) {
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(8, -70 + bob); ctx.lineTo(8, -124 + bob); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(8, -124 + bob, 32, 13, 0, Math.PI, TAU); ctx.fill();
  } else if (kind === 4) {
    ctx.beginPath(); ctx.arc(-5, -101 + bob, 5, 0, TAU); ctx.fill();
  } else if (kind === 5) { // conical hat
    ctx.beginPath(); ctx.moveTo(-20, -97 + bob); ctx.lineTo(1, -114 + bob); ctx.lineTo(22, -97 + bob); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}

/** A seated person silhouette (head and shoulders, at a table). */
export function seated(ctx, x, y, h, color, tilt = 0, kind = 0) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(h / 100, h / 100);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(-36, 0); ctx.quadraticCurveTo(-34, -46, 0, -50); ctx.quadraticCurveTo(34, -46, 36, 0); ctx.closePath();
  ctx.fill();
  ctx.fillRect(-7, -60, 14, 14);
  ctx.translate(0, -58);
  ctx.rotate(tilt);
  ctx.beginPath(); ctx.ellipse(0, -16, 14, 18, 0, 0, TAU); ctx.fill();
  if (kind === 1) { ctx.beginPath(); ctx.ellipse(0, -30, 26, 5, 0, 0, TAU); ctx.fill(); ctx.fillRect(-14, -48, 28, 18); }
  if (kind === 2) { ctx.beginPath(); ctx.arc(-4, -34, 8, 0, TAU); ctx.fill(); }
  ctx.restore();
}

// --- particles ------------------------------------------------------------------------

/** Wisps of smoke or steam rising from a point. */
export class Smoke {
  constructor(x, y, opts = {}) {
    this.x = x; this.y = y;
    this.color = opts.color || 'rgba(230,230,240,1)';
    this.rate = opts.rate || 6;
    this.life = opts.life || 4;
    this.size = opts.size || 12;
    this.rise = opts.rise || 30;
    this.spread = opts.spread || 10;
    this.alpha = opts.alpha || 0.18;
    this.wind = opts.wind || 0;
    this.rand = opts.rand || Math.random;
    this.p = [];
    this.acc = 0;
    const n = Math.round(this.rate * this.life);
    for (let i = 0; i < n; i++) this.spawn(this.rand() * this.life);
  }
  spawn(age = 0) {
    this.p.push({ age, sx: (this.rand() - 0.5) * this.spread * 0.4, ph: this.rand() * TAU, k: 0.7 + this.rand() * 0.6 });
  }
  update(dt) {
    this.acc += dt * this.rate;
    while (this.acc > 1) { this.acc -= 1; this.spawn(); }
    for (const p of this.p) p.age += dt;
    if (this.p.length && this.p[0].age >= this.life) this.p = this.p.filter((p) => p.age < this.life);
  }
  draw(ctx) {
    const spr = softSprite(this.color);
    ctx.save();
    for (const p of this.p) {
      const u = p.age / this.life;
      const y = this.y - u * this.rise * this.life * p.k;
      const x = this.x + p.sx + Math.sin(p.ph + p.age * 1.3) * this.spread * u + this.wind * p.age * p.age;
      const r = this.size * (0.5 + u * 2.2);
      ctx.globalAlpha = this.alpha * Math.sin(Math.PI * Math.min(1, u * 1.15 + 0.02)) * (1 - u * 0.3);
      ctx.drawImage(spr, x - r, y - r, r * 2, r * 2);
    }
    ctx.restore();
  }
}

/** A thin curling smoke line (incense, cigarette). */
export function smokeLine(ctx, x, y, len, t, color = 'rgba(220,220,230,', width = 1.4, seed = 0) {
  ctx.save();
  ctx.lineCap = 'round';
  const seg = 28;
  let px = x, py = y;
  for (let i = 1; i <= seg; i++) {
    const u = i / seg;
    const nx = x + Math.sin(u * 5 + t * 0.9 + seed) * u * u * len * 0.18 + Math.sin(u * 11 - t * 1.7 + seed) * u * len * 0.03;
    const ny = y - u * len;
    ctx.strokeStyle = color + (0.55 * (1 - u) * Math.min(1, u * 6)) + ')';
    ctx.lineWidth = width * (1 + u * 2.5);
    ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(nx, ny); ctx.stroke();
    px = nx; py = ny;
  }
  ctx.restore();
}

/** Falling petals / leaves. */
export class Petals {
  constructor(n, W, H, rand, opts = {}) {
    this.W = W; this.H = H; this.rand = rand;
    this.colors = opts.colors || ['#ffc6d9', '#ffb3c9', '#fff0f5', '#f7a1bc'];
    this.size = opts.size || 7;
    this.wind = opts.wind || 18;
    this.region = opts.region || [0, 1];
    this.p = Array.from({ length: n }, () => this.make(true));
  }
  make(any) {
    const r = this.rand;
    const [a, b] = this.region;
    return {
      x: (a + (b - a) * r()) * this.W - 40, y: any ? r() * this.H : -20 - r() * 60,
      vy: 18 + r() * 26, ph: r() * TAU, sp: 0.8 + r() * 1.8, s: this.size * (0.6 + r() * 0.8),
      rot: r() * TAU, vr: (r() - 0.5) * 3, c: this.colors[Math.floor(r() * this.colors.length)], z: 0.5 + r() * 0.8,
    };
  }
  update(dt) {
    for (let i = 0; i < this.p.length; i++) {
      const p = this.p[i];
      p.y += p.vy * dt * p.z;
      p.x += (this.wind + Math.sin(p.ph) * 25) * dt * p.z;
      p.ph += p.sp * dt;
      p.rot += p.vr * dt;
      if (p.y > this.H + 20 || p.x > this.W + 40) this.p[i] = this.make(false);
    }
  }
  draw(ctx) {
    for (const p of this.p) {
      const s = p.s * p.z;
      const k = Math.abs(Math.sin(p.ph)) * 0.8 + 0.2;
      const cs = Math.cos(p.rot), sn = Math.sin(p.rot);
      ctx.save();
      ctx.globalAlpha = 0.9;
      ctx.translate(p.x, p.y);
      ctx.transform(cs, sn, -sn * k, cs * k, 0, 0);
      ctx.fillStyle = p.c;
      ctx.beginPath();
      ctx.moveTo(0, -s);
      ctx.quadraticCurveTo(s * 0.8, 0, 0, s);
      ctx.quadraticCurveTo(-s * 0.8, 0, 0, -s);
      ctx.fill();
      ctx.restore();
    }
  }
}

/** Rain streaks with splashes. */
export class Rain {
  constructor(n, W, H, rand, opts = {}) {
    this.W = W; this.H = H; this.rand = rand;
    this.angle = opts.angle ?? 0.15;
    this.color = opts.color || 'rgba(180,200,255,0.35)';
    this.ground = opts.ground || H;
    this.p = Array.from({ length: n }, () => this.make(true));
    this.splash = [];
  }
  make(any) {
    const r = this.rand;
    const z = 0.3 + r() * 0.9;
    return { x: r() * (this.W + 300) - 200, y: any ? r() * this.H : -40 - r() * 100, z, v: 800 + 700 * z, l: 10 + 30 * z,
      band: z < 0.6 ? 0 : z < 0.95 ? 1 : 2 };
  }
  update(dt) {
    for (let i = 0; i < this.p.length; i++) {
      const p = this.p[i];
      p.y += p.v * dt;
      p.x += p.v * dt * this.angle;
      if (p.y > this.ground - (1.2 - p.z) * 120) {
        if (p.z > 0.85 && this.splash.length < 140) this.splash.push({ x: p.x, y: p.y, a: 0 });
        this.p[i] = this.make(false);
      }
    }
    for (const s of this.splash) s.a += dt * 4;
    if (this.splash.length) this.splash = this.splash.filter((s) => s.a < 1);
  }
  draw(ctx) {
    ctx.save();
    ctx.strokeStyle = this.color;
    ctx.lineCap = 'round';
    for (let band = 0; band < 3; band++) {
      ctx.lineWidth = [0.6, 1.0, 1.6][band];
      ctx.globalAlpha = [0.5, 0.8, 1][band];
      ctx.beginPath();
      for (const p of this.p) {
        if (p.band !== band) continue;
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.l * this.angle, p.y - p.l);
      }
      ctx.stroke();
    }
    ctx.lineWidth = 1;
    for (const s of this.splash) {
      ctx.globalAlpha = (1 - s.a) * 0.6;
      ctx.beginPath();
      ctx.ellipse(s.x, s.y, 2 + s.a * 9, 0.8 + s.a * 2.4, 0, 0, TAU);
      ctx.stroke();
    }
    ctx.restore();
  }
}

/** Floating motes (dust in light, fireflies). */
export class Motes {
  constructor(n, area, rand, opts = {}) {
    this.area = area; this.rand = rand;
    this.color = opts.color || 'rgba(255,240,200,1)';
    this.size = opts.size || 2;
    this.speed = opts.speed || 6;
    this.blink = opts.blink || 0;
    this.p = Array.from({ length: n }, () => ({
      x: area.x + rand() * area.w, y: area.y + rand() * area.h, ph: rand() * TAU, s: 0.4 + rand(), v: 0.5 + rand(),
    }));
  }
  update(dt) {
    const a = this.area;
    for (const p of this.p) {
      p.ph += dt * p.v;
      p.x += Math.cos(p.ph * 0.7) * this.speed * dt;
      p.y += (Math.sin(p.ph) * this.speed - this.speed * 0.2) * dt;
      if (p.x < a.x) p.x += a.w;
      if (p.x > a.x + a.w) p.x -= a.w;
      if (p.y < a.y) p.y += a.h;
      if (p.y > a.y + a.h) p.y -= a.h;
    }
  }
  draw(ctx, alphaAt) {
    const spr = softSprite(this.color, 0.15);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const p of this.p) {
      let a = alphaAt ? alphaAt(p.x, p.y) : 1;
      if (this.blink) a *= Math.max(0, Math.sin(p.ph * this.blink)) ** 2;
      if (a <= 0.01) continue;
      ctx.globalAlpha = Math.min(1, a);
      const r = this.size * p.s * 3;
      ctx.drawImage(spr, p.x - r, p.y - r, r * 2, r * 2);
    }
    ctx.restore();
  }
}

// --- misc ---------------------------------------------------------------------------

/** Curved Chinese roof: ridge from x0 to x1 at y, eaves curling up. */
export function roof(ctx, x0, x1, y, depth, color, lift = 0.35) {
  const w = x1 - x0;
  ctx.beginPath();
  ctx.moveTo(x0 - w * 0.14, y + depth - depth * lift * 1.6);
  ctx.quadraticCurveTo(x0 + w * 0.02, y + depth * 1.08, x0 + w * 0.2, y + depth);
  ctx.lineTo(x1 - w * 0.2, y + depth);
  ctx.quadraticCurveTo(x1 - w * 0.02, y + depth * 1.08, x1 + w * 0.14, y + depth - depth * lift * 1.6);
  ctx.quadraticCurveTo(x1 - w * 0.06, y + depth * 0.4, x1 - w * 0.1, y);
  ctx.lineTo(x0 + w * 0.1, y);
  ctx.quadraticCurveTo(x0 + w * 0.06, y + depth * 0.4, x0 - w * 0.14, y + depth - depth * lift * 1.6);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}

/** Misty mountain range silhouette. */
export function mountains(ctx, W, y, amp, color, rand, peaks = 6, fade = null) {
  ctx.beginPath();
  ctx.moveTo(-20, y + amp);
  const n = peaks * 10;
  const pk = Array.from({ length: peaks + 2 }, () => 0.35 + rand() * 0.65);
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    const k = u * (peaks + 1);
    const i0 = Math.floor(k), f = k - i0;
    const a = pk[i0], b = pk[Math.min(i0 + 1, pk.length - 1)];
    const s = 0.5 - 0.5 * Math.cos(f * Math.PI);
    const h = a + (b - a) * s;
    const ridge = Math.abs(Math.sin(f * Math.PI)) * 0.22 + (rand() - 0.5) * 0.04;
    ctx.lineTo(u * (W + 40) - 20, y + amp - (h + ridge) * amp);
  }
  ctx.lineTo(W + 20, y + amp * 3);
  ctx.lineTo(-20, y + amp * 3);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  if (fade) {
    ctx.fillStyle = lin(ctx, 0, y, 0, y + amp * 1.3, [[0, 'rgba(0,0,0,0)'], [1, fade]]);
    ctx.fill();
  }
}

/** Fine noise texture over an area (grain). */
export function grain(ctx, x, y, w, h, rand, alpha = 0.04, n = 2000, size = 1.2) {
  ctx.save();
  for (let i = 0; i < n; i++) {
    ctx.globalAlpha = alpha * rand();
    ctx.fillStyle = rand() < 0.5 ? '#000' : '#fff';
    ctx.fillRect(x + rand() * w, y + rand() * h, size, size);
  }
  ctx.restore();
}

/** Wood planks / panel texture inside a rectangle. */
export function woodGrain(ctx, x, y, w, h, rand, base, dark, vertical = false, lines = 30) {
  ctx.save();
  ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
  ctx.fillStyle = base;
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = dark;
  for (let i = 0; i < lines; i++) {
    ctx.globalAlpha = 0.08 + rand() * 0.14;
    ctx.lineWidth = 0.6 + rand() * 1.6;
    ctx.beginPath();
    if (vertical) {
      let xx = x + rand() * w;
      ctx.moveTo(xx, y);
      for (let k = 1; k <= 8; k++) { xx += (rand() - 0.5) * 6; ctx.lineTo(xx, y + (h * k) / 8); }
    } else {
      let yy = y + rand() * h;
      ctx.moveTo(x, yy);
      for (let k = 1; k <= 8; k++) { yy += (rand() - 0.5) * 6; ctx.lineTo(x + (w * k) / 8, yy); }
    }
    ctx.stroke();
  }
  ctx.restore();
}

// --- runner -------------------------------------------------------------------------

export function createRunner(def, canvas, opts = {}) {
  const ctx = canvas.getContext('2d', { alpha: false });
  let quality = opts.quality || 'high';
  let reduced = !!opts.reducedMotion;
  const seed = opts.seed ?? 1;
  let W = Math.max(1, canvas.clientWidth || (typeof innerWidth !== 'undefined' ? innerWidth : 1280));
  let H = Math.max(1, canvas.clientHeight || (typeof innerHeight !== 'undefined' ? innerHeight : 720));
  let dpr = opts.dpr || (typeof devicePixelRatio !== 'undefined' ? devicePixelRatio : 1);
  let scale = 1;
  let state = null;
  let running = false;
  let raf = 0;
  let last = 0;
  let t = 0;
  let acc = 0;
  let destroyed = false;
  const focus = { x: 0, y: 0, tx: 0, ty: 0 };

  function computeScale() {
    const q = qualityOf(quality);
    const want = Math.min(dpr, q.dprCap);
    const byPixels = Math.sqrt(q.maxPixels / (W * H));
    scale = Math.max(0.35, Math.min(want, byPixels));
  }

  function setup() {
    computeScale();
    canvas.width = Math.max(1, Math.round(W * scale));
    canvas.height = Math.max(1, Math.round(H * scale));
    state = def.setup({ W, H, scale, quality, q: qualityOf(quality), rand: rng(seed), seed });
  }

  function frame(dt) {
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    focus.x += (focus.tx - focus.x) * Math.min(1, dt * 2);
    focus.y += (focus.ty - focus.y) * Math.min(1, dt * 2);
    def.draw(ctx, state, { W, H, t, dt, q: qualityOf(quality), quality, focus, scale, reduced });
  }

  function loop(now) {
    if (!running) return;
    raf = requestAnimationFrame(loop);
    if (typeof document !== 'undefined' && document.hidden) { last = now; return; }
    let dt = last ? (now - last) / 1000 : 1 / 60;
    last = now;
    dt = Math.min(dt, 0.1);
    acc += dt;
    const minDt = 1 / qualityOf(quality).fps - 0.004;
    if (acc < minDt) return;
    dt = Math.min(acc, 0.1); acc = 0;
    t += dt;
    frame(dt);
  }

  function start() {
    if (destroyed) return;
    if (reduced) { running = false; renderOnce(); return; }
    if (running) return;
    running = true;
    last = 0;
    raf = requestAnimationFrame(loop);
  }
  function stop() { running = false; cancelAnimationFrame(raf); }

  function renderOnce() {
    if (!state) setup();
    // settle the particles a few seconds in, then draw one frame
    if (t < 5) { for (let i = 0; i < 30; i++) { t += 0.2; frame(0.2); } }
    frame(0);
  }

  setup();
  if (typeof document !== 'undefined' && document.fonts && def.chars) {
    Promise.all([
      document.fonts.load(`700 40px 'MM Serif'`, def.chars),
      document.fonts.load(`400 40px 'MM Brush'`, def.chars),
      document.fonts.load(`700 20px 'Cinzel'`, 'ABC'),
    ]).then(() => { if (!destroyed) { setup(); if (!running) renderOnce(); } }).catch(() => {});
  }

  return {
    id: def.id,
    start,
    stop,
    resize(cssW, cssH, newDpr) {
      W = Math.max(1, cssW | 0); H = Math.max(1, cssH | 0);
      if (newDpr) dpr = newDpr;
      setup();
      if (!running) renderOnce();
    },
    setQuality(q) { if (q !== quality) { quality = q; setup(); if (!running) renderOnce(); } },
    setReducedMotion(b) {
      reduced = !!b;
      if (reduced) { stop(); renderOnce(); } else start();
    },
    renderOnce,
    setFocus(x, y) { focus.tx = Math.max(-1, Math.min(1, x)); focus.ty = Math.max(-1, Math.min(1, y)); },
    destroy() { destroyed = true; stop(); state = null; },
    get running() { return running; },
  };
}
