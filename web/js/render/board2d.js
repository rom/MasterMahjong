// 2D board view (Canvas 2D): the classic look of Mahjong solitaire. Tiles
// are drawn as thick bevelled blocks; upper levels shift up and to the
// left so the stack reads at a glance. Sprites of every tile are rendered
// once per size and tile set, so a frame is just drawImage calls.

import { getFace, getBack, roundRect, FACE_W } from '../tiles/faces.js';
import { getTileset } from '../tiles/tilesets.js';
import { scaledDuration, ease } from '../core/anim.js';

const LEVEL = 0.11; // level offset as a fraction of the face width
const THICK = 0.13;  // body thickness as a fraction of the face width

export class Board2D {
  constructor(container, opts = {}) {
    this.container = container;
    this.opts = { tileset: 'ivory', highlightFree: true, indices: false, ...opts };
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'mm-board2d';
    container.appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d');
    this.tiles = [];
    this.state = { selected: new Set(), hint: new Set(), faceDown: new Set(), cursor: -1, hover: -1, free: new Set(), dim: new Set() };
    this.sprites = new Map();
    this.anims = [];
    this.particles = [];
    this.paths = [];
    this.insets = { top: 70, bottom: 70, left: 12, right: 12 };
    this.running = true;
    this.zoom = 1;
    this.pan = { x: 0, y: 0 };
    this.frame = this.frame.bind(this);
    this.resize();
    requestAnimationFrame(this.frame);
  }

  /** Board tiles: [{id, kind, x, y, z, removed}] (half-tile units). */
  setBoard(board) {
    this.board = board;
    this.tiles = board.tiles;
    for (const t of this.tiles) { t._dx = t.x; t._dy = t.y; t._dz = t.z; t._flip = 1; t._alpha = 1; }
    this.layout();
  }

  setInsets(i) { Object.assign(this.insets, i); this.layout(); }

  sync(state) {
    Object.assign(this.state, state);
  }

  setTileset(id) { this.opts.tileset = id; this.sprites.clear(); }
  setOption(k, v) { this.opts[k] = v; this.sprites.clear(); }

  resize() {
    const r = this.container.getBoundingClientRect();
    this.cssW = Math.max(1, r.width); this.cssH = Math.max(1, r.height);
    this.dpr = Math.min(window.devicePixelRatio || 1, 3);
    this.canvas.width = Math.round(this.cssW * this.dpr);
    this.canvas.height = Math.round(this.cssH * this.dpr);
    this.canvas.style.width = this.cssW + 'px';
    this.canvas.style.height = this.cssH + 'px';
    this.layout();
  }

  layout() {
    if (!this.tiles.length) return;
    let w = 0, h = 0, d = 0;
    for (const t of this.tiles) { w = Math.max(w, t.x + 2); h = Math.max(h, t.y + 2); d = Math.max(d, t.z); }
    this.depth = d;
    const { top, bottom, left, right } = this.insets;
    const availW = this.cssW - left - right, availH = this.cssH - top - bottom;
    const fwW = availW / (w / 2 + THICK + d * LEVEL + 0.1);
    const fwH = availH / ((h / 2) * (4 / 3) + THICK + d * LEVEL + 0.1);
    const fw = Math.max(12, Math.min(fwW, fwH, 220)) * this.zoom;
    const fh = fw * (4 / 3);
    const boardW = (w / 2) * fw + THICK * fw + d * LEVEL * fw;
    const boardH = (h / 2) * fh + THICK * fw + d * LEVEL * fw;
    this.fw = fw; this.fh = fh;
    this.ox = left + (availW - boardW) / 2 + d * LEVEL * fw + this.pan.x;
    this.oy = top + (availH - boardH) / 2 + d * LEVEL * fw + this.pan.y;
    this.sprites.clear();
  }

  setZoom(z) { this.zoom = Math.max(0.6, Math.min(2.5, z)); this.layout(); }

  /** Screen position (css px) of a tile's face, from its display coords. */
  pos(t) {
    return {
      x: this.ox + t._dx * this.fw / 2 - t._dz * LEVEL * this.fw,
      y: this.oy + t._dy * this.fh / 2 - t._dz * LEVEL * this.fw,
    };
  }

  sprite(kind, faceDown) {
    const key = (faceDown ? 'BACK' : kind);
    let s = this.sprites.get(key);
    if (s) return s;
    const set = getTileset(this.opts.tileset);
    const fw = this.fw, fh = this.fh, t = THICK * fw, pad = Math.ceil(t * 1.6 + 6);
    const W = Math.ceil((fw + t + pad * 2) * this.dpr), H = Math.ceil((fh + t + pad * 2) * this.dpr);
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const x = c.getContext('2d');
    x.scale(this.dpr, this.dpr);
    const r = fw * 0.11;
    // drop shadow
    x.save();
    x.shadowColor = 'rgba(0,0,0,0.45)';
    x.shadowBlur = t * 1.4;
    x.shadowOffsetX = t * 0.6; x.shadowOffsetY = t * 0.8;
    roundRect(x, pad + t * 0.6, pad + t * 0.6, fw, fh, r);
    x.fillStyle = 'rgba(0,0,0,0.5)'; x.fill();
    x.restore();
    // body layers: back colour at the bottom, face material above
    const layers = set.body;
    const steps = 10;
    for (let i = steps; i >= 1; i--) {
      const f = i / steps;
      const layer = f > layers[0].t ? layers[1] : layers[0];
      roundRect(x, pad + t * f, pad + t * f, fw, fh, r);
      x.fillStyle = shadeCss(layer.color, -0.18 * f);
      x.fill();
    }
    // a thin dark line where the layers meet
    roundRect(x, pad + t * layers[0].t, pad + t * layers[0].t, fw, fh, r);
    x.strokeStyle = 'rgba(0,0,0,0.18)'; x.lineWidth = 1; x.stroke();
    // face
    const face = faceDown ? getBack(this.opts.tileset, Math.round(fw * this.dpr)) : getFace(this.opts.tileset, kind, Math.round(fw * this.dpr), { indices: this.opts.indices });
    x.drawImage(face, pad, pad, fw, fh);
    // bevel light on the top-left edge
    x.save();
    roundRect(x, pad + 0.5, pad + 0.5, fw - 1, fh - 1, r);
    const g = x.createLinearGradient(pad, pad, pad + fw, pad + fh);
    g.addColorStop(0, 'rgba(255,255,255,0.55)'); g.addColorStop(0.5, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(0,0,0,0.25)');
    x.strokeStyle = g; x.lineWidth = Math.max(1, fw * 0.02); x.stroke();
    x.restore();
    s = { canvas: c, pad, t };
    this.sprites.set(key, s);
    return s;
  }

  drawTile(ctx, t, p, alpha = 1, scale = 1, flip = 1, lift = 0) {
    const faceDown = this.state.faceDown.has(t.id) && !this.state.selected.has(t.id);
    const s = this.sprite(t.kind, faceDown);
    const fw = this.fw, fh = this.fh;
    ctx.save();
    ctx.globalAlpha = alpha;
    const cx = p.x + fw / 2, cy = p.y + fh / 2 - lift;
    ctx.translate(cx, cy);
    ctx.scale(scale * flip, scale);
    ctx.drawImage(s.canvas, -fw / 2 - s.pad, -fh / 2 - s.pad, s.canvas.width / this.dpr, s.canvas.height / this.dpr);
    // state overlays on the face
    const r = fw * 0.11;
    const st = this.state;
    const now = performance.now();
    // lower levels sit in the shade of the ones above: makes the stack readable
    const shade = this.depth ? Math.min(0.3, (this.depth - t._dz) * 0.075) : 0;
    if (shade > 0.01 && !st.selected.has(t.id)) {
      roundRect(ctx, -fw / 2, -fh / 2, fw, fh, r);
      ctx.fillStyle = `rgba(20,10,0,${shade})`; ctx.fill();
    }
    if (this.opts.highlightFree && st.dim.has(t.id)) {
      roundRect(ctx, -fw / 2, -fh / 2, fw, fh, r);
      ctx.fillStyle = 'rgba(10,8,20,0.22)'; ctx.fill();
    }
    if (st.hover === t.id && !st.selected.has(t.id)) {
      roundRect(ctx, -fw / 2, -fh / 2, fw, fh, r);
      ctx.fillStyle = 'rgba(255,255,255,0.14)'; ctx.fill();
    }
    if (st.selected.has(t.id)) {
      roundRect(ctx, -fw / 2, -fh / 2, fw, fh, r);
      ctx.fillStyle = 'rgba(255,200,60,0.22)'; ctx.fill();
      ctx.shadowColor = 'rgba(255,190,40,0.95)'; ctx.shadowBlur = fw * 0.25;
      ctx.lineWidth = Math.max(2, fw * 0.05); ctx.strokeStyle = '#ffcf4a'; ctx.stroke();
      ctx.shadowBlur = 0;
    }
    if (st.hint.has(t.id)) {
      const pulse = 0.5 + 0.5 * Math.sin(now / 160);
      roundRect(ctx, -fw / 2, -fh / 2, fw, fh, r);
      ctx.shadowColor = 'rgba(80,230,255,1)'; ctx.shadowBlur = fw * (0.15 + 0.2 * pulse);
      ctx.lineWidth = Math.max(2, fw * 0.045); ctx.strokeStyle = `rgba(110,240,255,${0.6 + 0.4 * pulse})`; ctx.stroke();
      ctx.shadowBlur = 0;
    }
    if (st.cursor === t.id) {
      roundRect(ctx, -fw / 2 - 3, -fh / 2 - 3, fw + 6, fh + 6, r + 3);
      ctx.setLineDash([fw * 0.12, fw * 0.08]);
      ctx.lineDashOffset = -now / 40;
      ctx.lineWidth = Math.max(2, fw * 0.035); ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();
  }

  frame(now) {
    if (!this.running) return;
    requestAnimationFrame(this.frame);
    if (document.hidden) return;
    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.cssW, this.cssH);
    if (!this.tiles.length) return;
    // ease display positions towards the model (gravity, undo)
    const dt = this._last ? Math.min(0.05, (now - this._last) / 1000) : 0.016;
    const k = scaledDuration(1) === 0 ? 1 : 1 - Math.exp(-dt * 11);
    this._last = now;
    for (const t of this.tiles) {
      t._dx += (t.x - t._dx) * k; t._dy += (t.y - t._dy) * k; t._dz += (t.z - t._dz) * k;
      if (Math.abs(t.x - t._dx) < 0.01) t._dx = t.x;
      if (Math.abs(t.y - t._dy) < 0.01) t._dy = t.y;
    }
    const order = this.drawOrder();
    const animating = new Map(this.anims.map((a) => [a.tile.id, a]));
    for (const t of order) {
      if (t.removed && !animating.has(t.id)) continue;
      const a = animating.get(t.id);
      if (a) continue; // drawn on top below
      this.drawTile(ctx, t, this.pos(t), 1, 1, t._flip ?? 1, t.id === this.state.lift ? this.fw * 0.06 : 0);
    }
    // connect paths
    this.drawPaths(ctx, now);
    // animations (removals fly up and fade, on top of everything)
    this.anims = this.anims.filter((a) => {
      const p = Math.min(1, (now - a.t0) / a.dur);
      const e = ease.inOutCubic(p);
      const base = this.pos(a.tile);
      const pt = { x: base.x + (a.dx || 0) * e, y: base.y - this.fh * 0.9 * e + (a.dy || 0) * e };
      this.drawTile(ctx, a.tile, pt, 1 - ease.inQuad(p), 1 + 0.25 * Math.sin(p * Math.PI), Math.cos(p * Math.PI * (a.spin || 0)));
      if (p >= 1) { a.resolve(); return false; }
      return true;
    });
    this.drawParticles(ctx, now);
  }

  drawOrder() {
    if (!this._order || this._orderDirty !== this.tiles.length) {
      this._order = this.tiles.slice();
      this._orderDirty = this.tiles.length;
    }
    // bottom levels first; within a level top-to-bottom, left-to-right
    return this._order.sort((a, b) => (a.z - b.z) || (a._dy - b._dy) || (a._dx - b._dx));
  }

  drawPaths(ctx, now) {
    this.paths = this.paths.filter((p) => now - p.t0 < p.dur);
    for (const p of this.paths) {
      const a = 1 - (now - p.t0) / p.dur;
      ctx.save();
      ctx.globalAlpha = a;
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.beginPath();
      p.pts.forEach(([c, r], i) => {
        const x = this.ox + (c * 2 + 1) * this.fw / 2, y = this.oy + (r * 2 + 1) * this.fh / 2;
        if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
      });
      ctx.shadowColor = '#ffd35a'; ctx.shadowBlur = 18;
      ctx.strokeStyle = 'rgba(255,214,90,0.95)'; ctx.lineWidth = Math.max(3, this.fw * 0.09); ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = Math.max(1, this.fw * 0.03); ctx.stroke();
      ctx.restore();
    }
  }

  drawParticles(ctx, now) {
    const dt = this._pLast ? Math.min(0.05, (now - this._pLast) / 1000) : 0.016;
    this._pLast = now;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    this.particles = this.particles.filter((p) => {
      p.life -= dt;
      if (p.life <= 0) return false;
      p.vy += 380 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
      const a = Math.min(1, p.life / p.max * 1.5);
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
      if (p.star) {
        ctx.beginPath();
        for (let i = 0; i < 8; i++) { const r = i % 2 ? p.size * 0.35 : p.size; const an = (i / 8) * Math.PI * 2; ctx.lineTo(Math.cos(an) * r, Math.sin(an) * r); }
        ctx.closePath(); ctx.fill();
      } else { ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.6); }
      ctx.restore();
      return true;
    });
    ctx.restore();
  }

  burst(x, y, n = 26, colors = ['#ffd35a', '#fff3c4', '#ff7a59', '#7ef0ff']) {
    if (scaledDuration(1) === 0) return;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, s = 80 + Math.random() * 260;
      this.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 180, life: 0.7 + Math.random() * 0.6, max: 1.2,
        size: 3 + Math.random() * 6, color: colors[i % colors.length], rot: Math.random() * 6, vr: (Math.random() - 0.5) * 12, star: i % 3 === 0 });
    }
  }

  /** Animate removal of tiles (already marked removed in the model). */
  animateRemove(ids, opts = {}) {
    const ps = [];
    for (const id of ids) {
      const t = this.tiles[id];
      const p = this.pos(t);
      this.burst(p.x + this.fw / 2, p.y + this.fh / 2, opts.particles ?? 22);
      ps.push(new Promise((resolve) => {
        this.anims.push({ tile: t, t0: performance.now(), dur: scaledDuration(520) || 1, resolve, dx: (Math.random() - 0.5) * this.fw, spin: 0 });
      }));
    }
    if (opts.path) this.paths.push({ pts: opts.path, t0: performance.now(), dur: scaledDuration(650) || 1 });
    return Promise.all(ps);
  }

  /** Flip every tile (shuffle). The model's kinds change at the midpoint. */
  animateShuffle(applyFn) {
    const dur = scaledDuration(700);
    if (!dur) { applyFn && applyFn(); return Promise.resolve(); }
    return new Promise((resolve) => {
      const t0 = performance.now();
      let applied = false;
      const step = (now) => {
        const p = Math.min(1, (now - t0) / dur);
        for (const t of this.tiles) t._flip = Math.cos(p * Math.PI * 2);
        if (p >= 0.25 && !applied) { applied = true; applyFn && applyFn(); this.sprites.clear(); }
        if (p < 1) requestAnimationFrame(step);
        else { for (const t of this.tiles) t._flip = 1; resolve(); }
      };
      requestAnimationFrame(step);
    });
  }

  celebrate() {
    for (let i = 0; i < 6; i++) setTimeout(() => this.burst(this.cssW * (0.2 + Math.random() * 0.6), this.cssH * (0.3 + Math.random() * 0.4), 60), i * 220);
  }

  /** Tile id under a client point, or -1. Topmost first. */
  pick(clientX, clientY) {
    const r = this.canvas.getBoundingClientRect();
    const x = clientX - r.left, y = clientY - r.top;
    const order = this.drawOrder();
    for (let i = order.length - 1; i >= 0; i--) {
      const t = order[i];
      if (t.removed) continue;
      const p = this.pos(t);
      if (x >= p.x && x <= p.x + this.fw && y >= p.y && y <= p.y + this.fh) return t.id;
    }
    return -1;
  }

  /** Screen centre of a tile (for effects / cursor navigation). */
  screenOf(id) {
    const t = this.tiles[id];
    const p = this.pos(t);
    const r = this.canvas.getBoundingClientRect();
    return { x: r.left + p.x + this.fw / 2, y: r.top + p.y + this.fh / 2 };
  }

  rotate() { /* 2D view has no camera */ }
  resetCamera() { this.zoom = 1; this.pan = { x: 0, y: 0 }; this.layout(); }

  destroy() {
    this.running = false;
    this.canvas.remove();
    this.sprites.clear();
  }
}

function shadeCss(hex, amt) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  if (amt >= 0) { r += (255 - r) * amt; g += (255 - g) * amt; b += (255 - b) * amt; }
  else { r *= 1 + amt; g *= 1 + amt; b *= 1 + amt; }
  return `rgb(${r | 0},${g | 0},${b | 0})`;
}

export { FACE_W };
