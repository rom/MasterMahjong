// Neon city at night: layered skyline, neon signs in Chinese, an elevated
// highway with streams of headlights, rain, wet reflections, steam from
// street vents and the odd flash of lightning.

import {
  TAU, person, makeLayer, drawLayer, lin, rad, glow, vignette, roundRect, signText, Rain, Smoke, mix, grain,
} from './common.js';

const NEON = ['#ff2e88', '#3dfcff', '#ffd23d', '#9d5cff', '#3dff8b', '#ff6a2e'];
const WORDS = ['夜', '星', '城', '酒吧', '月光', '金龍', '樓', '香港', '上海', '茶館', '飯店', '寶', '麵', '藥', '天地', '東京'];

function tower(c, x, w, top, base, u, rand, opts = {}) {
  const { haze = 0, lit = 0.35, color = '#141a2e', antenna = rand() < 0.4, crown = rand() < 0.3 } = opts;
  c.fillStyle = lin(c, x, 0, x + w, 0, [[0, mix(color, '#000000', 0.3)], [0.5, color], [1, mix(color, '#000000', 0.5)]]);
  c.fillRect(x, top, w, base - top);
  if (crown) {
    c.beginPath(); c.moveTo(x, top); c.lineTo(x + w / 2, top - w * 0.5); c.lineTo(x + w, top); c.closePath(); c.fill();
  }
  // windows
  const cw = Math.max(3, 6 * u), ch = Math.max(3, 8 * u);
  const warm = ['#ffd890', '#ffe7b8', '#ffc870'], cool = ['#a8d8ff', '#d8f0ff', '#7ab8ff'];
  const pal = rand() < 0.5 ? warm : cool;
  for (let y = top + ch; y < base - ch; y += ch * 1.6) {
    for (let xx = x + cw * 0.6; xx < x + w - cw; xx += cw * 1.5) {
      if (rand() > lit) continue;
      c.globalAlpha = 0.4 + rand() * 0.6;
      c.fillStyle = pal[Math.floor(rand() * pal.length)];
      c.fillRect(xx, y, cw, ch);
    }
  }
  c.globalAlpha = 1;
  if (haze > 0) {
    c.fillStyle = `rgba(90,60,130,${haze})`;
    c.fillRect(x, top - w * 0.5, w, base - top + w * 0.5);
  }
  return antenna ? { x: x + w / 2, y: top - (crown ? w * 0.5 : 0) - 30 * u } : null;
}

function neonBox(c, x, y, text, size, color, u, vertical) {
  const n = [...text].length;
  const w = vertical ? size * 1.4 : n * size * 1.05 + size * 0.6;
  const h = vertical ? n * size * 1.05 + size * 0.5 : size * 1.5;
  c.fillStyle = 'rgba(5,5,12,0.85)';
  roundRect(c, x - w / 2, y - h / 2, w, h, 5 * u); c.fill();
  c.save();
  c.shadowColor = color; c.shadowBlur = 16 * u;
  c.strokeStyle = color; c.lineWidth = 2.5 * u;
  roundRect(c, x - w / 2 + 4 * u, y - h / 2 + 4 * u, w - 8 * u, h - 8 * u, 4 * u); c.stroke();
  c.restore();
  if (vertical) signText(c, text, x, y - h / 2 + size * 0.75, size, { vertical: true, color: '#ffffff', glowColor: color, glowBlur: 18 * u });
  else signText(c, text, x, y, size, { color: '#ffffff', glowColor: color, glowBlur: 18 * u });
  return { w, h };
}

export default {
  id: 'city',
  palette: { primary: '#ff2e88', secondary: '#3dfcff', glow: '#ff7ad9', felt: '#1d2140', feltDark: '#0e1024', text: '#eef4ff' },
  chars: WORDS.join(''),
  setup(env) {
    const { W, H, scale, rand, q } = env;
    const portrait = W < H;
    const u = Math.max(0.5, Math.min(W / 1600, H / 900)) * (portrait ? 1.2 : 1);
    const street = H * (portrait ? 0.74 : 0.72);
    const hwy = H * (portrait ? 0.6 : 0.58);
    const st = { u, street, hwy, rand, beacons: [], signs: [] };

    st.sky = makeLayer(W, H, scale, (c) => {
      c.fillStyle = lin(c, 0, 0, 0, street, [[0, '#04030c'], [0.5, '#1a0f33'], [0.85, '#4a1a4a'], [1, '#8a2a5a']]);
      c.fillRect(0, 0, W, H);
      // low clouds lit from below by the city
      for (let i = 0; i < 9; i++) {
        const cx = rand() * W, cy = H * (0.05 + rand() * 0.3), cr = (200 + rand() * 300) * u;
        c.save(); c.translate(cx, cy); c.scale(1, 0.22);
        c.fillStyle = rad(c, 0, 0, 0, cr, [[0, 'rgba(150,70,140,0.22)'], [1, 'rgba(150,70,140,0)']]);
        c.fillRect(-cr, -cr, cr * 2, cr * 2); c.restore();
      }
    }, 16);

    st.far = makeLayer(W, H, scale, (c) => {
      let x = -20;
      while (x < W + 20) {
        const w = (30 + rand() * 60) * u, h = H * (0.12 + rand() * 0.2);
        const b = tower(c, x, w, hwy - h, street, u * 0.6, rand, { haze: 0.45, lit: 0.18, color: '#1a1838' });
        if (b && rand() < 0.5) st.beacons.push({ ...b, ph: rand() * TAU, layer: 'far' });
        x += w + rand() * 6 * u;
      }
      c.fillStyle = lin(c, 0, hwy - H * 0.1, 0, street, [[0, 'rgba(120,50,120,0)'], [1, 'rgba(120,50,120,0.5)']]);
      c.fillRect(0, hwy - H * 0.1, W, street - hwy + H * 0.1);
    }, 16);

    st.mid = makeLayer(W, H, scale, (c) => {
      // the landmark: a needle tower with rings
      const lx = W * (portrait ? 0.68 : 0.62), lb = street;
      c.fillStyle = '#101428';
      c.beginPath(); c.moveTo(lx - 22 * u, lb); c.lineTo(lx - 6 * u, H * 0.12); c.lineTo(lx + 6 * u, H * 0.12); c.lineTo(lx + 22 * u, lb); c.closePath(); c.fill();
      c.fillRect(lx - 1.5 * u, H * 0.02, 3 * u, H * 0.1);
      for (const [ry, rr] of [[0.2, 36], [0.32, 26]]) {
        c.fillStyle = '#161c36';
        c.beginPath(); c.ellipse(lx, H * ry, rr * u, 9 * u, 0, 0, TAU); c.fill();
        c.fillStyle = '#7ad8ff';
        for (let k = -4; k <= 4; k++) c.fillRect(lx + k * rr * u * 0.2 - 1.5 * u, H * ry - 1.5 * u, 3 * u, 3 * u);
      }
      st.beacons.push({ x: lx, y: H * 0.02, ph: 0, layer: 'mid', big: true });
      st.landmark = { x: lx, y1: H * 0.12, y2: lb };
      // towers
      let x = -10;
      while (x < W + 10) {
        const w = (50 + rand() * 90) * u;
        const h = H * (0.22 + rand() * 0.32);
        if (Math.abs(x + w / 2 - lx) < 60 * u) { x += 70 * u; continue; }
        const b = tower(c, x, w, street - h, street, u * (0.6 + rand() * 0.5), rand, { lit: 0.12 + rand() * 0.22, color: mix('#121830', '#1e1830', rand()) });
        if (b) st.beacons.push({ ...b, ph: rand() * TAU, layer: 'mid' });
        // rooftop signs on some towers
        const nearW0 = portrait ? W * 0.28 : W * 0.17;
        if (rand() < 0.35 && w > 70 * u && x + w / 2 > nearW0 + 50 * u && x + w / 2 < W - nearW0 - 50 * u) {
          const txt = WORDS[Math.floor(rand() * WORDS.length)];
          st.signs.push({ x: x + w / 2, y: street - h - 22 * u, text: txt, size: 20 * u, color: NEON[Math.floor(rand() * NEON.length)], vertical: false, ph: rand() * TAU, flick: rand() < 0.4 });
        }
        x += w + (4 + rand() * 18) * u;
      }
      // elevated highway
      c.fillStyle = '#0a0c18';
      for (let px = 40 * u; px < W; px += 180 * u) c.fillRect(px, hwy, 16 * u, street - hwy);
      c.fillStyle = lin(c, 0, hwy - 16 * u, 0, hwy + 10 * u, [[0, '#2a2e48'], [0.4, '#141830'], [1, '#05060e']]);
      c.fillRect(0, hwy - 16 * u, W, 26 * u);
      c.fillStyle = 'rgba(255,200,140,0.35)';
      for (let px = 20 * u; px < W; px += 60 * u) { c.fillRect(px, hwy - 22 * u, 2 * u, 8 * u); }
      // near buildings framing the view, left and right
      const nearW = portrait ? W * 0.28 : W * 0.17;
      for (const [x0, side] of [[0, -1], [W - nearW, 1]]) {
        c.fillStyle = lin(c, x0, 0, x0 + nearW, 0, side < 0 ? [[0, '#05050c'], [1, '#141428']] : [[0, '#141428'], [1, '#05050c']]);
        c.fillRect(x0, 0, nearW, street);
        // window bands
        for (let y = 20 * u; y < street - 20 * u; y += 26 * u) {
          for (let k = 0; k < 6; k++) {
            if (rand() < 0.45) continue;
            c.fillStyle = `rgba(${rand() < 0.5 ? '255,200,140' : '150,200,255'},${0.2 + rand() * 0.5})`;
            c.fillRect(x0 + nearW * (0.08 + k * 0.15), y, nearW * 0.1, 12 * u);
          }
        }
        // vertical neon signs on the inner edge
        const sx = side < 0 ? x0 + nearW - 30 * u : x0 + 30 * u;
        let sy = H * 0.12;
        for (let i = 0; i < 2; i++) {
          const txt = WORDS[Math.floor(rand() * WORDS.length)];
          const size = 34 * u;
          st.signs.push({ x: sx, y: sy + ([...txt].length * size * 1.05 + size * 0.5) / 2, text: txt, size, color: NEON[Math.floor(rand() * NEON.length)], vertical: true, ph: rand() * TAU, flick: i === 1 });
          sy += [...txt].length * size * 1.05 + size * 1.6;
        }
        // a big horizontal sign lower down
        st.signs.push({ x: x0 + nearW / 2, y: street - H * 0.12, text: WORDS[Math.floor(rand() * WORDS.length)], size: 30 * u, color: NEON[Math.floor(rand() * NEON.length)], vertical: false, ph: rand() * TAU, flick: false });
      }
      grain(c, 0, 0, W, street, rand, 0.03, Math.round(W * H / 300), 1);
    }, 16);

    // street with puddles
    st.ground = makeLayer(W, H, scale, (c) => {
      c.fillStyle = lin(c, 0, street, 0, H, [[0, '#120c1c'], [1, '#05040a']]);
      c.fillRect(0, street, W, H - street);
      c.fillStyle = '#1a1626'; c.fillRect(0, street, W, 6 * u);
      c.fillStyle = 'rgba(255,255,255,0.06)';
      for (let i = 0; i < 8; i++) c.fillRect(W * (i / 8) + 20 * u, street + (H - street) * 0.55, W * 0.06, 4 * u);
    });

    // signs: static ones in a layer, flickering ones on their own
    st.signLayer = makeLayer(W, H, scale, (c) => { for (const s of st.signs) if (!s.flick) neonBox(c, s.x, s.y, s.text, s.size, s.color, u, s.vertical); }, 16);
    st.flickers = st.signs.filter((s) => s.flick).map((s) => {
      const n = [...s.text].length;
      const w = (s.vertical ? s.size * 1.4 : n * s.size * 1.05 + s.size * 0.6) + 60 * u;
      const h = (s.vertical ? n * s.size * 1.05 + s.size * 0.5 : s.size * 1.5) + 60 * u;
      return { ...s, w, h, layer: makeLayer(w, h, scale, (c) => neonBox(c, w / 2, h / 2, s.text, s.size, s.color, u, s.vertical)) };
    });

    // the reflection on the wet street: everything above, mirrored at the street line
    st.refl = makeLayer(W, H, scale, (c) => {
      c.translate(0, 2 * street); c.scale(1, -1);
      for (const l of [st.sky, st.far, st.mid, st.signLayer]) drawLayer(c, l);
      for (const s of st.flickers) c.drawImage(s.layer, s.x - s.w / 2, s.y - s.h / 2, s.w, s.h);
    });
    st.over = makeLayer(W, H, scale, (c) => vignette(c, W, H, 0.7, 0.32, '4,2,12'));
    st.rain = new Rain(Math.round(420 * q.particles) + 40, W, H, rand, { angle: 0.12, color: 'rgba(170,190,255,0.32)', ground: H });
    st.vents = [new Smoke(W * 0.3, street + 10 * u, { rand, rate: 4, life: 4, size: 22 * u, rise: 20 * u, spread: 30 * u, alpha: 0.1, color: 'rgba(200,190,230,1)', wind: 4 * u }),
      new Smoke(W * 0.72, street + 14 * u, { rand, rate: 3, life: 4, size: 18 * u, rise: 18 * u, spread: 26 * u, alpha: 0.08, color: 'rgba(230,180,220,1)', wind: 4 * u })];
    // cars on the highway: two lanes
    st.cars = Array.from({ length: Math.round(26 * Math.max(0.5, q.particles)) }, (_, i) => ({
      x: rand() * W * 1.4 - W * 0.2, lane: i % 2, v: (140 + rand() * 120) * u * (i % 2 ? -1 : 1),
    }));
    st.walkers = Array.from({ length: portrait ? 3 : 6 }, () => ({ x: rand() * W, dir: rand() < 0.5 ? -1 : 1, v: (30 + rand() * 20) * u, ph: rand() * TAU, y: street + (H - street) * (0.25 + rand() * 0.6) }));
    st.flash = { next: 8 + rand() * 14, a: 0, x: W * (0.2 + rand() * 0.6), seed: rand() };
    return st;
  },
  draw(ctx, st, f) {
    const { W, H, t, dt } = f;
    const { u, street, hwy } = st;
    const fx = f.focus.x, fy = f.focus.y;
    drawLayer(ctx, st.sky, -fx * 3, -fy * 2);
    // lightning
    const fl = st.flash;
    fl.next -= dt;
    if (fl.next <= 0) { fl.a = 1; fl.next = 14 + st.rand() * 20; fl.x = W * (0.15 + st.rand() * 0.7); fl.seed = st.rand(); }
    if (fl.a > 0) {
      const a = fl.a * (0.6 + 0.4 * Math.sin(fl.a * 40));
      ctx.fillStyle = `rgba(200,190,255,${0.25 * a})`; ctx.fillRect(0, 0, W, street);
      if (fl.a > 0.6) {
        ctx.save(); ctx.strokeStyle = `rgba(240,240,255,${a})`; ctx.lineWidth = 2 * u; ctx.shadowColor = '#c8c0ff'; ctx.shadowBlur = 20 * u;
        ctx.beginPath(); let x = fl.x, y = 0; ctx.moveTo(x, y);
        let s = fl.seed;
        while (y < hwy - H * 0.2) { s = (s * 9301 + 49297) % 233280 / 233280; x += (s - 0.5) * 50 * u; y += 20 * u + s * 30 * u; ctx.lineTo(x, y); }
        ctx.stroke(); ctx.restore();
      }
      fl.a = Math.max(0, fl.a - dt * 1.6);
    }
    drawLayer(ctx, st.far, -fx * 5, -fy * 3);
    drawLayer(ctx, st.mid, -fx * 9, -fy * 4);
    // beacons blinking on rooftops
    for (const b of st.beacons) {
      const on = Math.sin(t * (b.big ? 3 : 2) + b.ph) > 0.6;
      if (on) glow(ctx, b.x - fx * (b.layer === 'far' ? 5 : 9), b.y - fy * 4, (b.big ? 22 : 10) * u, 'rgba(255,40,40,1)', 0.9);
    }
    // the landmark's light bands scroll upwards
    const lm = st.landmark;
    const by = lm.y2 - ((t * 60 * u) % (lm.y2 - lm.y1));
    glow(ctx, lm.x - fx * 9, by, 30 * u, 'rgba(120,220,255,1)', 0.6);
    // cars: headlights to the right, tail lights to the left
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const car of st.cars) {
      car.x += car.v * dt;
      if (car.v > 0 && car.x > W * 1.2) car.x = -W * 0.2;
      if (car.v < 0 && car.x < -W * 0.2) car.x = W * 1.2;
      const y = hwy - (car.lane ? 12 : 4) * u - fy * 4;
      const x = car.x - fx * 9;
      const col = car.lane ? '255,60,50' : '255,245,220';
      const len = Math.abs(car.v) * 0.25;
      ctx.fillStyle = lin(ctx, x, 0, x - Math.sign(car.v) * len, 0, [[0, `rgba(${col},0.8)`], [1, `rgba(${col},0)`]]);
      ctx.fillRect(Math.min(x, x - Math.sign(car.v) * len), y - 1.2 * u, len, 2.4 * u);
      glow(ctx, x, y, 7 * u, `rgba(${col},1)`, 0.8);
    }
    ctx.restore();
    // neon signs
    drawLayer(ctx, st.signLayer, -fx * 9, -fy * 4);
    for (const s of st.flickers) {
      const k = Math.sin(t * 17 + s.ph) + Math.sin(t * 2.3 + s.ph);
      const on = k > -1.3;
      ctx.globalAlpha = on ? 1 : 0.25;
      ctx.drawImage(s.layer, s.x - s.w / 2 - fx * 9, s.y - s.h / 2 - fy * 4, s.w, s.h);
      ctx.globalAlpha = 1;
    }
    for (const s of st.signs) glow(ctx, s.x - fx * 9, s.y - fy * 4, s.size * 3, hexToRgba(s.color), 0.12);
    // street and reflections: the scene above, flipped, rippled and dimmed
    drawLayer(ctx, st.ground);
    const rh = H - street;
    const slices = 16;
    const sc = f.scale;
    ctx.save();
    ctx.globalAlpha = 0.3;
    for (let i = 0; i < slices; i++) {
      const y0 = street + (rh * i) / slices;
      const hh = rh / slices + 0.5;
      const off = Math.sin(t * 2 + i * 1.3) * 3 * u * (i / slices + 0.3);
      ctx.drawImage(st.refl, 0, y0 * sc, st.refl.width, hh * sc, off - fx * 9, y0, W, hh);
    }
    ctx.globalCompositeOperation = 'lighter';
    for (const car of st.cars) {
      const ry = street + (street - hwy) + (car.lane ? 12 : 4) * u;
      if (ry < H) glow(ctx, car.x - fx * 9, ry, 12 * u, car.lane ? 'rgba(255,60,50,1)' : 'rgba(255,245,220,1)', 0.5);
    }
    ctx.restore();
    for (const v of st.vents) { v.update(dt); v.draw(ctx); }
    for (const p of st.walkers) {
      p.x += p.dir * p.v * dt; p.ph += dt * 5;
      if (p.x > W + 60 * u) p.x = -60 * u;
      if (p.x < -60 * u) p.x = W + 60 * u;
      const h = 90 * u * (0.6 + (p.y - street) / (H - street));
      person(ctx, p.x, p.y, h, p.ph, '#07060c', p.dir, 3);
    }
    st.rain.update(dt);
    st.rain.draw(ctx);
    drawLayer(ctx, st.over);
  },
};

function hexToRgba(hex) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},1)`;
}
