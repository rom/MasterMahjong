// Particle effects for the films: petals, falling and flying tiles, sparks,
// fireworks and sky lanterns, drawn on one canvas over the stage.

import { getFace } from '../tiles/faces.js';
import { getTileset } from '../tiles/tilesets.js';

const TAU = Math.PI * 2;
const rnd = (a, b) => a + Math.random() * (b - a);
const easeOut = (t) => 1 - Math.pow(1 - t, 3);
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

const tileSprites = new Map();
/** A tile with its body (two coloured layers below the face), as a canvas. */
export function tileSprite(kind, px = 96, setId = 'ivory') {
  const key = `${setId}|${kind}|${px}`;
  let c = tileSprites.get(key);
  if (c) return c;
  const set = getTileset(setId);
  const face = getFace(setId, kind, px);
  const d = Math.round(px * 0.16);
  c = document.createElement('canvas');
  c.width = px + d; c.height = face.height + d;
  const g = c.getContext('2d');
  const rr = (x, y, w, h, r, fill) => { g.beginPath(); g.roundRect ? g.roundRect(x, y, w, h, r) : g.rect(x, y, w, h); g.fillStyle = fill; g.fill(); };
  rr(d, d, px, face.height, px * 0.12, set.body[set.body.length - 1].color);
  rr(d * 0.5, d * 0.5, px, face.height, px * 0.12, set.body[0].color);
  g.drawImage(face, 0, 0);
  tileSprites.set(key, c);
  return c;
}

const TILE_KINDS = ['rR', 'rG', 'rW', 'wE', 'wS', 'wW', 'wN', 'b1', 'c1', 'd1', 'd5', 'c9', 'b9', 'f1', 'f2', 's1', 's3', 'c5', 'd9', 'b5'];

export class FX {
  constructor(canvas, opts = {}) {
    this.c = canvas;
    this.g = canvas.getContext('2d');
    this.p = [];
    this.emitters = [];
    this.reduced = !!opts.reduced;
    this.raf = 0;
    this.last = 0;
    this.W = 1; this.H = 1;
    this.loop = this.loop.bind(this);
  }

  resize(w, h, dpr) {
    this.W = w; this.H = h;
    this.dpr = Math.min(dpr || 1, 1.75);
    this.c.width = Math.round(w * this.dpr);
    this.c.height = Math.round(h * this.dpr);
  }

  start() { if (!this.raf) { this.last = 0; this.raf = requestAnimationFrame(this.loop); } }
  stop() { cancelAnimationFrame(this.raf); this.raf = 0; }
  clear() { this.p.length = 0; this.emitters.length = 0; }

  /** Continuous emitter: kind, rate per second, optional duration in s. */
  emit(kind, rate, opts = {}) {
    const e = { kind, rate: this.reduced ? rate * 0.3 : rate, acc: 0, left: opts.duration ?? Infinity, opts };
    this.emitters.push(e);
    return () => { const i = this.emitters.indexOf(e); if (i >= 0) this.emitters.splice(i, 1); };
  }

  spawn(kind, opts = {}) {
    const W = this.W, H = this.H;
    switch (kind) {
      case 'petal': {
        const col = opts.color || ['#ffc0d0', '#ffd6e2', '#ff9fb8', '#fff0f4'][Math.floor(Math.random() * 4)];
        this.p.push({ k: 'petal', x: rnd(-0.1, 1.1) * W, y: -20, vx: rnd(-20, 40), vy: rnd(30, 70), r: rnd(4, 9) * (H / 900 + 0.3), a: rnd(0, TAU), va: rnd(-2, 2), sway: rnd(0, TAU), col, life: 14 });
        break;
      }
      case 'tile': {
        const s = (opts.size || rnd(0.06, 0.1)) * H;
        this.p.push({ k: 'tile', img: tileSprite(opts.kind || TILE_KINDS[Math.floor(Math.random() * TILE_KINDS.length)], 128), x: rnd(0, 1) * W, y: -s * 1.6, vx: rnd(-30, 30), vy: rnd(160, 320) * (H / 900), s, a: rnd(-0.6, 0.6), va: rnd(-1.5, 1.5), flip: rnd(0, TAU), vf: rnd(1, 3), life: 8 });
        break;
      }
      case 'fly': {
        // a tile flying from (x0,y0) to (x1,y1) and staying there
        const s = (opts.size || 0.08) * H;
        this.p.push({ k: 'fly', img: tileSprite(opts.kind || 'rR', 160), x0: opts.x0, y0: opts.y0, x1: opts.x1, y1: opts.y1, a0: opts.a0 ?? rnd(-3, 3), a1: opts.a1 || 0, s, t: 0, dur: opts.dur || 1.2, delay: opts.delay || 0, life: Infinity, onLand: opts.onLand });
        break;
      }
      case 'spark': {
        const a = opts.angle ?? rnd(0, TAU), v = opts.speed ?? rnd(60, 360);
        this.p.push({ k: 'spark', x: opts.x, y: opts.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, col: opts.color || '#ffd27a', r: opts.r || rnd(1.5, 3.2), life: opts.life || rnd(0.8, 1.6), max: 0, g: opts.gravity ?? 120, trail: opts.trail ?? 0.92 });
        break;
      }
      case 'rocket': {
        const x = opts.x ?? rnd(opts.xmin ?? 0.15, opts.xmax ?? 0.85) * W;
        this.p.push({ k: 'rocket', x, y: H + 10, vx: rnd(-30, 30), vy: -rnd(520, 720) * (H / 900), ty: opts.ty ?? rnd(0.12, 0.42) * H, col: opts.color || ['#ff5a5a', '#ffd166', '#5ad1ff', '#9dff7a', '#ff7ad9', '#ffffff'][Math.floor(Math.random() * 6)], life: 4 });
        break;
      }
      case 'lantern': {
        const s = rnd(0.012, 0.03) * H;
        this.p.push({ k: 'lantern', x: rnd(0, 1) * W, y: H + s * 2, vy: -rnd(18, 40) * (H / 900), s, sway: rnd(0, TAU), life: 40, flick: rnd(0, TAU) });
        break;
      }
      case 'dust': {
        this.p.push({ k: 'dust', x: rnd(0, 1) * W, y: rnd(0, 1) * H, vx: rnd(-6, 6), vy: rnd(-10, -2), r: rnd(0.6, 2), life: rnd(4, 8), max: 0, col: opts.color || '#fff4d0' });
        break;
      }
    }
  }

  burst(x, y, color, n = 70) {
    if (this.reduced) n = Math.round(n * 0.4);
    const cols = Array.isArray(color) ? color : [color, '#ffffff'];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + rnd(-0.05, 0.05);
      this.spawn('spark', { x, y, angle: a, speed: rnd(140, 300) * (this.H / 900), color: cols[i % cols.length], life: rnd(1.1, 1.9), gravity: 90 });
    }
  }

  loop(now) {
    this.raf = requestAnimationFrame(this.loop);
    const dt = this.last ? Math.min(0.05, (now - this.last) / 1000) : 1 / 60;
    this.last = now;
    if (document.hidden) return;
    for (const e of this.emitters) {
      e.acc += e.rate * dt;
      e.left -= dt;
      while (e.acc >= 1) { e.acc -= 1; this.spawn(e.kind, e.opts); }
    }
    this.emitters = this.emitters.filter((e) => e.left > 0);
    this.step(dt);
    this.draw(now / 1000);
  }

  step(dt) {
    const H = this.H;
    const out = [];
    for (const p of this.p) {
      switch (p.k) {
        case 'petal':
          p.sway += dt * 2; p.a += p.va * dt;
          p.x += (p.vx + Math.sin(p.sway) * 30) * dt; p.y += p.vy * dt;
          break;
        case 'tile':
          p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 260 * dt * (H / 900); p.a += p.va * dt; p.flip += p.vf * dt;
          break;
        case 'fly':
          if (p.delay > 0) { p.delay -= dt; break; }
          if (p.t < 1) { p.t = Math.min(1, p.t + dt / p.dur); if (p.t >= 1 && p.onLand) p.onLand(p); }
          break;
        case 'spark':
          p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= p.trail ** (dt * 60) ; p.vy = p.vy * p.trail ** (dt * 60) + p.g * dt;
          p.max = p.max || p.life;
          break;
        case 'rocket':
          p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 160 * dt;
          if (Math.random() < 0.8) this.p.push({ k: 'spark', x: p.x, y: p.y, vx: rnd(-20, 20), vy: rnd(10, 60), col: '#ffcf8a', r: 1.4, life: 0.5, max: 0.5, g: 40, trail: 0.95 });
          if (p.y <= p.ty || p.vy >= 0) { p.life = 0; this.burst(p.x, p.y, [p.col, '#fff6d8']); if (this.onBoom) this.onBoom(); }
          break;
        case 'lantern':
          p.sway += dt; p.flick += dt * 9; p.y += p.vy * dt; p.x += Math.sin(p.sway) * 6 * dt;
          break;
        case 'dust':
          p.x += p.vx * dt; p.y += p.vy * dt; p.max = p.max || p.life;
          break;
      }
      if (p.k !== 'fly') p.life -= dt;
      if (p.k === 'fly' || (p.life > 0 && p.y < H + 200 && p.y > -400)) out.push(p);
    }
    this.p = out;
  }

  draw(time) {
    const g = this.g, d = this.dpr;
    g.setTransform(d, 0, 0, d, 0, 0);
    g.clearRect(0, 0, this.W, this.H);
    for (const p of this.p) {
      switch (p.k) {
        case 'petal': {
          g.save(); g.translate(p.x, p.y); g.rotate(p.a); g.scale(1, 0.55 + 0.45 * Math.sin(p.sway * 1.7));
          g.fillStyle = p.col; g.globalAlpha = 0.9 * (p.fadeOut ? Math.max(0, p.life / p.fadeOut) : 1);
          g.beginPath(); g.ellipse(0, 0, p.r, p.r * 0.62, 0, 0, TAU); g.fill();
          g.restore();
          break;
        }
        case 'tile': {
          g.save(); g.translate(p.x, p.y); g.rotate(p.a); g.scale(Math.cos(p.flip) * 0.4 + 0.6, 1);
          const w = p.s, h = p.s * p.img.height / p.img.width;
          g.shadowColor = 'rgba(0,0,0,.5)'; g.shadowBlur = 12; g.shadowOffsetY = 6;
          g.drawImage(p.img, -w / 2, -h / 2, w, h);
          g.restore();
          break;
        }
        case 'fly': {
          if (p.delay > 0) break;
          const e = easeInOut(p.t);
          const arc = Math.sin(p.t * Math.PI) * -0.15 * this.H;
          const x = p.x0 + (p.x1 - p.x0) * e, y = p.y0 + (p.y1 - p.y0) * e + arc;
          const sc = 1 + Math.sin(p.t * Math.PI) * 0.35;
          g.save(); g.translate(x, y); g.rotate(p.a0 + (p.a1 - p.a0) * easeOut(p.t)); g.scale(sc, sc);
          const w = p.s, h = p.s * p.img.height / p.img.width;
          g.shadowColor = 'rgba(0,0,0,.55)'; g.shadowBlur = 16 * sc; g.shadowOffsetY = 10 * sc;
          g.drawImage(p.img, -w / 2, -h / 2, w, h);
          g.restore();
          if (p.t >= 1 && p.glint === undefined) p.glint = time;
          if (p.glint !== undefined && time - p.glint < 0.6) {
            const k = (time - p.glint) / 0.6;
            g.save(); g.globalCompositeOperation = 'lighter'; g.globalAlpha = 1 - k;
            const rg = g.createRadialGradient(x, y, 0, x, y, w * (0.6 + k));
            rg.addColorStop(0, 'rgba(255,230,160,.9)'); rg.addColorStop(1, 'rgba(255,230,160,0)');
            g.fillStyle = rg; g.fillRect(x - w * 2, y - w * 2, w * 4, w * 4);
            g.restore();
          }
          break;
        }
        case 'spark':
        case 'dust': {
          const k = Math.max(0, p.life / (p.max || 1));
          g.save(); g.globalCompositeOperation = 'lighter'; g.globalAlpha = Math.min(1, k * 1.4) * (p.k === 'dust' ? 0.5 * Math.sin(k * Math.PI) : 1);
          g.fillStyle = p.col;
          g.beginPath(); g.arc(p.x, p.y, p.r * (p.k === 'dust' ? 1 : 0.6 + k * 0.6), 0, TAU); g.fill();
          if (p.k === 'spark') { g.globalAlpha *= 0.35; g.beginPath(); g.arc(p.x, p.y, p.r * 3.2, 0, TAU); g.fill(); }
          g.restore();
          break;
        }
        case 'rocket': {
          g.save(); g.globalCompositeOperation = 'lighter'; g.fillStyle = '#fff2c0';
          g.beginPath(); g.arc(p.x, p.y, 2.4, 0, TAU); g.fill(); g.restore();
          break;
        }
        case 'lantern': {
          const s = p.s, fl = 0.85 + Math.sin(p.flick) * 0.1;
          g.save(); g.translate(p.x, p.y);
          if (p.fadeOut) g.globalAlpha = Math.max(0, p.life / p.fadeOut);
          g.globalCompositeOperation = 'lighter';
          const rg = g.createRadialGradient(0, 0, 0, 0, 0, s * 4);
          rg.addColorStop(0, `rgba(255,170,80,${0.45 * fl})`); rg.addColorStop(1, 'rgba(255,120,40,0)');
          g.fillStyle = rg; g.fillRect(-s * 4, -s * 4, s * 8, s * 8);
          g.globalCompositeOperation = 'source-over';
          const lg = g.createLinearGradient(0, -s, 0, s);
          lg.addColorStop(0, '#ffcf7a'); lg.addColorStop(1, '#e8541e');
          g.fillStyle = lg;
          g.beginPath(); g.moveTo(-s * 0.7, -s); g.lineTo(s * 0.7, -s); g.lineTo(s * 0.55, s); g.lineTo(-s * 0.55, s); g.closePath(); g.fill();
          g.restore();
          break;
        }
      }
    }
  }

  /** Let every particle of a kind fade out within sec seconds. */
  expire(kind, sec = 1.2) { for (const p of this.p) if (p.k === kind) { p.life = Math.min(p.life, sec); p.fadeOut = sec; } }

  /** The tiles that have flown into place (for the logo). */
  landed() { return this.p.filter((p) => p.k === 'fly'); }
}
