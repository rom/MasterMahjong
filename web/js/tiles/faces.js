// Procedural tile faces. Every face is painted on a canvas from vector
// shapes, so the tiles stay sharp at any size: from a phone to a 4K TV and
// as textures of the 3D view. Nothing is loaded from image files.
//
// Faces are painted in a 300 x 400 unit coordinate system and scaled to the
// requested pixel size. getFace() caches the result per set, kind and size.

import { rng, hashSeed } from '../core/rng.js';
import { getTileset } from './tilesets.js';

export const FACE_W = 300;
export const FACE_H = 400;
export const FACE_RATIO = FACE_W / FACE_H;

const NUMERALS = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
const WIND_CHARS = { wE: '東', wS: '南', wW: '西', wN: '北' };
const WIND_LETTERS = { wE: 'E', wS: 'S', wW: 'W', wN: 'N' };
const BONUS_CHARS = { f1: '梅', f2: '蘭', f3: '菊', f4: '竹', s1: '春', s2: '夏', s3: '秋', s4: '冬' };
const SERIF = "'MM Serif', 'Noto Serif CJK TC', 'Noto Serif SC', 'Songti SC', 'SimSun', serif";
const BRUSH = "'MM Brush', 'MM Serif', 'Kaiti SC', 'KaiTi', serif";

const cache = new Map();
let fontsReady = false;

/** Wait for the tile fonts so the first faces are not painted with a fallback. */
export async function loadFaceFonts() {
  if (fontsReady || !document.fonts) return;
  const chars = '一二三四五六七八九萬東南西北中發梅蘭菊竹春夏秋冬';
  try {
    await Promise.all([
      document.fonts.load(`700 64px 'MM Serif'`, chars),
      document.fonts.load(`400 64px 'MM Brush'`, '一二三四五六七八九万东南西北中发梅兰菊竹春夏秋冬'),
      document.fonts.load(`700 32px 'Cinzel'`, 'ESWN1234'),
    ]);
  } catch (e) { /* fall back to system fonts */ }
  fontsReady = true;
  cache.clear();
}

/** Drop cached faces (after a tile set or option change). */
export function clearFaceCache() { cache.clear(); }

/**
 * A canvas with the face of kind, painted for set at width px (height
 * follows the 3:4 ratio). opts.indices forces the corner indices.
 */
export function getFace(setId, kind, px, opts = {}) {
  px = Math.max(16, Math.round(px));
  const key = `${setId}|${kind}|${px}|${opts.indices ? 1 : 0}|${opts.dim ? 1 : 0}`;
  let c = cache.get(key);
  if (c) return c;
  c = makeCanvas(px, Math.round(px / FACE_RATIO));
  const ctx = c.getContext('2d');
  ctx.scale(px / FACE_W, px / FACE_W);
  paintFace(ctx, getTileset(setId), kind, opts);
  if (cache.size > 1200) cache.clear();
  cache.set(key, c);
  return c;
}

/** The back of a tile (face-down tiles, memory mode, table walls). */
export function getBack(setId, px) {
  px = Math.max(16, Math.round(px));
  const key = `${setId}|BACK|${px}`;
  let c = cache.get(key);
  if (c) return c;
  c = makeCanvas(px, Math.round(px / FACE_RATIO));
  const ctx = c.getContext('2d');
  ctx.scale(px / FACE_W, px / FACE_W);
  paintBack(ctx, getTileset(setId));
  cache.set(key, c);
  return c;
}

function makeCanvas(w, h) {
  if (typeof OffscreenCanvas !== 'undefined' && !globalThis.document) return new OffscreenCanvas(w, h);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

// --- helpers -------------------------------------------------------------------

export function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function shade(hex, amt) {
  // amt -1..1: darken / lighten
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  if (amt >= 0) { r += (255 - r) * amt; g += (255 - g) * amt; b += (255 - b) * amt; }
  else { r *= 1 + amt; g *= 1 + amt; b *= 1 + amt; }
  return `rgb(${r | 0},${g | 0},${b | 0})`;
}

function inkOf(set, name) { return set.inks[name] || set.inks.black; }

function withGlow(ctx, set, color, fn) {
  if (set.glow) {
    ctx.save();
    ctx.shadowColor = color;
    ctx.shadowBlur = 18;
    fn();
    ctx.shadowBlur = 6;
    fn();
    ctx.restore();
  } else fn();
}

// --- face background ------------------------------------------------------------

function paintFaceBase(ctx, set, kind) {
  const W = FACE_W, H = FACE_H;
  ctx.save();
  roundRect(ctx, 0, 0, W, H, 34);
  ctx.clip();
  const g = ctx.createLinearGradient(0, 0, W * 0.4, H);
  g.addColorStop(0, set.face[0]);
  g.addColorStop(1, set.face[1]);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  const rand = rng(hashSeed(set.id + kind));
  if (set.grain > 0) {
    // fine grain / paper fibres / stone veins
    ctx.globalAlpha = set.grain;
    for (let i = 0; i < 260; i++) {
      ctx.fillStyle = rand() < 0.5 ? '#000' : '#fff';
      const x = rand() * W, y = rand() * H, r = rand() * 2.2 + 0.4;
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  if (set.stone || set.paper || set.wood) {
    ctx.save();
    ctx.globalAlpha = set.stone ? 0.18 : set.wood ? 0.2 : 0.12;
    ctx.strokeStyle = set.stone ? '#ffffff' : set.wood ? '#000000' : '#8a6a3a';
    ctx.lineWidth = set.wood ? 2 : 1.4;
    const n = set.wood ? 16 : 7;
    for (let i = 0; i < n; i++) {
      ctx.beginPath();
      let x = rand() * W, y = set.wood ? (i / n) * H : rand() * H;
      ctx.moveTo(set.wood ? -10 : x, y);
      for (let s = 0; s < 8; s++) {
        if (set.wood) { x = (s + 1) * (W / 7); y += (rand() - 0.5) * 18; }
        else { x += (rand() - 0.3) * 80; y += (rand() - 0.5) * 90; }
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.restore();
  }
  // soft inner light: a dome highlight and a darker rim, like a polished face
  const hl = ctx.createRadialGradient(W * 0.35, H * 0.25, 10, W * 0.5, H * 0.5, H * 0.75);
  hl.addColorStop(0, 'rgba(255,255,255,0.22)');
  hl.addColorStop(0.6, 'rgba(255,255,255,0)');
  hl.addColorStop(1, 'rgba(0,0,0,0.16)');
  ctx.fillStyle = hl;
  ctx.fillRect(0, 0, W, H);
  if (set.glaze) {
    const gl = ctx.createLinearGradient(0, 0, W, H * 0.6);
    gl.addColorStop(0, 'rgba(255,255,255,0.0)');
    gl.addColorStop(0.45, 'rgba(255,255,255,0.35)');
    gl.addColorStop(0.55, 'rgba(255,255,255,0.0)');
    ctx.fillStyle = gl;
    ctx.fillRect(0, 0, W, H);
  }
  ctx.restore();
  // engraved border
  ctx.save();
  roundRect(ctx, 3, 3, W - 6, H - 6, 32);
  ctx.lineWidth = 5;
  ctx.strokeStyle = set.faceEdge;
  ctx.globalAlpha = 0.6;
  ctx.stroke();
  if (set.glow) {
    roundRect(ctx, 12, 12, W - 24, H - 24, 26);
    ctx.lineWidth = 2;
    ctx.strokeStyle = set.inks.accent;
    ctx.shadowColor = set.inks.accent;
    ctx.shadowBlur = 12;
    ctx.globalAlpha = 0.5;
    ctx.stroke();
  }
  ctx.restore();
}

// --- dots -------------------------------------------------------------------------

// classic colour of each dot, by count
const DOT_COLORS = {
  1: ['blue'],
  2: ['green', 'blue'],
  3: ['blue', 'red', 'green'],
  4: ['blue', 'green', 'green', 'blue'],
  5: ['blue', 'green', 'red', 'green', 'blue'],
  6: ['green', 'green', 'red', 'red', 'red', 'red'],
  7: ['green', 'green', 'green', 'red', 'red', 'red', 'red'],
  8: ['blue', 'blue', 'blue', 'blue', 'blue', 'blue', 'blue', 'blue'],
  9: ['blue', 'blue', 'blue', 'red', 'red', 'red', 'green', 'green', 'green'],
};
const DOT_POS = {
  2: [[150, 112, 62], [150, 288, 62]],
  3: [[78, 92, 52], [150, 200, 52], [222, 308, 52]],
  4: [[90, 118, 55], [210, 118, 55], [90, 282, 55], [210, 282, 55]],
  5: [[82, 100, 46], [218, 100, 46], [150, 200, 46], [82, 300, 46], [218, 300, 46]],
  6: [[92, 82, 42], [208, 82, 42], [92, 214, 42], [208, 214, 42], [92, 320, 42], [208, 320, 42]],
  7: [[66, 64, 34], [150, 98, 34], [234, 132, 34], [92, 226, 38], [208, 226, 38], [92, 322, 38], [208, 322, 38]],
  8: [[92, 64, 35], [208, 64, 35], [92, 154, 35], [208, 154, 35], [92, 246, 35], [208, 246, 35], [92, 336, 35], [208, 336, 35]],
  9: [[62, 84, 37], [150, 84, 37], [238, 84, 37], [62, 200, 37], [150, 200, 37], [238, 200, 37], [62, 316, 37], [150, 316, 37], [238, 316, 37]],
};

function dot(ctx, set, x, y, r, colorName, fancy) {
  const c = inkOf(set, colorName);
  const accent = colorName === 'red' ? inkOf(set, 'green') : inkOf(set, 'red');
  withGlow(ctx, set, c, () => {
    // outer ring
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.lineWidth = r * 0.16; ctx.strokeStyle = c; ctx.stroke();
    // scalloped middle ring
    const n = fancy ? 16 : 12;
    ctx.beginPath();
    for (let i = 0; i <= n * 2; i++) {
      const a = (i / (n * 2)) * Math.PI * 2;
      const rr = i % 2 ? r * 0.7 : r * 0.78;
      ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    }
    ctx.closePath();
    ctx.lineWidth = r * 0.07; ctx.strokeStyle = c; ctx.stroke();
  });
  if (!set.glow) {
    // filled body with a gentle gradient
    const g = ctx.createRadialGradient(x - r * 0.25, y - r * 0.3, r * 0.05, x, y, r * 0.62);
    g.addColorStop(0, shade(c, 0.45));
    g.addColorStop(1, c);
    ctx.beginPath(); ctx.arc(x, y, r * 0.58, 0, Math.PI * 2);
    ctx.fillStyle = g; ctx.fill();
  } else {
    ctx.beginPath(); ctx.arc(x, y, r * 0.58, 0, Math.PI * 2);
    ctx.fillStyle = shade(c, -0.6); ctx.fill();
  }
  // eight petals
  const petals = 8;
  ctx.save();
  ctx.translate(x, y);
  for (let i = 0; i < petals; i++) {
    ctx.rotate((Math.PI * 2) / petals);
    ctx.beginPath();
    ctx.ellipse(0, -r * 0.33, r * 0.1, r * 0.2, 0, 0, Math.PI * 2);
    ctx.fillStyle = set.glow ? c : set.face[0];
    ctx.globalAlpha = 0.92;
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.beginPath(); ctx.arc(0, 0, r * 0.15, 0, Math.PI * 2);
  ctx.fillStyle = accent; ctx.fill();
  ctx.beginPath(); ctx.arc(0, 0, r * 0.06, 0, Math.PI * 2);
  ctx.fillStyle = set.glow ? '#fff' : set.face[0]; ctx.fill();
  ctx.restore();
}

function paintDots(ctx, set, n) {
  if (n === 1) {
    // the one-dot medallion: rings, a lotus rosette and a sunburst
    const x = 150, y = 200, r = 118;
    const g = inkOf(set, 'green'), red = inkOf(set, 'red'), b = inkOf(set, 'blue');
    withGlow(ctx, set, g, () => {
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.lineWidth = 9; ctx.strokeStyle = g; ctx.stroke();
      ctx.beginPath(); ctx.arc(x, y, r - 14, 0, Math.PI * 2);
      ctx.lineWidth = 3; ctx.stroke();
    });
    ctx.save(); ctx.translate(x, y);
    for (let i = 0; i < 24; i++) {
      ctx.rotate(Math.PI / 12);
      ctx.beginPath();
      ctx.moveTo(0, -r + 18); ctx.lineTo(7, -r + 40); ctx.lineTo(-7, -r + 40); ctx.closePath();
      ctx.fillStyle = i % 2 ? red : b; ctx.fill();
    }
    ctx.restore();
    dot(ctx, set, x, y, 68, 'blue', true);
    ctx.save(); ctx.translate(x, y);
    for (let i = 0; i < 12; i++) {
      ctx.rotate(Math.PI / 6);
      ctx.beginPath();
      ctx.ellipse(0, -76, 6, 10, 0, 0, Math.PI * 2);
      ctx.fillStyle = red; ctx.fill();
    }
    ctx.restore();
    return;
  }
  const cols = DOT_COLORS[n];
  DOT_POS[n].forEach(([x, y, r], i) => dot(ctx, set, x, y, r, cols[i]));
}

// --- bamboo -------------------------------------------------------------------------

function stick(ctx, set, x, y, len, colorName, angle = 0) {
  const c = inkOf(set, colorName);
  const w = 30;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  withGlow(ctx, set, c, () => {
    const g = ctx.createLinearGradient(-w / 2, 0, w / 2, 0);
    g.addColorStop(0, shade(c, -0.25));
    g.addColorStop(0.35, shade(c, 0.35));
    g.addColorStop(0.6, c);
    g.addColorStop(1, shade(c, -0.35));
    ctx.fillStyle = set.glow ? 'rgba(0,0,0,0)' : g;
    ctx.strokeStyle = c;
    ctx.lineWidth = set.glow ? 4 : 2;
    // three segments with nodes
    const seg = len / 2;
    for (const s of [-1, 1]) {
      roundRect(ctx, -w / 2, s < 0 ? -seg : 0, w, seg, 8);
      if (!set.glow) ctx.fill();
      ctx.stroke();
    }
  });
  // nodes
  ctx.fillStyle = set.glow ? c : shade(c, -0.45);
  for (const ny of [-len / 2, 0, len / 2]) {
    roundRect(ctx, -w / 2 - 3, ny - 4, w + 6, 8, 4);
    ctx.fill();
  }
  // highlight
  if (!set.glow) {
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(-4, -len / 2 + 8); ctx.lineTo(-4, -8); ctx.moveTo(-4, 8); ctx.lineTo(-4, len / 2 - 8); ctx.stroke();
  }
  ctx.restore();
}

const BAM = {
  2: [[150, 108, 'blue'], [150, 292, 'green']],
  3: [[150, 108, 'blue'], [95, 292, 'green'], [205, 292, 'green']],
  4: [[95, 108, 'blue'], [205, 108, 'green'], [95, 292, 'green'], [205, 292, 'blue']],
  5: [[80, 108, 'green'], [220, 108, 'blue'], [150, 200, 'red'], [80, 292, 'blue'], [220, 292, 'green']],
  6: [[70, 108, 'green'], [150, 108, 'green'], [230, 108, 'green'], [70, 292, 'blue'], [150, 292, 'blue'], [230, 292, 'blue']],
  7: [[150, 76, 'red'], [70, 200, 'green'], [150, 200, 'blue'], [230, 200, 'green'], [70, 320, 'green'], [150, 320, 'blue'], [230, 320, 'green']],
  9: [[70, 76, 'green'], [150, 76, 'red'], [230, 76, 'blue'], [70, 200, 'green'], [150, 200, 'red'], [230, 200, 'blue'], [70, 324, 'green'], [150, 324, 'red'], [230, 324, 'blue']],
};

function paintBamboo(ctx, set, n) {
  if (n === 1) return paintBird(ctx, set);
  if (n === 8) {
    const len = 130;
    // top: | /\ |   bottom: | \/ |
    stick(ctx, set, 52, 108, len, 'green');
    stick(ctx, set, 248, 108, len, 'green');
    stick(ctx, set, 118, 112, len, 'blue', 0.42);
    stick(ctx, set, 182, 112, len, 'blue', -0.42);
    stick(ctx, set, 52, 292, len, 'green');
    stick(ctx, set, 248, 292, len, 'green');
    stick(ctx, set, 118, 288, len, 'blue', -0.42);
    stick(ctx, set, 182, 288, len, 'blue', 0.42);
    return;
  }
  const len = n >= 7 ? 100 : 150;
  for (const [x, y, c] of BAM[n]) stick(ctx, set, x, y, len, c);
}

/** One of bamboo: a peacock-like sparrow on a bamboo stalk. */
function paintBird(ctx, set) {
  const g = inkOf(set, 'green'), r = inkOf(set, 'red'), b = inkOf(set, 'blue'), gold = inkOf(set, 'gold'), k = inkOf(set, 'black');
  ctx.save();
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  // bamboo stalk behind
  stick(ctx, set, 228, 220, 240, 'green', 0.08);
  // tail feathers: long sweeping curves with eye spots
  const tails = [[-0.9, g], [-0.6, b], [-0.3, g], [0.0, r], [0.3, b]];
  for (const [a, col] of tails) {
    ctx.save();
    ctx.translate(140, 250);
    ctx.rotate(a + 0.6);
    withGlow(ctx, set, col, () => {
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(-18, 40, -10, 90, 0, 120);
      ctx.bezierCurveTo(12, 90, 18, 40, 0, 0);
      ctx.fillStyle = set.glow ? 'rgba(0,0,0,0)' : col;
      ctx.strokeStyle = col; ctx.lineWidth = 3;
      if (!set.glow) ctx.fill();
      ctx.stroke();
    });
    ctx.beginPath(); ctx.ellipse(0, 100, 8, 11, 0, 0, Math.PI * 2);
    ctx.fillStyle = gold; ctx.fill();
    ctx.beginPath(); ctx.arc(0, 101, 4, 0, Math.PI * 2);
    ctx.fillStyle = b; ctx.fill();
    ctx.restore();
  }
  // body
  withGlow(ctx, set, g, () => {
    ctx.beginPath();
    ctx.moveTo(95, 160);
    ctx.bezierCurveTo(70, 200, 95, 268, 150, 262);
    ctx.bezierCurveTo(205, 255, 210, 205, 180, 175);
    ctx.bezierCurveTo(165, 160, 130, 145, 95, 160);
    ctx.closePath();
    const bg = ctx.createLinearGradient(80, 150, 200, 260);
    bg.addColorStop(0, shade(g, 0.3)); bg.addColorStop(1, g);
    ctx.fillStyle = set.glow ? 'rgba(0,0,0,0)' : bg;
    ctx.strokeStyle = g; ctx.lineWidth = 3;
    if (!set.glow) ctx.fill();
    ctx.stroke();
  });
  // wing with feather scallops
  ctx.beginPath();
  ctx.moveTo(120, 185);
  ctx.bezierCurveTo(150, 170, 195, 190, 192, 225);
  ctx.bezierCurveTo(170, 240, 140, 236, 120, 185);
  ctx.fillStyle = set.glow ? 'rgba(0,0,0,0)' : b; ctx.strokeStyle = b; ctx.lineWidth = 2.5;
  if (!set.glow) ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = set.glow ? b : shade(set.face[0], -0.05);
  ctx.lineWidth = 2;
  for (let i = 0; i < 4; i++) {
    ctx.beginPath(); ctx.arc(140 + i * 13, 200 + i * 7, 12, 0.2, Math.PI - 0.2); ctx.stroke();
  }
  // breast
  ctx.beginPath();
  ctx.moveTo(98, 170); ctx.bezierCurveTo(85, 210, 105, 245, 135, 255);
  ctx.bezierCurveTo(115, 230, 105, 200, 112, 168); ctx.closePath();
  ctx.fillStyle = r; ctx.fill();
  // head
  withGlow(ctx, set, r, () => {
    ctx.beginPath(); ctx.arc(92, 140, 30, 0, Math.PI * 2);
    ctx.fillStyle = set.glow ? 'rgba(0,0,0,0)' : r; ctx.strokeStyle = r; ctx.lineWidth = 3;
    if (!set.glow) ctx.fill();
    ctx.stroke();
  });
  // crest
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.moveTo(90 + i * 6, 112);
    ctx.quadraticCurveTo(80 + i * 12, 82, 100 + i * 14, 76);
    ctx.strokeStyle = gold; ctx.lineWidth = 3; ctx.stroke();
    ctx.beginPath(); ctx.arc(100 + i * 14, 76, 5, 0, Math.PI * 2); ctx.fillStyle = gold; ctx.fill();
  }
  // beak
  ctx.beginPath(); ctx.moveTo(64, 136); ctx.lineTo(40, 146); ctx.lineTo(64, 150); ctx.closePath();
  ctx.fillStyle = gold; ctx.fill(); ctx.strokeStyle = k; ctx.lineWidth = 1.5; ctx.stroke();
  // eye
  ctx.beginPath(); ctx.arc(84, 134, 8, 0, Math.PI * 2); ctx.fillStyle = set.glow ? '#fff' : '#fff'; ctx.fill();
  ctx.beginPath(); ctx.arc(82, 134, 4.5, 0, Math.PI * 2); ctx.fillStyle = k; ctx.fill();
  ctx.beginPath(); ctx.arc(80.5, 132.5, 1.5, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill();
  // feet on the stalk
  ctx.strokeStyle = gold; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(150, 260); ctx.lineTo(160, 300); ctx.lineTo(220, 300); ctx.moveTo(160, 300); ctx.lineTo(176, 314); ctx.stroke();
  ctx.restore();
}

// --- characters, winds, dragons --------------------------------------------------------

function glyph(ctx, set, ch, x, y, size, color, font = SERIF, weight = 700) {
  ctx.save();
  ctx.font = `${weight} ${size}px ${font}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  withGlow(ctx, set, color, () => {
    if (!set.glow) {
      // faint engraving shadow
      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      ctx.fillText(ch, x + 2.5, y + 3);
    }
    ctx.fillStyle = color;
    ctx.fillText(ch, x, y);
  });
  if (set.glow) {
    ctx.lineWidth = 1.2; ctx.strokeStyle = '#ffffff'; ctx.globalAlpha = 0.7;
    ctx.strokeText(ch, x, y);
  }
  ctx.restore();
}

function paintCharacter(ctx, set, n) {
  glyph(ctx, set, NUMERALS[n], 150, 118, n === 1 ? 150 : 140, inkOf(set, 'blue'));
  glyph(ctx, set, '萬', 150, 285, 168, inkOf(set, 'red'));
}

function paintWind(ctx, set, kind) {
  glyph(ctx, set, WIND_CHARS[kind], 150, 208, 230, inkOf(set, 'black'), BRUSH_OR_SERIF(set));
}

function BRUSH_OR_SERIF(set) { return set.id === 'parchment' ? BRUSH : SERIF; }

function paintDragon(ctx, set, kind) {
  if (kind === 'rR') {
    glyph(ctx, set, '中', 150, 206, 250, inkOf(set, 'red'));
  } else if (kind === 'rG') {
    glyph(ctx, set, '發', 150, 206, 236, inkOf(set, 'green'));
  } else {
    // white dragon: a double frame with corner knots
    const b = inkOf(set, 'blue');
    withGlow(ctx, set, b, () => {
      ctx.lineWidth = 12; ctx.strokeStyle = b;
      roundRect(ctx, 52, 62, 196, 276, 14); ctx.stroke();
      ctx.lineWidth = 4;
      roundRect(ctx, 76, 86, 148, 228, 8); ctx.stroke();
    });
    ctx.fillStyle = b;
    for (const [x, y] of [[52, 62], [248, 62], [52, 338], [248, 338]]) {
      ctx.save(); ctx.translate(x, y); ctx.rotate(Math.PI / 4);
      ctx.fillRect(-11, -11, 22, 22);
      ctx.fillStyle = set.glow ? '#000' : set.face[0];
      ctx.fillRect(-5, -5, 10, 10);
      ctx.restore();
      ctx.fillStyle = b;
    }
  }
}

// --- flowers and seasons ----------------------------------------------------------------

function blossom(ctx, x, y, r, petal, center, petals = 5, rot = 0) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  for (let i = 0; i < petals; i++) {
    ctx.rotate((Math.PI * 2) / petals);
    ctx.beginPath();
    ctx.ellipse(0, -r * 0.55, r * 0.42, r * 0.55, 0, 0, Math.PI * 2);
    const g = ctx.createRadialGradient(0, -r * 0.2, 1, 0, -r * 0.6, r * 0.7);
    g.addColorStop(0, shade(petal, 0.55));
    g.addColorStop(1, petal);
    ctx.fillStyle = g;
    ctx.fill();
  }
  ctx.beginPath(); ctx.arc(0, 0, r * 0.28, 0, Math.PI * 2);
  ctx.fillStyle = center; ctx.fill();
  ctx.fillStyle = shade(center, -0.3);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    ctx.beginPath(); ctx.arc(Math.cos(a) * r * 0.42, Math.sin(a) * r * 0.42, r * 0.06, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

function branch(ctx, pts, width, color) {
  ctx.save();
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.strokeStyle = color;
  for (let i = 1; i < pts.length; i++) {
    ctx.lineWidth = width * (1 - i / (pts.length + 1));
    ctx.beginPath(); ctx.moveTo(pts[i - 1][0], pts[i - 1][1]); ctx.lineTo(pts[i][0], pts[i][1]); ctx.stroke();
  }
  ctx.restore();
}

function leaf(ctx, x, y, len, w, angle, color) {
  ctx.save();
  ctx.translate(x, y); ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(w, -len * 0.5, 0, -len);
  ctx.quadraticCurveTo(-w, -len * 0.5, 0, 0);
  const g = ctx.createLinearGradient(-w, 0, w, 0);
  g.addColorStop(0, shade(color, -0.2)); g.addColorStop(1, shade(color, 0.25));
  ctx.fillStyle = g; ctx.fill();
  ctx.strokeStyle = shade(color, -0.4); ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.moveTo(0, -2); ctx.lineTo(0, -len + 4); ctx.stroke();
  ctx.restore();
}

function bonusLabel(ctx, set, kind) {
  const isFlower = kind[0] === 'f';
  const n = kind[1];
  const col = isFlower ? inkOf(set, 'red') : inkOf(set, 'blue');
  // number in the top left, character in the top right
  ctx.save();
  ctx.font = `700 54px 'Cinzel', ${SERIF}`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  withGlow(ctx, set, col, () => { ctx.fillStyle = col; ctx.fillText(n, 44, 50); });
  ctx.restore();
  glyph(ctx, set, BONUS_CHARS[kind], 250, 54, 62, col);
}

function paintBonus(ctx, set, kind) {
  const g = inkOf(set, 'green'), r = inkOf(set, 'red'), b = inkOf(set, 'blue'), gold = inkOf(set, 'gold');
  const k = inkOf(set, 'black'), acc = inkOf(set, 'accent');
  const bark = set.mono ? set.mono : shade(k, 0.25);
  const pink = set.mono ? shade(set.mono, 0.35) : (set.glow ? '#ff6fb1' : '#e2557d');
  ctx.save();
  switch (kind) {
    case 'f1': { // plum: gnarled branch with blossoms
      branch(ctx, [[40, 370], [90, 300], [120, 250], [175, 210], [230, 150], [262, 120]], 20, bark);
      branch(ctx, [[120, 252], [90, 190], [96, 140]], 10, bark);
      branch(ctx, [[175, 212], [220, 240], [255, 236]], 8, bark);
      for (const [x, y, s] of [[96, 138, 30], [150, 228, 34], [232, 148, 32], [250, 236, 24], [86, 286, 26], [200, 180, 20], [120, 180, 18]])
        blossom(ctx, x, y, s, pink, gold, 5, x * 0.1);
      break;
    }
    case 'f2': { // orchid: arching leaves and purple flowers
      for (const [a, l] of [[-0.9, 230], [-0.45, 260], [-0.1, 280], [0.35, 250], [0.8, 210]]) leaf(ctx, 150, 375, l, 16, a, g);
      for (const [x, y, rot] of [[110, 150, 0.3], [190, 120, -0.2], [215, 200, 0.8]]) {
        blossom(ctx, x, y, 28, set.mono ? set.mono : acc, gold, 5, rot);
      }
      branch(ctx, [[150, 360], [160, 260], [190, 140]], 5, shade(g, -0.3));
      break;
    }
    case 'f3': { // chrysanthemum: layered petals
      leaf(ctx, 100, 360, 120, 34, -0.6, g); leaf(ctx, 200, 360, 120, 34, 0.6, g);
      branch(ctx, [[150, 380], [150, 260]], 8, shade(g, -0.3));
      const col = set.mono ? set.mono : (set.glow ? '#ffd166' : '#e8a21a');
      for (let layer = 0; layer < 3; layer++) {
        blossom(ctx, 150, 200, 92 - layer * 24, shade(col, layer * 0.15), layer === 2 ? r : col, 16 - layer * 3, layer * 0.2);
      }
      break;
    }
    case 'f4': { // bamboo: stalks and leaves
      stick(ctx, set, 115, 230, 260, 'green', -0.05);
      stick(ctx, set, 190, 250, 220, 'green', 0.06);
      for (const [x, y, a] of [[115, 120, -1.2], [118, 150, -0.8], [190, 150, 1.0], [192, 180, 1.4], [115, 300, -1.0], [190, 300, 1.1]]) leaf(ctx, x, y, 80, 13, a, g);
      break;
    }
    case 's1': { // spring: blossoming tree over a hill
      ctx.beginPath(); ctx.moveTo(10, 380); ctx.quadraticCurveTo(150, 290, 290, 380); ctx.fillStyle = shade(g, 0.4); ctx.fill();
      branch(ctx, [[150, 360], [145, 280], [120, 210], [95, 160]], 18, bark);
      branch(ctx, [[145, 280], [190, 220], [225, 175]], 12, bark);
      for (let i = 0; i < 14; i++) {
        const a = i * 2.4, d = 30 + (i * 37) % 70;
        blossom(ctx, 155 + Math.cos(a) * d * 1.2, 180 + Math.sin(a) * d * 0.7, 14 + (i % 3) * 4, pink, gold, 5, a);
      }
      // swallow
      ctx.strokeStyle = k; ctx.lineWidth = 4; ctx.beginPath();
      ctx.moveTo(210, 300); ctx.quadraticCurveTo(230, 286, 246, 296); ctx.quadraticCurveTo(262, 286, 282, 300); ctx.stroke();
      break;
    }
    case 's2': { // summer: lotus on water under the sun
      ctx.beginPath(); ctx.arc(150, 150, 60, 0, Math.PI * 2);
      const sg = ctx.createRadialGradient(150, 150, 10, 150, 150, 60);
      sg.addColorStop(0, shade(r, 0.5)); sg.addColorStop(1, r);
      ctx.fillStyle = sg; ctx.globalAlpha = 0.85; ctx.fill(); ctx.globalAlpha = 1;
      ctx.strokeStyle = b; ctx.lineWidth = 3;
      for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.moveTo(30, 300 + i * 18); ctx.bezierCurveTo(100, 290 + i * 18, 200, 310 + i * 18, 270, 300 + i * 18); ctx.stroke(); }
      ctx.beginPath(); ctx.ellipse(90, 300, 50, 14, 0, 0, Math.PI * 2); ctx.fillStyle = g; ctx.fill();
      ctx.save(); ctx.translate(170, 262);
      for (const [a, s] of [[-0.9, 1], [-0.45, 1.1], [0, 1.2], [0.45, 1.1], [0.9, 1]]) {
        ctx.save(); ctx.rotate(a); ctx.beginPath();
        ctx.moveTo(0, 0); ctx.quadraticCurveTo(22 * s, -40 * s, 0, -78 * s); ctx.quadraticCurveTo(-22 * s, -40 * s, 0, 0);
        const pg = ctx.createLinearGradient(0, 0, 0, -78 * s); pg.addColorStop(0, '#fff6f8'); pg.addColorStop(1, pink);
        ctx.fillStyle = set.mono ? shade(set.mono, 0.3) : pg; ctx.fill(); ctx.strokeStyle = set.mono ? set.mono : shade(pink, -0.2); ctx.lineWidth = 1.5; ctx.stroke();
        ctx.restore();
      }
      ctx.restore();
      break;
    }
    case 's3': { // autumn: maple leaves under a full moon
      ctx.beginPath(); ctx.arc(200, 140, 62, 0, Math.PI * 2);
      ctx.fillStyle = set.mono ? shade(set.mono, 0.6) : (set.glow ? '#fff2b3' : '#f6d77a'); ctx.fill();
      branch(ctx, [[30, 250], [110, 230], [180, 260], [270, 250]], 9, bark);
      const red = set.mono ? set.mono : (set.glow ? '#ff5a3c' : '#c8401e');
      for (const [x, y, s, a] of [[90, 290, 1, 0.3], [150, 310, 0.9, -0.4], [205, 300, 1.1, 0.1], [120, 200, 0.8, 0.9], [240, 210, 0.7, -0.8]]) {
        maple(ctx, x, y, 36 * s, a, red, gold);
      }
      break;
    }
    case 's4': { // winter: snowy pine and a snowflake
      const pine = set.mono ? set.mono : (set.glow ? '#3dffb5' : '#1f5c3a');
      branch(ctx, [[150, 380], [150, 120]], 14, bark);
      for (let i = 0; i < 5; i++) {
        const y = 330 - i * 46, w = 110 - i * 18;
        ctx.beginPath(); ctx.moveTo(150 - w, y); ctx.lineTo(150, y - 70); ctx.lineTo(150 + w, y); ctx.closePath();
        ctx.fillStyle = pine; ctx.fill();
        ctx.beginPath(); ctx.moveTo(150 - w * 0.9, y - 4); ctx.quadraticCurveTo(150, y - 30, 150 + w * 0.9, y - 4);
        ctx.strokeStyle = set.glow ? '#e8e8ff' : '#ffffff'; ctx.lineWidth = 7; ctx.stroke();
      }
      snowflake(ctx, 238, 118, 28, b);
      snowflake(ctx, 62, 140, 18, b);
      break;
    }
  }
  ctx.restore();
  bonusLabel(ctx, set, kind);
}

function maple(ctx, x, y, s, rot, color, vein) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
  ctx.beginPath();
  const pts = 5;
  for (let i = 0; i <= pts * 2; i++) {
    const a = -Math.PI / 2 + (i / (pts * 2)) * Math.PI * 1.6 - Math.PI * 0.3;
    const r = i % 2 === 0 ? s : s * 0.42;
    ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.closePath();
  ctx.fillStyle = color; ctx.fill();
  ctx.strokeStyle = vein; ctx.lineWidth = 1.2;
  for (let i = 0; i <= pts; i += 1) {
    const a = -Math.PI / 2 + (i / pts) * Math.PI * 1.6 - Math.PI * 0.3;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * s * 0.8, Math.sin(a) * s * 0.8); ctx.stroke();
  }
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, s * 0.7); ctx.strokeStyle = color; ctx.lineWidth = 3; ctx.stroke();
  ctx.restore();
}

function snowflake(ctx, x, y, r, color) {
  ctx.save(); ctx.translate(x, y);
  ctx.strokeStyle = color; ctx.lineWidth = 3; ctx.lineCap = 'round';
  for (let i = 0; i < 6; i++) {
    ctx.rotate(Math.PI / 3);
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -r);
    ctx.moveTo(0, -r * 0.55); ctx.lineTo(r * 0.25, -r * 0.75);
    ctx.moveTo(0, -r * 0.55); ctx.lineTo(-r * 0.25, -r * 0.75);
    ctx.stroke();
  }
  ctx.restore();
}

// --- corner indices ------------------------------------------------------------------------

function indexLabel(kind) {
  if (kind[0] === 'b' || kind[0] === 'c' || kind[0] === 'd') return { t: kind[1], s: { b: 'B', c: 'C', d: 'D' }[kind[0]] };
  if (kind[0] === 'w') return { t: WIND_LETTERS[kind], s: '' };
  if (kind[0] === 'r') return { t: { rR: 'R', rG: 'G', rW: 'W' }[kind], s: '' };
  return null;
}

function paintIndex(ctx, set, kind) {
  const l = indexLabel(kind);
  if (!l) return;
  ctx.save();
  // a small plate so the index reads on any artwork
  roundRect(ctx, 8, 8, l.s ? 74 : 56, 62, 14);
  ctx.fillStyle = set.glow ? 'rgba(10,10,22,0.85)' : 'rgba(255,255,255,0.88)';
  ctx.fill();
  ctx.strokeStyle = inkOf(set, 'black'); ctx.lineWidth = 2; ctx.stroke();
  ctx.font = `700 52px 'Cinzel', system-ui, sans-serif`;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = kind[0] === 'c' || kind === 'rR' ? inkOf(set, 'red') : kind[0] === 'b' || kind === 'rG' ? inkOf(set, 'green') : inkOf(set, 'blue');
  ctx.fillText(l.t, 18, 42);
  if (l.s) {
    ctx.font = `700 26px system-ui, sans-serif`;
    ctx.fillText(l.s, 52, 52);
  }
  ctx.restore();
}

/** Paint the face of kind (in the 300 x 400 unit space). */
export function paintFace(ctx, set, kind, opts = {}) {
  paintFaceBase(ctx, set, kind);
  ctx.save();
  ctx.lineJoin = 'round';
  // keep the art inside the face
  roundRect(ctx, 6, 6, FACE_W - 12, FACE_H - 12, 30);
  ctx.clip();
  const s = kind[0];
  if (s === 'd') paintDots(ctx, set, Number(kind[1]));
  else if (s === 'b') paintBamboo(ctx, set, Number(kind[1]));
  else if (s === 'c') paintCharacter(ctx, set, Number(kind[1]));
  else if (s === 'w') paintWind(ctx, set, kind);
  else if (s === 'r') paintDragon(ctx, set, kind);
  else if (s === 'f' || s === 's') paintBonus(ctx, set, kind);
  if (set.indices || opts.indices) paintIndex(ctx, set, kind);
  ctx.restore();
}

/** Paint a tile back: lacquer colour with an embossed emblem. */
export function paintBack(ctx, set) {
  const W = FACE_W, H = FACE_H;
  ctx.save();
  roundRect(ctx, 0, 0, W, H, 34);
  ctx.clip();
  const g = ctx.createLinearGradient(0, 0, W * 0.5, H);
  g.addColorStop(0, set.back[0]); g.addColorStop(1, set.back[1]);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // lattice pattern
  ctx.strokeStyle = set.backMark; ctx.globalAlpha = 0.18; ctx.lineWidth = 3;
  for (let i = -H; i < W + H; i += 36) {
    ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i + H, H); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(i, H); ctx.lineTo(i + H, 0); ctx.stroke();
  }
  ctx.globalAlpha = 1;
  // emblem: a double-happiness style medallion
  ctx.beginPath(); ctx.arc(W / 2, H / 2, 82, 0, Math.PI * 2);
  ctx.lineWidth = 6; ctx.strokeStyle = set.backMark; ctx.stroke();
  ctx.beginPath(); ctx.arc(W / 2, H / 2, 70, 0, Math.PI * 2);
  ctx.lineWidth = 2; ctx.stroke();
  ctx.font = `700 92px ${SERIF}`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = set.backMark;
  ctx.fillText('福', W / 2, H / 2 + 4);
  const hl = ctx.createLinearGradient(0, 0, W, H);
  hl.addColorStop(0, 'rgba(255,255,255,0.25)'); hl.addColorStop(0.5, 'rgba(255,255,255,0)'); hl.addColorStop(1, 'rgba(0,0,0,0.25)');
  ctx.fillStyle = hl; ctx.fillRect(0, 0, W, H);
  ctx.restore();
}
