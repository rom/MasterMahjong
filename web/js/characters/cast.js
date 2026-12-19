// The six characters of Master Mahjong, as designs for the rig (rig.js).
// Each design gives the palette and proportions of the face, and builds
// hair, clothes, accessories and props as layered SVG.

import { s, g, path, linear, radial, shade, cloudScroll, blossomPath, prng, f, lerp } from './svg.js';

// --- shared builders -------------------------------------------------------------

function torsoPath(sw, nw, top = 300, flare = 20) {
  const L = 200 - sw, R = 200 + sw;
  return `M${L - flare},530 C${L - flare + 2},420 ${L - 4},360 ${L + 30},334`
    + ` C${L + 58},316 ${200 - nw - 26},${top + 6} ${200 - nw - 6},${top}`
    + ` L${200 + nw + 6},${top} C${200 + nw + 26},${top + 6} ${R - 58},316 ${R - 30},334`
    + ` C${R + 4},360 ${R + flare - 2},420 ${R + flare},530 Z`;
}

function clipTo(rig, name, d) {
  rig.svg.querySelector('defs').appendChild(s('clipPath', { id: rig.id(name) }, [path(d)]));
  return rig.url(name);
}

/** Many thin strands along a curve family: used for hair texture. */
function strands(fn, n, attrs) {
  let d = '';
  for (let i = 0; i < n; i++) d += fn(i / (n - 1 || 1), i) + ' ';
  return path(d, { fill: 'none', 'stroke-linecap': 'round', ...attrs });
}

/** A Chinese dragon: sinuous scaled body, head with horns and whiskers. */
function dragon(x, y, sc, gold, dark) {
  const grp = g({ transform: `translate(${x},${y}) scale(${sc})` });
  const body = 'M-60,90 C-90,60 -40,20 -10,40 C30,66 60,30 40,0 C24,-24 -30,-10 -20,-40 C-12,-62 20,-66 34,-56';
  grp.append(
    path(body, { fill: 'none', stroke: shade(gold, -0.35), 'stroke-width': 17, 'stroke-linecap': 'round' }),
    path(body, { fill: 'none', stroke: gold, 'stroke-width': 13, 'stroke-linecap': 'round' }),
    path(body, { fill: 'none', stroke: dark, 'stroke-width': 13, 'stroke-dasharray': '1.5 4.5', 'stroke-linecap': 'round', opacity: 0.55 }),
    path(body, { fill: 'none', stroke: shade(gold, 0.5), 'stroke-width': 2, 'stroke-dasharray': '6 5', transform: 'translate(-2,-3)' }),
  );
  // spines along the back
  let sp = '';
  for (const [px, py] of [[-70, 66], [-48, 36], [-20, 34], [10, 50], [44, 34], [44, 6], [20, -18], [-14, -22], [-24, -48]]) sp += `M${px},${py} l-4,-9 l8,4 Z `;
  grp.append(path(sp, { fill: '#c8331f', stroke: shade(gold, -0.4), 'stroke-width': 0.8 }));
  // head
  grp.append(
    path('M30,-62 C44,-72 64,-66 70,-56 C78,-54 84,-50 80,-44 C70,-42 62,-40 56,-36 C46,-34 34,-42 30,-50 Z', { fill: gold, stroke: shade(gold, -0.45), 'stroke-width': 1.4 }),
    path('M40,-66 C38,-80 30,-86 22,-88 M48,-68 C50,-82 46,-92 40,-96', { fill: 'none', stroke: shade(gold, -0.2), 'stroke-width': 2.4, 'stroke-linecap': 'round' }),
    path('M78,-46 C92,-46 100,-56 104,-50 M74,-42 C88,-34 96,-38 100,-30', { fill: 'none', stroke: gold, 'stroke-width': 1.4, 'stroke-linecap': 'round' }),
    s('circle', { cx: 56, cy: -56, r: 3.2, fill: '#c8331f' }),
    s('circle', { cx: 56, cy: -56, r: 1.2, fill: '#111' }),
    // flaming pearl
    s('circle', { cx: 100, cy: -78, r: 8, fill: '#f6e3a0', stroke: gold, 'stroke-width': 1.5 }),
    path('M92,-84 q8,-14 14,-4 q6,-10 8,4', { fill: 'none', stroke: '#e86a2a', 'stroke-width': 1.6 }),
  );
  // claws
  for (const [cx, cy, r] of [[-38, 34, 30], [36, 22, -40], [-6, -30, 200]]) {
    grp.append(path(`M${cx},${cy} l-6,10 m6,-10 l0,12 m0,-12 l6,10`, { stroke: gold, 'stroke-width': 2.2, 'stroke-linecap': 'round', transform: `rotate(${r},${cx},${cy})` }));
  }
  return grp;
}

function glassesRound(rig, { r = 16, color = '#c9a24a', y, dx, low = 0, half = false }) {
  const F = rig.d.face;
  const ey = (y ?? F.eyeY) + low;
  const ex = dx ?? F.eyeDX;
  const W = F.w;
  const grp = g({ class: 'glasses' });
  for (const side of [-1, 1]) {
    const cx = 200 + side * ex;
    const lens = half ? `M${cx - r},${ey - 2} L${cx + r},${ey - 2} A${r},${r * 0.85} 0 0 1 ${cx - r},${ey - 2} Z` : null;
    if (half) {
      grp.append(path(lens, { fill: '#dfeefa', opacity: 0.22 }), path(lens, { fill: 'none', stroke: color, 'stroke-width': 3 }));
    } else {
      grp.append(
        s('circle', { cx, cy: ey, r, fill: '#e6f2ff', opacity: 0.18 }),
        path(`M${cx - r * 0.6},${ey - r * 0.3} l${r * 0.6},${-r * 0.45} M${cx - r * 0.3},${ey + r * 0.1} l${r * 0.75},${-r * 0.6}`, { stroke: '#fff', 'stroke-width': 2, opacity: 0.45, 'stroke-linecap': 'round' }),
        s('circle', { cx, cy: ey, r, fill: 'none', stroke: color, 'stroke-width': 2.6 }),
        s('circle', { cx, cy: ey, r: r - 1.6, fill: 'none', stroke: shade(color, 0.5), 'stroke-width': 0.8, opacity: 0.7 }),
      );
    }
    // temple arm to the ear
    grp.append(path(`M${cx + side * r},${ey - 3} L${200 + side * (W - 2)},${ey - 8}`, { stroke: color, 'stroke-width': 2.2, 'stroke-linecap': 'round' }));
  }
  grp.append(path(`M${200 - ex + r},${ey - 3} Q200,${ey - 10} ${200 + ex - r},${ey - 3}`, { fill: 'none', stroke: color, 'stroke-width': 2.4 }));
  return grp;
}

function earDrop(x, y, color, metal = '#d9b24a', len = 18) {
  return g({ class: 'earring' }, [
    s('circle', { cx: x, cy: y, r: 2.2, fill: metal }),
    path(`M${x},${y} L${x},${y + len * 0.4}`, { stroke: metal, 'stroke-width': 1.4 }),
    path(`M${x},${y + len * 0.4} C${x + 6},${y + len * 0.6} ${x + 5},${y + len} ${x},${y + len + 2} C${x - 5},${y + len} ${x - 6},${y + len * 0.6} ${x},${y + len * 0.4} Z`, { fill: color, stroke: shade(color, -0.4), 'stroke-width': 1 }),
    s('ellipse', { cx: x - 1.5, cy: y + len * 0.7, rx: 1.4, ry: 2.4, fill: '#fff', opacity: 0.7 }),
  ]);
}

// --- Master Long --------------------------------------------------------------------

const master = {
  hasFan: true,
  face: {
    skin: '#e6b993', w: 64, top: 96, chin: 266, jaw: 0.55, eyeY: 188, eyeDX: 28, eyeW: 13.5, eyeH: 6.6, eyeTilt: 0.5,
    iris: '#5a3a22', brow: '#f4f2ec', browT: 7.5, browY: 165, browDroop: 6, age: 1, mouthY: 241, mouthW: 17,
    lip: '#b97a6c', blush: '#e88a7a', noseY: 222, noseW: 10, neckW: 28, lashColor: '#3a2a20', lashW: 2.6,
  },
  arm: { sleeve: '#1f3478', cuff: '#c9a24a', wide: 16, shoulderX: 116, w0: 54, w1: 50, w2: 44 },
  rest: { L: { u: 4, f: 88, hand: 'hold' }, R: { u: 4, f: 80, h: 6, hand: 'hold' } },
  defs(defs, rig) {
    defs.append(
      linear(rig.id('robe'), [[0, '#2b4596'], [0.5, '#1d3275'], [1, '#101d48']], 0, 0, 1, 1),
      linear(rig.id('white'), [[0, '#ffffff'], [0.6, '#ecebe6'], [1, '#c9c7c0']], 0, 0, 0, 1),
      linear(rig.id('collar'), [[0, '#e6c36a'], [1, '#9c7326']], 0, 0, 1, 0),
      linear(rig.id('fan'), [[0, '#f8ecd0'], [1, '#e2cf9e']], 0, 0, 0, 1),
    );
  },
  torso(rig) {
    const grp = g({});
    const tp = torsoPath(108, 30, 296, 24);
    grp.append(path(tp, { fill: rig.url('robe'), stroke: '#0c1538', 'stroke-width': 2 }));
    const clip = clipTo(rig, 'robeclip', tp);
    const deco = g({ 'clip-path': clip });
    // silk sheen and folds
    deco.append(
      s('ellipse', { cx: 150, cy: 380, rx: 40, ry: 110, fill: '#5d7ad0', opacity: 0.18, filter: rig.url('blur8') }),
      path('M120,360 C130,420 120,470 126,520 M280,360 C270,420 282,470 276,520 M160,430 C170,470 160,500 166,530', { fill: 'none', stroke: '#0a1230', 'stroke-width': 3, opacity: 0.45 }),
    );
    // embroidered clouds
    const r = prng(7);
    for (let i = 0; i < 9; i++) {
      const x = 90 + r() * 220, y = 360 + r() * 150;
      deco.append(path(cloudScroll(x, y, 12 + r() * 6), { fill: 'none', stroke: '#c9a24a', 'stroke-width': 2, opacity: 0.55, 'stroke-linecap': 'round' }));
    }
    deco.append(dragon(272, 430, 0.62, '#d8b04e', '#6b4a12'));
    grp.append(deco);
    // crossed collar (right over left) with gold band
    grp.append(
      path('M168,298 L232,298 L262,330 L200,430 L146,336 Z', { fill: '#efe7d6' }),
      path('M146,330 C160,312 168,302 172,296 L186,298 C190,330 220,380 238,420 L222,430 C200,392 170,360 146,330 Z', { fill: rig.url('collar'), stroke: '#6b4a12', 'stroke-width': 1.2 }),
      path('M254,330 C240,312 232,302 228,296 L214,298 C210,330 186,370 172,400 L156,394 C176,360 200,330 214,310', { fill: 'none' }),
      path('M254,330 C240,312 232,300 228,296 L214,298 C214,340 196,380 176,412 L190,420 C210,386 232,350 254,330 Z', { fill: rig.url('collar'), stroke: '#6b4a12', 'stroke-width': 1.2 }),
      path('M150,333 C166,316 172,306 176,299 M250,333 C236,316 230,306 226,299', { fill: 'none', stroke: '#f6df98', 'stroke-width': 1.2, opacity: 0.8 }),
    );
    // sash
    grp.append(path('M84,486 C150,476 250,476 318,486 L322,512 C250,502 150,502 80,512 Z', { fill: '#7a1a1a', stroke: '#3a0a0a', 'stroke-width': 1.2 }),
      path('M84,494 C150,484 250,484 318,494', { fill: 'none', stroke: '#c9a24a', 'stroke-width': 1.5, 'stroke-dasharray': '4 3' }));
    return grp;
  },
  hairBack(rig) {
    return g({}, [
      path('M138,140 C128,190 132,230 150,250 L250,250 C268,230 272,190 262,140 C250,110 150,110 138,140 Z', { fill: rig.url('white') }),
      strands((t) => `M${140 + t * 6},150 C${132 + t * 4},190 ${136 + t * 6},220 ${148},${246}`, 6, { stroke: '#b8b6ae', 'stroke-width': 1.2 }),
      strands((t) => `M${260 - t * 6},150 C${268 - t * 4},190 ${264 - t * 6},220 ${252},${246}`, 6, { stroke: '#b8b6ae', 'stroke-width': 1.2 }),
    ]);
  },
  hairFront(rig) {
    // receding white hair combed back to a topknot with a gold crown pin
    const grp = g({});
    grp.append(
      path('M140,150 C138,112 166,88 200,88 C234,88 262,112 260,150 C250,128 236,116 224,112 C214,124 186,124 176,112 C164,116 150,128 140,150 Z', { fill: rig.url('white'), stroke: '#a9a79f', 'stroke-width': 1.2 }),
      strands((t) => `M${150 + t * 100},${140 - Math.sin(t * Math.PI) * 30} Q${160 + t * 80},${104} 200,${80}`, 14, { stroke: '#bdbab2', 'stroke-width': 1.1, opacity: 0.8 }),
      // topknot
      s('ellipse', { cx: 200, cy: 70, rx: 24, ry: 20, fill: rig.url('white'), stroke: '#a9a79f', 'stroke-width': 1.2 }),
      strands((t) => `M${180 + t * 40},${84} Q${190 + t * 20},${60} ${200},${52}`, 8, { stroke: '#b5b3ab', 'stroke-width': 1 }),
      path('M178,76 L222,76 L226,62 C214,52 186,52 174,62 Z', { fill: '#c9a24a', stroke: '#6b4a12', 'stroke-width': 1.2 }),
      path('M150,66 L252,62', { stroke: '#7a5a1a', 'stroke-width': 3.4, 'stroke-linecap': 'round' }),
      s('circle', { cx: 252, cy: 62, r: 4, fill: '#2e8b57', stroke: '#13452a', 'stroke-width': 1 }),
      s('circle', { cx: 200, cy: 66, r: 4, fill: '#c8331f' }),
    );
    return grp;
  },
  faceExtras(rig) {
    const grp = g({});
    // long beard of layered locks
    const beard = 'M146,224 C150,244 162,256 178,262 C188,270 212,270 222,262 C238,256 250,244 254,224 C268,256 262,300 246,340 C236,370 222,400 204,432 C200,440 196,440 192,428 C176,396 160,360 150,330 C138,296 134,256 146,224 Z';
    grp.append(
      path(beard, { fill: rig.url('white'), stroke: '#a9a79f', 'stroke-width': 1.3 }),
      strands((t) => { const x = lerp(150, 250, t); return `M${f(x)},${f(258 - Math.abs(t - 0.5) * 50)} C${f(x + (t - 0.5) * 10)},${f(300)} ${f(lerp(x, 200, 0.6))},${f(360)} ${f(lerp(x, 198, 0.9))},${f(420 - Math.abs(t - 0.5) * 120)}`; }, 22, { stroke: '#b3b1a9', 'stroke-width': 1.2, opacity: 0.8 }),
      strands((t) => { const x = lerp(160, 240, t); return `M${f(x)},262 C${f(x)},300 ${f(lerp(x, 200, 0.5))},340 ${f(lerp(x, 200, 0.8))},${f(400 - Math.abs(t - 0.5) * 80)}`; }, 10, { stroke: '#ffffff', 'stroke-width': 1.5, opacity: 0.7 }),
    );
    // moustache: two long drooping tails
    for (const side of [-1, 1]) {
      grp.append(path(`M200,231 C${200 + side * 10},226 ${200 + side * 22},228 ${200 + side * 28},238 C${200 + side * 36},252 ${200 + side * 40},276 ${200 + side * 36},300 C${200 + side * 32},280 ${200 + side * 26},256 ${200 + side * 16},246 C${200 + side * 10},240 ${200 + side * 4},238 200,238 Z`,
        { fill: rig.url('white'), stroke: '#9f9d95', 'stroke-width': 1.2 }));
      grp.append(strands((t) => `M${200 + side * (4 + t * 10)},${234 + t * 2} C${200 + side * (20 + t * 6)},${240} ${200 + side * (30 + t * 4)},${262} ${200 + side * (34 - t * 2)},${292 - t * 20}`, 4, { stroke: '#b9b7af', 'stroke-width': 1 }));
    }
    // long eyebrow tails
    for (const side of [-1, 1]) {
      grp.append(strands((t) => `M${200 + side * (40 + t * 6)},${160 + t * 3} C${200 + side * (54 + t * 4)},${162} ${200 + side * (62 + t * 2)},${176} ${200 + side * (60 + t * 3)},${196 + t * 8}`, 5, { stroke: '#f4f2ec', 'stroke-width': 2.2 }));
    }
    grp.append(glassesRound(rig, { r: 17, color: '#c9a24a' }));
    return grp;
  },
  prop(rig, side) {
    if (side > 0) return null;
    // folding fan: ribs and painted paper, opened by updateProp
    const fan = g({ class: 'fan' });
    rig._fan = { grp: fan, open: -1 };
    return fan;
  },
  updateProp(rig, side, p) {
    if (side > 0 || !rig._fan) return;
    const open = Math.round((p.fanOpen || 0) * 20) / 20;
    if (open === rig._fan.open) return;
    rig._fan.open = open;
    const grp = rig._fan.grp;
    while (grp.firstChild) grp.removeChild(grp.firstChild);
    const spread = lerp(6, 150, open), len = 96, ribs = 14;
    const base = -8; // the fan sticks out of the fist on the thumb side
    const a0 = (base - spread / 2) * Math.PI / 180;
    const pt = (a, r) => `${f(Math.cos(a) * r + 4)},${f(Math.sin(a) * r + 22)}`;
    const a1 = a0 + spread * Math.PI / 180;
    if (open > 0.05) {
      grp.append(path(`M${pt(a0, 30)} L${pt(a0, len)} A${len},${len} 0 0 1 ${pt(a1, len)} L${pt(a1, 30)} A30,30 0 0 0 ${pt(a0, 30)} Z`, { fill: rig.url('fan'), stroke: '#7a5a1a', 'stroke-width': 1.2 }));
      // painted mountains and a red sun
      grp.append(path(`M${pt(a0 + 0.2, 70)} Q${pt((a0 + a1) / 2, 92)} ${pt(a1 - 0.2, 70)}`, { fill: 'none', stroke: '#3a5a7a', 'stroke-width': 3, opacity: 0.6 }));
      grp.append(s('circle', { cx: f(Math.cos((a0 + a1) / 2 + 0.3) * 68), cy: f(Math.sin((a0 + a1) / 2 + 0.3) * 68 + 24), r: 7 * open, fill: '#c8331f', opacity: 0.85 }));
    }
    let rd = '';
    for (let i = 0; i <= ribs; i++) {
      const a = a0 + (i / ribs) * (a1 - a0);
      rd += `M${pt(a, 4)} L${pt(a, len - 2)} `;
    }
    grp.append(path(rd, { stroke: '#6b4220', 'stroke-width': open > 0.05 ? 1.2 : 4, 'stroke-linecap': 'round' }));
    grp.append(s('circle', { cx: 0, cy: 24, r: 3.5, fill: '#c9a24a', stroke: '#6b4a12' }));
    grp.append(path('M0,24 q-8,14 -2,30', { fill: 'none', stroke: '#c8331f', 'stroke-width': 2 }));
  },
};

// --- Mei Lin ---------------------------------------------------------------------------

const mei = {
  face: {
    skin: '#f6d3ba', w: 60, top: 94, chin: 268, jaw: 0.78, eyeY: 186, eyeDX: 27, eyeW: 16, eyeH: 9.6, eyeTilt: 3.2,
    iris: '#4a2c18', brow: '#2a1a14', browT: 4.4, browY: 160, lashes: true, lashW: 3.4, eyeShadow: '#b65a6a',
    lip: '#c4223a', lipstick: true, mouthW: 15, mouthY: 245, blush: '#ff8f9a', noseW: 7, noseY: 220, neckW: 24,
  },
  arm: { sleeve: '#b3142c', bareFore: true, shoulderX: 104, w0: 42, w1: 34, cuff: null, upper: 100, fore: 88 },
  rest: { L: { u: 2, f: 86, hand: 'open', h: -14 }, R: { u: 2, f: 80, h: 14, hand: 'open' } },
  defs(defs, rig) {
    defs.append(
      linear(rig.id('qipao'), [[0, '#d21f3c'], [0.55, '#a8102a'], [1, '#6e0a1c']], 0, 0, 1, 1),
      linear(rig.id('hair'), [[0, '#3a2a32'], [0.5, '#161014'], [1, '#0a0608']], 0, 0, 0, 1),
      linear(rig.id('jade'), [[0, '#8be0b0'], [0.5, '#2e9e6a'], [1, '#0f5a38']], 0, 0, 1, 1),
      s('pattern', { id: rig.id('flor'), width: 46, height: 46, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(12)' }, [
        path(blossomPath(14, 14, 6, 5, 0.3), { fill: '#e8c06a', opacity: 0.85 }),
        s('circle', { cx: 14, cy: 14, r: 2, fill: '#b3142c' }),
        path('M14,22 q8,10 20,8 M26,30 q4,-6 10,-4', { fill: 'none', stroke: '#e8c06a', 'stroke-width': 1.3, opacity: 0.7 }),
        path(blossomPath(36, 36, 3.5, 5, 1), { fill: '#f2d68a', opacity: 0.7 }),
      ]),
    );
  },
  hairBack(rig) {
    return g({}, [
      // the bun, behind the head
      s('ellipse', { cx: 206, cy: 84, rx: 44, ry: 34, fill: rig.url('hair') }),
      strands((t) => `M${166 + t * 80},${70 + Math.sin(t * 3) * 8} Q${200},${40 + t * 30} ${246 - t * 80},${100}`, 10, { stroke: '#4a3a44', 'stroke-width': 1.2, opacity: 0.7 }),
      // jade hairpins
      path('M150,44 L262,118', { stroke: rig.url('jade'), 'stroke-width': 5, 'stroke-linecap': 'round' }),
      path('M262,40 L160,112', { stroke: rig.url('jade'), 'stroke-width': 4, 'stroke-linecap': 'round' }),
      s('circle', { cx: 150, cy: 44, r: 6, fill: rig.url('jade'), stroke: '#0d4a2e' }),
      s('circle', { cx: 262, cy: 40, r: 5, fill: rig.url('jade'), stroke: '#0d4a2e' }),
      path('M262,40 q8,12 4,28 M264,42 q14,10 14,26', { fill: 'none', stroke: '#c4223a', 'stroke-width': 1.6 }),
      // hair behind the face
      path('M136,150 C130,200 140,236 156,246 L244,246 C260,236 270,200 264,150 Z', { fill: rig.url('hair') }),
    ]);
  },
  hairFront(rig) {
    const grp = g({});
    // centre parted hair, swept over the ears
    grp.append(
      path('M200,92 C170,90 146,106 138,140 C132,170 134,196 140,214 C146,190 150,160 162,136 C172,118 188,104 200,100 Z', { fill: rig.url('hair') }),
      path('M200,92 C230,90 254,106 262,140 C268,170 266,196 260,214 C254,190 250,160 238,136 C228,118 212,104 200,100 Z', { fill: rig.url('hair') }),
      path('M200,92 C176,82 150,90 138,118 C150,100 176,92 200,98 C224,92 250,100 262,118 C250,90 224,82 200,92 Z', { fill: '#120c10' }),
      strands((t) => `M${199 - t * 3},${96} C${178 - t * 20},${100 + t * 8} ${152 - t * 6},${130 + t * 10} ${142 + t * 4},${200 - t * 40}`, 9, { stroke: '#5c4a58', 'stroke-width': 1.1, opacity: 0.75 }),
      strands((t) => `M${201 + t * 3},${96} C${222 + t * 20},${100 + t * 8} ${248 + t * 6},${130 + t * 10} ${258 - t * 4},${200 - t * 40}`, 9, { stroke: '#5c4a58', 'stroke-width': 1.1, opacity: 0.75 }),
      // glossy highlight band
      path('M160,112 C176,100 190,98 198,99', { fill: 'none', stroke: '#b9a6c2', 'stroke-width': 3, opacity: 0.45, 'stroke-linecap': 'round' }),
      path('M240,112 C224,100 210,98 202,99', { fill: 'none', stroke: '#b9a6c2', 'stroke-width': 3, opacity: 0.45, 'stroke-linecap': 'round' }),
      // a loose lock in front of the ear
      path('M262,180 C270,210 262,236 268,262', { fill: 'none', stroke: '#1a1216', 'stroke-width': 2.4, 'stroke-linecap': 'round' }),
      // red flower ornament
      path(blossomPath(242, 98, 9, 5, 0.2), { fill: '#d42c48', stroke: '#7a0a1c', 'stroke-width': 0.8 }),
      s('circle', { cx: 242, cy: 98, r: 3.5, fill: '#f2c94c' }),
    );
    return grp;
  },
  earring(rig, x, y) { return earDrop(x, y, '#3fae7a', '#d9b24a', 20); },
  torso(rig) {
    const grp = g({});
    const tp = torsoPath(96, 26, 300, 16);
    grp.append(path(tp, { fill: rig.url('qipao'), stroke: '#4a0612', 'stroke-width': 2 }));
    const clip = clipTo(rig, 'qclip', tp);
    grp.append(g({ 'clip-path': clip }, [
      s('rect', { x: 80, y: 290, width: 240, height: 240, fill: rig.url('flor') }),
      s('ellipse', { cx: 160, cy: 400, rx: 30, ry: 90, fill: '#ff6a7a', opacity: 0.2, filter: rig.url('blur8') }),
      path('M150,420 C170,460 165,500 170,530 M250,420 C232,460 240,500 234,530', { fill: 'none', stroke: '#3a0410', 'stroke-width': 3, opacity: 0.35 }),
      // bust shading
      path('M140,420 C170,440 230,440 260,420', { fill: 'none', stroke: '#3a0410', 'stroke-width': 4, opacity: 0.25, filter: rig.url('blur2') }),
    ]));
    // diagonal opening with gold piping and frog buttons
    grp.append(
      path('M200,302 C214,318 236,330 268,336', { fill: 'none', stroke: '#e8c06a', 'stroke-width': 3 }),
      path('M200,302 C214,318 236,330 268,336', { fill: 'none', stroke: '#7a4a10', 'stroke-width': 0.8, transform: 'translate(0,2.5)' }),
    );
    for (const [x, y] of [[222, 322], [250, 332]]) {
      grp.append(path(`M${x - 9},${y} q4,-6 9,0 q5,6 9,0 M${x - 9},${y} q4,6 9,0 q5,-6 9,0`, { fill: 'none', stroke: '#f2d68a', 'stroke-width': 1.8 }), s('circle', { cx: x, cy: y, r: 2.4, fill: '#f2d68a' }));
    }
    // mandarin collar around the neck
    grp.append(
      path('M172,270 C172,288 176,300 180,304 L220,304 C224,300 228,288 228,270 C214,278 186,278 172,270 Z', { fill: rig.url('qipao'), stroke: '#e8c06a', 'stroke-width': 2.4 }),
      path('M200,278 L200,304', { stroke: '#e8c06a', 'stroke-width': 1.6 }),
      path('M194,290 q6,-6 12,0 q-6,6 -12,0', { fill: '#f2d68a' }),
    );
    // jade pendant
    grp.append(s('ellipse', { cx: 200, cy: 336, rx: 7, ry: 9, fill: rig.url('jade'), stroke: '#0d4a2e' }));
    return grp;
  },
};

// --- Uncle Bao ----------------------------------------------------------------------------

const bao = {
  face: {
    skin: '#e2a57b', w: 79, top: 92, chin: 278, jaw: 0.12, cheekY: 184, eyeY: 188, eyeDX: 30, eyeW: 13, eyeH: 7, eyeTilt: -1,
    iris: '#3a2412', brow: '#2b1d15', browT: 8, browY: 162, mouthY: 250, mouthW: 24, blush: '#e8604a', blushAmt: 1.3,
    noseW: 13, noseY: 224, neckW: 40, age: 0.35, earY: 200, blushY: 228, lashW: 2.6,
  },
  arm: { sleeve: '#f4f1ea', bareFore: true, shoulderX: 124, shoulderY: 340, w0: 62, w1: 50, upper: 96, fore: 92 },
  rest: { L: { u: 6, f: 90, h: -12, hand: 'open' }, R: { u: 6, f: 84, hand: 'hold' } },
  defs(defs, rig) {
    defs.append(
      linear(rig.id('apron'), [[0, '#34507e'], [1, '#1b2c4a']], 0, 0, 0, 1),
      linear(rig.id('shirt'), [[0, '#ffffff'], [1, '#d6d0c4']], 0, 0, 0, 1),
      linear(rig.id('steam'), [[0, '#e7c88a'], [1, '#a47a3a']], 0, 0, 0, 1),
      radial(rig.id('bald'), [[0, '#fff', 0.55], [1, '#fff', 0]], 0.5, 0.5, 0.5),
    );
  },
  hairBack(rig) {
    // short dark hair around the back and sides (bald on top)
    return g({}, [
      path('M124,142 C108,180 112,226 132,256 L268,256 C288,226 292,180 276,142 C268,170 262,186 258,196 L142,196 C138,186 132,170 124,142 Z', { fill: '#3a302a' }),
      strands((t) => `M${120 + t * 6},${160 + t * 60} l-4,8`, 8, { stroke: '#6a5e56', 'stroke-width': 1.2 }),
      strands((t) => `M${280 - t * 6},${160 + t * 60} l4,8`, 8, { stroke: '#6a5e56', 'stroke-width': 1.2 }),
    ]);
  },
  hairFront(rig) {
    return g({}, [
      s('ellipse', { cx: 182, cy: 118, rx: 28, ry: 16, fill: rig.url('bald') }),
    ]);
  },
  headwear(rig) {
    // twisted towel headband tied at the side
    const grp = g({});
    grp.append(
      path('M122,150 C150,132 250,132 278,150 L280,166 C250,150 150,150 120,166 Z', { fill: '#f4f1ea', stroke: '#b9b2a4', 'stroke-width': 1.2 }),
      path('M122,152 C150,134 250,134 278,152', { fill: 'none', stroke: '#c8331f', 'stroke-width': 4 }),
      strands((t) => `M${130 + t * 140},${150 - Math.sin(t * Math.PI) * 14} l6,12`, 16, { stroke: '#c9c2b4', 'stroke-width': 1.2 }),
      path('M272,154 C290,146 298,154 294,164 C288,170 278,166 272,160 Z', { fill: '#f4f1ea', stroke: '#b9b2a4', 'stroke-width': 1.2 }),
      path('M290,160 C304,168 308,184 300,196 C296,184 290,174 284,168 Z M288,164 C300,176 298,196 290,206 C288,192 284,180 280,172 Z', { fill: '#ece6da', stroke: '#b9b2a4', 'stroke-width': 1 }),
    );
    return grp;
  },
  faceExtras(rig) {
    // bushy moustache with curled ends
    const grp = g({});
    for (const side of [-1, 1]) {
      grp.append(path(`M200,236 C${200 + side * 14},228 ${200 + side * 30},230 ${200 + side * 38},240 C${200 + side * 44},246 ${200 + side * 48},240 ${200 + side * 46},232 C${200 + side * 52},240 ${200 + side * 46},254 ${200 + side * 34},250 C${200 + side * 24},246 ${200 + side * 12},244 200,246 Z`,
        { fill: '#2b1d15', stroke: '#140c08', 'stroke-width': 1 }));
      grp.append(strands((t) => `M${200 + side * (4 + t * 30)},${238 + t * 2} l${side * 4},${7 - t * 2}`, 9, { stroke: '#5a4232', 'stroke-width': 1.1 }));
    }
    // five o'clock shadow on the chin
    grp.append(s('ellipse', { cx: 200, cy: 266, rx: 40, ry: 12, fill: '#6a5040', opacity: 0.18, filter: rig.url('blur4') }));
    return grp;
  },
  torso(rig) {
    const grp = g({});
    const tp = torsoPath(118, 36, 298, 28);
    grp.append(path(tp, { fill: rig.url('shirt'), stroke: '#a89f90', 'stroke-width': 2 }));
    // round neckline
    grp.append(path('M162,300 C170,318 230,318 238,300', { fill: 'none', stroke: '#c7bfb0', 'stroke-width': 4 }));
    // apron with straps and a pocket
    grp.append(
      path('M140,312 L156,300 L170,380 L158,384 Z M260,312 L244,300 L230,380 L242,384 Z', { fill: rig.url('apron') }),
      path('M128,380 C170,370 230,370 272,380 L284,530 L116,530 Z', { fill: rig.url('apron'), stroke: '#101a2e', 'stroke-width': 1.5 }),
      path('M132,386 C170,377 230,377 268,386', { fill: 'none', stroke: '#e8e2d2', 'stroke-width': 1.4, 'stroke-dasharray': '5 4' }),
      path('M170,430 L230,430 L228,482 L172,482 Z', { fill: '#2b4370', stroke: '#e8e2d2', 'stroke-width': 1.4, 'stroke-dasharray': '4 3' }),
      s('text', { x: 200, y: 466, 'text-anchor': 'middle', 'font-family': "'MM Serif', serif", 'font-weight': 700, 'font-size': 30, fill: '#f2d68a' }),
      s('ellipse', { cx: 236, cy: 500, rx: 14, ry: 6, fill: '#c88a4a', opacity: 0.25 }),
    );
    grp.lastChild.previousSibling.textContent = '包';
    // belly shading
    grp.append(path('M110,470 C150,500 250,500 290,470', { fill: 'none', stroke: '#0a1224', 'stroke-width': 6, opacity: 0.25, filter: rig.url('blur4') }));
    return grp;
  },
  prop(rig, side) {
    if (side < 0) return null;
    // a bamboo steamer with a bun peeking out
    const grp = g({ class: 'steamer', transform: 'rotate(-90) translate(24,-34)' });
    grp.append(
      s('ellipse', { cx: 0, cy: 44, rx: 46, ry: 12, fill: '#8a6226' }),
      path('M-46,14 L-46,44 A46,12 0 0 0 46,44 L46,14 Z', { fill: rig.url('steam'), stroke: '#6a4a1a', 'stroke-width': 1.2 }),
      path('M-46,24 A46,12 0 0 0 46,24 M-46,34 A46,12 0 0 0 46,34', { fill: 'none', stroke: '#7a5a22', 'stroke-width': 1.2 }),
      s('ellipse', { cx: 0, cy: 14, rx: 46, ry: 12, fill: '#f3e2b8', stroke: '#7a5a22', 'stroke-width': 1.2 }),
      s('ellipse', { cx: -10, cy: 10, rx: 16, ry: 9, fill: '#fffaf0', stroke: '#e0d2b4' }),
      path('M-18,8 q8,-8 16,0', { fill: 'none', stroke: '#e0d2b4', 'stroke-width': 1.2 }),
      s('ellipse', { cx: 16, cy: 12, rx: 13, ry: 8, fill: '#fffaf0', stroke: '#e0d2b4' }),
      path('M-14,-6 q-6,-10 0,-20 q6,-10 0,-20 M6,-4 q-6,-10 0,-20 q6,-10 0,-18', { fill: 'none', stroke: '#fff', 'stroke-width': 3, opacity: 0.5, 'stroke-linecap': 'round', class: 'steam' }),
    );
    rig._steamer = grp;
    return grp;
  },
  updateProp(rig, side, p) {
    if (side < 0 || !rig._steamer) return;
    const show = p.hand === 'hold';
    if (rig._steamerShown !== show) { rig._steamer.style.opacity = show ? 1 : 0; rig._steamer.style.transition = 'opacity .25s'; rig._steamerShown = show; }
  },
};

// --- Madame Zhou ---------------------------------------------------------------------------

const zhou = {
  face: {
    skin: '#f4d0b6', w: 61, top: 96, chin: 266, jaw: 0.66, eyeY: 188, eyeDX: 27.5, eyeW: 16, eyeH: 8.2, eyeTilt: 4.2,
    iris: '#3a6a46', brow: '#1e1414', browT: 3.6, browY: 160, lashes: true, lashW: 3.8, eyeShadow: '#3e6b5a',
    lip: '#9e1028', lipstick: true, mouthW: 16.5, mouthY: 244, blush: '#e07a80', noseW: 7.5, noseY: 221, neckW: 24,
  },
  arm: { sleeve: '#141414', handFill: '#1a1a1a', handLine: '#000', upperFill: (rig) => rig.url('limb'), shoulderX: 104, w0: 36, w1: 32, w2: 28, upper: 100, fore: 90 },
  rest: { L: { u: 14, f: 128, h: -20, hand: 'hold' }, R: { u: 4, f: 80, h: 10, hand: 'open' } },
  defs(defs, rig) {
    defs.append(
      linear(rig.id('satin'), [[0, '#1f8a5a'], [0.4, '#0f6a42'], [0.7, '#2aa070'], [1, '#063c24']], 0, 0, 1, 1),
      linear(rig.id('bob'), [[0, '#2a2a3a'], [0.5, '#0e0e16'], [1, '#050508']], 0, 0, 0, 1),
      radial(rig.id('pearl'), [[0, '#ffffff'], [0.6, '#efe9e0'], [1, '#bdb2a8']], 0.35, 0.35, 0.65),
      radial(rig.id('fur'), [[0, '#ffffff'], [0.7, '#f1ede6'], [1, '#cfc7bc']], 0.5, 0.3, 0.7),
    );
  },
  hairBack(rig) {
    return g({}, [path('M132,140 C120,200 126,250 146,262 L254,262 C274,250 280,200 268,140 Z', { fill: rig.url('bob') })]);
  },
  hairFront(rig) {
    const grp = g({});
    // finger-wave bob with a deep side part
    grp.append(
      path('M170,92 C140,96 126,128 128,170 C128,206 132,236 144,262 C150,244 150,222 146,206 C142,180 150,150 166,132 C190,112 220,108 248,116 C262,122 270,140 272,170 C274,206 268,240 256,262 C270,246 278,214 276,170 C274,120 240,86 170,92 Z', { fill: rig.url('bob') }),
      // waves: S ridges with sheen
      // finger waves: soft satin highlights following the hairline
      ...[1, 2, 3].map((k) => path(`M${146 - k * 5},${214 + k * 4} C${142 - k * 5},${182} ${150 - k * 5},${150 - k * 6} ${166 - k * 3},${132 - k * 6} C${190},${112 - k * 6} ${220},${108 - k * 5} ${248 + k},${116 - k * 4}`,
        { fill: 'none', stroke: '#8a8ab8', 'stroke-width': 4 - k * 0.6, opacity: 0.32, filter: rig.url('blur2'), 'stroke-linecap': 'round' })),
      ...[1, 2].map((k) => path(`M${252 + k * 6},${122 + k * 2} C${262 + k * 4},${132} ${268 + k * 2},${150} ${270 + k},${176} C${272 + k},${206} ${266 + k},${232} ${258 + k},${252}`,
        { fill: 'none', stroke: '#8a8ab8', 'stroke-width': 3, opacity: 0.3, filter: rig.url('blur2'), 'stroke-linecap': 'round' })),
      path('M176,108 C200,100 236,104 254,118', { fill: 'none', stroke: '#8a8ab0', 'stroke-width': 3.5, opacity: 0.55, 'stroke-linecap': 'round' }),
      // jewelled clip with a feather
      path('M242,104 C260,70 290,56 304,40 C296,62 278,84 250,112 Z', { fill: '#f2efe8', stroke: '#bdb2a8', 'stroke-width': 1 }),
      strands((t) => `M${252 + t * 40},${100 - t * 50} l${8 - t * 4},${-6}`, 9, { stroke: '#d8d0c4', 'stroke-width': 1 }),
      s('circle', { cx: 246, cy: 112, r: 7, fill: '#1f9a62', stroke: '#d9b24a', 'stroke-width': 2 }),
      s('circle', { cx: 244, cy: 110, r: 2, fill: '#fff', opacity: 0.8 }),
    );
    return grp;
  },
  earring(rig, x, y) {
    return g({}, [s('circle', { cx: x, cy: y + 4, r: 5, fill: rig.url('pearl'), stroke: '#a89c90', 'stroke-width': 0.6 })]);
  },
  faceExtras(rig) {
    return g({}, [s('circle', { cx: 228, cy: 232, r: 1.8, fill: '#3a2018' })]);
  },
  torso(rig) {
    const grp = g({});
    const tp = torsoPath(100, 24, 300, 14);
    // bare shoulders and collarbones (skin), dress below
    grp.append(path(tp, { fill: rig.url('neck') }));
    grp.append(path('M150,330 C170,338 186,336 196,330 M250,330 C230,338 214,336 204,330', { fill: 'none', stroke: rig.skin.dark, 'stroke-width': 2, opacity: 0.6 }));
    const dress = 'M96,380 C120,372 160,378 184,396 C192,404 198,408 200,408 C202,408 208,404 216,396 C240,378 280,372 304,380 L320,530 L80,530 Z';
    grp.append(path(dress, { fill: rig.url('satin'), stroke: '#04281a', 'stroke-width': 1.5 }));
    const clip = clipTo(rig, 'dress', dress);
    grp.append(g({ 'clip-path': clip }, [
      path('M140,400 C150,450 140,490 150,530 M260,400 C250,450 262,490 252,530', { fill: 'none', stroke: '#8ef0c0', 'stroke-width': 6, opacity: 0.25, filter: rig.url('blur4') }),
      path('M200,410 L200,530', { stroke: '#04281a', 'stroke-width': 2, opacity: 0.4 }),
      // beaded neckline
      path('M96,382 C120,374 160,380 184,398 C192,405 198,409 200,409 C202,409 208,405 216,398 C240,380 280,374 304,382', { fill: 'none', stroke: '#e8d29a', 'stroke-width': 3, 'stroke-dasharray': '0.1 6', 'stroke-linecap': 'round' }),
    ]));
    // pearl necklace, two strands
    for (const [ry, n, r] of [[44, 22, 3.6], [76, 30, 4.2]]) {
      for (let i = 0; i <= n; i++) {
        const a = Math.PI * (0.08 + 0.84 * (i / n));
        grp.append(s('circle', { cx: f(200 - Math.cos(a) * (ry * 0.9 + 14)), cy: f(300 + Math.sin(a) * ry), r, fill: rig.url('pearl'), stroke: '#a89c90', 'stroke-width': 0.4 }));
      }
    }
    // fur stole draped over the arms
    const fur = (side) => {
      let d = `M${200 + side * 60},${330}`;
      const r = prng(side > 0 ? 3 : 5);
      for (let i = 0; i <= 10; i++) {
        const t = i / 10;
        const x = 200 + side * lerp(60, 128, t), y = lerp(330, 470, t * t) + (r() - 0.5) * 4;
        d += ` Q${f(x + side * (6 + r() * 6))},${f(y - 6)} ${f(x + side * (r() * 4))},${f(y + 4)}`;
      }
      d += ` L${200 + side * 70},${500} C${200 + side * 70},${430} ${200 + side * 40},${370} ${200 + side * 60},330 Z`;
      return path(d, { fill: rig.url('fur'), stroke: '#c8c0b4', 'stroke-width': 1 });
    };
    grp.append(fur(-1), fur(1));
    return grp;
  },
  prop(rig, side) {
    if (side > 0) return null;
    // long cigarette holder, unlit
    return g({ transform: 'rotate(160) translate(0,-30)' }, [
      path('M0,0 L0,120', { stroke: '#0a0a0a', 'stroke-width': 4.5, 'stroke-linecap': 'round' }),
      path('M0,0 L0,120', { stroke: '#555', 'stroke-width': 1, transform: 'translate(-1,0)' }),
      s('rect', { x: -3.5, y: 40, width: 7, height: 6, fill: '#d9b24a' }),
      s('rect', { x: -3.5, y: 112, width: 7, height: 10, rx: 2, fill: '#d9b24a' }),
      s('rect', { x: -2.6, y: 122, width: 5.2, height: 18, rx: 1, fill: '#f6f2ea', stroke: '#ccc', 'stroke-width': 0.5 }),
    ]);
  },
};

// --- Kenta ------------------------------------------------------------------------------------

const kenta = {
  face: {
    skin: '#eec4a0', w: 62, top: 96, chin: 270, jaw: 0.6, eyeY: 188, eyeDX: 28, eyeW: 15, eyeH: 7.8, eyeTilt: 2.2,
    iris: '#2a1c14', brow: '#2a1a1a', browT: 5.8, browY: 163, mouthY: 246, mouthW: 18, blush: '#ea8f80', blushAmt: 0.6,
    noseW: 9, noseY: 222, neckW: 28, lashW: 2.8,
  },
  arm: { sleeve: '#1c1c22', cuff: '#2a2a32', shoulderX: 114, w0: 52, w1: 44, w2: 38 },
  rest: { L: { u: 2, f: 6, hand: 'open' }, R: { u: -12, f: 98, h: -18, hand: 'hold' } },
  defs(defs, rig) {
    defs.append(
      linear(rig.id('spike'), [[0, '#46e6ff'], [0.45, '#1e7fd0'], [1, '#14121e']], 0, 0, 0, 1),
      linear(rig.id('leather'), [[0, '#3a3a46'], [0.4, '#16161c'], [0.7, '#2a2a34'], [1, '#0a0a0e']], 0, 0, 1, 1),
      linear(rig.id('hood'), [[0, '#7a3fc4'], [1, '#3e1a72']], 0, 0, 0, 1),
      radial(rig.id('screen'), [[0, '#bff6ff'], [1, '#2ad1ff']], 0.5, 0.4, 0.7),
    );
  },
  hairBack(rig) {
    return g({}, [path('M136,150 C130,190 134,222 146,236 L254,236 C266,222 270,190 264,150 Z', { fill: '#16141e' })]);
  },
  hairFront(rig) {
    const grp = g({});
    // spiky dyed hair: many pointed locks
    const spikes = [
      [132, 170, 112, 122, 152], [142, 140, 120, 80, 168], [160, 118, 146, 52, 186], [182, 108, 182, 34, 206], [204, 104, 222, 30, 226],
      [226, 108, 262, 46, 244], [244, 120, 290, 80, 260], [258, 140, 298, 120, 268], [266, 168, 292, 170, 270],
    ];
    const base = path('M134,176 C130,120 166,96 202,96 C240,96 272,120 266,176 C254,150 230,136 200,136 C172,136 148,150 134,176 Z', { fill: '#16141e' });
    grp.appendChild(base);
    for (const [x1, y1, tx, ty, x2] of spikes) {
      grp.append(path(`M${x1},${y1} Q${f((x1 + tx) / 2 - 6)},${f((y1 + ty) / 2)} ${tx},${ty} Q${f((x2 + tx) / 2 + 4)},${f((y1 + ty) / 2 + 10)} ${x2},${y1 + 8} Z`, { fill: rig.url('spike'), stroke: '#0e2a4a', 'stroke-width': 1 }));
      grp.append(path(`M${f(lerp(x1, tx, 0.3) + 4)},${f(lerp(y1, ty, 0.3))} L${f(lerp(x1, tx, 0.85) + 2)},${f(lerp(y1, ty, 0.85))}`, { stroke: '#b8f6ff', 'stroke-width': 1.6, opacity: 0.7, 'stroke-linecap': 'round' }));
    }
    // fringe falling over the forehead
    grp.append(
      path('M150,132 C166,150 172,168 168,184 C182,160 186,146 196,136 C200,156 206,166 212,174 C214,154 222,142 236,136 C240,150 246,160 256,166 C256,146 250,132 236,124 C210,112 172,116 150,132 Z', { fill: rig.url('spike'), stroke: '#0e2a4a', 'stroke-width': 1 }),
      path('M170,132 L176,168 M206,134 L210,164 M232,134 L246,156', { stroke: '#9ef0ff', 'stroke-width': 1.4, opacity: 0.7, 'stroke-linecap': 'round' }),
    );
    return grp;
  },
  earring(rig, x, y, side) {
    if (side < 0) return null;
    return g({}, [s('circle', { cx: x - 2, cy: y - 2, r: 5, fill: 'none', stroke: '#d8dde6', 'stroke-width': 1.8 }), s('circle', { cx: x - 4, cy: y - 12, r: 1.8, fill: '#d8dde6' })]);
  },
  torso(rig) {
    const grp = g({});
    const tp = torsoPath(110, 30, 298, 22);
    grp.append(path(tp, { fill: rig.url('leather'), stroke: '#000', 'stroke-width': 2 }));
    // hoodie front panel and bunched hood behind the neck
    grp.append(
      path('M150,300 C140,282 160,270 200,272 C240,270 260,282 250,300 C240,312 160,312 150,300 Z', { fill: rig.url('hood'), stroke: '#2a0e52', 'stroke-width': 1.5 }),
      path('M156,304 L200,312 L244,304 L232,530 L168,530 Z', { fill: rig.url('hood'), stroke: '#2a0e52', 'stroke-width': 1.2 }),
      path('M188,312 L186,370 M212,312 L214,370', { stroke: '#eae6f2', 'stroke-width': 2.2, 'stroke-linecap': 'round' }),
      s('circle', { cx: 186, cy: 372, r: 2.6, fill: '#c0c0c8' }), s('circle', { cx: 214, cy: 372, r: 2.6, fill: '#c0c0c8' }),
      path('M176,440 L224,440 L230,480 L170,480 Z', { fill: 'none', stroke: '#2a0e52', 'stroke-width': 1.5 }),
    );
    // jacket lapels with neon piping and a zip
    grp.append(
      path('M150,304 C152,360 160,420 168,530 L120,530 C108,440 110,360 120,320 Z', { fill: rig.url('leather') }),
      path('M250,304 C248,360 240,420 232,530 L280,530 C292,440 290,360 280,320 Z', { fill: rig.url('leather') }),
      path('M150,304 C152,360 160,420 168,530 M250,304 C248,360 240,420 232,530', { fill: 'none', stroke: '#ff2e88', 'stroke-width': 2, opacity: 0.9 }),
      path('M150,304 C152,360 160,420 168,530 M250,304 C248,360 240,420 232,530', { fill: 'none', stroke: '#ff2e88', 'stroke-width': 7, opacity: 0.25, filter: rig.url('blur2') }),
      path('M164,452 L164,530', { stroke: '#9a9aa8', 'stroke-width': 2.5, 'stroke-dasharray': '2 2' }),
      path('M110,380 C130,370 140,372 150,380 M290,380 C270,370 260,372 250,380', { fill: 'none', stroke: '#55556a', 'stroke-width': 2 }),
      path('M120,330 C130,400 128,450 136,520', { fill: 'none', stroke: '#6a6a80', 'stroke-width': 3, opacity: 0.4 }),
    );
    // headphones around the neck
    grp.append(
      path('M152,292 C160,330 240,330 248,292', { fill: 'none', stroke: '#22222c', 'stroke-width': 8, 'stroke-linecap': 'round' }),
      path('M152,292 C160,330 240,330 248,292', { fill: 'none', stroke: '#2ad1ff', 'stroke-width': 2, opacity: 0.8 }),
    );
    for (const side of [-1, 1]) {
      const x = 200 + side * 52;
      grp.append(
        s('ellipse', { cx: x, cy: 288, rx: 17, ry: 22, fill: '#1a1a22', stroke: '#000', 'stroke-width': 1.5, transform: `rotate(${side * -20},${x},288)` }),
        s('ellipse', { cx: x, cy: 288, rx: 11, ry: 15, fill: '#2a2a36', transform: `rotate(${side * -20},${x},288)` }),
        s('ellipse', { cx: x, cy: 288, rx: 17, ry: 22, fill: 'none', stroke: '#2ad1ff', 'stroke-width': 2, transform: `rotate(${side * -20},${x},288)`, class: 'neon' }),
      );
    }
    return grp;
  },
  prop(rig, side) {
    if (side < 0) return null;
    // smartphone with a glowing screen
    return g({ transform: 'rotate(-80) translate(8,-6)' }, [
      s('rect', { x: -15, y: 4, width: 30, height: 56, rx: 5, fill: '#0e0e14', stroke: '#3a3a46', 'stroke-width': 1.5 }),
      s('rect', { x: -12, y: 8, width: 24, height: 46, rx: 2, fill: rig.url('screen') }),
      path('M-8,20 L8,20 M-8,28 L4,28 M-8,36 L6,36', { stroke: '#0e3a5a', 'stroke-width': 2, opacity: 0.6 }),
    ]);
  },
  animate(rig, t) {
    const n = rig.svg.querySelectorAll('.neon');
    const v = 0.6 + Math.sin(t * 3) * 0.3 + (Math.sin(t * 17) > 0.97 ? -0.4 : 0);
    for (const e of n) e.setAttribute('opacity', v.toFixed(2));
  },
};

// --- Auntie Fong --------------------------------------------------------------------------

const fong = {
  face: {
    skin: '#e8b895', w: 66, top: 98, chin: 268, jaw: 0.34, eyeY: 190, eyeDX: 28, eyeW: 13.5, eyeH: 7.4, eyeTilt: 0,
    iris: '#3a2618', brow: '#8c8a86', browT: 4.6, browY: 166, age: 0.85, mouthY: 246, mouthW: 19, lip: '#c86874', lipstick: true,
    blush: '#ff8a7a', blushAmt: 1.25, noseW: 10, noseY: 224, neckW: 28, lashW: 2.6,
  },
  arm: { sleeve: '#9c4f7a', cuff: '#7d3a60', shoulderX: 112, w0: 52, w1: 46, w2: 40 },
  rest: { L: { u: 4, f: 88, h: -8, hand: 'open' }, R: { u: 4, f: 82, h: 4, hand: 'hold' } },
  defs(defs, rig) {
    defs.append(
      linear(rig.id('knit'), [[0, '#b8659a'], [1, '#7a3a62']], 0, 0, 0, 1),
      radial(rig.id('curl'), [[0, '#f4f4f2'], [0.6, '#c4c2be'], [1, '#8a8884']], 0.35, 0.3, 0.7),
      linear(rig.id('jade2'), [[0, '#a8f0c8'], [0.5, '#3eb07c'], [1, '#126040']], 0, 0, 1, 1),
      s('pattern', { id: rig.id('knitp'), width: 10, height: 10, patternUnits: 'userSpaceOnUse' }, [
        path('M0,2 L5,8 L10,2', { fill: 'none', stroke: '#5a2848', 'stroke-width': 1.2, opacity: 0.45 }),
      ]),
      s('pattern', { id: rig.id('blouse'), width: 18, height: 18, patternUnits: 'userSpaceOnUse' }, [
        s('rect', { width: 18, height: 18, fill: '#fbf6ee' }),
        path(blossomPath(6, 6, 2.6, 5, 0), { fill: '#e07a9a' }),
        path(blossomPath(14, 14, 2, 5, 1), { fill: '#7ab0e0' }),
      ]),
    );
  },
  hairBack(rig) {
    const grp = g({});
    const r = prng(11);
    for (let i = 0; i < 26; i++) {
      const a = Math.PI * (0.95 + r() * 1.1), d = 70 + r() * 10;
      grp.append(s('circle', { cx: f(200 + Math.cos(a) * d), cy: f(170 + Math.sin(a) * d * 0.95), r: f(15 + r() * 6), fill: rig.url('curl'), stroke: '#8a8884', 'stroke-width': 0.8 }));
    }
    grp.append(path('M136,170 C130,210 138,236 150,246 L250,246 C262,236 270,210 264,170 Z', { fill: '#a8a6a2' }));
    return grp;
  },
  hairFront(rig) {
    // a puffy perm of tight curls
    const grp = g({});
    const r = prng(23);
    const curls = [];
    for (let i = 0; i < 46; i++) {
      const a = Math.PI * (1.02 + (i / 46) * 0.96) + (r() - 0.5) * 0.1;
      const ring = i % 2 ? 66 : 54;
      curls.push([200 + Math.cos(a) * ring * 1.1, 172 + Math.sin(a) * ring * 1.05, 11 + r() * 5]);
    }
    for (let i = 0; i < 12; i++) curls.push([150 + r() * 100, 104 + r() * 24, 12 + r() * 4]);
    curls.sort((a, b) => a[1] - b[1]);
    for (const [x, y, rr] of curls) {
      if (y > 176 && Math.abs(x - 200) < 56) continue; // keep the face clear
      grp.append(
        s('circle', { cx: f(x), cy: f(y), r: f(rr), fill: rig.url('curl'), stroke: '#8a8884', 'stroke-width': 0.8 }),
        path(`M${f(x - rr * 0.5)},${f(y)} a${f(rr * 0.5)},${f(rr * 0.5)} 0 1 1 ${f(rr * 0.5)},${f(rr * 0.5)}`, { fill: 'none', stroke: '#8f8d89', 'stroke-width': 1.1, opacity: 0.8 }),
      );
    }
    return grp;
  },
  faceExtras(rig) {
    const grp = glassesRound(rig, { r: 15, color: '#b8323a', low: 6, half: true });
    // chain from the glasses down around the neck
    const chain = g({});
    for (const side of [-1, 1]) {
      let d = `M${200 + side * 64},${190}`;
      d += ` C${200 + side * 72},${240} ${200 + side * 60},${300} ${200 + side * 30},${330}`;
      chain.append(path(d, { fill: 'none', stroke: '#d9b24a', 'stroke-width': 2, 'stroke-dasharray': '1 4', 'stroke-linecap': 'round' }));
    }
    grp.append(chain);
    return grp;
  },
  earring(rig, x, y) { return g({}, [s('circle', { cx: x, cy: y + 2, r: 4, fill: rig.url('jade2'), stroke: '#0d4a2e', 'stroke-width': 0.6 })]); },
  torso(rig) {
    const grp = g({});
    const tp = torsoPath(108, 28, 300, 22);
    grp.append(path(tp, { fill: rig.url('knit'), stroke: '#4a1e3a', 'stroke-width': 2 }));
    grp.append(g({ 'clip-path': clipTo(rig, 'knitclip', tp) }, [s('rect', { x: 70, y: 290, width: 260, height: 240, fill: rig.url('knitp') })]));
    // blouse with a round collar
    grp.append(
      path('M168,300 L232,300 L222,530 L178,530 Z', { fill: rig.url('blouse') }),
      path('M164,298 C170,322 190,326 200,316 C210,326 230,322 236,298 C224,304 176,304 164,298 Z', { fill: '#fbf6ee', stroke: '#c9bfae', 'stroke-width': 1.2 }),
      // cardigan edges with buttons
      path('M168,304 C176,380 178,450 180,530 M232,304 C224,380 222,450 220,530', { fill: 'none', stroke: '#5a2848', 'stroke-width': 3 }),
    );
    for (const y of [380, 430, 480]) grp.append(s('circle', { cx: 184, cy: y, r: 4.5, fill: '#f0e2c8', stroke: '#8a6a40', 'stroke-width': 1 }));
    return grp;
  },
  prop(rig, side) {
    if (side < 0) {
      // jade bracelet at the wrist
      return g({}, [s('ellipse', { cx: 0, cy: 2, rx: 17, ry: 6, fill: 'none', stroke: rig.url('jade2'), 'stroke-width': 5 })]);
    }
    // a little tea cup
    return g({ transform: 'rotate(-90) translate(20,-28)' }, [
      path('M-18,0 L18,0 C18,18 10,26 0,26 C-10,26 -18,18 -18,0 Z', { fill: '#fbfbf8', stroke: '#9aa8c0', 'stroke-width': 1.2 }),
      path('M-14,8 C-6,14 6,14 14,8', { fill: 'none', stroke: '#2a5ab8', 'stroke-width': 1.6 }),
      s('ellipse', { cx: 0, cy: 0, rx: 18, ry: 4, fill: '#b9894a', stroke: '#9aa8c0', 'stroke-width': 1 }),
      path('M-6,-6 q-4,-8 0,-14 M4,-6 q-4,-8 0,-14', { fill: 'none', stroke: '#fff', 'stroke-width': 2, opacity: 0.5 }),
    ]);
  },
};

export const DESIGNS = { master, mei, bao, zhou, kenta, fong };
