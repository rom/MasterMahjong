// Jade Dragon Club: a 1930s mahjong club. Walnut panelling with brass
// art-deco inlays, velvet curtains, a backlit bar, players at distant
// tables under pendant lamps, ceiling fans and drifting smoke.

import {
  TAU, makeLayer, drawLayer, lin, rad, glow, vignette, roundRect, signText, seated, smokeLine, softSprite, woodGrain, mix, grain,
} from './common.js';

const BRASS = '#c9a24a';

function sunburst(c, x, y, r, u, rays = 13) {
  c.save();
  c.strokeStyle = BRASS; c.lineWidth = 1.6 * u;
  for (let i = 0; i <= rays; i++) {
    const a = Math.PI + (i / rays) * Math.PI;
    c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); c.stroke();
  }
  for (const k of [0.35, 0.7, 1]) { c.beginPath(); c.arc(x, y, r * k, Math.PI, TAU); c.stroke(); }
  c.restore();
}

function curtain(c, x, w, H, u, side, rand) {
  // gathered velvet with folds; tied back at 60 % height
  const folds = 9;
  const tieY = H * 0.62;
  for (let i = 0; i < folds; i++) {
    const k0 = i / folds, k1 = (i + 1) / folds;
    const g = lin(c, x + w * k0, 0, x + w * k1, 0, [[0, '#2a0306'], [0.45, '#9a1320'], [0.6, '#c42634'], [1, '#3a0508']]);
    c.fillStyle = g;
    c.beginPath();
    const pull = side < 0 ? 1 - k0 : k0; // folds pulled towards the tie
    const tieX = side < 0 ? x + w * 0.15 : x + w * 0.85;
    c.moveTo(x + w * k0, 0); c.lineTo(x + w * k1, 0);
    c.quadraticCurveTo(x + w * k1, tieY * 0.6, tieX + (k1 - 0.5) * w * 0.25, tieY);
    c.quadraticCurveTo(x + w * k1 + side * pull * 10 * u, H * 0.85, x + w * k1 + side * w * 0.1 * pull, H);
    c.lineTo(x + w * k0 + side * w * 0.1 * pull, H);
    c.quadraticCurveTo(x + w * k0, H * 0.85, tieX + (k0 - 0.5) * w * 0.25, tieY);
    c.quadraticCurveTo(x + w * k0, tieY * 0.6, x + w * k0, 0);
    c.fill();
  }
  // gold rope and tassel
  const tx = side < 0 ? x + w * 0.15 : x + w * 0.85;
  c.strokeStyle = BRASS; c.lineWidth = 5 * u;
  c.beginPath(); c.moveTo(tx - w * 0.2, tieY); c.quadraticCurveTo(tx, tieY + 12 * u, tx + w * 0.2, tieY); c.stroke();
  c.fillStyle = BRASS;
  c.beginPath(); c.arc(tx, tieY + 10 * u, 7 * u, 0, TAU); c.fill();
  for (let i = -3; i <= 3; i++) { c.fillRect(tx + i * 2 * u, tieY + 14 * u, 1.5 * u, 34 * u); }
  // pelmet
  c.fillStyle = lin(c, 0, 0, 0, 40 * u, [[0, '#5a0a10'], [1, '#2a0306']]);
  c.fillRect(x, 0, w, 36 * u);
  c.fillStyle = BRASS;
  for (let xx = x + 8 * u; xx < x + w; xx += 16 * u) { c.beginPath(); c.arc(xx, 38 * u, 5 * u, 0, Math.PI); c.fill(); }
  void rand;
}

function bottles(c, x, y, w, h, u, rand) {
  // two shelves of bottles in front of a mirror, lit from below
  c.fillStyle = lin(c, 0, y, 0, y + h, [[0, '#1a1410'], [1, '#2a1e12']]);
  c.fillRect(x, y, w, h);
  c.fillStyle = rad(c, x + w / 2, y + h * 0.6, 0, w * 0.6, [[0, 'rgba(255,190,110,0.35)'], [1, 'rgba(255,190,110,0)']]);
  c.fillRect(x, y, w, h);
  const cols = ['#3a6a2a', '#7a3a12', '#c8a040', '#2a3a6a', '#8a1a2a', '#d0d0c0', '#5a2a5a', '#a06020'];
  for (let s = 0; s < 3; s++) {
    const sy = y + h * (0.32 + s * 0.31);
    c.fillStyle = '#5a3a1a'; c.fillRect(x, sy, w, 4 * u);
    c.fillStyle = 'rgba(255,200,120,0.5)'; c.fillRect(x, sy, w, 1 * u);
    let bx = x + 6 * u;
    while (bx < x + w - 14 * u) {
      const bw = (8 + rand() * 7) * u, bh = (24 + rand() * 22) * u;
      const col = cols[Math.floor(rand() * cols.length)];
      c.fillStyle = lin(c, bx, 0, bx + bw, 0, [[0, mix(col, '#000000', 0.5)], [0.4, mix(col, '#ffffff', 0.25)], [1, mix(col, '#000000', 0.6)]]);
      roundRect(c, bx, sy - bh, bw, bh, 2 * u); c.fill();
      c.fillRect(bx + bw * 0.35, sy - bh - 8 * u, bw * 0.3, 9 * u);
      c.fillStyle = 'rgba(240,230,200,0.7)'; c.fillRect(bx + 1.5 * u, sy - bh * 0.6, bw - 3 * u, bh * 0.25);
      bx += bw + (3 + rand() * 4) * u;
    }
  }
}

function table(c, x, y, rw, u, felt) {
  // a distant mahjong table seen from the side: felt ellipse and legs
  c.fillStyle = '#1a0d06';
  c.fillRect(x - rw * 0.8, y, 6 * u, rw * 0.5); c.fillRect(x + rw * 0.8 - 6 * u, y, 6 * u, rw * 0.5);
  c.fillStyle = '#3a1e10';
  c.beginPath(); c.ellipse(x, y + 4 * u, rw, rw * 0.22, 0, 0, TAU); c.fill();
  c.fillStyle = felt;
  c.beginPath(); c.ellipse(x, y, rw * 0.9, rw * 0.18, 0, 0, TAU); c.fill();
  // tiny tiles on the table
  c.fillStyle = '#efe6cf';
  for (let i = -6; i <= 6; i++) c.fillRect(x + i * rw * 0.1, y - rw * 0.02, rw * 0.06, rw * 0.035);
}

export default {
  id: 'club',
  palette: { primary: '#8a1420', secondary: '#c9a24a', glow: '#ffcf8a', felt: '#1f5a3e', feltDark: '#0f3324', text: '#f7ead2' },
  chars: '玉龍俱樂部酒吧福',
  setup(env) {
    const { W, H, scale, rand, q } = env;
    const portrait = W < H;
    const u = Math.max(0.5, Math.min(W / 1600, H / 900)) * (portrait ? 1.2 : 1);
    const floorY = H * (portrait ? 0.62 : 0.66);
    const st = { u, floorY, rand };
    const curtW = portrait ? W * 0.14 : Math.max(W * 0.1, 110 * u);
    st.tables = [];
    st.lamps = [];

    st.bg = makeLayer(W, H, scale, (c) => {
      // panelled walnut wall
      woodGrain(c, 0, 0, W, floorY, rand, '#2a160c', '#000', true, Math.round(W / 6));
      c.fillStyle = lin(c, 0, 0, 0, floorY, [[0, 'rgba(0,0,0,0.65)'], [0.4, 'rgba(0,0,0,0.1)'], [1, 'rgba(0,0,0,0.45)']]);
      c.fillRect(0, 0, W, floorY);
      // panel frames with brass pinstripes
      const pw = 150 * u;
      for (let x = -pw / 2; x < W; x += pw) {
        c.strokeStyle = 'rgba(0,0,0,0.6)'; c.lineWidth = 6 * u;
        c.strokeRect(x + 12 * u, H * 0.18, pw - 24 * u, floorY - H * 0.26);
        c.strokeStyle = 'rgba(201,162,74,0.45)'; c.lineWidth = 1.2 * u;
        c.strokeRect(x + 18 * u, H * 0.18 + 6 * u, pw - 36 * u, floorY - H * 0.26 - 12 * u);
        sunburst(c, x + pw / 2, H * 0.18 + 46 * u, 30 * u, u, 9);
      }
      // frieze
      c.fillStyle = '#140a05'; c.fillRect(0, H * 0.1, W, H * 0.06);
      c.strokeStyle = BRASS; c.lineWidth = 2 * u;
      c.beginPath(); c.moveTo(0, H * 0.1); c.lineTo(W, H * 0.1); c.moveTo(0, H * 0.16); c.lineTo(W, H * 0.16); c.stroke();
      c.lineWidth = 1.2 * u;
      for (let x = 0; x < W; x += 24 * u) {
        c.beginPath(); c.moveTo(x, H * 0.155); c.lineTo(x + 12 * u, H * 0.105); c.lineTo(x + 24 * u, H * 0.155); c.stroke();
      }
      // coffered ceiling
      c.fillStyle = lin(c, 0, 0, 0, H * 0.1, [[0, '#050302'], [1, '#1a0e07']]);
      c.fillRect(0, 0, W, H * 0.1);
      c.fillStyle = 'rgba(201,162,74,0.18)';
      for (let x = 40 * u; x < W; x += 160 * u) { c.fillRect(x, H * 0.02, 120 * u, 2 * u); c.fillRect(x, H * 0.075, 120 * u, 2 * u); }

      // the club's emblem: a gilded medallion
      const mx = W / 2, my = H * (portrait ? 0.24 : 0.3), mr = Math.min(90 * u, W * 0.12);
      c.fillStyle = 'rgba(0,0,0,0.5)'; c.beginPath(); c.arc(mx + 4 * u, my + 6 * u, mr * 1.08, 0, TAU); c.fill();
      c.fillStyle = rad(c, mx - mr * 0.3, my - mr * 0.3, 0, mr * 1.2, [[0, '#2a5a42'], [1, '#0a2418']]);
      c.beginPath(); c.arc(mx, my, mr, 0, TAU); c.fill();
      c.strokeStyle = BRASS; c.lineWidth = 5 * u; c.stroke();
      c.lineWidth = 1.5 * u; c.beginPath(); c.arc(mx, my, mr * 0.86, 0, TAU); c.stroke();
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * TAU;
        c.beginPath(); c.moveTo(mx + Math.cos(a) * mr * 1.05, my + Math.sin(a) * mr * 1.05); c.lineTo(mx + Math.cos(a) * mr * 1.25, my + Math.sin(a) * mr * 1.25); c.stroke();
      }
      signText(c, '龍', mx, my + 4 * u, mr * 1.1, { color: '#e3c06a', glowColor: 'rgba(255,210,120,0.6)', glowBlur: 10 * u });
      signText(c, '玉龍俱樂部', mx, my + mr * 1.5, mr * 0.34, { color: '#d9b45a' });

      // bar on the right with shelves
      if (!portrait) {
        const bx = W * 0.66, bw = W * 0.2, by = H * 0.2, bh = floorY - H * 0.2 - 70 * u;
        bottles(c, bx, by, bw, bh, u, rand);
        c.strokeStyle = BRASS; c.lineWidth = 3 * u; c.strokeRect(bx, by, bw, bh);
        signText(c, '酒吧', bx + bw / 2, by - 18 * u, 26 * u, { color: '#ffcf8a', glowColor: 'rgba(255,170,80,0.9)', glowBlur: 12 * u });
        // counter
        c.fillStyle = lin(c, 0, floorY - 70 * u, 0, floorY, [[0, '#5a2e14'], [0.15, '#2a140a'], [1, '#140a05']]);
        c.fillRect(bx - 30 * u, floorY - 70 * u, bw + 60 * u, 70 * u);
        c.fillStyle = BRASS; c.fillRect(bx - 30 * u, floorY - 72 * u, bw + 60 * u, 4 * u);
        c.fillRect(bx - 30 * u, floorY - 14 * u, bw + 60 * u, 3 * u);
        // stools
        for (let i = 0; i < 4; i++) {
          const sx = bx + bw * (0.1 + i * 0.27);
          c.fillStyle = '#7a1018'; c.beginPath(); c.ellipse(sx, floorY - 30 * u, 14 * u, 5 * u, 0, 0, TAU); c.fill();
          c.fillStyle = BRASS; c.fillRect(sx - 1.5 * u, floorY - 28 * u, 3 * u, 28 * u);
        }
        st.bartender = { x: bx + bw * 0.55, y: floorY - 70 * u };
      }

      // floor: deco checker in perspective
      const vy = floorY - H * 0.6, vx = W / 2;
      c.fillStyle = '#120a06'; c.fillRect(0, floorY, W, H - floorY);
      const rows = 14;
      for (let r = 0; r < rows; r++) {
        const t0 = r / rows, t1 = (r + 1) / rows;
        const y0 = floorY + (H - floorY) * t0 * t0, y1 = floorY + (H - floorY) * t1 * t1;
        for (let k = -24; k < 24; k++) {
          if ((k + r) % 2) continue;
          const xa = (yy, kk) => vx + (kk * 60 * u) * (yy - vy) / (H - vy);
          c.fillStyle = 'rgba(210,190,150,0.10)';
          c.beginPath(); c.moveTo(xa(y0, k), y0); c.lineTo(xa(y0, k + 1), y0); c.lineTo(xa(y1, k + 1), y1); c.lineTo(xa(y1, k), y1); c.closePath(); c.fill();
        }
      }
      c.fillStyle = lin(c, 0, floorY, 0, floorY + 30 * u, [[0, 'rgba(0,0,0,0.7)'], [1, 'rgba(0,0,0,0)']]);
      c.fillRect(0, floorY, W, 30 * u);

      // distant tables with players
      const tbl = portrait ? [[0.25, 0.0], [0.78, 0.04]] : [[0.17, 0.0], [0.38, 0.06], [0.58, 0.03]];
      for (const [k, dy] of tbl) {
        const tx = W * k, ty = floorY + (H - floorY) * (0.12 + dy), rw = 70 * u;
        st.tables.push({ x: tx, y: ty, rw });
        st.lamps.push({ x: tx, y: H * 0.1, len: ty - H * 0.1 - 120 * u });
      }
      // wall sconces
      st.sconces = [];
      for (let x = 75 * u; x < W; x += 300 * u) {
        const sy = H * 0.3;
        if (Math.abs(x - W / 2) < 160 * u) continue;
        c.fillStyle = BRASS; c.fillRect(x - 2 * u, sy, 4 * u, 22 * u);
        c.fillStyle = lin(c, x - 14 * u, 0, x + 14 * u, 0, [[0, '#d8c8a0'], [0.5, '#fff6dc'], [1, '#c8b890']]);
        c.beginPath(); c.moveTo(x - 16 * u, sy - 6 * u); c.lineTo(x + 16 * u, sy - 6 * u); c.lineTo(x + 8 * u, sy + 10 * u); c.lineTo(x - 8 * u, sy + 10 * u); c.closePath(); c.fill();
        st.sconces.push({ x, y: sy });
      }
      grain(c, 0, 0, W, H, rand, 0.04, Math.round(W * H / 200), 1);
    }, 12);

    st.fore = makeLayer(W, H, scale, (c) => {
      curtain(c, -curtW * 0.1, curtW, H, u, -1, rand);
      curtain(c, W - curtW * 0.9, curtW, H, u, 1, rand);
      // the near table edge at the bottom: walnut rim over green felt
      const ty = H - H * (portrait ? 0.1 : 0.14);
      c.fillStyle = lin(c, 0, ty, 0, H, [[0, '#164a32'], [1, '#0a2a1c']]);
      c.beginPath(); c.moveTo(0, ty + 18 * u); c.quadraticCurveTo(W / 2, ty - 26 * u, W, ty + 18 * u); c.lineTo(W, H); c.lineTo(0, H); c.closePath(); c.fill();
      grain(c, 0, ty - 26 * u, W, H - ty + 26 * u, rand, 0.06, 1500, 1);
      c.strokeStyle = '#4a2010'; c.lineWidth = 18 * u;
      c.beginPath(); c.moveTo(-10, ty + 18 * u); c.quadraticCurveTo(W / 2, ty - 26 * u, W + 10, ty + 18 * u); c.stroke();
      c.strokeStyle = 'rgba(255,210,150,0.35)'; c.lineWidth = 2 * u;
      c.beginPath(); c.moveTo(-10, ty + 10 * u); c.quadraticCurveTo(W / 2, ty - 34 * u, W + 10, ty + 10 * u); c.stroke();
      // ashtray and a glass of whisky on the left
      const ax = W * (portrait ? 0.2 : 0.14), ay = ty + 40 * u;
      c.fillStyle = lin(c, ax - 40 * u, 0, ax + 40 * u, 0, [[0, '#3a3a40'], [0.5, '#9a9aa6'], [1, '#2a2a30']]);
      c.beginPath(); c.ellipse(ax, ay, 40 * u, 13 * u, 0, 0, TAU); c.fill();
      c.fillStyle = '#1a1a1e'; c.beginPath(); c.ellipse(ax, ay - 2 * u, 30 * u, 8 * u, 0, 0, TAU); c.fill();
      c.strokeStyle = '#e8e0d0'; c.lineWidth = 4 * u; c.lineCap = 'round';
      c.beginPath(); c.moveTo(ax + 10 * u, ay - 4 * u); c.lineTo(ax + 44 * u, ay - 12 * u); c.stroke();
      st.cig = { x: ax + 46 * u, y: ay - 13 * u };
      const gx = ax + 110 * u, gy = ay + 6 * u;
      c.fillStyle = 'rgba(200,220,230,0.18)';
      c.beginPath(); c.moveTo(gx - 24 * u, gy - 62 * u); c.lineTo(gx + 24 * u, gy - 62 * u); c.lineTo(gx + 21 * u, gy); c.lineTo(gx - 21 * u, gy); c.closePath(); c.fill();
      c.fillStyle = lin(c, 0, gy - 30 * u, 0, gy, [[0, 'rgba(210,130,40,0.85)'], [1, 'rgba(140,70,20,0.9)']]);
      c.beginPath(); c.moveTo(gx - 22.5 * u, gy - 30 * u); c.lineTo(gx + 22.5 * u, gy - 30 * u); c.lineTo(gx + 21 * u, gy - 4 * u); c.lineTo(gx - 21 * u, gy - 4 * u); c.closePath(); c.fill();
      c.fillStyle = 'rgba(230,245,255,0.5)'; c.fillRect(gx - 14 * u, gy - 44 * u, 12 * u, 14 * u);
      c.strokeStyle = 'rgba(255,255,255,0.45)'; c.lineWidth = 1.5 * u;
      c.beginPath(); c.moveTo(gx - 24 * u, gy - 62 * u); c.lineTo(gx - 21 * u, gy); c.moveTo(gx + 24 * u, gy - 62 * u); c.lineTo(gx + 21 * u, gy); c.stroke();
    });
    st.over = makeLayer(W, H, scale, (c) => vignette(c, W, H, 0.75, 0.3, '8,3,1'));

    // players at the distant tables
    st.players = [];
    for (const tb of st.tables) {
      for (const [dx, dy, s] of [[-0.95, -0.05, 1], [0.95, -0.05, 1], [0, -0.32, 0.9]]) {
        st.players.push({ x: tb.x + dx * tb.rw, y: tb.y + dy * tb.rw, h: 58 * u * s, ph: rand() * TAU, kind: Math.floor(rand() * 3), col: mix('#0a0604', '#1a100a', rand()) });
      }
    }
    st.fans = st.lamps.slice(0, portrait ? 1 : 2).map((l, i) => ({ x: (l.x + (st.lamps[i + 1] || { x: W * 0.8 }).x) / 2, y: H * 0.11, r: 70 * u, a: rand() * TAU, sp: 2.2 + rand() }));
    st.haze = Array.from({ length: Math.round(14 * q.particles) + 3 }, () => ({ x: rand() * W, y: H * (0.1 + rand() * 0.55), r: (120 + rand() * 220) * u, v: (6 + rand() * 10) * u, a: 0.04 + rand() * 0.05 }));
    return st;
  },
  draw(ctx, st, f) {
    const { W, H, t, dt } = f;
    const { u } = st;
    const fx = f.focus.x, fy = f.focus.y;
    drawLayer(ctx, st.bg, -fx * 8, -fy * 4);
    // lamps over the distant tables: cords, shades, cones of light
    ctx.save();
    for (const l of st.lamps) {
      const lx = l.x - fx * 8, ly = l.y + l.len - fy * 4;
      ctx.strokeStyle = '#000'; ctx.lineWidth = 1.5 * u;
      ctx.beginPath(); ctx.moveTo(lx, l.y); ctx.lineTo(lx, ly); ctx.stroke();
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = lin(ctx, 0, ly, 0, ly + 140 * u, [[0, 'rgba(255,210,140,0.32)'], [1, 'rgba(255,210,140,0)']]);
      ctx.beginPath(); ctx.moveTo(lx - 22 * u, ly + 12 * u); ctx.lineTo(lx + 22 * u, ly + 12 * u); ctx.lineTo(lx + 95 * u, ly + 150 * u); ctx.lineTo(lx - 95 * u, ly + 150 * u); ctx.closePath(); ctx.fill();
      ctx.restore();
      ctx.fillStyle = lin(ctx, lx - 26 * u, 0, lx + 26 * u, 0, [[0, '#0d3a26'], [0.5, '#2f8a5e'], [1, '#0a2a1c']]);
      ctx.beginPath(); ctx.moveTo(lx - 8 * u, ly - 4 * u); ctx.lineTo(lx + 8 * u, ly - 4 * u); ctx.lineTo(lx + 26 * u, ly + 14 * u); ctx.lineTo(lx - 26 * u, ly + 14 * u); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#fff1c8'; ctx.beginPath(); ctx.ellipse(lx, ly + 14 * u, 20 * u, 3 * u, 0, 0, TAU); ctx.fill();
      glow(ctx, lx, ly + 16 * u, 60 * u, 'rgba(255,200,120,1)', 0.35);
    }
    ctx.restore();
    // tables and their players
    for (const tb of st.tables) {
      const tx = tb.x - fx * 8, ty = tb.y - fy * 4;
      glow(ctx, tx, ty, tb.rw * 1.6, 'rgba(255,200,130,1)', 0.18);
    }
    for (const p of st.players) {
      if (p.y < st.tables[0].y - 1) seated(ctx, p.x - fx * 8, p.y - fy * 4, p.h, p.col, Math.sin(t * 0.7 + p.ph) * 0.12, p.kind);
    }
    for (const tb of st.tables) table(ctx, tb.x - fx * 8, tb.y - fy * 4, tb.rw, u, '#1d5a3c');
    for (const p of st.players) {
      if (p.y >= st.tables[0].y - 1) seated(ctx, p.x - fx * 8, p.y - fy * 4, p.h, p.col, Math.sin(t * 0.7 + p.ph) * 0.12, p.kind);
    }
    // bartender polishing a glass
    if (st.bartender) {
      const b = st.bartender;
      seated(ctx, b.x - fx * 8, b.y - fy * 4, 70 * u, '#0c0705', Math.sin(t * 0.5) * 0.08, 2);
      const gx = b.x - fx * 8 + Math.sin(t * 3) * 10 * u, gy = b.y - fy * 4 - 30 * u;
      ctx.fillStyle = 'rgba(230,240,255,0.35)'; ctx.fillRect(gx - 5 * u, gy - 8 * u, 10 * u, 12 * u);
    }
    // sconces
    for (const s of st.sconces) {
      glow(ctx, s.x - fx * 8, s.y - fy * 4, 70 * u, 'rgba(255,190,110,1)', 0.4 + 0.03 * Math.sin(t * 11 + s.x));
    }
    // ceiling fans (seen slightly from below)
    for (const fan of st.fans) {
      fan.a += fan.sp * dt;
      const x = fan.x - fx * 8, y = fan.y - fy * 4;
      ctx.fillStyle = '#0a0604';
      ctx.fillRect(x - 2 * u, 0, 4 * u, y);
      for (let i = 0; i < 4; i++) {
        const a = fan.a + (i * TAU) / 4;
        ctx.save(); ctx.translate(x, y); ctx.scale(1, 0.18); ctx.rotate(a);
        ctx.fillStyle = '#2a170c';
        ctx.beginPath(); ctx.ellipse(fan.r * 0.55, 0, fan.r * 0.5, 9 * u * 3, 0, 0, TAU); ctx.fill();
        ctx.restore();
      }
      ctx.fillStyle = BRASS; ctx.beginPath(); ctx.ellipse(x, y, 10 * u, 6 * u, 0, 0, TAU); ctx.fill();
    }
    // drifting haze
    ctx.save();
    const spr = softSprite('rgba(200,185,170,1)');
    for (const h of st.haze) {
      h.x += h.v * dt;
      if (h.x - h.r > W) h.x = -h.r;
      ctx.globalAlpha = h.a * (0.8 + 0.2 * Math.sin(t * 0.3 + h.y));
      ctx.drawImage(spr, h.x - h.r, h.y - h.r * 0.4, h.r * 2, h.r * 0.8);
    }
    ctx.restore();
    // foreground
    drawLayer(ctx, st.fore, fx * 6, fy * 3);
    const cg = st.cig;
    smokeLine(ctx, cg.x + fx * 6, cg.y + fy * 3, 200 * u, t, 'rgba(210,210,220,', 1.4 * u, 0);
    glow(ctx, cg.x + fx * 6, cg.y + fy * 3, 7 * u, 'rgba(255,90,30,1)', 0.7 + 0.3 * Math.sin(t * 2));
    drawLayer(ctx, st.over);
  },
};
