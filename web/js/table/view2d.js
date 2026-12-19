// 2D view of the table game: Canvas 2D, crisp at any device pixel ratio.
// The table is seen from above; tiles have a little depth like real
// tiles. The human's hand is a large rack at the bottom of the screen.

import { getFace, getBack, roundRect } from '../tiles/faces.js';
import { getTileset } from '../tiles/tilesets.js';
import { settings } from '../core/settings.js';
import { layoutTable, TH, TT, positionsFor, toWorld } from './layout.js';

const WIND_CHARS = ['東', '南', '西', '北'];

export class View2D {
  constructor(host, ctl) {
    this.ctl = ctl;
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'mm-table-canvas';
    host.appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d');
    this.state = new Map(); // id -> animated placement
    this.targets = new Map();
    this.rackRects = [];
    this.hover = null;
    this.felt = ctl.felt;
    this.tileset = ctl.tileset;
    this.last = performance.now();
    this.running = true;
    this.onPointer = this.onPointer.bind(this);
    this.canvas.addEventListener('pointermove', this.onPointer);
    this.canvas.addEventListener('pointerdown', this.onPointer);
    this.canvas.addEventListener('pointerleave', () => { this.hover = null; });
    this.resize();
    const loop = (now) => {
      if (!this.running) return;
      this.frame(now);
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  destroy() {
    this.running = false;
    cancelAnimationFrame(this.raf);
    this.canvas.remove();
  }

  setTileset(id) { this.tileset = id; }
  setFelt(f) { this.felt = f; }

  resize() {
    const r = this.canvas.parentElement.getBoundingClientRect();
    this.dpr = Math.min(3, window.devicePixelRatio || 1);
    this.W = Math.max(100, r.width);
    this.H = Math.max(100, r.height);
    this.canvas.width = Math.round(this.W * this.dpr);
    this.canvas.height = Math.round(this.H * this.dpr);
    this.canvas.style.width = this.W + 'px';
    this.canvas.style.height = this.H + 'px';
    this.sync(true);
  }

  /** projection of table units to CSS pixels */
  computeProjection(G, rackCount) {
    const W = this.W, H = this.H;
    const portrait = W / H < 0.85;
    // the rack: as large as the width allows, but not more than ~13% of height
    const rackSlots = rackCount + 1.6;
    if (!rackCount) {
      const E0 = G.extent;
      const s0 = Math.max(6, Math.min(W / (2 * E0), (H - 8) / (2 * E0)));
      this.proj = { s: s0, cx: W / 2, cy: H / 2, rw: 0, rackY: H, rackH: 0, portrait, E: E0 };
      return this.proj;
    }
    let rw = Math.min((W * 0.96) / rackSlots, H * 0.1, 120);
    rw = Math.max(18, rw);
    const rackH = rw * TH * 1.25 + 14;
    const E = portrait ? G.meldR + TH * 0.8 : G.extent;
    const avail = H - rackH - (portrait ? 64 : 8);
    const s = Math.max(6, Math.min(W / (2 * E), avail / (2 * E)));
    const cx = W / 2;
    const cy = (portrait ? 56 : 4) + avail / 2;
    this.proj = { s, cx, cy, rw, rackY: H - rackH + 6, rackH, portrait, E };
    return this.proj;
  }

  project(x, z, y = 0) {
    const p = this.proj;
    return [p.cx + x * p.s, p.cy + z * p.s - y * p.s * 0.55];
  }

  /** rebuild targets from the engine */
  sync(snap = false) {
    const eng = this.ctl.engine;
    if (!eng || !eng.wall) return;
    const view = this.ctl.viewOptions();
    const { G, tiles, rack } = layoutTable(eng, view);
    const proj = this.computeProjection(G, rack.length);
    this.G = G;
    this.targets = tiles;
    // the rack in screen space, converted to table units for animation
    const n = rack.length;
    const rw = proj.rw;
    const drawnId = eng.turn === view.humanSeat && eng.drawn ? eng.drawn.id : null;
    const total = n * rw + (drawnId !== null ? rw * 0.4 : 0);
    let x0 = (this.W - total) / 2;
    this.rackRects = [];
    for (const r of rack) {
      if (r.tile.id === drawnId) x0 += rw * 0.4;
      const cx = x0 + rw / 2;
      const cy = proj.rackY + (rw * TH) / 2 + 4;
      x0 += rw;
      const tx = (cx - proj.cx) / proj.s;
      const tz = (cy - proj.cy) / proj.s;
      this.targets.set(r.tile.id, { x: tx, z: tz, y: 0, rot: 0, pose: 'rack', faceUp: true, area: 'rack', scale: rw / proj.s, index: r.index });
      this.rackRects.push({ id: r.tile.id, kind: r.tile.kind, cx, cy, w: rw, h: rw * TH });
    }
    // forget tiles that left the table (new hand)
    for (const id of [...this.state.keys()]) if (!this.targets.has(id)) this.state.delete(id);
    for (const [id, t] of this.targets) {
      let st = this.state.get(id);
      if (!st || snap) {
        st = { x: t.x, z: t.z, y: t.y, rot: t.rot, flip: t.faceUp ? 1 : 0, scale: t.scale || 1 };
        this.state.set(id, st);
      }
    }
  }

  onPointer(e) {
    const rect = this.canvas.getBoundingClientRect();
    const x = e.clientX - rect.left, y = e.clientY - rect.top;
    let hit = null;
    for (const r of this.rackRects) {
      if (x >= r.cx - r.w / 2 && x <= r.cx + r.w / 2 && y >= r.cy - r.h / 2 - r.w * 0.3 && y <= r.cy + r.h / 2) hit = r.id;
    }
    this.hover = hit;
    this.canvas.style.cursor = hit !== null && this.ctl.canPickTile(hit) ? 'pointer' : 'default';
    if (e.type === 'pointerdown' && hit !== null) this.ctl.pickTile(hit, e.pointerType);
  }

  frame(now) {
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    const eng = this.ctl.engine;
    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.W, this.H);
    if (!eng || !eng.wall || !this.proj) return;
    const reduced = settings.reducedMotion();
    const speed = Number(settings.get('animSpeed')) || 1;
    const k = reduced ? 1 : 1 - Math.exp(-dt * 9 * speed);
    for (const [id, t] of this.targets) {
      const st = this.state.get(id);
      if (!st) continue;
      st.x += (t.x - st.x) * k;
      st.z += (t.z - st.z) * k;
      st.y += (t.y - st.y) * k;
      st.scale += ((t.scale || 1) - st.scale) * k;
      let dr = t.rot - st.rot;
      if (dr > 2) dr -= 4; else if (dr < -2) dr += 4;
      st.rot += dr * k;
      if (Math.abs(t.rot - st.rot) < 0.01) st.rot = t.rot;
      st.flip += ((t.faceUp ? 1 : 0) - st.flip) * Math.min(1, k * 1.2);
    }
    this.drawTable(ctx);
    // draw order: wall, ponds, melds, hands, rack (the moving ones on top)
    const order = { wall: 0, pond: 1, bonus: 2, meld: 2, hand: 3, rack: 5 };
    const list = [...this.targets.entries()].map(([id, t]) => ({ id, t, st: this.state.get(id) })).filter((o) => o.st);
    list.sort((a, b) => {
      const ma = Math.hypot(a.t.x - a.st.x, a.t.z - a.st.z) > 0.5 ? 4 : 0;
      const mb = Math.hypot(b.t.x - b.st.x, b.t.z - b.st.z) > 0.5 ? 4 : 0;
      return (order[a.t.area] + ma) - (order[b.t.area] + mb) || a.st.y - b.st.y || a.st.z - b.st.z;
    });
    const tileOf = this.ctl.tileById;
    for (const o of list) {
      const tile = tileOf(o.id);
      if (!tile) continue;
      if (o.t.area === 'rack') this.drawRackTile(ctx, o, tile, now);
      else if (o.t.pose === 'stand' && Math.abs(o.st.x - o.t.x) + Math.abs(o.st.z - o.t.z) < 0.3) this.drawStanding(ctx, o);
      else this.drawFlat(ctx, o, tile, now);
    }
    this.drawSeatMarkers(ctx);
  }

  drawTable(ctx) {
    const G = this.G;
    const p = this.proj;
    const half = (p.portrait ? p.E : G.extent) * p.s;
    const felt = this.felt || { felt: '#1f5a3e', feltDark: '#0f3324' };
    ctx.save();
    // wooden rim
    roundRect(ctx, p.cx - half - 10, p.cy - half - 10, half * 2 + 20, half * 2 + 20, 26);
    const wood = ctx.createLinearGradient(0, p.cy - half, 0, p.cy + half);
    wood.addColorStop(0, '#6b3a1e'); wood.addColorStop(0.5, '#4a2512'); wood.addColorStop(1, '#2e160a');
    ctx.fillStyle = wood;
    ctx.shadowColor = 'rgba(0,0,0,0.55)'; ctx.shadowBlur = 30; ctx.shadowOffsetY = 12;
    ctx.fill();
    ctx.shadowColor = 'transparent';
    // felt
    roundRect(ctx, p.cx - half, p.cy - half, half * 2, half * 2, 18);
    const g = ctx.createRadialGradient(p.cx, p.cy, half * 0.1, p.cx, p.cy, half * 1.4);
    g.addColorStop(0, felt.felt); g.addColorStop(1, felt.feltDark);
    ctx.fillStyle = g;
    ctx.fill();
    // stitched inner border
    ctx.setLineDash([6, 6]);
    ctx.strokeStyle = 'rgba(255,240,200,0.18)';
    ctx.lineWidth = 1.5;
    roundRect(ctx, p.cx - half + 8, p.cy - half + 8, half * 2 - 16, half * 2 - 16, 12);
    ctx.stroke();
    ctx.setLineDash([]);
    // centre: prevailing wind and wall count
    const eng = this.ctl.engine;
    const c = 2.2 * p.s;
    roundRect(ctx, p.cx - c, p.cy - c, c * 2, c * 2, c * 0.25);
    ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fill();
    ctx.strokeStyle = 'rgba(232,196,110,0.6)'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#f3d98a';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `700 ${c * 0.95}px 'MM Serif', serif`;
    ctx.fillText(WIND_CHARS[eng.round % 4], p.cx, p.cy - c * 0.18);
    ctx.font = `600 ${Math.max(9, c * 0.26)}px system-ui, sans-serif`;
    ctx.fillStyle = 'rgba(255,245,220,0.9)';
    ctx.fillText(this.ctl.centerLabel(), p.cx, p.cy + c * 0.62);
    ctx.restore();
  }

  drawSeatMarkers(ctx) {
    const eng = this.ctl.engine;
    const pos = positionsFor(eng.n);
    const p = this.proj;
    for (let s = 0; s < eng.n; s++) {
      const [x, z] = toWorld(pos[s], 0, 2.65);
      const [sx, sy] = this.project(x, z);
      const r = Math.max(7, p.s * 0.42);
      ctx.save();
      ctx.beginPath(); ctx.arc(sx, sy, r, 0, Math.PI * 2);
      const active = eng.turn === s && eng.phase === 'turn';
      ctx.fillStyle = s === eng.dealer ? '#b3261e' : 'rgba(0,0,0,0.45)';
      if (active) { ctx.shadowColor = '#ffd36b'; ctx.shadowBlur = 16; }
      ctx.fill();
      ctx.lineWidth = active ? 3 : 1.5;
      ctx.strokeStyle = active ? '#ffd36b' : 'rgba(243,217,138,0.7)';
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#fff4d6';
      ctx.font = `700 ${r * 1.15}px 'MM Serif', serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.translate(sx, sy);
      ctx.rotate((-pos[s] * Math.PI) / 2);
      ctx.fillText(WIND_CHARS[eng.seatWind(s) - 27], 0, 1);
      ctx.restore();
    }
  }

  bodyColors() {
    const set = getTileset(this.tileset);
    return set.body;
  }

  drawFlat(ctx, o, tile, now) {
    const p = this.proj;
    const st = o.st;
    const sc = st.scale;
    const [sx, sy] = this.project(st.x, st.z, st.y);
    const w = p.s * 0.97 * sc, h = p.s * TH * 0.97 * sc;
    const d = Math.max(1.5, p.s * 0.2 * sc);
    const angle = (-st.rot * Math.PI) / 2;
    const body = this.bodyColors();
    ctx.save();
    ctx.translate(sx, sy);
    // depth: the body is drawn below the face, offset towards the viewer
    ctx.save();
    ctx.translate(0, d);
    ctx.rotate(angle);
    roundRect(ctx, -w / 2, -h / 2, w, h, w * 0.12);
    ctx.fillStyle = body[body.length - 1].color;
    ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = d * 1.5; ctx.shadowOffsetY = d * 0.6;
    ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.translate(0, d * 0.45);
    ctx.rotate(angle);
    roundRect(ctx, -w / 2, -h / 2, w, h, w * 0.12);
    ctx.fillStyle = body[0].color;
    ctx.fill();
    ctx.restore();
    ctx.rotate(angle);
    const f = st.flip;
    const sx2 = Math.max(0.02, Math.abs(f * 2 - 1));
    ctx.scale(sx2, 1);
    const px = Math.ceil(w * this.dpr);
    const img = f >= 0.5 ? getFace(this.tileset, tile.kind, px, { indices: settings.get('showIndices') }) : getBack(this.tileset, px);
    ctx.drawImage(img, -w / 2, -h / 2, w, h);
    // highlights
    const hl = this.ctl.highlightFor(o.id, o.t);
    if (hl) {
      roundRect(ctx, -w / 2, -h / 2, w, h, w * 0.12);
      const pulse = 0.55 + 0.45 * Math.sin(now / 180);
      ctx.lineWidth = Math.max(2, w * 0.08);
      ctx.strokeStyle = hl === 'last' ? `rgba(255,120,80,${0.5 + 0.4 * pulse})` : `rgba(255,215,100,${0.6 + 0.4 * pulse})`;
      ctx.shadowColor = ctx.strokeStyle; ctx.shadowBlur = 12;
      ctx.stroke();
    }
    ctx.restore();
  }

  drawStanding(ctx, o) {
    const p = this.proj;
    const st = o.st;
    const [sx, sy] = this.project(st.x, st.z, 0);
    const pos = Math.round(st.rot) % 4;
    const odd = pos % 2 === 1;
    const len = p.s * 0.97, thick = p.s * TT;
    const w = odd ? thick : len, h = odd ? len : thick;
    const body = this.bodyColors();
    const back = body[body.length - 1].color, front = body[0].color;
    const r = Math.min(w, h) * 0.22;
    ctx.save();
    ctx.translate(sx, sy);
    // shadow
    roundRect(ctx, -w / 2 + 1, -h / 2 + p.s * 0.18, w, h, r);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fill();
    // the top edge of a standing tile: back layer on the side facing the
    // table centre, face layer on the owner's side
    const lift = p.s * 0.22;
    roundRect(ctx, -w / 2, -h / 2 - lift, w, h, r);
    ctx.fillStyle = back;
    ctx.fill();
    ctx.save();
    ctx.clip();
    ctx.fillStyle = front;
    const f = 0.45;
    if (pos === 0) ctx.fillRect(-w / 2, -h / 2 - lift + h * (1 - f), w, h * f);
    else if (pos === 2) ctx.fillRect(-w / 2, -h / 2 - lift, w, h * f);
    else if (pos === 1) ctx.fillRect(w / 2 - w * f, -h / 2 - lift, w * f, h);
    else ctx.fillRect(-w / 2, -h / 2 - lift, w * f, h);
    const g = ctx.createLinearGradient(0, -h / 2 - lift, 0, h / 2 - lift);
    g.addColorStop(0, 'rgba(255,255,255,0.28)'); g.addColorStop(1, 'rgba(0,0,0,0.12)');
    ctx.fillStyle = g;
    ctx.fillRect(-w / 2, -h / 2 - lift, w, h);
    ctx.restore();
    roundRect(ctx, -w / 2, -h / 2 - lift, w, h, r);
    ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 1; ctx.stroke();
    ctx.restore();
  }

  drawRackTile(ctx, o, tile, now) {
    const p = this.proj;
    const st = o.st;
    const [sx, sy0] = this.project(st.x, st.z, 0);
    const w = p.s * 0.97 * st.scale, h = w * TH;
    const sel = this.ctl.selected === o.id;
    const hov = this.hover === o.id && this.ctl.canPickTile(o.id);
    const lift = (sel ? 0.32 : hov ? 0.14 : 0) * h;
    const sy = sy0 - lift;
    const d = w * 0.16;
    const body = this.bodyColors();
    ctx.save();
    ctx.translate(sx, sy);
    // standing tile seen from the front: the body below the face
    roundRect(ctx, -w / 2, -h / 2 + d * 0.3, w, h + d, w * 0.12);
    ctx.fillStyle = body[body.length - 1].color;
    ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 10; ctx.shadowOffsetY = 5;
    ctx.fill();
    ctx.shadowColor = 'transparent';
    roundRect(ctx, -w / 2, -h / 2, w, h + d * 0.5, w * 0.12);
    ctx.fillStyle = body[0].color;
    ctx.fill();
    const f = st.flip;
    ctx.scale(Math.max(0.02, Math.abs(f * 2 - 1)), 1);
    const img = f >= 0.5 ? getFace(this.tileset, tile.kind, Math.ceil(w * this.dpr), { indices: settings.get('showIndices') }) : getBack(this.tileset, Math.ceil(w * this.dpr));
    ctx.drawImage(img, -w / 2, -h / 2, w, h);
    const hl = this.ctl.highlightFor(o.id, o.t);
    if (sel || hl || hov) {
      roundRect(ctx, -w / 2, -h / 2, w, h, w * 0.12);
      const pulse = 0.6 + 0.4 * Math.sin(now / 160);
      ctx.lineWidth = Math.max(2, w * 0.06);
      ctx.strokeStyle = sel ? '#ffd36b' : hl === 'hint' ? `rgba(120,220,255,${pulse})` : hl === 'riichi' ? `rgba(255,120,160,${pulse})` : hl ? `rgba(255,215,100,${pulse})` : 'rgba(255,255,255,0.6)';
      ctx.shadowColor = ctx.strokeStyle; ctx.shadowBlur = sel || hl ? 14 : 4;
      ctx.stroke();
    }
    ctx.restore();
  }

  /** screen position (CSS px) of a table point, for DOM overlays */
  screenOf(x, z) { return this.project(x, z); }
  /** screen rectangle of the table */
  tableRect() {
    const p = this.proj, G = this.G;
    const half = (p.portrait ? p.E : G.extent) * p.s;
    return { left: p.cx - half, top: p.cy - half, right: p.cx + half, bottom: p.cy + half, rackTop: p.rackY };
  }
}
