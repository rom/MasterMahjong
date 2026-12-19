// The character rig: a layered SVG puppet with a face that can show
// expressions, blink, look around and talk, and two arms with hands for
// gestures. Every character (cast.js) is a design plugged into this rig:
// palette, face proportions, hair, clothes, accessories and a rest pose.
//
// Coordinate space: viewBox 0 0 400 500, head centred at x = 200, the neck
// pivot at (200, 262), shoulders around y = 330.

import { s, g, path, linear, radial, shade, lerp, clamp, ease, f } from './svg.js';

let uidCounter = 0;

// --- expressions ----------------------------------------------------------------

// brL/brR: brow raise (-1..1), brA: brow angle (+ = inner up/worried, - = angry)
// eL/eR: eye openness, qL/qR: lower lid raise (smile squint), sm: smile
// (-1..1), op: mouth open, mx: mouth offset, bl: blush, pu: pupil size
export const EXPRESSIONS = {
  neutral: { brL: 0, brR: 0, brA: 0, eL: 1, eR: 1, qL: 0.08, qR: 0.08, sm: 0.18, op: 0, mx: 0, bl: 0.3, pu: 1 },
  happy: { brL: 0.35, brR: 0.35, brA: 0.15, eL: 0.88, eR: 0.88, qL: 0.38, qR: 0.38, sm: 0.85, op: 0.28, mx: 0, bl: 0.7, pu: 1.05 },
  laugh: { brL: 0.6, brR: 0.6, brA: 0.3, eL: 0.25, eR: 0.25, qL: 0.78, qR: 0.78, sm: 1, op: 0.85, mx: 0, bl: 0.95, pu: 1 },
  surprised: { brL: 1, brR: 1, brA: 0.2, eL: 1.18, eR: 1.18, qL: 0, qR: 0, sm: -0.05, op: 0.7, mx: 0, bl: 0.35, pu: 0.8 },
  thinking: { brL: 0.65, brR: -0.25, brA: -0.1, eL: 0.85, eR: 0.75, qL: 0.15, qR: 0.25, sm: -0.12, op: 0, mx: 5, bl: 0.25, pu: 1 },
  sad: { brL: 0.25, brR: 0.25, brA: 1, eL: 0.72, eR: 0.72, qL: 0.1, qR: 0.1, sm: -0.75, op: 0.05, mx: 0, bl: 0.2, pu: 1.1 },
  angry: { brL: -0.4, brR: -0.4, brA: -1, eL: 0.85, eR: 0.85, qL: 0.3, qR: 0.3, sm: -0.6, op: 0.18, mx: 0, bl: 0.55, pu: 0.85 },
  smug: { brL: -0.15, brR: 0.55, brA: -0.15, eL: 0.66, eR: 0.74, qL: 0.3, qR: 0.25, sm: 0.55, op: 0, mx: 4, bl: 0.4, pu: 1 },
  wink: { brL: 0.3, brR: -0.1, brA: 0.1, eL: 0.95, eR: 0.08, qL: 0.3, qR: 0.75, sm: 0.8, op: 0.15, mx: 2, bl: 0.65, pu: 1 },
  sleepy: { brL: -0.2, brR: -0.2, brA: 0.3, eL: 0.32, eR: 0.36, qL: 0.1, qR: 0.1, sm: 0.02, op: 0.04, mx: 0, bl: 0.3, pu: 1 },
};
const EXPR_KEYS = Object.keys(EXPRESSIONS.neutral);

// --- gestures ------------------------------------------------------------------------
// Each returns pose overrides for a time t in [0,1]. Arm angles in degrees:
// u = upper arm outward from hanging, f = forearm rotation relative to the
// upper arm (positive = inwards, across the body; negative = outwards and
// up), h = hand tilt. hand = hand shape.
// L is the character's right arm (viewer's left), R the other.
const osc = (t, n) => Math.sin(t * Math.PI * n);
export const GESTURES = {
  wave: { ms: 1900, pose: (t) => ({ L: { u: 34, f: -138 + osc(t, 6) * 16, h: osc(t, 6) * 14, hand: 'open' }, head: { rot: -3 } }) },
  point: { ms: 1600, pose: () => ({ L: { u: 72, f: -16, h: -4, hand: 'point' }, head: { rot: -3 }, look: { x: -0.7, y: 0 } }) },
  bow: { ms: 1800, pose: (t) => { const k = Math.sin(t * Math.PI); return { body: { y: k * 26, s: -k * 0.03 }, head: { rot: 0, y: k * 22, sy: -k * 0.06 }, L: { u: 2, f: 88, hand: 'hold' }, R: { u: 2, f: 84, hand: 'hold' } }; } },
  clap: { ms: 1600, pose: (t) => { const c = Math.abs(osc(t, 5)); return { L: { u: -14, f: 104 - c * 16, h: -24, hand: 'open' }, R: { u: -14, f: 104 - c * 16, h: -24, hand: 'open' } }; } },
  fan: { ms: 2200, pose: (t) => ({ L: { u: 18, f: 136 + osc(t, 4) * 10, h: -10 + osc(t, 4) * 22, hand: 'hold', fanOpen: 1 }, head: { rot: 2 } }) },
  nod: { ms: 1100, pose: (t) => ({ head: { y: osc(t, 3) * 6, rot: 0 } }) },
  shake: { ms: 1200, pose: (t) => ({ head: { rot: osc(t, 4) * 6, x: osc(t, 4) * 4 } }) },
  shrug: { ms: 1500, pose: (t) => { const k = Math.sin(t * Math.PI); return { body: { y: -k * 8 }, head: { rot: k * 5 }, L: { u: 22 * k + 4, f: -64 * k + 4, h: -30 * k, hand: 'open' }, R: { u: 22 * k + 4, f: -64 * k + 4, h: -30 * k, hand: 'open' } }; } },
  cheer: { ms: 1800, pose: (t) => { const b = osc(t, 4) * 8; return { body: { y: -Math.abs(b) }, L: { u: 150 + b, f: 15, hand: 'fist' }, R: { u: 150 - b, f: 15, hand: 'fist' }, head: { y: -4 } }; } },
  think: { ms: 2200, pose: () => ({ L: { u: -72, f: 104, h: 24, hand: 'point' }, head: { rot: -4 }, look: { x: 0.5, y: -0.6 } }) },
};

function envelope(t, inT = 0.18, outT = 0.2) {
  if (t < inT) return ease(t / inT);
  if (t > 1 - outT) return ease((1 - t) / outT);
  return 1;
}

// --- geometry helpers -------------------------------------------------------------

function pt(x, y) { return { x, y }; }
const P = (p) => `${f(p.x)},${f(p.y)}`;
const lp = (a, b, t) => pt(lerp(a.x, b.x, t), lerp(a.y, b.y, t));

/** Almond eye: corners L/R, upper controls u1/u2, lower l1/l2. */
function eyeGeom(cx, cy, w, h, tilt, side) {
  // side -1 = viewer's left eye (its outer corner is on the left)
  const outer = pt(cx + side * w, cy - tilt);
  const inner = pt(cx - side * w, cy + 1.5);
  const L = side < 0 ? outer : inner, R = side < 0 ? inner : outer;
  const peakShift = side * w * 0.12; // the highest point sits towards the outer corner? no: towards the inner third
  const u1 = pt(L.x + w * 0.42 + peakShift, cy - h * 1.42 - (side < 0 ? tilt * 0.4 : 0));
  const u2 = pt(R.x - w * 0.42 + peakShift, cy - h * 1.42 - (side > 0 ? tilt * 0.4 : 0));
  const l1 = pt(L.x + w * 0.45, cy + h * 1.08);
  const l2 = pt(R.x - w * 0.45, cy + h * 1.08);
  return { L, R, u1, u2, l1, l2 };
}

// --- the rig --------------------------------------------------------------------------

export class Rig {
  constructor(design, opts = {}) {
    this.d = design;
    this.uid = 'mc' + (++uidCounter);
    this.opts = opts;
    this.expr = { ...EXPRESSIONS[opts.mood] || EXPRESSIONS.neutral };
    this.target = { ...this.expr };
    this.look = pt(0, 0); this.lookTarget = pt(0, 0); this.lookHold = 0;
    this.blink = 0; this.blinkT = 1 + Math.random() * 3; this.blinkPhase = -1;
    this.talk = 0; this.talkUntil = 0; this.talkSeed = 0;
    this.time = Math.random() * 10;
    this.gest = null;
    this.pose = this.restPose();
    this.build();
    this.update(0);
  }

  id(name) { return `${this.uid}-${name}`; }
  url(name) { return `url(#${this.id(name)})`; }

  restPose() {
    const r = this.d.rest || {};
    const arm = (a) => ({ u: 6, f: 4, h: 0, hand: 'open', fanOpen: 0, ...(a || {}) });
    return { L: arm(r.L), R: arm(r.R), head: { rot: 0, x: 0, y: 0, sy: 0 }, body: { y: 0, s: 0 }, look: null };
  }

  // ---- construction --------------------------------------------------------------
  build() {
    const d = this.d, F = d.face;
    const svg = s('svg', { viewBox: this.opts.portrait ? '86 64 228 232' : '0 0 400 500', class: 'mm-char-svg', 'aria-hidden': 'true' });
    this.svg = svg;
    const defs = s('defs');
    svg.appendChild(defs);
    const skin = F.skin, skD = shade(skin, -0.22), skL = shade(skin, 0.25);
    this.skin = { base: skin, dark: skD, light: skL, line: shade(skin, -0.45) };
    defs.append(
      radial(this.id('skin'), [[0, skL], [0.55, skin], [1, shade(skin, -0.14)]], 0.42, 0.36, 0.72),
      linear(this.id('neck'), [[0, shade(skin, -0.3)], [0.45, shade(skin, -0.12)], [1, skin]], 0, 0, 0, 1),
      linear(this.id('limb'), [[0, shade(skin, -0.2)], [0.4, skL], [1, shade(skin, -0.18)]], 0, 0, 1, 0),
      radial(this.id('iris'), [[0, shade(F.iris, -0.6)], [0.35, shade(F.iris, -0.15)], [0.75, F.iris], [0.92, shade(F.iris, 0.15)], [1, shade(F.iris, -0.65)]], 0.5, 0.45, 0.5),
      linear(this.id('sclera'), [[0, '#d8d2cc'], [0.35, '#f7f4f0'], [1, '#ffffff']], 0, 0, 0, 1),
      linear(this.id('lid'), [[0, F.shadowLid || shade(skin, -0.12)], [1, shade(skin, -0.05)]], 0, 0, 0, 1),
      s('filter', { id: this.id('blur4'), x: '-50%', y: '-50%', width: '200%', height: '200%' }, [s('feGaussianBlur', { stdDeviation: 4 })]),
      s('filter', { id: this.id('blur2'), x: '-50%', y: '-50%', width: '200%', height: '200%' }, [s('feGaussianBlur', { stdDeviation: 2 })]),
      s('filter', { id: this.id('blur8'), x: '-50%', y: '-50%', width: '200%', height: '200%' }, [s('feGaussianBlur', { stdDeviation: 8 })]),
    );
    if (d.defs) d.defs(defs, this);

    defs.appendChild(s('linearGradient', { id: this.id('fadeg'), x1: 0, x2: 0, gradientUnits: 'userSpaceOnUse', y1: 430, y2: 500 }, [
      s('stop', { offset: 0, 'stop-color': '#fff' }), s('stop', { offset: 1, 'stop-color': '#000' })]));
    defs.appendChild(s('mask', { id: this.id('fade'), maskUnits: 'userSpaceOnUse', x: -200, y: -200, width: 800, height: 700 }, [
      s('rect', { x: -200, y: -200, width: 800, height: 700, fill: this.url('fadeg') })]));
    const root = g({ class: 'root', mask: this.opts.noFade ? undefined : this.url('fade') });
    svg.appendChild(root);
    this.root = root;
    // ground shadow / aura behind the figure
    root.appendChild(s('ellipse', { cx: 200, cy: 512, rx: 170, ry: 40, fill: '#000', opacity: 0.25, filter: this.url('blur8') }));

    this.body = g({ class: 'body' });
    root.appendChild(this.body);
    if (d.behind) this.body.appendChild(d.behind(this));

    // torso
    this.torso = g({ class: 'torso' });
    this.body.appendChild(this.torso);
    // neck
    const nw = F.neckW || 30;
    const neck = g({}, [
      path(`M${200 - nw},228 C${200 - nw},262 ${200 - nw - 4},292 ${200 - nw - 10},318 L${200 + nw + 10},318 C${200 + nw + 4},292 ${200 + nw},262 ${200 + nw},228 Z`, { fill: this.url('neck') }),
      path(`M${200 - nw + 6},300 Q200,${318} ${200 + nw - 6},300`, { fill: 'none', stroke: skD, 'stroke-width': 2, opacity: 0.5 }),
    ]);
    this.torso.appendChild(neck);
    this.torso.appendChild(d.torso(this));

    // head
    this.head = g({ class: 'head' });
    this.body.appendChild(this.head);
    this.buildHead();

    // arms (in front)
    this.arms = {};
    for (const side of [-1, 1]) this.arms[side] = this.buildArm(side);
    if (d.front) this.body.appendChild(d.front(this));
  }

  facePath() {
    const F = this.d.face;
    const W = F.w || 66, top = F.top || 92, chin = F.chin || 268, jaw = F.jaw ?? 0.5;
    const cy = F.cheekY || 176;
    const jx = W * lerp(0.92, 0.7, jaw), jy = lerp(238, 248, jaw);
    const cw = W * lerp(0.48, 0.26, jaw);
    return `M200,${top} C${200 + W * 0.6},${top} ${200 + W},${top + 28} ${200 + W},${cy}`
      + ` C${200 + W},${cy + 30} ${200 + W * 0.98},${jy - 18} ${200 + jx},${jy}`
      + ` C${200 + cw + 10},${chin - 6} ${200 + cw * 0.55},${chin} 200,${chin}`
      + ` C${200 - cw * 0.55},${chin} ${200 - cw - 10},${chin - 6} ${200 - jx},${jy}`
      + ` C${200 - W * 0.98},${jy - 18} ${200 - W},${cy + 30} ${200 - W},${cy}`
      + ` C${200 - W},${top + 28} ${200 - W * 0.6},${top} 200,${top} Z`;
  }

  buildHead() {
    const d = this.d, F = d.face, sk = this.skin;
    const W = F.w || 66;
    const h = this.head;
    this.hairBack = g({ class: 'hair-back' });
    if (d.hairBack) this.hairBack.appendChild(d.hairBack(this));
    h.appendChild(this.hairBack);

    // ears
    this.ears = g({ class: 'ears' });
    const ey = F.earY || 196;
    for (const side of [-1, 1]) {
      const x = 200 + side * (W - 3);
      const o = side;
      this.ears.appendChild(g({}, [
        path(`M${x},${ey - 24} C${x + o * 20},${ey - 30} ${x + o * 24},${ey - 4} ${x + o * 16},${ey + 14} C${x + o * 12},${ey + 24} ${x + o * 4},${ey + 26} ${x},${ey + 18} Z`,
          { fill: this.url('skin'), stroke: sk.line, 'stroke-width': 1.4, 'stroke-opacity': 0.5 }),
        path(`M${x + o * 4},${ey - 16} C${x + o * 15},${ey - 18} ${x + o * 16},${ey - 2} ${x + o * 10},${ey + 8} C${x + o * 7},${ey + 12} ${x + o * 9},${ey + 16} ${x + o * 5},${ey + 18}`,
          { fill: 'none', stroke: sk.dark, 'stroke-width': 2.2, 'stroke-linecap': 'round', opacity: 0.7 }),
      ]));
      if (d.earring) { const er = d.earring(this, x + o * 8, ey + 24, side); if (er) this.ears.appendChild(er); }
    }
    h.appendChild(this.ears);

    // face
    const fp = this.facePath();
    h.appendChild(path(fp, { fill: this.url('skin'), stroke: sk.line, 'stroke-width': 1.6, 'stroke-opacity': 0.55 }));
    // jaw and temple shading
    const shadeG = g({ opacity: 0.55, 'clip-path': this.url('faceclip') });
    const defs = this.svg.querySelector('defs');
    defs.appendChild(s('clipPath', { id: this.id('faceclip') }, [path(fp)]));
    shadeG.append(
      s('ellipse', { cx: 200 - W, cy: 190, rx: 16, ry: 70, fill: sk.dark, filter: this.url('blur8') }),
      s('ellipse', { cx: 200 + W, cy: 190, rx: 16, ry: 70, fill: sk.dark, filter: this.url('blur8') }),
      s('ellipse', { cx: 200, cy: (F.top || 92) + 4, rx: W, ry: 18, fill: sk.dark, opacity: 0.6, filter: this.url('blur8') }),
    );
    h.appendChild(shadeG);

    h.appendChild(g({ 'clip-path': this.url('faceclip'), opacity: 0.5 }, [
      s('ellipse', { cx: 200, cy: (F.top || 92) + 40, rx: W * 0.45, ry: 16, fill: '#fff', opacity: 0.35, filter: this.url('blur8') }),
      s('ellipse', { cx: 200 - W * 0.55, cy: (F.eyeY || 186) + 20, rx: 14, ry: 8, fill: '#fff', opacity: 0.35, filter: this.url('blur4') }),
      s('ellipse', { cx: 200 + W * 0.55, cy: (F.eyeY || 186) + 20, rx: 14, ry: 8, fill: '#fff', opacity: 0.3, filter: this.url('blur4') }),
      s('ellipse', { cx: 200, cy: (F.chin || 268) - 8, rx: W * 0.3, ry: 8, fill: '#fff', opacity: 0.25, filter: this.url('blur4') }),
    ]));
    // features move with the gaze (fake 3D turn)
    this.features = g({ class: 'features' });
    h.appendChild(this.features);
    const fe = this.features;

    // cheeks / blush
    this.blush = g({ opacity: 0.4 });
    for (const side of [-1, 1]) this.blush.appendChild(s('ellipse', { cx: 200 + side * W * 0.58, cy: F.blushY || 222, rx: 17, ry: 10, fill: F.blush || '#f08a8a', filter: this.url('blur4') }));
    fe.appendChild(this.blush);

    // age lines
    if (F.age) {
      const a = F.age;
      const L = g({ fill: 'none', stroke: sk.line, 'stroke-linecap': 'round', opacity: 0.35 * a, 'stroke-width': 1.6 });
      L.append(
        path(`M${178},${(F.top || 92) + 42} Q200,${(F.top || 92) + 37} 222,${(F.top || 92) + 42}`),
        path(`M${172},${(F.top || 92) + 52} Q200,${(F.top || 92) + 47} 228,${(F.top || 92) + 52}`),
        path(`M${176},230 Q170,244 176,256`), path(`M${224},230 Q230,244 224,256`),
      );
      for (const side of [-1, 1]) {
        const x = 200 + side * ((F.eyeDX || 28) + (F.eyeW || 15) + 5);
        L.append(path(`M${x},${(F.eyeY || 186) - 4} l${side * 8},-3 M${x},${(F.eyeY || 186) + 1} l${side * 9},1 M${x},${(F.eyeY || 186) + 5} l${side * 8},5`));
      }
      fe.appendChild(L);
    }

    // nose
    const ny = F.noseY || 220, nw = F.noseW || 9;
    fe.appendChild(g({}, [
      s('ellipse', { cx: 200, cy: ny - 4, rx: nw * 0.9, ry: 7, fill: sk.light, opacity: 0.55, filter: this.url('blur2') }),
      path(`M${194},${(F.eyeY || 186) + 4} C${193},${ny - 22} ${190},${ny - 10} ${200 - nw},${ny - 2}`, { fill: 'none', stroke: sk.dark, 'stroke-width': 2, opacity: 0.4, 'stroke-linecap': 'round', filter: this.url('blur2') }),
      path(`M${200 - nw - 2},${ny - 1} C${200 - nw - 5},${ny + 6} ${200 - 5},${ny + 8} ${200 - 3},${ny + 4} M${200 + nw + 2},${ny - 1} C${200 + nw + 5},${ny + 6} ${200 + 5},${ny + 8} ${200 + 3},${ny + 4}`,
        { fill: 'none', stroke: sk.line, 'stroke-width': 2, 'stroke-linecap': 'round', opacity: 0.7 }),
      path(`M${200 - 6},${ny + 5} Q200,${ny + 9} ${200 + 6},${ny + 5}`, { fill: 'none', stroke: sk.line, 'stroke-width': 1.4, opacity: 0.5 }),
      s('ellipse', { cx: 200, cy: ny - 3, rx: 3.5, ry: 2.4, fill: '#fff', opacity: 0.45 }),
    ]));

    // eyes
    this.eyes = {};
    for (const side of [-1, 1]) this.eyes[side] = this.buildEye(side);

    // brows
    this.brows = {};
    const bc = F.brow || '#2a1a12';
    for (const side of [-1, 1]) {
      const b = path('', { fill: bc, stroke: shade(bc, -0.3), 'stroke-width': 0.8 });
      const hairs = path('', { fill: 'none', stroke: shade(bc, 0.25), 'stroke-width': 0.9, opacity: 0.6 });
      fe.append(b, hairs);
      this.brows[side] = { b, hairs };
    }

    // mouth
    this.buildMouth();

    // facial hair, glasses, etc.
    if (d.faceExtras) fe.appendChild(d.faceExtras(this));

    this.hairFront = g({ class: 'hair-front' });
    if (d.hairFront) this.hairFront.appendChild(d.hairFront(this));
    h.appendChild(this.hairFront);
    if (d.headwear) h.appendChild(d.headwear(this));
    if (d.overFace) fe.appendChild(d.overFace(this));
  }

  buildEye(side) {
    const F = this.d.face, sk = this.skin;
    const cx = 200 + side * (F.eyeDX || 28), cy = F.eyeY || 186;
    const w = F.eyeW || 15, h = F.eyeH || 8.5, tilt = F.eyeTilt ?? 2;
    const geo = eyeGeom(cx, cy, w, h, tilt, side);
    const almond = `M${P(geo.L)} C${P(geo.u1)} ${P(geo.u2)} ${P(geo.R)} C${P(geo.l2)} ${P(geo.l1)} ${P(geo.L)} Z`;
    const clipId = this.id('eye' + side);
    this.svg.querySelector('defs').appendChild(s('clipPath', { id: clipId }, [path(almond)]));
    const grp = g({ class: 'eye' });
    // socket shadow
    grp.appendChild(s('ellipse', { cx: cx + side * 2, cy: cy - h * 1.1, rx: w * 1.3, ry: h * 1.35, fill: F.eyeShadow || sk.dark, opacity: F.eyeShadow ? 0.45 : 0.22, filter: this.url('blur4') }));
    const inner = g({ 'clip-path': `url(#${clipId})` });
    inner.appendChild(path(almond, { fill: this.url('sclera') }));
    const ir = h * 1.02;
    const iris = g({});
    iris.append(
      s('circle', { cx: 0, cy: 0, r: ir, fill: this.url('iris') }),
      s('circle', { cx: 0, cy: 0, r: ir * 0.46, fill: '#0b0706', class: 'pupil' }),
      s('circle', { cx: -ir * 0.36, cy: -ir * 0.38, r: ir * 0.3, fill: '#fff', opacity: 0.95 }),
      s('circle', { cx: ir * 0.34, cy: ir * 0.3, r: ir * 0.13, fill: '#fff', opacity: 0.8 }),
    );
    inner.appendChild(iris);
    // shadow cast by the upper lid
    inner.appendChild(path(`M${P(geo.L)} C${P(geo.u1)} ${P(geo.u2)} ${P(geo.R)} L${geo.R.x},${cy - h * 0.2} L${geo.L.x},${cy - h * 0.2} Z`, { fill: '#5a3a2a', opacity: 0.18, filter: this.url('blur2') }));
    const lidU = path('', { fill: this.url('lid') });
    const lidL = path('', { fill: sk.base });
    inner.append(lidU, lidL);
    grp.appendChild(inner);
    const lash = path('', { fill: 'none', stroke: this.d.face.lashColor || '#1a100c', 'stroke-width': this.d.face.lashW || 3, 'stroke-linecap': 'round' });
    const lashOuter = path('', { fill: 'none', stroke: this.d.face.lashColor || '#1a100c', 'stroke-width': 1.6, 'stroke-linecap': 'round' });
    const crease = path('', { fill: 'none', stroke: sk.line, 'stroke-width': 1.3, opacity: 0.45, 'stroke-linecap': 'round' });
    const smileLine = path('', { fill: 'none', stroke: this.d.face.lashColor || '#1a100c', 'stroke-width': 2.6, 'stroke-linecap': 'round' });
    const under = path(`M${f(geo.l1.x)},${f(geo.l1.y - 1)} Q${f(cx)},${f(cy + h * 1.55)} ${f(geo.l2.x)},${f(geo.l2.y - 1)}`, { fill: 'none', stroke: sk.line, 'stroke-width': 1, opacity: 0.2 });
    grp.append(under, crease, lash, lashOuter, smileLine);
    this.features.appendChild(grp);
    return { geo, cx, cy, w, h, iris, lidU, lidL, lash, lashOuter, crease, smileLine, side, ir };
  }

  buildMouth() {
    const F = this.d.face;
    const m = g({ class: 'mouth' });
    const clipId = this.id('mouth');
    this.mouthClip = path('');
    this.svg.querySelector('defs').appendChild(s('clipPath', { id: clipId }, [this.mouthClip]));
    this.mouthCavity = path('', { fill: '#4a1414' });
    const inside = g({ 'clip-path': `url(#${clipId})` });
    this.teeth = s('rect', { x: 170, y: 0, width: 60, height: 0, rx: 3, fill: '#fbf7ef' });
    this.lowerTeeth = s('rect', { x: 170, y: 0, width: 60, height: 0, rx: 3, fill: '#efe8dc' });
    this.tongue = s('ellipse', { cx: 200, cy: 0, rx: 12, ry: 6, fill: '#c9565a' });
    inside.append(this.teeth, this.tongue, this.lowerTeeth);
    this.upperLip = path('', { fill: F.lip || shade(this.skin.base, -0.18), opacity: F.lipstick ? 1 : 0.65 });
    this.lowerLip = path('', { fill: F.lip || shade(this.skin.base, -0.14), opacity: F.lipstick ? 1 : 0.55 });
    this.lipShine = s('ellipse', { cx: 200, cy: 0, rx: 6, ry: 1.8, fill: '#fff', opacity: F.lipstick ? 0.5 : 0.25 });
    this.mouthLine = path('', { fill: 'none', stroke: F.lipstick ? shade(F.lip, -0.45) : shade(this.skin.base, -0.55), 'stroke-width': 2.2, 'stroke-linecap': 'round' });
    this.dimples = path('', { fill: 'none', stroke: this.skin.line, 'stroke-width': 1.4, 'stroke-linecap': 'round', opacity: 0 });
    this.chinShadow = s('ellipse', { cx: 200, cy: (F.mouthY || 244) + 18, rx: 12, ry: 4, fill: this.skin.dark, opacity: 0.35, filter: this.url('blur2') });
    m.append(this.chinShadow, this.lowerLip, this.mouthCavity, inside, this.upperLip, this.mouthLine, this.lipShine, this.dimples);
    this.features.appendChild(m);
  }

  // ---- arms and hands -----------------------------------------------------------------
  buildArm(side) {
    const d = this.d, A = d.arm || {};
    const sx = 200 + side * (A.shoulderX || 112), sy = A.shoulderY || 336;
    const Lu = A.upper || 104, Lf = A.fore || 92;
    const outer = g({ class: 'arm' });
    const upper = g({});
    const fore = g({});
    const hand = g({});
    outer.appendChild(upper);
    const sleeve = A.sleeve || '#444';
    const sleeveD = shade(sleeve, -0.25);
    const w0 = A.w0 || 48, w1 = A.w1 || 40, w2 = A.w2 || 34;
    // upper arm sleeve
    upper.appendChild(path(`M${sx + w0 / 2},${sy + 4} C${sx + w0 / 2},${sy - 22} ${sx - w0 / 2},${sy - 22} ${sx - w0 / 2},${sy + 4} C${sx - w0 / 2 - 4},${sy + Lu * 0.5} ${sx - w1 / 2},${sy + Lu * 0.8} ${sx - w1 / 2},${sy + Lu} L${sx + w1 / 2},${sy + Lu} C${sx + w1 / 2},${sy + Lu * 0.8} ${sx + w0 / 2 + 4},${sy + Lu * 0.5} ${sx + w0 / 2},${sy + 4} Z`,
      { fill: A.upperFill ? A.upperFill(this, side) : sleeve, stroke: sleeveD, 'stroke-width': 1.5 }));
    upper.appendChild(path(`M${sx + side * -8},${sy + 20} q${side * 6},30 ${side * 2},60`, { fill: 'none', stroke: sleeveD, 'stroke-width': 2, opacity: 0.5 }));
    upper.appendChild(fore);
    const ex = sx, ey = sy + Lu;
    // forearm: sleeve or bare skin
    if (A.bareFore) {
      fore.appendChild(path(`M${ex - w1 / 2 + 6},${ey - 4} C${ex - w1 / 2 + 4},${ey + Lf * 0.5} ${ex - 12},${ey + Lf * 0.8} ${ex - 11},${ey + Lf} L${ex + 11},${ey + Lf} C${ex + 12},${ey + Lf * 0.8} ${ex + w1 / 2 - 4},${ey + Lf * 0.5} ${ex + w1 / 2 - 6},${ey - 4} Z`,
        { fill: this.url('limb'), stroke: this.skin.line, 'stroke-width': 1.2, 'stroke-opacity': 0.5 }));
    }
    fore.appendChild(hand);
    if (!A.bareFore) {
      const wide = A.wide || 0; // hanging hanfu sleeve
      fore.appendChild(path(`M${ex - w1 / 2},${ey - 6} C${ex - w1 / 2 - 2},${ey + Lf * 0.5} ${ex - w2 / 2 - wide},${ey + Lf * 0.75} ${ex - w2 / 2 - wide},${ey + Lf - 4 + wide * 0.4} Q${ex},${ey + Lf + 6 + wide * 0.8} ${ex + w2 / 2 + wide},${ey + Lf - 4 + wide * 0.4} C${ex + w2 / 2 + wide},${ey + Lf * 0.75} ${ex + w1 / 2 + 2},${ey + Lf * 0.5} ${ex + w1 / 2},${ey - 6} Z`,
        { fill: A.foreFill ? A.foreFill(this, side) : sleeve, stroke: sleeveD, 'stroke-width': 1.5 }));
      fore.appendChild(path(`M${ex - 6},${ey + 14} q-4,30 2,${Lf * 0.6}`, { fill: 'none', stroke: sleeveD, 'stroke-width': 2, opacity: 0.45 }));
      if (A.cuff) fore.appendChild(path(`M${ex - w2 / 2 - wide},${ey + Lf - 12 + wide * 0.4} Q${ex},${ey + Lf - 4 + wide * 0.8} ${ex + w2 / 2 + wide},${ey + Lf - 12 + wide * 0.4} L${ex + w2 / 2 + wide},${ey + Lf - 4 + wide * 0.4} Q${ex},${ey + Lf + 6 + wide * 0.8} ${ex - w2 / 2 - wide},${ey + Lf - 4 + wide * 0.4} Z`, { fill: A.cuff, stroke: shade(A.cuff, -0.3), 'stroke-width': 1 }));
    }
    // elbow joint fill
    upper.insertBefore(s('circle', { cx: ex, cy: ey, r: w1 / 2, fill: A.bareFore && A.shortSleeve ? 'url(#' + this.id('limb') + ')' : sleeve }), fore);
    const wx = ex, wy = ey + Lf;
    const handShapes = {};
    const mirror = side > 0 ? -1 : 1;
    for (const shape of ['open', 'fist', 'point', 'hold']) {
      const hg = g({ transform: `translate(${wx},${wy - 2}) scale(${mirror},1)`, style: 'display:none' }, [this.handShape(shape)]);
      hand.appendChild(hg);
      handShapes[shape] = hg;
    }
    const prop = g({ transform: `translate(${wx},${wy}) scale(${mirror},1)` });
    hand.appendChild(prop);
    if (d.prop) { const p = d.prop(this, side); if (p) prop.appendChild(p); }
    this.body.appendChild(outer);
    return { side, upper, fore, hand, sx, sy, ex, ey, wx, wy, handShapes, prop, cur: 'open' };
  }

  /** Hand in local space: wrist at 0,0, fingers pointing +y, thumb on +x. */
  handShape(shape) {
    const A = this.d.arm || {};
    const fill = A.handFill || this.url('limb'), st = A.handLine || this.skin.line;
    const a = { fill, stroke: st, 'stroke-width': 1.3, 'stroke-opacity': 0.7, 'stroke-linejoin': 'round' };
    const grp = g({});
    const finger = (x, y, len, w, ang = 0) => {
      const r = w / 2;
      return path(`M${-r},0 L${-r},${len - r} A${r},${r} 0 0 0 ${r},${len - r} L${r},0 Z`, { ...a, transform: `translate(${x},${y}) rotate(${ang})` });
    };
    const nail = (x, y, ang = 0) => s('ellipse', { cx: 0, cy: 0, rx: 2.6, ry: 3.2, fill: '#fff', opacity: 0.35, transform: `translate(${x},${y}) rotate(${ang})` });
    if (shape === 'open') {
      grp.append(
        finger(-11, 24, 22, 8.5, 8), finger(-4, 26, 26, 9, 2), finger(4, 26, 25, 9, -2), finger(11, 23, 20, 8, -8),
        path('M-15,-2 C-17,10 -16,22 -13,30 L13,30 C16,22 17,12 14,-2 Z', a),
        finger(12, 6, 22, 9.5, -42),
        nail(-14, 43), nail(-5, 49), nail(5, 48), nail(14, 40),
        path('M-8,14 q8,4 16,0', { fill: 'none', stroke: st, 'stroke-width': 1, opacity: 0.4 }),
      );
    } else if (shape === 'fist' || shape === 'hold') {
      grp.append(
        path('M-15,-2 C-18,12 -17,26 -12,34 C-6,40 8,40 13,34 C17,26 17,12 14,-2 Z', a),
        path('M-13,30 q4,6 8,0 q4,6 8,0 q4,6 8,0', { fill: 'none', stroke: st, 'stroke-width': 1.2, opacity: 0.55 }),
        path('M-12,18 C-4,24 6,24 14,16', { fill: 'none', stroke: st, 'stroke-width': 1.2, opacity: 0.45 }),
        finger(11, 4, 20, 9.5, shape === 'hold' ? -20 : 10),
      );
    } else if (shape === 'point') {
      grp.append(
        path('M-15,-2 C-18,12 -17,26 -12,32 C-6,37 8,37 13,32 C17,26 17,12 14,-2 Z', a),
        path('M-13,28 q4,6 8,0 q4,6 8,0', { fill: 'none', stroke: st, 'stroke-width': 1.2, opacity: 0.55 }),
        finger(8, 26, 30, 9, -4), nail(9, 52),
        finger(12, 4, 18, 9.5, 12),
      );
    }
    return grp;
  }

  // ---- per-frame update ------------------------------------------------------------------
  setExpression(name) {
    const e = EXPRESSIONS[name];
    if (e) { this.target = { ...e }; this.exprName = name; }
  }

  playGesture(name) {
    const G = GESTURES[name];
    if (!G) return Promise.resolve();
    if (name === 'fan' && !this.d.hasFan) return this.playGesture('wave');
    return new Promise((res) => { if (this.gest) this.gest.res(); this.gest = { G, t0: this.time, res, name }; });
  }

  update(dt) {
    this.time += dt;
    const t = this.time;
    const reduced = this.reduced;
    // ease expression values
    const k = 1 - Math.pow(0.0015, dt || 1);
    for (const key of EXPR_KEYS) this.expr[key] += (this.target[key] - this.expr[key]) * k;
    const E = this.expr;

    // gesture pose
    const rest = this.restPose();
    let pose = rest;
    if (this.gest) {
      const gt = (t - this.gest.t0) * 1000 / this.gest.G.ms;
      if (gt >= 1) { const r = this.gest.res; this.gest = null; r(); }
      else {
        const env = envelope(gt);
        const o = this.gest.G.pose(gt);
        pose = this.blendPose(rest, o, env);
      }
    }
    this.pose = pose;

    // blink
    if (!reduced) {
      this.blinkT -= dt;
      if (this.blinkT <= 0 && this.blinkPhase < 0) { this.blinkPhase = 0; }
      if (this.blinkPhase >= 0) {
        this.blinkPhase += dt / 0.17;
        this.blink = this.blinkPhase < 0.5 ? this.blinkPhase * 2 : Math.max(0, 2 - this.blinkPhase * 2);
        if (this.blinkPhase >= 1) { this.blinkPhase = -1; this.blink = 0; this.blinkT = Math.random() < 0.15 ? 0.25 : 2 + Math.random() * 4; }
      }
    }
    // gaze: occasional glances
    if (!reduced && !this.lookLocked) {
      this.lookHold -= dt;
      if (this.lookHold <= 0) {
        const r = Math.random();
        this.lookTarget = r < 0.5 ? pt(0, 0) : pt((Math.random() - 0.5) * 1.2, (Math.random() - 0.5) * 0.6);
        this.lookHold = 1.2 + Math.random() * 3.5;
      }
    }
    const lt = pose.look || this.lookTarget;
    const lk = 1 - Math.pow(0.002, dt || 1);
    this.look.x += (lt.x - this.look.x) * lk;
    this.look.y += (lt.y - this.look.y) * lk;

    // talking
    let talk = 0;
    if (this.talkUntil > t) {
      const sy = t * 11 + this.talkSeed;
      talk = clamp(0.35 + Math.sin(sy) * 0.35 + Math.sin(sy * 2.3) * 0.25, 0, 1);
    }
    this.talk += (talk - this.talk) * (1 - Math.pow(0.0001, dt || 1));

    // breathing and idle head
    const br = reduced ? 0 : Math.sin(t * 1.6);
    const idleRot = reduced ? 0 : Math.sin(t * 0.55) * 1.2 + Math.sin(t * 1.37) * 0.5;
    const idleY = reduced ? 0 : Math.sin(t * 1.6 + 0.6) * 1.2;
    const by = pose.body.y || 0, bs = pose.body.s || 0;
    this.body.setAttribute('transform', `translate(0,${f(by)}) translate(200,500) scale(${f3(1 + br * 0.006 + bs)},${f3(1 + br * 0.011 + bs)}) translate(-200,-500)`);
    const hd = pose.head;
    const rot = idleRot + (hd.rot || 0) + this.look.x * 3;
    const hx = (hd.x || 0) + this.look.x * 2, hy = idleY + (hd.y || 0) + this.look.y * 2;
    this.head.setAttribute('transform', `translate(${f(hx)},${f(hy)}) rotate(${f(rot)},200,262) translate(200,262) scale(1,${f3(1 + (hd.sy || 0))}) translate(-200,-262)`);
    this.features.setAttribute('transform', `translate(${f(this.look.x * 5)},${f(this.look.y * 3)})`);
    this.hairFront.setAttribute('transform', `translate(${f(this.look.x * 2.5)},${f(this.look.y * 1.5)})`);
    this.ears.setAttribute('transform', `translate(${f(-this.look.x * 2)},0)`);
    if (this.d.animate) this.d.animate(this, t, dt);

    this.updateEyes(E);
    this.updateBrows(E);
    this.updateMouth(E);
    this.blush.setAttribute('opacity', f3(0.15 + E.bl * 0.55 * (this.d.face.blushAmt ?? 1)));
    this.updateArms(pose);
  }

  blendPose(rest, o, env) {
    const out = { L: { ...rest.L }, R: { ...rest.R }, head: { ...rest.head }, body: { ...rest.body }, look: null };
    for (const part of ['L', 'R']) {
      if (!o[part]) continue;
      for (const k of ['u', 'f', 'h', 'fanOpen']) if (o[part][k] !== undefined) out[part][k] = lerp(rest[part][k] || 0, o[part][k], env);
      if (o[part].hand && env > 0.3) out[part].hand = o[part].hand;
    }
    for (const part of ['head', 'body']) if (o[part]) for (const k in o[part]) out[part][k] = lerp(rest[part][k] || 0, o[part][k], env);
    if (o.look) out.look = pt(o.look.x * env, o.look.y * env);
    return out;
  }

  updateEyes(E) {
    const blink = this.blink;
    for (const side of [-1, 1]) {
      const e = this.eyes[side];
      const { geo } = e;
      let o = (side < 0 ? E.eL : E.eR) * (1 - blink);
      const q = clamp((side < 0 ? E.qL : E.qR) * (1 - blink * 0.5), 0, 0.9);
      o = clamp(o, 0, 1.25);
      // upper lid edge: from the lower curve (closed) to above the upper curve (wide open)
      const lift = (p, amt) => pt(p.x, p.y - amt);
      const e1 = lp(geo.l1, lift(geo.u1, o > 1 ? (o - 1) * 12 : 0), clamp(o, 0, 1.0) + (o > 1 ? 0 : 0));
      const e2 = lp(geo.l2, lift(geo.u2, o > 1 ? (o - 1) * 12 : 0), clamp(o, 0, 1.0));
      const top1 = lift(geo.u1, 14), top2 = lift(geo.u2, 14);
      e.lidU.setAttribute('d', `M${P(geo.L)} C${P(top1)} ${P(top2)} ${P(geo.R)} C${P(e2)} ${P(e1)} ${P(geo.L)} Z`);
      const k1 = lp(geo.l1, geo.u1, q), k2 = lp(geo.l2, geo.u2, q);
      const bot1 = pt(geo.l1.x, geo.l1.y + 10), bot2 = pt(geo.l2.x, geo.l2.y + 10);
      e.lidL.setAttribute('d', `M${P(geo.L)} C${P(k1)} ${P(k2)} ${P(geo.R)} C${P(bot2)} ${P(bot1)} ${P(geo.L)} Z`);
      const lashD = `M${P(geo.L)} C${P(e1)} ${P(e2)} ${P(geo.R)}`;
      e.lash.setAttribute('d', lashD);
      const closed = clamp(1 - o * 1.4, 0, 1);
      e.lash.setAttribute('opacity', f3(1 - clamp((q - 0.5) * 3, 0, 1) * 0.9));
      // the eyelid crease follows the lid
      const cL = lp(geo.L, geo.u1, 0.3), cR = lp(geo.R, geo.u2, 0.3);
      e.crease.setAttribute('d', `M${f(cL.x)},${f(cL.y - 4)} C${f(e1.x)},${f(Math.min(e1.y, geo.u1.y) - 6)} ${f(e2.x)},${f(Math.min(e2.y, geo.u2.y) - 6)} ${f(cR.x)},${f(cR.y - 4)}`);
      e.crease.setAttribute('opacity', f3(0.32 * (1 - closed)));
      // outer lash flick
      const out = side < 0 ? geo.L : geo.R;
      const fl = this.d.face.lashes ? 1 : 0.4;
      e.lashOuter.setAttribute('d', `M${P(out)} l${f(side * 7 * fl)},${f(-5 * fl)} M${f(out.x - side * 4)},${f(out.y - 3 * o)} l${f(side * 6 * fl)},${f(-7 * fl * o)}`);
      e.lashOuter.setAttribute('opacity', f3(clamp(o, 0, 1)));
      // smiling closed eye: a ^ line along the lower lid
      e.smileLine.setAttribute('d', `M${P(geo.L)} C${P(k1)} ${P(k2)} ${P(geo.R)}`);
      e.smileLine.setAttribute('opacity', f3(clamp((q - 0.45) * 2.6, 0, 1) * clamp(1.2 - o, 0, 1)));
      // iris follows the gaze
      const ix = e.cx + this.look.x * e.w * 0.38, iy = e.cy + 0.5 + this.look.y * e.h * 0.35;
      e.iris.setAttribute('transform', `translate(${f(ix)},${f(iy)})`);
      const pupil = e.iris.querySelector('.pupil');
      pupil.setAttribute('r', f3(e.ir * 0.46 * E.pu));
    }
  }

  updateBrows(E) {
    const F = this.d.face;
    const by = F.browY || 162, th = F.browT || 5.5;
    for (const side of [-1, 1]) {
      const cx = 200 + side * (F.eyeDX || 28);
      const w = F.eyeW || 15;
      const r = side < 0 ? E.brL : E.brR, a = E.brA;
      const inner = pt(cx - side * w * 0.55, by + 2 - r * 7 - a * 6);
      const outer = pt(cx + side * w * 1.3, by + 3 - r * 5 + a * 3 + (F.browDroop || 0));
      const mid = pt(lerp(inner.x, outer.x, 0.55), Math.min(inner.y, outer.y) - 6 - r * 2 + a * 1.5);
      const tIn = th, tOut = th * 0.45;
      const d = `M${f(inner.x)},${f(inner.y - tIn * 0.4)} Q${f(mid.x)},${f(mid.y - th * 0.5)} ${f(outer.x)},${f(outer.y)}`
        + ` Q${f(mid.x)},${f(mid.y + th * 0.6)} ${f(inner.x)},${f(inner.y + tIn * 0.6)}`
        + ` Q${f(inner.x - side * 2)},${f(inner.y)} ${f(inner.x)},${f(inner.y - tIn * 0.4)} Z`;
      this.brows[side].b.setAttribute('d', d);
      let hd = '';
      for (let i = 0; i < 6; i++) {
        const tt = i / 6;
        const x = lerp(inner.x, outer.x, tt), y = lerp(inner.y, outer.y, tt) - Math.sin(tt * Math.PI) * 5;
        hd += `M${f(x)},${f(y + 2)} l${f(side * 5)},${f(-2.5 + tt * 3)} `;
      }
      this.brows[side].hairs.setAttribute('d', hd);
    }
  }

  updateMouth(E) {
    const F = this.d.face;
    const cx = 200 + E.mx, cy = F.mouthY || 244;
    const op = clamp(Math.max(E.op, this.talk * 0.6) + E.op * this.talk * 0.2, 0, 1);
    const sm = E.sm;
    const w = (F.mouthW || 19) * (1 + sm * 0.12 - op * 0.12);
    const cornerY = cy - sm * 6;
    const Lc = pt(cx - w, cornerY), Rc = pt(cx + w, cornerY);
    const upY = cy - 1 - op * 4 + (sm < 0 ? -sm * 3 : 0) + (sm > 0 ? sm * 1 : 0);
    const loY = cy + 1 + op * 22 + Math.max(sm, 0) * 5 * (0.4 + op);
    const upper = `M${P(Lc)} C${f(cx - w * 0.5)},${f(upY)} ${f(cx + w * 0.5)},${f(upY)} ${P(Rc)}`;
    const cav = `${upper} C${f(cx + w * 0.55)},${f(loY)} ${f(cx - w * 0.55)},${f(loY)} ${P(Lc)} Z`;
    this.mouthCavity.setAttribute('d', cav);
    this.mouthClip.setAttribute('d', cav);
    const visible = op > 0.02;
    this.mouthCavity.setAttribute('opacity', visible ? 1 : 0);
    this.teeth.setAttribute('y', f(upY - 4));
    this.teeth.setAttribute('x', f(cx - w * 0.75));
    this.teeth.setAttribute('width', f(w * 1.5));
    this.teeth.setAttribute('height', f(5 + op * 5 + Math.max(sm, 0) * 2));
    this.lowerTeeth.setAttribute('y', f(loY - 4 - op * 2));
    this.lowerTeeth.setAttribute('x', f(cx - w * 0.5));
    this.lowerTeeth.setAttribute('width', f(w));
    this.lowerTeeth.setAttribute('height', f(op > 0.4 ? 4 : 0));
    this.tongue.setAttribute('cy', f(loY - 2));
    this.tongue.setAttribute('cx', f(cx));
    this.tongue.setAttribute('rx', f(w * 0.55));
    this.tongue.setAttribute('ry', f(2 + op * 6));
    // lips
    const lipT = F.lipstick ? 5 : 3.5;
    const bow = `M${P(Lc)} C${f(cx - w * 0.55)},${f(upY - lipT - 1)} ${f(cx - 6)},${f(upY - lipT - 3)} ${f(cx)},${f(upY - lipT + 0.5)}`
      + ` C${f(cx + 6)},${f(upY - lipT - 3)} ${f(cx + w * 0.55)},${f(upY - lipT - 1)} ${P(Rc)}`
      + ` C${f(cx + w * 0.5)},${f(upY)} ${f(cx - w * 0.5)},${f(upY)} ${P(Lc)} Z`;
    this.upperLip.setAttribute('d', bow);
    const lowT = F.lipstick ? 8 : 6;
    const lower = `M${P(Lc)} C${f(cx - w * 0.55)},${f(loY)} ${f(cx + w * 0.55)},${f(loY)} ${P(Rc)}`
      + ` C${f(cx + w * 0.6)},${f(loY + lowT + 2)} ${f(cx - w * 0.6)},${f(loY + lowT + 2)} ${P(Lc)} Z`;
    this.lowerLip.setAttribute('d', lower);
    this.lipShine.setAttribute('cx', f(cx + 2));
    this.lipShine.setAttribute('cy', f(loY + lowT * 0.45));
    this.mouthLine.setAttribute('d', upper);
    this.chinShadow.setAttribute('cy', f(loY + lowT + 7));
    this.chinShadow.setAttribute('cx', f(cx));
    const dm = clamp(sm - 0.3, 0, 1);
    this.dimples.setAttribute('d', `M${f(Lc.x - 2)},${f(Lc.y - 4)} q-3,4 0,8 M${f(Rc.x + 2)},${f(Rc.y - 4)} q3,4 0,8`);
    this.dimples.setAttribute('opacity', f3(dm * 0.8));
  }

  updateArms(pose) {
    for (const side of [-1, 1]) {
      const a = this.arms[side];
      const p = side < 0 ? pose.L : pose.R;
      const sway = this.reduced ? 0 : Math.sin(this.time * 1.6 + side) * 0.8;
      a.upper.setAttribute('transform', `rotate(${f(-side * (p.u + sway))},${a.sx},${a.sy})`);
      a.fore.setAttribute('transform', `rotate(${f(side * p.f)},${a.ex},${a.ey})`);
      a.hand.setAttribute('transform', `rotate(${f(side * (p.h || 0))},${a.wx},${a.wy})`);
      const hand = p.hand || 'open';
      if (hand !== a.cur) {
        for (const k in a.handShapes) a.handShapes[k].style.display = k === hand ? '' : 'none';
        a.cur = hand;
      }
      if (!a.shown) { a.handShapes[hand].style.display = ''; a.shown = true; }
      if (this.d.updateProp) this.d.updateProp(this, side, p);
    }
  }
}

function f3(n) { return Math.round(n * 1000) / 1000; }

export { g, s, path, shade };
