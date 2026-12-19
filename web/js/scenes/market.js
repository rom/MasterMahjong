// Lantern market: a night street market seen down the street. Shop houses
// with glowing signs, food stalls with steam, strings of red lanterns
// across the street and a crowd walking at several depths.

import {
  TAU, makeLayer, drawLayer, lin, rad, glow, vignette, roundRect, signText, lantern, person, Smoke, mix, grain,
} from './common.js';

const SIGNS = ['茶館', '麵', '點心', '包子', '粥', '飯店', '藥', '寶', '金', '福', '夜市場', '香港', '上海', '財', '喜', '酒', '龍', '鳳', '茶', '玉'];
const SIGN_COLORS = ['#ff3b3b', '#ffcf4a', '#3dffb5', '#ff7ae0', '#5ad1ff', '#ffffff', '#ff9a3c'];

function facade(c, x0, x1, top, bottom, u, rand, side, depth) {
  // a shop house: wall, windows, balcony, a sign, an awning and a stall
  const w = x1 - x0, h = bottom - top;
  const wall = mix(['#3a2a3a', '#2e2438', '#3a2c2a', '#2a2e3a'][Math.floor(rand() * 4)], '#0a0610', depth * 0.5);
  c.fillStyle = lin(c, 0, top, 0, bottom, [[0, mix(wall, '#000000', 0.3)], [1, wall]]);
  c.fillRect(x0, top, w, h);
  grain(c, x0, top, w, h, rand, 0.05, Math.round(w * h / 300), 1.2);
  // windows: some lit
  const rows = Math.max(2, Math.floor((h * 0.6) / (46 * u)));
  const cols = Math.max(1, Math.floor(w / (60 * u)));
  for (let r = 0; r < rows; r++) {
    for (let k = 0; k < cols; k++) {
      const wx = x0 + (k + 0.25) * (w / cols), wy = top + 20 * u + r * (h * 0.6) / rows;
      const ww = (w / cols) * 0.5, wh = (h * 0.6) / rows * 0.6;
      const lit = rand() < 0.45;
      c.fillStyle = lit ? lin(c, 0, wy, 0, wy + wh, [[0, '#ffcf7a'], [1, '#d07a2a']]) : '#120c18';
      c.fillRect(wx, wy, ww, wh);
      c.fillStyle = 'rgba(0,0,0,0.5)';
      c.fillRect(wx + ww / 2 - 0.7 * u, wy, 1.4 * u, wh);
      if (lit && rand() < 0.5) { c.fillStyle = 'rgba(80,40,10,0.6)'; c.fillRect(wx, wy + wh * 0.6, ww, wh * 0.4); }
      // AC unit / laundry
      if (rand() < 0.2) { c.fillStyle = '#5a5a62'; c.fillRect(wx + ww * 0.1, wy + wh + 2 * u, ww * 0.8, 10 * u); }
    }
  }
  // balcony rail
  const by = top + h * 0.62;
  c.strokeStyle = 'rgba(20,10,20,0.9)'; c.lineWidth = 2 * u;
  c.beginPath(); c.moveTo(x0, by); c.lineTo(x1, by); c.stroke();
  for (let x = x0; x < x1; x += 8 * u) { c.beginPath(); c.moveTo(x, by); c.lineTo(x, by + 14 * u); c.stroke(); }
  // stall: open shop front with warm light
  const sy = top + h * 0.74;
  c.fillStyle = lin(c, 0, sy, 0, bottom, [[0, '#ffb060'], [0.5, '#c8642a'], [1, '#3a1a0a']]);
  c.fillRect(x0 + w * 0.06, sy, w * 0.88, bottom - sy);
  // shelves of jars and bowls, hanging roast ducks and a vendor
  const sh = bottom - sy;
  for (let row = 0; row < 2; row++) {
    const ly = sy + sh * (0.32 + row * 0.24);
    c.fillStyle = '#4a2410'; c.fillRect(x0 + w * 0.08, ly, w * 0.84, 3 * u);
    let gx = x0 + w * 0.1;
    while (gx < x0 + w * 0.88) {
      const gw = (8 + rand() * 8) * u, gh = (8 + rand() * 12) * u;
      const col = ['#8a2a1a', '#d8a040', '#3a6a2a', '#e8d8b0', '#6a2a4a', '#2a4a7a'][Math.floor(rand() * 6)];
      c.fillStyle = lin(c, gx, 0, gx + gw, 0, [[0, mix(col, '#000000', 0.4)], [0.4, mix(col, '#ffffff', 0.2)], [1, mix(col, '#000000', 0.5)]]);
      roundRect(c, gx, ly - gh, gw, gh, 2 * u); c.fill();
      c.fillStyle = '#c8a050'; c.fillRect(gx + 1 * u, ly - gh - 2 * u, gw - 2 * u, 2.5 * u);
      gx += gw + (2 + rand() * 4) * u;
    }
  }
  // vendor behind the counter
  c.fillStyle = 'rgba(25,10,5,0.92)';
  const vxp = x0 + w * (0.3 + rand() * 0.4), vyp = bottom - sh * 0.28;
  c.beginPath(); c.moveTo(vxp - 20 * u, vyp); c.quadraticCurveTo(vxp - 18 * u, vyp - 28 * u, vxp, vyp - 30 * u); c.quadraticCurveTo(vxp + 18 * u, vyp - 28 * u, vxp + 20 * u, vyp); c.fill();
  c.beginPath(); c.ellipse(vxp, vyp - 40 * u, 8 * u, 10 * u, 0, 0, TAU); c.fill();
  // hanging roast ducks / sausages under the awning
  for (let x = x0 + w * 0.12; x < x0 + w * 0.9; x += (14 + rand() * 10) * u) {
    if (rand() < 0.35) continue;
    const hy = sy + 6 * u, hl = (16 + rand() * 12) * u;
    c.strokeStyle = '#2a140a'; c.lineWidth = 1 * u;
    c.beginPath(); c.moveTo(x, sy); c.lineTo(x, hy); c.stroke();
    c.fillStyle = lin(c, x - 5 * u, 0, x + 5 * u, 0, [[0, '#5a1a08'], [0.5, '#c8642a'], [1, '#4a1406']]);
    c.beginPath(); c.moveTo(x, hy); c.quadraticCurveTo(x + 7 * u, hy + hl * 0.5, x, hy + hl); c.quadraticCurveTo(x - 7 * u, hy + hl * 0.5, x, hy); c.fill();
  }
  // floor ledges
  c.fillStyle = 'rgba(0,0,0,0.35)';
  for (let r = 1; r < rows; r++) c.fillRect(x0, top + 20 * u + r * (h * 0.6) / rows - 6 * u, w, 3 * u);
  // awning (striped)
  const aw = 22 * u;
  for (let i = 0; i < 10; i++) {
    c.fillStyle = i % 2 ? '#e8e0d0' : ['#c0262a', '#2a6a4a', '#2a4a9a'][Math.floor(rand() * 3)];
    const xa = x0 + (w * i) / 10, xb = x0 + (w * (i + 1)) / 10;
    c.beginPath(); c.moveTo(xa, sy - aw); c.lineTo(xb, sy - aw); c.lineTo(xb + side * 0 + (xb - xa) * 0.1, sy + 4 * u); c.lineTo(xa + (xb - xa) * 0.1, sy + 4 * u); c.closePath(); c.fill();
  }
  c.fillStyle = 'rgba(0,0,0,0.25)'; c.fillRect(x0, sy - aw, w, aw * 0.35);
  // scalloped edge
  c.fillStyle = '#c0262a';
  for (let x = x0; x < x1; x += 12 * u) { c.beginPath(); c.arc(x + 6 * u, sy + 4 * u, 6 * u, 0, Math.PI); c.fill(); }
  return { sy, top, bottom };
}

function verticalSign(c, x, y, text, size, color, u) {
  const n = [...text].length;
  const h = n * size * 1.05 + size * 0.5, w = size * 1.3;
  c.fillStyle = 'rgba(8,4,10,0.9)';
  roundRect(c, x - w / 2, y - size * 0.25, w, h, 4 * u); c.fill();
  c.strokeStyle = color; c.lineWidth = 2 * u; c.globalAlpha = 0.9;
  roundRect(c, x - w / 2 + 3 * u, y - size * 0.25 + 3 * u, w - 6 * u, h - 6 * u, 3 * u); c.stroke();
  c.globalAlpha = 1;
  signText(c, text, x, y + size * 0.3, size, { vertical: true, color, glowColor: color, glowBlur: 14 * u });
  return h;
}

export default {
  id: 'market',
  palette: { primary: '#c0262a', secondary: '#ffcf4a', glow: '#ffb060', felt: '#5a1e1e', feltDark: '#341010', text: '#fff2e0' },
  chars: SIGNS.join(''),
  setup(env) {
    const { W, H, scale, rand, q } = env;
    const portrait = W < H;
    const u = Math.max(0.5, Math.min(W / 1600, H / 900)) * (portrait ? 1.2 : 1);
    const vx = W / 2, vy = H * (portrait ? 0.46 : 0.44);
    const ground = H;
    const st = { u, vx, vy, rand, stalls: [], signs: [] };
    // depth slices: far (0) to near (n-1)
    const n = 6;
    const proj = (z) => 0.12 + 0.88 * z * z; // 0..1 scale of a slice
    st.ropes = [];

    st.bg = makeLayer(W, H, scale, (c) => {
      // sky strip and distant glow at the end of the street
      c.fillStyle = lin(c, 0, 0, 0, vy, [[0, '#07040f'], [0.6, '#1d0f2a'], [1, '#5a2a3a']]);
      c.fillRect(0, 0, W, H);
      c.fillStyle = rad(c, vx, vy, 0, W * 0.4, [[0, 'rgba(255,170,90,0.55)'], [0.4, 'rgba(255,120,60,0.15)'], [1, 'rgba(255,120,60,0)']]);
      c.fillRect(0, 0, W, H);
      // street: wet stones
      c.fillStyle = lin(c, 0, vy, 0, H, [[0, '#3a2228'], [0.3, '#1a1016'], [1, '#0a0608']]);
      c.beginPath(); c.moveTo(vx - 10 * u, vy); c.lineTo(vx + 10 * u, vy); c.lineTo(W * 1.4, H); c.lineTo(-W * 0.4, H); c.closePath(); c.fill();
      c.strokeStyle = 'rgba(255,200,150,0.06)'; c.lineWidth = 1;
      for (let i = 1; i < 26; i++) {
        const yy = vy + (H - vy) * (i / 26) ** 2;
        c.beginPath(); c.moveTo(0, yy); c.lineTo(W, yy); c.stroke();
      }
      for (let k = -12; k <= 12; k++) { c.beginPath(); c.moveTo(vx, vy); c.lineTo(vx + k * W * 0.12, H); c.stroke(); }

      for (let i = 0; i < n; i++) {
        const z = (i + 1) / n;
        const s = proj(z);
        const inner = W * 0.035 + (W * (portrait ? 0.3 : 0.3)) * s; // half-width of the street at this slice
        const bottom = vy + (ground - vy) * s;
        const top = vy - (vy + H * 0.15) * s * (0.85 + rand() * 0.3);
        const depth = 1 - z;
        const xL1 = vx - inner, xR0 = vx + inner;
        const wideness = W * 0.5 * s + 40 * u;
        const L = facade(c, xL1 - wideness, xL1, top, bottom, u * s * 1.4, rand, -1, depth);
        const R = facade(c, xR0, xR0 + wideness, top, bottom, u * s * 1.4, rand, 1, depth);
        // side walls between slices (darker), suggesting depth
        c.fillStyle = 'rgba(0,0,0,0.35)';
        c.fillRect(xL1 - 4 * u * s, top, 4 * u * s, bottom - top);
        c.fillRect(xR0, top, 4 * u * s, bottom - top);
        // vertical signs hanging from each side
        for (const [sx, side] of [[xL1 - 30 * u * s, -1], [xR0 + 30 * u * s, 1]]) {
          const txt = SIGNS[Math.floor(rand() * SIGNS.length)];
          const col = SIGN_COLORS[Math.floor(rand() * SIGN_COLORS.length)];
          const size = 34 * u * s * 1.3;
          const sTop = top + (bottom - top) * 0.12;
          st.signs.push({ x: sx, y: sTop, text: txt, size, col, ph: rand() * TAU, flick: rand() < 0.3 });
          void side;
        }
        st.stalls.push({ x: xL1 - wideness * 0.5, y: L.sy, s }, { x: xR0 + wideness * 0.5, y: R.sy, s });
        if (i < n - 1 || !portrait) st.ropes.push({ x0: xL1, x1: xR0, y: top + (bottom - top) * 0.3, s, n: Math.max(3, Math.round((xR0 - xL1) / (70 * u * s + 10))) });
        // a shade between slices for atmospheric depth
        c.fillStyle = `rgba(30,10,30,${0.18 * depth})`;
        c.fillRect(0, 0, W, H);
      }
    }, 14);

    // sign boards are drawn in their own cached layer so they can flicker
    st.signLayer = makeLayer(W, H, scale, (c) => {
      for (const sg of st.signs) if (!sg.flick) verticalSign(c, sg.x, sg.y, sg.text, sg.size, sg.col, u);
    }, 14);
    st.flickSigns = st.signs.filter((s) => s.flick).map((sg) => ({
      ...sg, layer: makeLayer(sg.size * 1.6, sg.size * ([...sg.text].length * 1.05 + 1), scale, (c) => verticalSign(c, sg.size * 0.8, sg.size * 0.3, sg.text, sg.size, sg.col, u)),
    }));

    st.over = makeLayer(W, H, scale, (c) => vignette(c, W, H, 0.7, 0.3, '10,2,8'));
    st.steam = st.stalls.filter((s, i) => i % 2 === 0 || s.s > 0.5).map((s) => new Smoke(s.x + (rand() - 0.5) * 30 * u * s.s, s.y + 18 * u * s.s, {
      rand, rate: (3 + 4 * q.particles) * s.s + 1, life: 3, size: 16 * u * s.s, rise: 26 * u * s.s, spread: 20 * u * s.s, alpha: 0.12, color: 'rgba(255,225,200,1)',
    }));
    // crowd bands
    st.crowd = [];
    const bands = [0.25, 0.5, 0.8];
    for (const b of bands) {
      const count = Math.round((portrait ? 6 : 12) * (0.4 + b) * Math.max(0.4, q.particles));
      for (let i = 0; i < count; i++) {
        st.crowd.push({ x: vx + (rand() - 0.5) * 2 * (W * 0.035 + W * 0.3 * (0.12 + 0.88 * b * b)) * 0.95, b, dir: rand() < 0.5 ? -1 : 1, v: (22 + rand() * 18) * u, ph: rand() * TAU, kind: Math.floor(rand() * 6), shade: rand() });
      }
    }
    st.crowd.sort((a, b) => a.b - b.b);
    return st;
  },
  draw(ctx, st, f) {
    const { W, H, t, dt } = f;
    const { u, vx, vy } = st;
    const fx = f.focus.x, fy = f.focus.y;
    drawLayer(ctx, st.bg, -fx * 10, -fy * 4);
    drawLayer(ctx, st.signLayer, -fx * 10, -fy * 4);
    for (const sg of st.flickSigns) {
      const on = Math.sin(t * 13 + sg.ph) + Math.sin(t * 3.1 + sg.ph * 2) > -1.2;
      ctx.globalAlpha = on ? 1 : 0.35;
      drawLayer(ctx, sg.layer, sg.x - sg.size * 0.8 - fx * 10, sg.y - sg.size * 0.3 - fy * 4);
      ctx.globalAlpha = 1;
    }
    for (const sg of st.signs) glow(ctx, sg.x - fx * 10, sg.y + sg.size * 1.2, sg.size * 1.8, 'rgba(255,140,90,1)', 0.08);
    // stall light pools on the street
    for (const s of st.stalls) glow(ctx, s.x - fx * 10, s.y + 60 * u * s.s, 120 * u * s.s, 'rgba(255,150,70,1)', 0.22);
    for (const sm of st.steam) { sm.update(dt); sm.draw(ctx); }
    // crowd: walking silhouettes
    for (const p of st.crowd) {
      const sc = 0.12 + 0.88 * p.b * p.b;
      const y = vy + (H - vy) * sc * 1.0 + 6 * u;
      const h = 160 * u * sc * 1.5;
      p.x += p.dir * p.v * dt * sc * 1.4;
      p.ph += dt * 6;
      const half = W * 0.035 + W * 0.3 * sc;
      const lo = vx - half * 0.95, hi = vx + half * 0.95;
      if (p.x > hi) p.x = lo;
      if (p.x < lo) p.x = hi;
      const col = mix(mix('#1c0e12', '#4a2a26', 1 - p.b), '#000000', p.shade * 0.4);
      person(ctx, p.x - fx * 10 * (0.5 + p.b), y, h, p.ph, col, p.dir, p.kind === 5 ? 5 : p.kind % 5);
    }
    // strings of lanterns across the street (swaying)
    for (const r of st.ropes) {
      const sag = 40 * u * r.s;
      const x0 = r.x0 - fx * 10, x1 = r.x1 - fx * 10, y = r.y - fy * 4;
      ctx.strokeStyle = 'rgba(20,10,10,0.9)'; ctx.lineWidth = 1.5 * u * r.s + 0.5;
      ctx.beginPath(); ctx.moveTo(x0, y); ctx.quadraticCurveTo((x0 + x1) / 2, y + sag * 2, x1, y); ctx.stroke();
      for (let i = 1; i < r.n; i++) {
        const k = i / r.n;
        const lx = x0 + (x1 - x0) * k;
        const ly = y + sag * 4 * k * (1 - k);
        const sw = Math.sin(t * 1.3 + i * 0.9 + r.s * 4) * 0.08;
        lantern(ctx, lx, ly, 34 * u * r.s + 4, { swing: sw, glowAlpha: 0.22 + 0.1 * r.s, char: r.s > 0.6 && i % 3 === 0 ? '福' : null, tassel: r.s > 0.3 });
      }
    }
    // reflections of lanterns on the wet street
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const r of st.ropes) {
      if (r.s < 0.3) continue;
      const ry = H - (H - vy) * 0.15 * (1 - r.s);
      for (let i = 1; i < r.n; i += 2) {
        const lx = r.x0 + (r.x1 - r.x0) * (i / r.n) - fx * 10;
        const ww = 18 * u * r.s * (1 + 0.2 * Math.sin(t * 2 + i));
        ctx.fillStyle = `rgba(255,80,40,${0.06 * r.s})`;
        ctx.fillRect(lx - ww, Math.min(H - 10, ry), ww * 2, 40 * u * r.s);
      }
    }
    ctx.restore();
    drawLayer(ctx, st.over);
  },
};
