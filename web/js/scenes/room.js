// Scholar's room: rosewood, a lattice window with afternoon light, a
// painted folding screen, calligraphy, tea and incense.

import {
  TAU, makeLayer, drawLayer, lin, rad, glow, vignette, roundRect, signText, Smoke, smokeLine, Motes,
  woodGrain, grain, mountains, mix,
} from './common.js';

const ROSEWOOD = '#4a1e14';
const ROSE_LIGHT = '#7a3524';

function lattice(ctx, x, y, w, h, u, color) {
  // outer frame
  ctx.save();
  ctx.fillStyle = color;
  const f = 14 * u;
  ctx.fillRect(x - f, y - f, w + 2 * f, f);
  ctx.fillRect(x - f, y + h, w + 2 * f, f * 1.4);
  ctx.fillRect(x - f, y, f, h);
  ctx.fillRect(x + w, y, f, h);
  // highlight on the frame
  ctx.fillStyle = 'rgba(255,200,150,0.15)';
  ctx.fillRect(x - f, y - f, w + 2 * f, 2 * u);
  // the lattice: a grid of squares with a rotated square in each cell
  const cell = Math.max(22, 62 * u);
  const nx = Math.max(2, Math.round(w / cell)), ny = Math.max(2, Math.round(h / cell));
  const cw = w / nx, ch = h / ny;
  ctx.strokeStyle = color;
  ctx.lineWidth = 4.5 * u;
  ctx.lineCap = 'square';
  ctx.beginPath();
  for (let i = 1; i < nx; i++) { ctx.moveTo(x + i * cw, y); ctx.lineTo(x + i * cw, y + h); }
  for (let j = 1; j < ny; j++) { ctx.moveTo(x, y + j * ch); ctx.lineTo(x + w, y + j * ch); }
  ctx.stroke();
  ctx.lineWidth = 2.6 * u;
  ctx.beginPath();
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < ny; j++) {
      const cx = x + (i + 0.5) * cw, cy = y + (j + 0.5) * ch;
      if ((i + j) % 2 === 0) {
        ctx.moveTo(cx, cy - ch * 0.3); ctx.lineTo(cx + cw * 0.3, cy); ctx.lineTo(cx, cy + ch * 0.3); ctx.lineTo(cx - cw * 0.3, cy); ctx.closePath();
      } else {
        ctx.moveTo(x + i * cw, cy); ctx.lineTo(x + i * cw + cw * 0.25, cy);
        ctx.moveTo(x + (i + 1) * cw, cy); ctx.lineTo(x + (i + 1) * cw - cw * 0.25, cy);
        ctx.moveTo(cx, y + j * ch); ctx.lineTo(cx, y + j * ch + ch * 0.25);
        ctx.moveTo(cx, y + (j + 1) * ch); ctx.lineTo(cx, y + (j + 1) * ch - ch * 0.25);
      }
    }
  }
  ctx.stroke();
  ctx.restore();
}

function landscapePanel(ctx, x, y, w, h, rand, u) {
  // silk
  ctx.save();
  ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
  ctx.fillStyle = lin(ctx, x, y, x, y + h, [[0, '#efe2c2'], [1, '#d9c49a']]);
  ctx.fillRect(x, y, w, h);
  grain(ctx, x, y, w, h, rand, 0.06, Math.round(w * h / 60), 1);
  // ink wash mountains
  const tones = ['rgba(70,80,70,0.22)', 'rgba(50,60,55,0.35)', 'rgba(35,40,38,0.55)'];
  for (let k = 0; k < 3; k++) {
    ctx.save();
    ctx.translate(x, 0);
    mountains(ctx, w, y + h * (0.22 + k * 0.16), h * 0.22, tones[k], rand, 2 + k, null);
    ctx.restore();
    // mist band
    ctx.fillStyle = lin(ctx, 0, y + h * (0.42 + k * 0.16), 0, y + h * (0.5 + k * 0.16), [[0, 'rgba(239,226,194,0)'], [0.5, 'rgba(239,226,194,0.85)'], [1, 'rgba(239,226,194,0)']]);
    ctx.fillRect(x, y + h * (0.4 + k * 0.16), w, h * 0.12);
  }
  // a pine on a cliff, a boat, geese
  ctx.strokeStyle = 'rgba(30,30,28,0.8)'; ctx.lineWidth = 1.6 * u; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x + w * 0.2, y + h * 0.85); ctx.quadraticCurveTo(x + w * 0.35, y + h * 0.7, x + w * 0.3, y + h * 0.58); ctx.stroke();
  ctx.fillStyle = 'rgba(30,45,35,0.7)';
  for (let i = 0; i < 4; i++) {
    ctx.beginPath(); ctx.ellipse(x + w * (0.22 + i * 0.05), y + h * (0.6 + i * 0.05), w * 0.1, h * 0.012, -0.2, 0, TAU); ctx.fill();
  }
  ctx.fillStyle = 'rgba(20,20,20,0.7)';
  ctx.beginPath(); ctx.ellipse(x + w * 0.65, y + h * 0.9, w * 0.08, h * 0.008, 0, 0, Math.PI); ctx.fill();
  ctx.strokeStyle = 'rgba(20,20,20,0.6)'; ctx.lineWidth = 1 * u;
  for (let i = 0; i < 3; i++) {
    const gx = x + w * (0.6 + i * 0.08), gy = y + h * (0.12 + i * 0.02);
    ctx.beginPath(); ctx.moveTo(gx - 5 * u, gy); ctx.quadraticCurveTo(gx, gy - 3 * u, gx + 5 * u, gy); ctx.stroke();
  }
  // seal
  ctx.fillStyle = 'rgba(170,30,20,0.85)';
  ctx.fillRect(x + w * 0.78, y + h * 0.06, w * 0.08, w * 0.08);
  ctx.restore();
}

function teaSet(ctx, x, y, u) {
  // tray
  ctx.fillStyle = lin(ctx, x - 90 * u, y, x + 90 * u, y, [[0, '#2a120b'], [0.5, '#5a2a1a'], [1, '#2a120b']]);
  ctx.beginPath(); ctx.ellipse(x, y + 6 * u, 95 * u, 16 * u, 0, 0, TAU); ctx.fill();
  // teapot (yixing clay)
  const px = x - 30 * u, py = y - 4 * u;
  const clay = rad(ctx, px - 12 * u, py - 30 * u, 2, 46 * u, [[0, '#b0653f'], [0.6, '#7a3a22'], [1, '#3a170c']]);
  ctx.fillStyle = clay;
  ctx.beginPath(); ctx.ellipse(px, py - 22 * u, 34 * u, 26 * u, 0, 0, TAU); ctx.fill();
  ctx.beginPath(); // spout
  ctx.moveTo(px + 26 * u, py - 26 * u); ctx.quadraticCurveTo(px + 50 * u, py - 30 * u, px + 56 * u, py - 50 * u);
  ctx.lineTo(px + 62 * u, py - 48 * u); ctx.quadraticCurveTo(px + 56 * u, py - 20 * u, px + 28 * u, py - 12 * u); ctx.fill();
  ctx.strokeStyle = '#5a2614'; ctx.lineWidth = 6 * u; // handle
  ctx.beginPath(); ctx.ellipse(px - 36 * u, py - 24 * u, 12 * u, 15 * u, 0, Math.PI * 0.5, Math.PI * 1.5); ctx.stroke();
  ctx.fillStyle = '#6a2e18'; // lid
  ctx.beginPath(); ctx.ellipse(px, py - 46 * u, 18 * u, 5 * u, 0, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.arc(px, py - 52 * u, 5 * u, 0, TAU); ctx.fill();
  ctx.fillStyle = 'rgba(255,220,180,0.25)';
  ctx.beginPath(); ctx.ellipse(px - 12 * u, py - 32 * u, 9 * u, 6 * u, -0.5, 0, TAU); ctx.fill();
  // cups (celadon)
  for (const [cx, k] of [[x + 30 * u, 1], [x + 62 * u, 0.9]]) {
    ctx.fillStyle = lin(ctx, cx - 12 * u, 0, cx + 12 * u, 0, [[0, '#8fb39a'], [0.4, '#d6ead8'], [1, '#6d927a']]);
    ctx.beginPath();
    ctx.moveTo(cx - 13 * u * k, y - 18 * u * k); ctx.lineTo(cx + 13 * u * k, y - 18 * u * k);
    ctx.lineTo(cx + 9 * u * k, y); ctx.lineTo(cx - 9 * u * k, y); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#7a4a1a';
    ctx.beginPath(); ctx.ellipse(cx, y - 18 * u * k, 12 * u * k, 3.2 * u * k, 0, 0, TAU); ctx.fill();
  }
  return [{ x: px + 59 * u, y: py - 52 * u }, { x: x + 30 * u, y: y - 22 * u }];
}

function bonsai(ctx, x, y, u, rand) {
  // stand
  ctx.fillStyle = ROSEWOOD;
  roundRect(ctx, x - 70 * u, y - 10 * u, 140 * u, 16 * u, 4 * u); ctx.fill();
  ctx.fillRect(x - 60 * u, y + 6 * u, 10 * u, 60 * u); ctx.fillRect(x + 50 * u, y + 6 * u, 10 * u, 60 * u);
  // pot
  ctx.fillStyle = lin(ctx, x - 60 * u, 0, x + 60 * u, 0, [[0, '#1f3e5a'], [0.5, '#3f6d94'], [1, '#162c40']]);
  ctx.beginPath();
  ctx.moveTo(x - 62 * u, y - 40 * u); ctx.lineTo(x + 62 * u, y - 40 * u); ctx.lineTo(x + 50 * u, y - 10 * u); ctx.lineTo(x - 50 * u, y - 10 * u);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#d9c78f';
  ctx.fillRect(x - 64 * u, y - 44 * u, 128 * u, 6 * u);
  // trunk
  ctx.strokeStyle = '#3a2618'; ctx.lineCap = 'round';
  const pts = [[x, y - 42 * u], [x - 20 * u, y - 90 * u], [x + 18 * u, y - 130 * u], [x - 10 * u, y - 175 * u]];
  for (let i = 1; i < pts.length; i++) {
    ctx.lineWidth = (16 - i * 3.5) * u;
    ctx.beginPath(); ctx.moveTo(pts[i - 1][0], pts[i - 1][1]); ctx.lineTo(pts[i][0], pts[i][1]); ctx.stroke();
  }
  ctx.lineWidth = 5 * u;
  ctx.beginPath(); ctx.moveTo(x - 18 * u, y - 92 * u); ctx.quadraticCurveTo(x - 60 * u, y - 100 * u, x - 85 * u, y - 85 * u); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x + 14 * u, y - 125 * u); ctx.quadraticCurveTo(x + 50 * u, y - 130 * u, x + 75 * u, y - 115 * u); ctx.stroke();
  // foliage pads
  const pads = [[x - 80 * u, y - 92 * u, 42], [x + 72 * u, y - 122 * u, 46], [x - 8 * u, y - 182 * u, 50], [x + 22 * u, y - 150 * u, 30]];
  for (const [px, py, r] of pads) {
    for (let i = 0; i < 26; i++) {
      const a = rand() * TAU, d = rand() * r * u * 0.8;
      const cx = px + Math.cos(a) * d, cy = py + Math.sin(a) * d * 0.45;
      ctx.fillStyle = mix('#1e4a26', '#6aa04a', Math.max(0, (py - cy) / (r * u) * 0.8 + 0.3 * rand()));
      ctx.beginPath(); ctx.ellipse(cx, cy, 11 * u, 7 * u, 0, 0, TAU); ctx.fill();
    }
  }
}

function incenseBurner(ctx, x, y, u) {
  const bronze = lin(ctx, x - 30 * u, 0, x + 30 * u, 0, [[0, '#3a2a12'], [0.4, '#a3803e'], [0.7, '#6a5020'], [1, '#2a1c0a']]);
  ctx.fillStyle = bronze;
  ctx.beginPath(); ctx.ellipse(x, y - 28 * u, 34 * u, 26 * u, 0, 0, Math.PI); ctx.fill();
  ctx.fillRect(x - 36 * u, y - 34 * u, 72 * u, 8 * u);
  ctx.strokeStyle = '#6a5020'; ctx.lineWidth = 5 * u;
  for (const k of [-1, 1]) {
    ctx.beginPath(); ctx.arc(x + k * 34 * u, y - 40 * u, 8 * u, Math.PI, TAU); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x + k * 18 * u, y - 6 * u); ctx.lineTo(x + k * 24 * u, y + 6 * u); ctx.stroke();
  }
  ctx.beginPath(); ctx.moveTo(x, y - 4 * u); ctx.lineTo(x, y + 6 * u); ctx.stroke();
  ctx.strokeStyle = '#8a3a1a'; ctx.lineWidth = 1.5 * u;
  for (const dx of [-6, 0, 7]) { ctx.beginPath(); ctx.moveTo(x + dx * u, y - 34 * u); ctx.lineTo(x + dx * u * 1.4, y - 70 * u); ctx.stroke(); }
  return [[x - 8.4 * u, y - 70 * u], [x, y - 70 * u], [x + 9.8 * u, y - 70 * u]];
}

export default {
  id: 'room',
  palette: { primary: '#7a3524', secondary: '#c9a978', glow: '#ffd9a0', felt: '#2f5b3a', feltDark: '#1b3a24', text: '#fff4e0' },
  chars: '吉祥如意平安福壽',
  setup(env) {
    const { W, H, scale, rand, q } = env;
    const u = Math.max(0.55, Math.min(W / 1600, H / 900) * 1.0 + (W < H ? 0.25 : 0));
    const floorY = H * (W < H ? 0.78 : 0.74);
    const win = W < H
      ? { x: W * 0.12, y: H * 0.2, w: W * 0.5, h: H * 0.28 }
      : { x: W * 0.1, y: H * 0.13, w: W * 0.24, h: H * 0.42 };
    const st = { u, floorY, win, t: 0 };

    // outside the window: a bright garden with bamboo (the bamboo moves)
    st.outside = makeLayer(W, H, scale, (c) => {
      c.save();
      c.beginPath(); c.rect(win.x, win.y, win.w, win.h); c.clip();
      c.fillStyle = lin(c, 0, win.y, 0, win.y + win.h, [[0, '#fffdf2'], [0.6, '#fbefd0'], [1, '#e8efcf']]);
      c.fillRect(win.x, win.y, win.w, win.h);
      c.globalAlpha = 0.35;
      c.translate(win.x, 0);
      mountains(c, win.w, win.y + win.h * 0.45, win.h * 0.25, '#b9c9a7', rand, 2, null);
      c.restore();
    });
    st.bamboo = Array.from({ length: 7 }, (_, i) => ({ x: win.x + win.w * (i / 6) + (rand() - 0.5) * 30 * u, w: (5 + rand() * 6) * u, ph: rand() * TAU, a: 0.35 + rand() * 0.3 }));

    st.mid = makeLayer(W, H, scale, (c) => {
      // wall
      c.fillStyle = lin(c, 0, 0, 0, floorY, [[0, '#3d2716'], [0.18, '#8c6a43'], [0.55, '#c3a272'], [1, '#9c7a4c']]);
      c.fillRect(0, 0, W, floorY);
      grain(c, 0, 0, W, floorY, rand, 0.05, Math.round(W * floorY / 120), 1.5);
      // warm light falling on the wall around the window
      c.fillStyle = rad(c, win.x + win.w / 2, win.y + win.h * 0.6, 0, win.w * 1.6, [[0, 'rgba(255,230,170,0.35)'], [1, 'rgba(255,230,170,0)']]);
      c.fillRect(0, 0, W, floorY);
      // the window hole stays transparent: punch it out
      c.save(); c.globalCompositeOperation = 'destination-out';
      c.fillRect(win.x, win.y, win.w, win.h); c.restore();
      lattice(c, win.x, win.y, win.w, win.h, u, '#3a160d');
      // sill shadow
      c.fillStyle = 'rgba(0,0,0,0.25)';
      c.fillRect(win.x - 14 * u, win.y + win.h + 20 * u, win.w + 28 * u, 6 * u);

      // ceiling beam with brackets
      woodGrain(c, 0, 0, W, H * 0.07, rand, '#3a1a10', '#000', false, 40);
      c.fillStyle = lin(c, 0, H * 0.07, 0, H * 0.1, [[0, 'rgba(0,0,0,0.5)'], [1, 'rgba(0,0,0,0)']]);
      c.fillRect(0, H * 0.07, W, H * 0.03);
      c.fillStyle = '#b8892b';
      for (let x = W * 0.08; x < W; x += W * 0.21) { c.fillRect(x, H * 0.03, 30 * u, 4 * u); }

      // calligraphy plaque above the centre
      const pw = Math.min(W * 0.34, 520 * u), ph = pw * 0.24, px = W / 2 - pw / 2, py = H * 0.1;
      c.fillStyle = 'rgba(0,0,0,0.35)';
      roundRect(c, px + 6 * u, py + 8 * u, pw, ph, 6 * u); c.fill();
      c.fillStyle = lin(c, 0, py, 0, py + ph, [[0, '#2a110a'], [0.5, '#4a1e14'], [1, '#1e0b06']]);
      roundRect(c, px, py, pw, ph, 6 * u); c.fill();
      c.strokeStyle = '#b8892b'; c.lineWidth = 3 * u;
      roundRect(c, px + 7 * u, py + 7 * u, pw - 14 * u, ph - 14 * u, 4 * u); c.stroke();
      signText(c, '吉祥如意', W / 2, py + ph / 2 + 2 * u, ph * 0.56, { color: '#e3b95a', font: 'brush', glowColor: 'rgba(255,200,100,0.5)', glowBlur: 6 * u });

      // hanging scrolls flanking the centre
      const scroll = (sx, text) => {
        const sy = H * 0.1 + Math.min(W * 0.34, 520 * u) * 0.24 + 40 * u, sw = 66 * u, sh = Math.min(floorY - H * 0.13 - sy - 30 * u, 360 * u);
        c.fillStyle = 'rgba(0,0,0,0.3)'; c.fillRect(sx - sw / 2 + 5 * u, sy + 6 * u, sw, sh);
        c.fillStyle = '#5a6a7a'; c.fillRect(sx - sw / 2, sy, sw, sh);
        c.fillStyle = lin(c, 0, sy, 0, sy + sh, [[0, '#f1e6cc'], [1, '#e0cfa7']]);
        c.fillRect(sx - sw / 2 + 7 * u, sy + 26 * u, sw - 14 * u, sh - 50 * u);
        signText(c, text, sx, sy + 60 * u, Math.min(46 * u, (sh - 90 * u) / (text.length * 1.08)), { vertical: true, color: '#1d1a16', font: 'brush' });
        c.fillStyle = '#a3241a'; c.fillRect(sx + 10 * u, sy + sh - 52 * u, 12 * u, 12 * u);
        c.fillStyle = '#2a120a';
        roundRect(c, sx - sw / 2 - 8 * u, sy - 8 * u, sw + 16 * u, 10 * u, 4 * u); c.fill();
        roundRect(c, sx - sw / 2 - 10 * u, sy + sh - 4 * u, sw + 20 * u, 12 * u, 5 * u); c.fill();
        c.strokeStyle = '#2a120a'; c.lineWidth = 1.5 * u;
        c.beginPath(); c.moveTo(sx - sw / 2, sy - 4 * u); c.lineTo(sx, sy - 34 * u); c.lineTo(sx + sw / 2, sy - 4 * u); c.stroke();
      };
      if (W >= H) { scroll(W * 0.42, '平安'); scroll(W * 0.58, '福壽'); }

      // wainscot
      const wy = floorY - H * 0.13;
      woodGrain(c, 0, wy, W, floorY - wy, rand, '#5a2618', '#1a0805', false, 60);
      c.strokeStyle = 'rgba(20,6,3,0.8)'; c.lineWidth = 3 * u;
      const pnl = 160 * u;
      for (let x = 10 * u; x < W; x += pnl) {
        roundRect(c, x + 8 * u, wy + 12 * u, pnl - 16 * u, floorY - wy - 24 * u, 4 * u); c.stroke();
        c.strokeStyle = 'rgba(255,190,140,0.12)';
        roundRect(c, x + 10 * u, wy + 14 * u, pnl - 16 * u, floorY - wy - 24 * u, 4 * u); c.stroke();
        c.strokeStyle = 'rgba(20,6,3,0.8)';
      }
      c.fillStyle = '#2a0f08'; c.fillRect(0, wy - 6 * u, W, 8 * u);

      // floor: planks in perspective
      const vx = W / 2, vy = floorY - H * 0.9;
      c.fillStyle = lin(c, 0, floorY, 0, H, [[0, '#5a3220'], [1, '#2a140b']]);
      c.fillRect(0, floorY, W, H - floorY);
      c.strokeStyle = 'rgba(0,0,0,0.35)'; c.lineWidth = 1.5 * u;
      for (let i = -30; i <= 30; i++) {
        const x0 = vx + i * 70 * u;
        c.beginPath(); c.moveTo(vx + (x0 - vx) * (floorY - vy) / (H - vy), floorY); c.lineTo(x0, H); c.stroke();
      }
      // light patch of the window on the floor
      c.save();
      c.globalCompositeOperation = 'lighter';
      c.fillStyle = 'rgba(255,215,150,0.16)';
      c.beginPath();
      c.moveTo(win.x + win.w * 0.3, floorY + 4 * u); c.lineTo(win.x + win.w * 1.3, floorY + 4 * u);
      c.lineTo(win.x + win.w * 2.0, H); c.lineTo(win.x + win.w * 0.5, H); c.closePath(); c.fill();
      c.restore();
      // rug
      const rw = W * 0.7, ry = floorY + (H - floorY) * 0.18;
      c.save();
      c.beginPath();
      c.moveTo(W / 2 - rw * 0.36, ry); c.lineTo(W / 2 + rw * 0.36, ry); c.lineTo(W / 2 + rw * 0.55, H + 10); c.lineTo(W / 2 - rw * 0.55, H + 10); c.closePath();
      c.fillStyle = lin(c, 0, ry, 0, H, [[0, '#5e1414'], [1, '#3a0a0a']]); c.fill();
      c.clip();
      c.strokeStyle = 'rgba(214,170,80,0.55)'; c.lineWidth = 4 * u;
      c.beginPath();
      c.moveTo(W / 2 - rw * 0.33, ry + 10 * u); c.lineTo(W / 2 + rw * 0.33, ry + 10 * u); c.lineTo(W / 2 + rw * 0.52, H + 10); c.moveTo(W / 2 - rw * 0.33, ry + 10 * u); c.lineTo(W / 2 - rw * 0.52, H + 10);
      c.stroke();
      c.globalAlpha = 0.25; c.lineWidth = 2 * u;
      for (let i = 0; i < 12; i++) { c.beginPath(); c.arc(W / 2 + (i - 5.5) * 70 * u, H, 40 * u, Math.PI, TAU); c.stroke(); }
      c.restore();

      // columns
      for (const cx of [W * 0.025, W * 0.975]) {
        const cw = Math.max(26, 54 * u);
        c.fillStyle = lin(c, cx - cw / 2, 0, cx + cw / 2, 0, [[0, '#2a0c06'], [0.35, ROSE_LIGHT], [0.6, '#5a2216'], [1, '#1a0603']]);
        c.fillRect(cx - cw / 2, 0, cw, floorY + 10 * u);
        c.fillStyle = '#6a6258';
        roundRect(c, cx - cw * 0.7, floorY - 6 * u, cw * 1.4, 22 * u, 5 * u); c.fill();
        c.fillStyle = '#b8892b'; c.fillRect(cx - cw / 2, H * 0.2, cw, 5 * u); c.fillRect(cx - cw / 2, H * 0.22, cw, 2 * u);
      }

      // folding screen on the right
      if (W >= H * 0.9) {
        const sx = W * 0.7, sw = W * 0.26, sh = floorY - H * 0.22, sy = H * 0.24;
        const n = 4, pw2 = sw / n;
        for (let i = 0; i < n; i++) {
          const x0 = sx + i * pw2;
          const tilt = i % 2 ? 0.94 : 1;
          c.save();
          c.translate(x0, sy + (1 - tilt) * sh * 0.5);
          c.fillStyle = '#2a0f08';
          c.fillRect(0, 0, pw2, sh * tilt + 30 * u);
          c.fillStyle = lin(c, 0, 0, pw2, 0, i % 2 ? [[0, 'rgba(0,0,0,0.25)'], [1, 'rgba(0,0,0,0)']] : [[0, 'rgba(255,220,180,0.05)'], [1, 'rgba(0,0,0,0.2)']]);
          landscapePanel(c, 8 * u, 10 * u, pw2 - 16 * u, sh * tilt - 30 * u, rand, u);
          c.fillRect(0, 0, pw2, sh * tilt + 30 * u);
          c.fillStyle = '#b8892b';
          c.fillRect(0, sh * tilt - 14 * u, pw2, 3 * u);
          c.restore();
        }
      }

      // side table with tea on the left, bonsai on the right
      const tx = W < H ? W * 0.22 : W * 0.12, ty = floorY + (H - floorY) * 0.25;
      c.fillStyle = 'rgba(0,0,0,0.35)';
      c.beginPath(); c.ellipse(tx, H - 6 * u, 150 * u, 18 * u, 0, 0, TAU); c.fill();
      c.fillStyle = lin(c, 0, ty, 0, ty + 30 * u, [[0, ROSE_LIGHT], [1, ROSEWOOD]]);
      roundRect(c, tx - 150 * u, ty, 300 * u, 22 * u, 6 * u); c.fill();
      c.fillStyle = ROSEWOOD;
      c.fillRect(tx - 135 * u, ty + 20 * u, 16 * u, H - ty); c.fillRect(tx + 119 * u, ty + 20 * u, 16 * u, H - ty);
      c.fillStyle = '#3a140c';
      c.fillRect(tx - 120 * u, ty + 22 * u, 240 * u, 20 * u);
      st.teaSpouts = teaSet(c, tx, ty, u);
      const ix = W < H ? W * 0.8 : W * 0.25, iy = floorY + 2 * u;
      st.incense = W < H ? [] : incenseBurner(c, ix, iy, u * 0.9);
      bonsai(c, W < H ? W * 0.82 : W * 0.885, floorY + (H - floorY) * 0.45, u, rand);
    });

    // overlay: vignette and the board shade
    st.over = makeLayer(W, H, scale, (c) => vignette(c, W, H, 0.7, 0.28, '20,8,2'));

    const pn = q.particles;
    st.dust = new Motes(Math.round(70 * pn), { x: win.x, y: win.y, w: win.w * 2.4, h: H - win.y }, rand, { color: 'rgba(255,235,190,1)', size: 1.6 * u, speed: 5 * u });
    st.steam = st.teaSpouts.map((p, i) => new Smoke(p.x, p.y, { rand, rate: 5 * pn + 1, life: 3.5, size: 7 * u, rise: 22 * u, spread: 14 * u, alpha: 0.16, color: 'rgba(255,250,240,1)', wind: i ? 0.5 : 1.5 }));
    // light shafts: polygons from the window down to the floor
    st.rays = Array.from({ length: 6 }, (_, i) => ({ k: i / 5, ph: rand() * TAU, w: 0.08 + rand() * 0.1 }));
    return st;
  },
  draw(ctx, st, f) {
    const { W, H, t, dt } = f;
    const { win, u } = st;
    const px = f.focus.x * 6, py = f.focus.y * 4;
    drawLayer(ctx, st.outside);
    // bamboo outside, swaying
    ctx.save();
    ctx.beginPath(); ctx.rect(win.x, win.y, win.w, win.h); ctx.clip();
    for (const b of st.bamboo) {
      const sway = Math.sin(t * 0.6 + b.ph) * 8 * u;
      ctx.strokeStyle = `rgba(60,90,50,${b.a})`;
      ctx.lineWidth = b.w;
      ctx.beginPath(); ctx.moveTo(b.x, win.y + win.h); ctx.quadraticCurveTo(b.x + sway * 0.3, win.y + win.h * 0.5, b.x + sway, win.y - 10); ctx.stroke();
      ctx.fillStyle = `rgba(60,100,50,${b.a * 0.9})`;
      for (let k = 0; k < 5; k++) {
        const ly = win.y + win.h * (0.1 + k * 0.17), lx = b.x + sway * (1 - k * 0.17);
        ctx.save(); ctx.translate(lx, ly); ctx.rotate((k % 2 ? 1 : -1) * (0.9 + Math.sin(t + k + b.ph) * 0.15));
        ctx.beginPath(); ctx.ellipse(0, -18 * u, 4 * u, 18 * u, 0, 0, TAU); ctx.fill(); ctx.restore();
      }
    }
    ctx.restore();
    drawLayer(ctx, st.mid, px * 0.3, py * 0.3);
    glow(ctx, win.x + win.w / 2, win.y + win.h / 2, Math.max(win.w, win.h) * 0.9, 'rgba(255,225,160,1)', 0.22 + 0.04 * Math.sin(t * 0.3));

    // light shafts
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const r of st.rays) {
      const a = 0.05 + 0.035 * Math.sin(t * 0.35 + r.ph);
      const x0 = win.x + win.w * r.k, x1 = x0 + win.w * r.w;
      const dx = win.w * 1.1, dy = H - win.y;
      ctx.fillStyle = lin(ctx, x0, win.y, x0 + dx, win.y + dy, [[0, `rgba(255,228,170,${a})`], [1, 'rgba(255,228,170,0)']]);
      ctx.beginPath();
      ctx.moveTo(x0, win.y); ctx.lineTo(x1, win.y); ctx.lineTo(x1 + dx * 1.15, win.y + dy); ctx.lineTo(x0 + dx * 0.95, win.y + dy); ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    // dust: bright inside the shafts
    st.dust.update(dt);
    st.dust.draw(ctx, (x, y) => {
      const rel = (x - win.x - (y - win.y) * 0.95) / win.w;
      return rel > -0.1 && rel < 1.2 ? 0.7 : 0.08;
    });
    for (const s of st.steam) { s.update(dt); s.draw(ctx); }
    st.incense.forEach(([x, y], i) => {
      smokeLine(ctx, x, y, 140 * u, t + i * 2.1, 'rgba(225,225,235,', 1.1 * u, i * 3);
      glow(ctx, x, y, 5 * u, 'rgba(255,120,40,1)', 0.6 + 0.3 * Math.sin(t * 3 + i));
    });
    drawLayer(ctx, st.over);
  },
};
