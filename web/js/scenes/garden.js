// Moon garden at dusk: misty mountains, a whitewashed wall with a moon
// gate, a pavilion over a koi pond, a willow, cherry blossoms and fireflies.

import {
  TAU, makeLayer, drawLayer, lin, rad, glow, vignette, roundRect, lantern, Petals, Motes, mountains, roof, mix, grain, signText,
} from './common.js';

function stars(c, W, H, rand, n) {
  for (let i = 0; i < n; i++) {
    const y = rand() * H * 0.38;
    c.globalAlpha = (0.2 + rand() * 0.8) * (1 - y / (H * 0.4));
    c.fillStyle = '#fff';
    c.beginPath(); c.arc(rand() * W, y, rand() * 1.2 + 0.2, 0, TAU); c.fill();
  }
  c.globalAlpha = 1;
}

function moon(c, x, y, r, rand) {
  c.fillStyle = rad(c, x, y, r * 0.9, r * 4, [[0, 'rgba(255,240,210,0.35)'], [0.3, 'rgba(255,220,180,0.1)'], [1, 'rgba(255,220,180,0)']]);
  c.fillRect(x - r * 4, y - r * 4, r * 8, r * 8);
  c.fillStyle = rad(c, x - r * 0.3, y - r * 0.3, r * 0.1, r, [[0, '#fffbea'], [0.8, '#f6e6bf'], [1, '#e6cf9c']]);
  c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill();
  c.save(); c.beginPath(); c.arc(x, y, r, 0, TAU); c.clip();
  for (let i = 0; i < 14; i++) {
    const a = rand() * TAU, d = rand() * r * 0.8, cr = r * (0.06 + rand() * 0.16);
    c.fillStyle = 'rgba(160,140,100,0.18)';
    c.beginPath(); c.arc(x + Math.cos(a) * d, y + Math.sin(a) * d, cr, 0, TAU); c.fill();
  }
  c.restore();
}

function pagoda(c, x, y, s, color) {
  c.fillStyle = color;
  for (let i = 0; i < 6; i++) {
    const w = (40 - i * 5) * s, yy = y - i * 18 * s;
    c.fillRect(x - w * 0.35, yy - 14 * s, w * 0.7, 14 * s);
    roof(c, x - w * 0.5, x + w * 0.5, yy - 20 * s, 7 * s, color, 0.5);
  }
  c.fillRect(x - 1 * s, y - 6 * 18 * s - 16 * s, 2 * s, 14 * s);
}

function willowTrunk(c, x, y, h, u) {
  c.fillStyle = lin(c, x - 30 * u, 0, x + 30 * u, 0, [[0, '#120c08'], [0.5, '#3a2a1c'], [1, '#0e0906']]);
  c.beginPath();
  c.moveTo(x - 34 * u, y);
  c.bezierCurveTo(x - 10 * u, y - h * 0.4, x - 30 * u, y - h * 0.7, x + 10 * u, y - h);
  c.lineTo(x + 40 * u, y - h * 0.97);
  c.bezierCurveTo(x + 10 * u, y - h * 0.7, x + 30 * u, y - h * 0.4, x + 34 * u, y);
  c.closePath(); c.fill();
  c.strokeStyle = '#1c130c'; c.lineCap = 'round';
  for (const [dx, dy, ex, ey, w] of [[0, 0.85, 1.6, 0.95, 12], [0, 0.75, -0.8, 0.98, 10], [0, 0.92, 3.2, 1.02, 8]]) {
    c.lineWidth = w * u;
    c.beginPath(); c.moveTo(x + dx * u, y - h * dy); c.quadraticCurveTo(x + ex * 60 * u, y - h * ey * 1.05, x + ex * 110 * u, y - h * ey); c.stroke();
  }
}

function pavilion(c, x0, x1, ground, u) {
  const w = x1 - x0;
  const top = ground - w * 0.62;
  // platform over the water on stilts
  c.fillStyle = '#2a1a14';
  for (let i = 0; i <= 6; i++) c.fillRect(x0 + (w * i) / 6 - 3 * u, ground, 6 * u, 40 * u);
  c.fillStyle = lin(c, 0, ground - 12 * u, 0, ground + 6 * u, [[0, '#6a4a3a'], [1, '#2e1c14']]);
  c.fillRect(x0 - w * 0.06, ground - 12 * u, w * 1.12, 18 * u);
  // balustrade
  c.strokeStyle = '#7a1a12'; c.lineWidth = 3 * u;
  c.beginPath(); c.moveTo(x0 - w * 0.05, ground - 34 * u); c.lineTo(x1 + w * 0.05, ground - 34 * u); c.stroke();
  for (let i = 0; i <= 14; i++) { const xx = x0 - w * 0.05 + (w * 1.1 * i) / 14; c.beginPath(); c.moveTo(xx, ground - 34 * u); c.lineTo(xx, ground - 12 * u); c.stroke(); }
  // inner warm glow
  c.fillStyle = rad(c, (x0 + x1) / 2, ground - w * 0.25, 0, w * 0.5, [[0, 'rgba(255,190,110,0.55)'], [1, 'rgba(255,170,90,0.05)']]);
  c.fillRect(x0, top + w * 0.12, w, ground - top - w * 0.12);
  // columns
  for (const k of [0.04, 0.34, 0.66, 0.96]) {
    const cx = x0 + w * k;
    c.fillStyle = lin(c, cx - 6 * u, 0, cx + 6 * u, 0, [[0, '#4a0c08'], [0.5, '#b2261c'], [1, '#3a0806']]);
    c.fillRect(cx - 6 * u, top + w * 0.12, 12 * u, ground - top - w * 0.12 - 10 * u);
  }
  // lintel with fretwork
  c.fillStyle = '#7a1a12';
  c.fillRect(x0 - 4 * u, top + w * 0.12, w + 8 * u, 12 * u);
  c.strokeStyle = '#d4a947'; c.lineWidth = 1.5 * u;
  for (let i = 0; i < 12; i++) { const xx = x0 + (w * i) / 12; c.strokeRect(xx + 3 * u, top + w * 0.12 + 3 * u, w / 12 - 6 * u, 6 * u); }
  // the two-tier roof
  roof(c, x0 - w * 0.02, x1 + w * 0.02, top + w * 0.02, w * 0.1, '#1d2a2e', 0.45);
  c.fillStyle = 'rgba(120,150,150,0.25)';
  for (let i = 0; i < 18; i++) { const xx = x0 + (w * i) / 18; c.fillRect(xx, top + w * 0.04, 1.5 * u, w * 0.07); }
  roof(c, x0 + w * 0.15, x1 - w * 0.15, top - w * 0.14, w * 0.12, '#1d2a2e', 0.5);
  c.fillStyle = '#7a1a12'; c.fillRect(x0 + w * 0.22, top - w * 0.03, w * 0.56, w * 0.04);
  c.fillStyle = '#d4a947';
  c.beginPath(); c.arc((x0 + x1) / 2, top - w * 0.16, 6 * u, 0, TAU); c.fill();
  c.fillRect((x0 + x1) / 2 - 2 * u, top - w * 0.22, 4 * u, w * 0.06);
  return { lanternsY: top + w * 0.15, top };
}

function rock(c, x, y, s, rand) {
  c.save();
  c.translate(x, y);
  c.beginPath();
  const n = 9;
  for (let i = 0; i <= n; i++) {
    const a = Math.PI + (i / n) * Math.PI;
    const r = s * (0.7 + rand() * 0.5);
    c.lineTo(Math.cos(a) * s * 1.1, Math.sin(a) * r * 1.6);
  }
  c.closePath();
  c.fillStyle = lin(c, -s, -s, s, s * 0.2, [[0, '#8a8d93'], [0.5, '#4d5059'], [1, '#22242a']]);
  c.fill();
  // holes of a scholar's rock
  for (let i = 0; i < 3; i++) {
    c.fillStyle = 'rgba(15,15,20,0.75)';
    c.beginPath(); c.ellipse((rand() - 0.5) * s, -s * (0.3 + rand() * 0.8), s * 0.12, s * 0.18, rand(), 0, TAU); c.fill();
  }
  c.restore();
}

function stoneLantern(c, x, y, u) {
  c.fillStyle = '#6d6a63';
  c.fillRect(x - 10 * u, y - 60 * u, 20 * u, 60 * u);
  c.fillRect(x - 26 * u, y - 70 * u, 52 * u, 12 * u);
  c.fillStyle = '#48463f';
  c.fillRect(x - 20 * u, y - 106 * u, 40 * u, 36 * u);
  c.fillStyle = '#ffcf7a';
  c.fillRect(x - 10 * u, y - 98 * u, 20 * u, 20 * u);
  roof(c, x - 30 * u, x + 30 * u, y - 122 * u, 16 * u, '#5b5952', 0.5);
  c.fillStyle = '#5b5952'; c.beginPath(); c.arc(x, y - 124 * u, 7 * u, 0, TAU); c.fill();
  return { x, y: y - 88 * u };
}

function blossomCluster(c, x, y, r, rand) {
  for (let i = 0; i < 26; i++) {
    const a = rand() * TAU, d = Math.sqrt(rand()) * r;
    const bx = x + Math.cos(a) * d, by = y + Math.sin(a) * d * 0.7;
    c.fillStyle = mix('#f7b3c8', '#fff0f4', rand());
    c.globalAlpha = 0.85;
    c.beginPath(); c.arc(bx, by, r * (0.12 + rand() * 0.12), 0, TAU); c.fill();
  }
  c.globalAlpha = 1;
}

export default {
  id: 'garden',
  palette: { primary: '#2b3b6b', secondary: '#f2b7c8', glow: '#ffd59a', felt: '#2d4a5c', feltDark: '#18303e', text: '#fff6f0' },
  chars: '月光',
  setup(env) {
    const { W, H, scale, rand, q } = env;
    const portrait = W < H;
    const u = Math.max(0.5, Math.min(W / 1600, H / 900)) * (portrait ? 1.25 : 1);
    const horizon = H * (portrait ? 0.5 : 0.56);
    const pondTop = H * (portrait ? 0.7 : 0.68);
    const st = { u, horizon, pondTop, rand };
    st.moon = { x: W * (portrait ? 0.72 : 0.8), y: H * (portrait ? 0.14 : 0.17), r: Math.max(26, 54 * u) };

    st.sky = makeLayer(W, H, scale, (c) => {
      c.fillStyle = lin(c, 0, 0, 0, horizon, [[0, '#0d1433'], [0.45, '#2b2f63'], [0.75, '#7a5a8a'], [1, '#f0a888']]);
      c.fillRect(0, 0, W, H);
      stars(c, W, H, rand, Math.round(W * H / 4000));
      moon(c, st.moon.x, st.moon.y, st.moon.r, rand);
      // clouds lit by the moon
      for (let i = 0; i < 5; i++) {
        const cx = rand() * W, cy = H * (0.08 + rand() * 0.25), cw = (180 + rand() * 260) * u;
        c.fillStyle = rad(c, cx, cy, 0, cw, [[0, 'rgba(200,180,220,0.14)'], [1, 'rgba(200,180,220,0)']]);
        c.save(); c.translate(cx, cy); c.scale(1, 0.18); c.translate(-cx, -cy);
        c.fillRect(cx - cw, cy - cw, cw * 2, cw * 2); c.restore();
      }
    }, 20);

    st.far = makeLayer(W, H, scale, (c) => {
      mountains(c, W, horizon - H * 0.3, H * 0.22, '#4c4a7a', rand, 4, 'rgba(240,168,136,0.6)');
      c.fillStyle = lin(c, 0, horizon - H * 0.12, 0, horizon - H * 0.02, [[0, 'rgba(240,180,150,0)'], [1, 'rgba(240,180,150,0.35)']]);
      c.fillRect(0, horizon - H * 0.12, W, H * 0.1);
      mountains(c, W, horizon - H * 0.18, H * 0.15, '#3a3866', rand, 6, 'rgba(220,150,140,0.45)');
      pagoda(c, W * 0.3, horizon - H * 0.105, u * 0.8, '#2c2a52');
      mountains(c, W, horizon - H * 0.08, H * 0.08, '#262648', rand, 9, 'rgba(170,120,140,0.4)');
      // tree line at the far shore
      for (let x = -10; x < W + 10; x += 6 * u) {
        const h = (10 + rand() * 18) * u;
        c.fillStyle = '#141632';
        c.beginPath(); c.ellipse(x, horizon - h * 0.3, 8 * u, h, 0, 0, TAU); c.fill();
      }
      c.fillStyle = '#141632'; c.fillRect(0, horizon - 4 * u, W, H - horizon);
    }, 20);

    st.mid = makeLayer(W, H, scale, (c) => {
      // lawn / bank between the far shore and the pond
      c.fillStyle = lin(c, 0, horizon, 0, pondTop, [[0, '#1b2a2a'], [1, '#0f1a1a']]);
      c.fillRect(0, horizon, W, pondTop - horizon + 2);
      // the wall with the moon gate
      const wx0 = portrait ? -W * 0.1 : -20, wx1 = portrait ? W * 0.62 : W * 0.46;
      const wTop = horizon - H * (portrait ? 0.1 : 0.15), wBot = pondTop - H * 0.02;
      c.save();
      c.fillStyle = lin(c, 0, wTop, 0, wBot, [[0, '#b4acb6'], [1, '#6f6878']]);
      c.fillRect(wx0, wTop, wx1 - wx0, wBot - wTop);
      grain(c, wx0, wTop, wx1 - wx0, wBot - wTop, rand, 0.08, 1500, 1.4);
      // moonlight wash
      c.fillStyle = lin(c, wx0, 0, wx1, 0, [[0, 'rgba(30,30,70,0.45)'], [1, 'rgba(60,60,110,0.05)']]);
      c.fillRect(wx0, wTop, wx1 - wx0, wBot - wTop);
      const gx = (wx0 + wx1) / 2 + (portrait ? W * 0.1 : 0), gr = Math.min((wBot - wTop) * 0.44, (wx1 - wx0) * 0.3);
      const gy = wBot - gr - 4 * u;
      c.globalCompositeOperation = 'destination-out';
      c.beginPath(); c.arc(gx, gy, gr, 0, TAU); c.fill();
      c.globalCompositeOperation = 'source-over';
      // the view through the gate: a moonlit path between bamboo and a lantern
      c.save();
      c.beginPath(); c.arc(gx, gy, gr, 0, TAU); c.clip();
      c.fillStyle = lin(c, 0, gy - gr, 0, gy + gr, [[0, '#2a2c58'], [0.55, '#3d3a66'], [0.56, '#18261f'], [1, '#0c1610']]);
      c.fillRect(gx - gr, gy - gr, gr * 2, gr * 2);
      c.fillStyle = 'rgba(190,180,210,0.35)';
      c.beginPath(); c.moveTo(gx - gr * 0.08, gy + gr * 0.12); c.lineTo(gx + gr * 0.08, gy + gr * 0.12); c.lineTo(gx + gr * 0.5, gy + gr); c.lineTo(gx - gr * 0.5, gy + gr); c.closePath(); c.fill();
      for (let i = 0; i < 16; i++) {
        const bx = gx + (rand() < 0.5 ? -1 : 1) * gr * (0.25 + rand() * 0.8), bw = (3 + rand() * 4) * u;
        c.fillStyle = mix('#0e2016', '#2f5a3a', rand());
        c.fillRect(bx, gy - gr, bw, gr * 2);
        for (let k = 0; k < 4; k++) { c.beginPath(); c.ellipse(bx + (k % 2 ? 10 : -10) * u, gy - gr + rand() * gr * 1.2, 12 * u, 3 * u, k % 2 ? 0.5 : -0.5, 0, TAU); c.fill(); }
      }
      c.fillStyle = rad(c, gx + gr * 0.3, gy + gr * 0.1, 0, gr * 0.5, [[0, 'rgba(255,190,110,0.6)'], [1, 'rgba(255,190,110,0)']]);
      c.fillRect(gx - gr, gy - gr, gr * 2, gr * 2);
      c.fillStyle = 'rgba(20,10,30,0.25)'; c.fillRect(gx - gr, gy - gr, gr * 2, gr * 2);
      c.restore();
      c.strokeStyle = '#3c3a44'; c.lineWidth = 7 * u;
      c.beginPath(); c.arc(gx, gy, gr + 3 * u, 0, TAU); c.stroke();
      c.strokeStyle = '#6d6a72'; c.lineWidth = 2 * u;
      c.beginPath(); c.arc(gx, gy, gr + 9 * u, 0, TAU); c.stroke();
      // lattice "leak windows" in the wall
      for (const k of [0.15, 0.85]) {
        const lx = wx0 + (wx1 - wx0) * k, ly = wTop + (wBot - wTop) * 0.4, lw = 34 * u;
        if (Math.abs(lx - gx) < gr + lw) continue;
        c.fillStyle = '#1a1a28'; c.fillRect(lx - lw, ly - lw, lw * 2, lw * 2);
        c.strokeStyle = '#8f8792'; c.lineWidth = 3 * u;
        for (let i = -1; i <= 1; i++) { c.beginPath(); c.moveTo(lx + i * lw * 0.5, ly - lw); c.lineTo(lx + i * lw * 0.5, ly + lw); c.moveTo(lx - lw, ly + i * lw * 0.5); c.lineTo(lx + lw, ly + i * lw * 0.5); c.stroke(); }
      }
      // tiled wall cap
      c.fillStyle = '#1c2026';
      c.beginPath(); c.moveTo(wx0 - 10, wTop + 4 * u); c.lineTo(wx1 + 14 * u, wTop + 4 * u); c.lineTo(wx1 + 4 * u, wTop - 14 * u); c.lineTo(wx0, wTop - 14 * u); c.closePath(); c.fill();
      c.fillStyle = 'rgba(160,170,190,0.25)';
      for (let x = wx0; x < wx1; x += 9 * u) c.fillRect(x, wTop - 12 * u, 2 * u, 15 * u);
      c.restore();
      st.gate = { gx, gy, gr };

      // pavilion on the right
      const px0 = portrait ? W * 0.6 : W * 0.66, px1 = portrait ? W * 1.05 : W * 0.9;
      st.pav = pavilion(c, px0, px1, pondTop - 6 * u, u);
      st.pav.x0 = px0; st.pav.x1 = px1;
    }, 20);

    // pond water (reflection of the sky, darker)
    st.water = makeLayer(W, H, scale, (c) => {
      c.fillStyle = lin(c, 0, pondTop, 0, H, [[0, '#4a3c64'], [0.2, '#232846'], [1, '#080c1c']]);
      c.fillRect(0, pondTop, W, H - pondTop);
      // reflected pavilion glow
      c.fillStyle = rad(c, (st.pav.x0 + st.pav.x1) / 2, pondTop + 20 * u, 0, (st.pav.x1 - st.pav.x0) * 0.7, [[0, 'rgba(255,170,90,0.35)'], [1, 'rgba(255,170,90,0)']]);
      c.fillRect(0, pondTop, W, H - pondTop);
      c.fillStyle = 'rgba(0,0,0,0.25)';
      c.fillRect(0, pondTop, W, 3 * u);
    });

    st.fore = makeLayer(W, H, scale, (c) => {
      // rocks and stone lantern at the bottom left, lotus leaves on the pond
      rock(c, W * 0.05, H + 10 * u, 90 * u, rand);
      rock(c, W * 0.16, H + 16 * u, 60 * u, rand);
      st.stoneLantern = stoneLantern(c, portrait ? W * 0.12 : W * 0.2, pondTop + (H - pondTop) * 0.55, u);
      for (let i = 0; i < 14; i++) {
        const lx = rand() * W, ly = pondTop + (0.3 + rand() * 0.7) * (H - pondTop);
        if (Math.abs(lx - W / 2) < W * 0.22 && ly < H * 0.92) continue;
        const r = (20 + rand() * 30) * u * (0.6 + (ly - pondTop) / (H - pondTop));
        c.fillStyle = mix('#1c4a2a', '#3f7a3a', rand());
        c.beginPath(); c.ellipse(lx, ly, r, r * 0.35, 0, 0.15, TAU - 0.15); c.lineTo(lx, ly); c.closePath(); c.fill();
        c.strokeStyle = 'rgba(140,200,120,0.25)'; c.lineWidth = 1 * u;
        for (let k = 0; k < 7; k++) { const a = (k / 7) * TAU; c.beginPath(); c.moveTo(lx, ly); c.lineTo(lx + Math.cos(a) * r * 0.9, ly + Math.sin(a) * r * 0.3); c.stroke(); }
        if (rand() < 0.35) {
          // a lotus flower
          const fx = lx + r * 0.3, fy = ly - r * 0.25;
          for (const [a, s] of [[-0.6, 0.8], [-0.3, 0.95], [0, 1], [0.3, 0.95], [0.6, 0.8]]) {
            c.save(); c.translate(fx, fy); c.rotate(a);
            c.fillStyle = lin(c, 0, 0, 0, -20 * u * s, [[0, '#fbe3ea'], [1, '#e8789a']]);
            c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(8 * u * s, -12 * u * s, 0, -22 * u * s); c.quadraticCurveTo(-8 * u * s, -12 * u * s, 0, 0); c.fill();
            c.restore();
          }
        }
      }
      // cherry tree over the top right
      c.strokeStyle = '#1a0f0c'; c.lineCap = 'round';
      const br = [[W * 1.02, -10, W * 0.86, H * 0.08, 26], [W * 0.86, H * 0.08, W * 0.7, H * 0.04, 14], [W * 0.86, H * 0.08, W * 0.8, H * 0.2, 12], [W * 0.7, H * 0.04, W * 0.6, H * 0.1, 7], [W * 0.8, H * 0.2, W * 0.74, H * 0.27, 6]];
      for (const [x0, y0, x1, y1, w] of br) { c.lineWidth = w * u; c.beginPath(); c.moveTo(x0, y0); c.quadraticCurveTo((x0 + x1) / 2, Math.min(y0, y1) + 30 * u, x1, y1); c.stroke(); }
      for (const [x, y] of [[0.88, 0.05], [0.74, 0.03], [0.62, 0.1], [0.8, 0.2], [0.74, 0.27], [0.95, 0.02], [0.68, 0.06], [0.84, 0.13]]) blossomCluster(c, W * x, H * y, 40 * u, rand);
    }, 10);

    st.willowX = portrait ? W * 0.02 : W * 0.06;
    st.willowTrunk = makeLayer(W, H, scale, (c) => willowTrunk(c, st.willowX, H + 10 * u, H * 1.0, u));
    st.strands = Array.from({ length: Math.round(46 * Math.max(0.5, q.particles)) }, () => ({
      x: st.willowX + (rand() * 2.6 - 0.6) * 120 * u, y: H * (-0.02 + rand() * 0.06), len: H * (0.3 + rand() * 0.38), ph: rand() * TAU, c: mix('#24452a', '#6a9a46', rand()),
    }));
    st.over = makeLayer(W, H, scale, (c) => vignette(c, W, H, 0.6, 0.3, '5,6,20'));

    // koi
    const koiN = Math.round(7 * Math.max(0.5, q.particles));
    st.koi = Array.from({ length: koiN }, (_, i) => ({
      cx: W * (0.15 + rand() * 0.7), cy: pondTop + (H - pondTop) * (0.35 + rand() * 0.5), rx: (80 + rand() * 200) * u, ry: (20 + rand() * 30) * u,
      ph: rand() * TAU, sp: (0.15 + rand() * 0.2) * (rand() < 0.5 ? -1 : 1), s: (0.7 + rand() * 0.6) * u,
      col: ['#ff7a1a', '#f4f0e6', '#e8462a', '#ffb02e', '#f4f0e6'][i % 5], spot: ['#f4f0e6', '#e0401f', '#1d1d1d', '#f4f0e6', '#ff7a1a'][i % 5],
    }));
    st.ripples = [];
    st.petals = new Petals(Math.round(40 * q.particles), W, H, rand, { size: 6 * u, wind: 22 * u, region: [0.4, 1.05] });
    st.flies = new Motes(Math.round(30 * q.particles), { x: 0, y: horizon - H * 0.05, w: W, h: H - horizon }, rand, { color: 'rgba(220,255,140,1)', size: 1.8 * u, speed: 10 * u, blink: 1.3 });
    st.dragon = { ph: rand() * 100 };
    st.twinkle = Array.from({ length: 24 }, () => ({ x: rand() * W, y: rand() * horizon * 0.6, ph: rand() * TAU }));
    return st;
  },
  draw(ctx, st, f) {
    const { W, H, t, dt } = f;
    const { u, pondTop } = st;
    const fx = f.focus.x, fy = f.focus.y;
    drawLayer(ctx, st.sky, -fx * 4, -fy * 3);
    for (const s of st.twinkle) {
      const a = Math.max(0, Math.sin(t * 1.7 + s.ph)) * 0.8;
      if (a > 0.05) glow(ctx, s.x, s.y, 4 * u, 'rgba(255,255,255,1)', a);
    }
    drawLayer(ctx, st.far, -fx * 7, -fy * 4);
    drawLayer(ctx, st.mid, -fx * 11, -fy * 5);
    // pavilion lanterns
    const pav = st.pav;
    for (const k of [0.15, 0.5, 0.85]) {
      const lx = pav.x0 + (pav.x1 - pav.x0) * k - fx * 11;
      lantern(ctx, lx, pav.lanternsY, 24 * u, { swing: Math.sin(t * 0.8 + k * 5) * 0.06, string: 8 * u, glowAlpha: 0.4, lit: 0.9 + 0.1 * Math.sin(t * 7 + k * 13) });
    }
    // water
    drawLayer(ctx, st.water);
    // moon reflection: shimmering streaks
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const mx = st.moon.x - fx * 4;
    for (let i = 0; i < 26; i++) {
      const yy = pondTop + 6 * u + i * (H - pondTop) / 30;
      const w = st.moon.r * (0.9 - i * 0.02) * (0.6 + 0.4 * Math.sin(t * 2.3 + i * 1.7));
      ctx.fillStyle = `rgba(255,236,200,${0.22 * (1 - i / 26)})`;
      ctx.fillRect(mx - w + Math.sin(t * 1.3 + i) * 6 * u, yy, w * 2, 2.2 * u);
    }
    // pavilion light reflection
    const pcx = (pav.x0 + pav.x1) / 2 - fx * 11;
    for (let i = 0; i < 14; i++) {
      const yy = pondTop + 4 * u + i * 7 * u;
      const w = (pav.x1 - pav.x0) * 0.22 * (0.5 + 0.5 * Math.sin(t * 2 + i * 2.1));
      ctx.fillStyle = `rgba(255,160,80,${0.18 * (1 - i / 14)})`;
      ctx.fillRect(pcx - w + Math.sin(t + i) * 4 * u, yy, w * 2, 2 * u);
    }
    ctx.restore();

    // koi under the surface
    for (const k of st.koi) {
      k.ph += k.sp * dt;
      const x = k.cx + Math.cos(k.ph) * k.rx, y = k.cy + Math.sin(k.ph) * k.ry;
      const vx = -Math.sin(k.ph) * k.rx * k.sp, vy = Math.cos(k.ph) * k.ry * k.sp;
      const ang = Math.atan2(vy, vx);
      const wig = Math.sin(t * 6 + k.ph * 3) * 0.25;
      ctx.save();
      ctx.translate(x, y); ctx.rotate(ang); ctx.scale(k.s, k.s);
      ctx.globalAlpha = 0.85;
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.beginPath(); ctx.ellipse(-2, 6, 26, 8, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = k.col;
      ctx.beginPath();
      ctx.moveTo(26, 0); ctx.quadraticCurveTo(18, -10, 0, -9); ctx.quadraticCurveTo(-16, -7, -24, Math.sin(wig) * 4);
      ctx.quadraticCurveTo(-16, 7, 0, 9); ctx.quadraticCurveTo(18, 10, 26, 0); ctx.fill();
      // tail
      ctx.save(); ctx.translate(-23, 0); ctx.rotate(wig);
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(-12, -14, -18, -10); ctx.quadraticCurveTo(-12, 0, -18, 10); ctx.quadraticCurveTo(-12, 14, 0, 0);
      ctx.globalAlpha = 0.7; ctx.fill(); ctx.restore();
      ctx.globalAlpha = 0.9;
      ctx.fillStyle = k.spot;
      ctx.beginPath(); ctx.ellipse(6, -2, 7, 5, 0.3, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.ellipse(-10, 2, 5, 4, -0.3, 0, TAU); ctx.fill();
      // fins
      ctx.fillStyle = k.col; ctx.globalAlpha = 0.6;
      ctx.beginPath(); ctx.ellipse(8, 10, 7, 3, 0.8 + wig, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.ellipse(8, -10, 7, 3, -0.8 - wig, 0, TAU); ctx.fill();
      ctx.restore();
      if (st.rand() < dt * 0.15) st.ripples.push({ x, y, a: 0 });
    }
    // ripples
    ctx.save();
    ctx.lineWidth = 1.2 * u;
    for (const r of st.ripples) {
      r.a += dt * 0.5;
      ctx.strokeStyle = `rgba(220,220,255,${0.35 * (1 - r.a)})`;
      ctx.beginPath(); ctx.ellipse(r.x, r.y, 4 * u + r.a * 60 * u, 1.5 * u + r.a * 16 * u, 0, 0, TAU); ctx.stroke();
    }
    st.ripples = st.ripples.filter((r) => r.a < 1);
    ctx.restore();

    drawLayer(ctx, st.fore, fx * 6, fy * 3);
    const sl = st.stoneLantern;
    glow(ctx, sl.x + fx * 6, sl.y + fy * 3, 60 * u, 'rgba(255,190,100,1)', 0.35 + 0.05 * Math.sin(t * 9));

    // willow: trunk and swaying strands
    drawLayer(ctx, st.willowTrunk, fx * 8, fy * 3);
    ctx.save();
    ctx.lineCap = 'round';
    for (const s of st.strands) {
      const sway = Math.sin(t * 0.9 + s.ph) * 14 * u + Math.sin(t * 2.1 + s.ph * 2) * 4 * u;
      const x0 = s.x + fx * 8;
      ctx.strokeStyle = s.c;
      ctx.globalAlpha = 0.85;
      ctx.lineWidth = 1.2 * u;
      ctx.beginPath(); ctx.moveTo(x0, s.y); ctx.quadraticCurveTo(x0 + sway * 0.3, s.y + s.len * 0.5, x0 + sway, s.y + s.len); ctx.stroke();
      // leaves as a dashed thick stroke
      ctx.lineWidth = 6 * u;
      ctx.setLineDash([3 * u, 6 * u]);
      ctx.globalAlpha = 0.75;
      ctx.beginPath(); ctx.moveTo(x0, s.y + s.len * 0.15); ctx.quadraticCurveTo(x0 + sway * 0.3, s.y + s.len * 0.5, x0 + sway, s.y + s.len); ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();

    // dragonfly crossing now and then
    const d = st.dragon;
    d.ph += dt;
    const cyc = d.ph % 22;
    if (cyc < 9) {
      const k = cyc / 9;
      const x = -40 + (W + 80) * k, y = pondTop - 30 * u + Math.sin(k * 14) * 18 * u;
      ctx.save(); ctx.translate(x, y); ctx.scale(u, u);
      ctx.fillStyle = '#1c3a3a'; ctx.fillRect(-14, -1.5, 22, 3);
      ctx.fillStyle = 'rgba(200,230,255,0.45)';
      const fl = Math.sin(t * 60) * 0.3;
      for (const [ox, a] of [[2, -1], [2, 1], [-2, -1], [-2, 1]]) {
        ctx.beginPath(); ctx.ellipse(ox, a * 6, 10, 3, a * (0.3 + fl), 0, TAU); ctx.fill();
      }
      ctx.restore();
    }

    st.flies.update(dt);
    st.flies.draw(ctx);
    st.petals.update(dt);
    st.petals.draw(ctx);
    drawLayer(ctx, st.over);
  },
};
