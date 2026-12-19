// The composer: turns a track id and a level number into a piece of music.
//
// A piece is plain data, so it can be inspected, tested and rendered
// offline:
//   { id, bpm, bpb, swing, loop, bars: [[event...]...], mix: {inst: {g, pan, rev}}, sidechain }
// An event is { t: beat in bar, i: instrument, m: midi note (or [notes]),
//              d: length in beats, v: velocity 0..1, o: options }.
//
// Melodies are built like a composer would: a short motif (a rhythm and a
// contour in the pentatonic scale) is stated, answered, varied and brought
// to a cadence, and the phrases are arranged in an A A' B A'' form over a
// chord progression. The level number seeds every choice (key, mode,
// tempo, motif, instrumentation), so each level gets its own piece in the
// style of its scene.

import { rng, hashSeed } from '../core/rng.js';

export const MODES = {
  gong: [0, 2, 4, 7, 9], // major pentatonic
  shang: [0, 2, 5, 7, 10],
  jue: [0, 3, 5, 8, 10],
  zhi: [0, 2, 5, 7, 9],
  yu: [0, 3, 5, 7, 10], // minor pentatonic
};

/** midi note of a pentatonic degree (degree 5 = the octave above 0). */
export function deg2midi(root, mode, deg) {
  const s = MODES[mode];
  const oct = Math.floor(deg / 5);
  const i = ((deg % 5) + 5) % 5;
  return root + 12 * oct + s[i];
}

const pick = (r, a) => a[Math.floor(r() * a.length)];
function weighted(r, items) {
  let tot = 0;
  for (const [, w] of items) tot += w;
  let x = r() * tot;
  for (const [v, w] of items) { if ((x -= w) <= 0) return v; }
  return items[items.length - 1][0];
}

// rhythm cells per style (beats, negative = rest), each fills one 4/4 bar
const RHYTHMS = {
  lyrical: [[2, 1, 1], [1, 1, 2], [1.5, 0.5, 2], [3, 1], [1, 0.5, 0.5, 2], [2, 2], [0.5, 0.5, 1, 2]],
  lively: [[0.5, 0.5, 1, 0.5, 0.5, 1], [1, 0.5, 0.5, 1, 1], [0.5, 0.5, 0.5, 0.5, 2], [1.5, 0.5, 1, 1], [0.75, 0.25, 1, 1, 1], [1, 1, 0.5, 0.5, 1]],
  sparse: [[3, -1], [2, -2], [4], [-1, 2, 1], [1.5, 0.5, -2], [-2, 2]],
  jazz: [[1, 0.5, 0.5, 2], [0.5, 1, 0.5, 2], [-0.5, 0.5, 1, 0.5, 1.5], [1.5, 0.5, 1, 1], [-1, 0.5, 0.5, 2], [0.5, 0.5, 0.5, 0.5, 2]],
};
const CADENCES = [[2, 2], [3, 1], [1, 3], [4], [1, 1, 2]];

function motif(r, cells) {
  const rhythm = pick(r, cells);
  const steps = rhythm.map(() => weighted(r, [[-1, 4], [1, 4], [-2, 2], [2, 2], [0, 1], [3, 0.6], [-3, 0.6]]));
  return { rhythm, steps };
}

/**
 * Generate a 16-bar melody: returns bars of { t, deg, d } (degrees in the
 * pentatonic scale). Form: A (half cadence), A' (full cadence), B (higher,
 * new motif), A'' (full cadence, long last note).
 */
export function melody(r, opts = {}) {
  const cells = RHYTHMS[opts.feel || 'lyrical'];
  const lo = opts.lo ?? 3, hi = opts.hi ?? 11;
  const A = motif(r, cells), answer = motif(r, cells), B = motif(r, cells), B2 = motif(r, cells);
  let cur = opts.start ?? 5;
  const bars = [];
  const clamp = (d, s) => {
    let n = d + s;
    if (n < lo || n > hi) n = d - s;
    return Math.max(lo, Math.min(hi, n));
  };
  function playMotif(m, shift = 0, vary = false) {
    const out = [];
    let t = 0;
    m.rhythm.forEach((dur, k) => {
      if (dur < 0) { t += -dur; return; }
      let st = m.steps[k] + (k === 0 ? shift : 0);
      if (vary && k === m.rhythm.length - 1) st += r() < 0.5 ? 1 : -1;
      cur = clamp(cur, st);
      out.push({ t, deg: cur, d: dur });
      t += dur;
    });
    return out;
  }
  function cadence(target) {
    const rh = pick(r, CADENCES);
    const out = [];
    let t = 0;
    rh.forEach((dur, k) => {
      const left = rh.length - 1 - k;
      if (left === 0) cur = target;
      else cur = clamp(target, left * (cur > target ? 1 : -1) * (r() < 0.6 ? 1 : 2));
      out.push({ t, deg: cur, d: dur });
      t += dur;
    });
    return out;
  }
  const home = opts.home ?? 5; // tonic one octave up
  const half = home + (r() < 0.5 ? 3 : 1);
  // A
  cur = home; bars.push(playMotif(A)); bars.push(playMotif(answer)); bars.push(playMotif(A, 1, true)); bars.push(cadence(half));
  // A'
  cur = home; bars.push(playMotif(A)); bars.push(playMotif(answer, 0, true)); bars.push(playMotif(A, -1, true)); bars.push(cadence(home));
  // B (contrast, higher)
  cur = Math.min(hi - 1, home + 2); bars.push(playMotif(B)); bars.push(playMotif(B2)); bars.push(playMotif(B, 1, true)); bars.push(cadence(half));
  // A''
  cur = home; bars.push(playMotif(A)); bars.push(playMotif(answer)); bars.push(playMotif(A, 2, true));
  bars.push([{ t: 0, deg: home + (r() < 0.5 ? 1 : -1), d: 1 }, { t: 1, deg: home, d: 3 }]);
  return bars;
}

// chord progressions (root degrees), four bars each; phrase 2 and 4 end at home
const PROGS = [[0, 4, 3, 3], [0, 1, 3, 3], [4, 3, 1, 3], [0, 2, 4, 3], [0, 0, 4, 3], [4, 1, 2, 3]];
const PROGS_HOME = [[0, 4, 3, 0], [0, 1, 3, 0], [4, 3, 1, 0], [0, 2, 3, 0], [2, 4, 3, 0]];

function chordDegs(root) { return [root, root + 2, root + 3]; }

function progression(r) {
  const a = pick(r, PROGS), a2 = pick(r, PROGS_HOME), b = pick(r, PROGS), a3 = pick(r, PROGS_HOME);
  return [...a, ...a2, ...b, ...a3];
}

function settings(id, level) {
  const seed = hashSeed('mm-music-' + id) ^ Math.imul(level + 1, 0x9e3779b1);
  return rng(seed >>> 0);
}

// --- styles ---------------------------------------------------------------------------

function base(id, r, opts) {
  return { id, bpb: 4, swing: 0, loop: true, sidechain: null, bars: Array.from({ length: 16 }, () => []), ...opts };
}

function addMelody(p, bars, inst, root, mode, vel, extra = {}) {
  let prev = null;
  bars.forEach((bar, bi) => {
    bar.forEach((n) => {
      const m = deg2midi(root, mode, n.deg);
      const o = { ...extra };
      // ornament: slide into some notes from a step below/above
      if (extra.slides && prev !== null && n.d >= 1 && Math.abs(m - prev) >= 2 && ((bi * 7 + n.t * 3) % 3 === 0)) o.slide = m > prev ? -2 : 2;
      p.bars[bi].push({ t: n.t, i: inst, m, d: n.d * 0.95, v: vel * (n.t === 0 ? 1 : 0.85), o });
      prev = m;
    });
  });
}

function title(r, level) {
  const root = pick(r, [50, 52, 53, 55]); // D E F G
  const mode = pick(r, ['gong', 'zhi', 'yu']);
  const p = base('title', r, {
    bpm: 80 + Math.floor(r() * 10),
    mix: { strings: { g: 0.9, pan: 0, rev: 0.5 }, erhu: { g: 0.9, pan: -0.15, rev: 0.4 }, dizi: { g: 0.8, pan: 0.2, rev: 0.45 },
      guzheng: { g: 0.55, pan: 0.3, rev: 0.35 }, bass: { g: 0.8, pan: 0, rev: 0.1 }, taiko: { g: 0.9, pan: 0, rev: 0.25 },
      framedrum: { g: 0.45, pan: -0.25, rev: 0.2 }, gong: { g: 0.6, pan: 0, rev: 0.5 }, bell: { g: 0.35, pan: 0.15, rev: 0.6 } },
  });
  const mel = melody(r, { feel: 'lyrical', lo: 3, hi: 11 });
  const prog = progression(r);
  mel.forEach((bar, bi) => {
    const inst = bi >= 8 && bi < 12 ? 'dizi' : 'erhu';
    bar.forEach((n) => p.bars[bi].push({ t: n.t, i: inst, m: deg2midi(root + 12, mode, n.deg) - (inst === 'erhu' ? 12 : 0), d: n.d * 0.95, v: 0.85, o: { slide: n.d >= 2 && bi % 3 === 0 ? -2 : 0 } }));
  });
  prog.forEach((c, bi) => {
    const ch = chordDegs(c).map((d) => deg2midi(root, mode, d));
    p.bars[bi].push({ t: 0, i: 'strings', m: ch, d: 4, v: bi < 4 ? 0.6 : 0.8 });
    p.bars[bi].push({ t: 0, i: 'bass', m: deg2midi(root - 12, mode, c), d: 2, v: 0.8 });
    p.bars[bi].push({ t: 2, i: 'bass', m: deg2midi(root - 12, mode, c + (r() < 0.5 ? 3 : 0)), d: 2, v: 0.65 });
    if (bi >= 4) {
      // flowing guzheng arpeggio in eighths
      const arp = [0, 2, 3, 5, 7, 8, 7, 5].map((k) => deg2midi(root, mode, c + k));
      arp.forEach((m, k) => p.bars[bi].push({ t: k * 0.5, i: 'guzheng', m, d: 0.5, v: 0.5 + (k % 2 ? 0 : 0.15) }));
    }
    // drums build up
    p.bars[bi].push({ t: 0, i: 'taiko', d: 1, v: 0.9 });
    if (bi >= 4) p.bars[bi].push({ t: 2, i: 'taiko', d: 1, v: 0.7 });
    if (bi >= 8) for (const t of [1.5, 3, 3.5]) p.bars[bi].push({ t, i: 'framedrum', d: 0.5, v: 0.6 });
    if (bi % 4 === 3) p.bars[bi].push({ t: 2, i: 'bell', m: deg2midi(root + 24, mode, 0), d: 2, v: 0.6 });
  });
  p.bars[0].push({ t: 0, i: 'gong', d: 4, v: 1 });
  p.bars[8].push({ t: 0, i: 'gong', d: 4, v: 0.8 });
  return p;
}

function club(r, level) {
  // 1930s Shanghai lounge: swing, walking bass, brushes, piano comping
  const key = pick(r, [53, 55, 56, 58, 51]); // F G Ab Bb Eb
  const p = base('club', r, {
    bpm: 96 + Math.floor(r() * 18), swing: 0.62 + r() * 0.06,
    mix: { piano: { g: 0.55, pan: 0.15, rev: 0.25 }, lead: { g: 0.85, pan: -0.15, rev: 0.35 }, bass: { g: 1.0, pan: 0, rev: 0.08 },
      brush: { g: 0.22, pan: 0.2, rev: 0.15 }, hat: { g: 0.18, pan: 0.35, rev: 0.1 }, ride: { g: 0.12, pan: 0.4, rev: 0.2 },
      kick: { g: 0.25, pan: 0, rev: 0.05 } },
  });
  // jazz chords as semitone sets relative to key: I vi ii V and friends
  const CH = {
    I: [0, 4, 7, 11, 14], vi: [9, 12, 16, 19], VI7: [9, 13, 16, 19, 22], ii: [2, 5, 9, 12, 16], V7: [7, 11, 14, 17, 21],
    iii: [4, 7, 11, 14], IV: [5, 9, 12, 16], iv: [5, 8, 12, 15], I7: [0, 4, 7, 10, 14], bVII7: [10, 14, 17, 20],
  };
  const forms = [
    ['I', 'VI7', 'ii', 'V7', 'iii', 'VI7', 'ii', 'V7', 'I', 'I7', 'IV', 'iv', 'iii', 'VI7', 'ii', 'V7'],
    ['I', 'vi', 'ii', 'V7', 'I', 'vi', 'ii', 'V7', 'IV', 'iv', 'I', 'VI7', 'ii', 'V7', 'I', 'V7'],
    ['ii', 'V7', 'I', 'VI7', 'ii', 'V7', 'I', 'I7', 'IV', 'bVII7', 'iii', 'VI7', 'ii', 'V7', 'I', 'I'],
  ];
  const form = pick(r, forms);
  const leadInst = pick(r, ['lead_erhu', 'lead_dizi', 'lead_piano']);
  const mel = melody(r, { feel: 'jazz', lo: 4, hi: 11 });
  mel.forEach((bar, bi) => bar.forEach((n) => {
    const m = deg2midi(key + 12, 'gong', n.deg);
    p.bars[bi].push({ t: n.t, i: 'lead', m: leadInst === 'lead_erhu' ? m - 12 : m, d: n.d * 0.9, v: 0.75, o: { voice: leadInst } });
  }));
  form.forEach((name, bi) => {
    const ch = CH[name];
    const next = CH[form[(bi + 1) % form.length]];
    const bassRoot = key - 24 + ch[0];
    // walking bass: root, chord tone, chord tone, chromatic approach
    const walk = [bassRoot, key - 24 + ch[1] - (ch[1] > 12 ? 12 : 0), key - 24 + ch[2] - (ch[2] > 12 ? 12 : 0)];
    const target = key - 24 + next[0];
    walk.push(target + (r() < 0.5 ? 1 : -1));
    walk.forEach((m, k) => p.bars[bi].push({ t: k, i: 'bass', m: m < 33 ? m + 12 : m, d: 0.95, v: k === 0 ? 0.95 : 0.75 }));
    // piano comping: rootless voicing, swung offbeats
    const voicing = ch.slice(1).map((s) => key + s);
    const comp = pick(r, [[1.5, 3], [0, 2.5], [1.5, 3.5], [0.5, 2.5]]);
    comp.forEach((t) => p.bars[bi].push({ t, i: 'piano', m: voicing, d: 0.6, v: 0.5 }));
    for (let b = 0; b < 4; b++) p.bars[bi].push({ t: b, i: 'brush', d: 1, v: b % 2 ? 0.8 : 0.55 });
    for (const t of [0, 1, 1.5, 2, 3, 3.5]) p.bars[bi].push({ t, i: 'ride', d: 0.5, v: t % 1 ? 0.5 : 0.75 });
    p.bars[bi].push({ t: 1, i: 'hat', d: 0.5, v: 0.6 }, { t: 3, i: 'hat', d: 0.5, v: 0.6 });
    if (bi % 2 === 0) p.bars[bi].push({ t: 0, i: 'kick', d: 0.5, v: 0.5 });
  });
  return p;
}

function market(r, level) {
  const root = pick(r, [57, 59, 60, 62]);
  const mode = pick(r, ['gong', 'zhi', 'shang']);
  const p = base('market', r, {
    bpm: 112 + Math.floor(r() * 20),
    mix: { pipa: { g: 0.85, pan: -0.1, rev: 0.25 }, dizi: { g: 0.6, pan: 0.3, rev: 0.35 }, guzheng: { g: 0.6, pan: -0.3, rev: 0.2 },
      woodblock: { g: 0.35, pan: 0.4, rev: 0.15 }, framedrum: { g: 0.6, pan: -0.1, rev: 0.15 }, hat: { g: 0.18, pan: 0.25, rev: 0.1 },
      smallgong: { g: 0.35, pan: 0.2, rev: 0.4 }, gong: { g: 0.4, pan: 0, rev: 0.4 } },
  });
  const mel = melody(r, { feel: 'lively', lo: 3, hi: 12 });
  const prog = progression(r);
  mel.forEach((bar, bi) => bar.forEach((n) => {
    const m = deg2midi(root, mode, n.deg);
    if (n.d >= 1.5) {
      // pipa tremolo on long notes
      const step = 0.125;
      for (let t = 0; t < n.d - 0.05; t += step) p.bars[bi].push({ t: n.t + t, i: 'pipa', m, d: step, v: 0.45 + (t === 0 ? 0.35 : 0) });
    } else p.bars[bi].push({ t: n.t, i: 'pipa', m, d: n.d, v: 0.85 });
    // dizi echoes in the B section
    if (bi >= 8 && bi < 12 && n.d >= 1) p.bars[bi].push({ t: n.t + 0.5, i: 'dizi', m: m + 12, d: n.d * 0.8, v: 0.5 });
  }));
  const wb = pick(r, [[0, 0.75, 1.5, 2, 3, 3.5], [0, 1, 1.5, 2.5, 3], [0.5, 1.5, 2, 2.75, 3.5]]);
  prog.forEach((c, bi) => {
    const lowRoot = deg2midi(root - 24, mode, c);
    for (const [t, k] of [[0, 0], [1, 3], [2, 0], [2.5, 2], [3, 3]]) p.bars[bi].push({ t, i: 'guzheng', m: deg2midi(root - 12, mode, c + k), d: 0.5, v: t === 0 ? 0.8 : 0.55 });
    p.bars[bi].push({ t: 0, i: 'guzheng', m: lowRoot, d: 1, v: 0.7 });
    for (const t of wb) p.bars[bi].push({ t, i: 'woodblock', d: 0.25, v: t % 1 ? 0.55 : 0.85 });
    for (const t of [0, 1.5, 2, 3.5]) p.bars[bi].push({ t, i: 'framedrum', d: 0.5, v: t === 0 ? 1 : 0.6 });
    for (let t = 0.5; t < 4; t += 1) p.bars[bi].push({ t, i: 'hat', d: 0.25, v: 0.6 });
    if (bi % 4 === 3) p.bars[bi].push({ t: 3, i: 'smallgong', m: deg2midi(root, mode, 0), d: 1, v: 0.7 });
  });
  p.bars[0].push({ t: 0, i: 'gong', d: 4, v: 0.8 });
  return p;
}

function room(r, level) {
  const root = pick(r, [45, 47, 48, 50]);
  const mode = pick(r, ['yu', 'shang', 'zhi', 'jue']);
  const p = base('room', r, {
    bpm: 58 + Math.floor(r() * 12),
    mix: { guqin: { g: 1.0, pan: -0.15, rev: 0.4 }, xiao: { g: 0.75, pan: 0.2, rev: 0.55 }, pad: { g: 0.5, pan: 0, rev: 0.6 },
      bell: { g: 0.25, pan: 0.3, rev: 0.7 }, woodblock: { g: 0.12, pan: -0.4, rev: 0.4 } },
  });
  const mel = melody(r, { feel: 'sparse', lo: 2, hi: 9, home: 5 });
  const answer = melody(r, { feel: 'sparse', lo: 4, hi: 10, home: 7 });
  mel.forEach((bar, bi) => bar.forEach((n) => {
    // guqin plays the phrase with slides; xiao answers in alternate bars
    const m = deg2midi(root, mode, n.deg);
    p.bars[bi].push({ t: n.t, i: 'guqin', m, d: n.d, v: 0.85, o: { slide: n.d >= 2 && (bi + n.t) % 2 === 0 ? -2 : 0, slideTime: 0.3 } });
  }));
  answer.forEach((bar, bi) => {
    if (bi % 2 === 1 || bi >= 12) bar.forEach((n) => p.bars[bi].push({ t: n.t, i: 'xiao', m: deg2midi(root, mode, n.deg), d: n.d * 0.95, v: 0.6, o: { xiao: true } }));
  });
  for (let bi = 0; bi < 16; bi += 2) {
    p.bars[bi].push({ t: 0, i: 'pad', m: [deg2midi(root - 12, mode, 0), deg2midi(root - 12, mode, 3), deg2midi(root, mode, 0)], d: 8, v: 0.55 });
  }
  for (const bi of [3, 7, 11, 15]) p.bars[bi].push({ t: 2, i: 'bell', m: deg2midi(root + 12, mode, 0), d: 2, v: 0.5 });
  for (const bi of [1, 5, 9, 13]) p.bars[bi].push({ t: 3, i: 'woodblock', d: 0.5, v: 0.5 });
  return p;
}

function garden(r, level) {
  const root = pick(r, [55, 57, 60, 62]);
  const mode = pick(r, ['gong', 'zhi', 'shang']);
  const sixteenths = r() < 0.5;
  const p = base('garden', r, {
    bpm: 72 + Math.floor(r() * 14),
    mix: { guzheng: { g: 0.6, pan: -0.25, rev: 0.45 }, dizi: { g: 0.75, pan: 0.2, rev: 0.5 }, pad: { g: 0.45, pan: 0, rev: 0.6 },
      water: { g: 0.5, pan: 0.4, rev: 0.3 }, bird: { g: 0.6, pan: -0.5, rev: 0.4 }, bell: { g: 0.25, pan: 0.3, rev: 0.6 }, bass: { g: 1.0, pan: 0, rev: 0.15 } },
  });
  const mel = melody(r, { feel: 'lyrical', lo: 4, hi: 12 });
  mel.forEach((bar, bi) => bar.forEach((n) => p.bars[bi].push({ t: n.t, i: 'dizi', m: deg2midi(root + 12, mode, n.deg) - 12, d: n.d * 0.95, v: bi < 2 ? 0 : 0.75 })));
  const prog = progression(r);
  const shape = pick(r, [[0, 2, 3, 5, 7, 8, 10, 8, 7, 5, 3, 2], [0, 3, 5, 7, 10, 7, 5, 3], [0, 2, 3, 5, 6, 5, 3, 2]]);
  prog.forEach((c, bi) => {
    const step = sixteenths ? 0.25 : 0.5;
    let k = 0;
    for (let t = 0; t < 4 - 0.01; t += step, k++) {
      const m = deg2midi(root - 12, mode, c + shape[k % shape.length]);
      p.bars[bi].push({ t, i: 'guzheng', m, d: step * 2, v: (k % 4 === 0 ? 0.7 : 0.45) * (sixteenths ? 0.8 : 1), o: { bend: k % 16 === 15 ? 1 : 0 } });
    }
    p.bars[bi].push({ t: 0, i: 'bass', m: deg2midi(root - 24, mode, c), d: 3.5, v: 0.6 });
    if (bi % 2 === 0) p.bars[bi].push({ t: 0, i: 'pad', m: chordDegs(c).map((d) => deg2midi(root, mode, d)), d: 8, v: 0.45 });
    p.bars[bi].push({ t: 0, i: 'water', d: 4, v: 0.7, o: { seed: bi + 1 } });
    if (r() < 0.3) p.bars[bi].push({ t: 1 + Math.floor(r() * 5) * 0.5, i: 'bird', d: 1, v: 0.6, o: { seed: Math.floor(r() * 1000) } });
    if (bi % 8 === 7) p.bars[bi].push({ t: 2, i: 'bell', m: deg2midi(root + 12, mode, 0), d: 2, v: 0.5 });
  });
  return p;
}

function city(r, level) {
  const root = pick(r, [45, 46, 48, 50]);
  const mode = pick(r, ['yu', 'shang', 'jue']);
  const p = base('city', r, {
    bpm: 84 + Math.floor(r() * 16),
    sidechain: 'pad',
    mix: { kick: { g: 0.9, pan: 0, rev: 0.05 }, snare: { g: 0.45, pan: 0.05, rev: 0.3 }, hat: { g: 0.22, pan: 0.3, rev: 0.1 },
      synthbass: { g: 0.85, pan: 0, rev: 0.05 }, pad: { g: 0.6, pan: 0, rev: 0.5 }, lead: { g: 0.75, pan: -0.1, rev: 0.45 },
      harp: { g: 0.35, pan: 0.35, rev: 0.4 }, erhu: { g: 0.7, pan: -0.2, rev: 0.45 } },
  });
  const mel = melody(r, { feel: pick(r, ['lyrical', 'lively']), lo: 4, hi: 11 });
  const leadInst = pick(r, ['lead', 'erhu']);
  mel.forEach((bar, bi) => {
    if (bi < 4) return; // intro without melody
    bar.forEach((n) => p.bars[bi].push({ t: n.t, i: leadInst, m: deg2midi(root + 12, mode, n.deg) - (leadInst === 'erhu' ? 12 : 0), d: n.d * 0.92, v: 0.8, o: { slide: n.d >= 1 && n.t % 2 === 0 ? -1 : 0 } }));
  });
  const prog = progression(r);
  const kicks = pick(r, [[0, 2.5], [0, 1.75, 2.5], [0, 0.75, 2.5, 3.25]]);
  const bassPat = pick(r, [[0, 0.75, 1.5, 2.5, 3], [0, 1.5, 2, 3.5], [0, 0.5, 1.75, 2.5, 3.25]]);
  prog.forEach((c, bi) => {
    const ch = chordDegs(c).map((d) => deg2midi(root, mode, d));
    p.bars[bi].push({ t: 0, i: 'pad', m: [...ch, deg2midi(root, mode, c + 5)], d: 4, v: 0.7 });
    for (const t of kicks) p.bars[bi].push({ t, i: 'kick', d: 0.5, v: 1 });
    for (const t of [1, 3]) p.bars[bi].push({ t, i: 'snare', d: 0.5, v: 0.85 });
    for (let t = 0; t < 4; t += 0.5) p.bars[bi].push({ t: t + (t % 1 ? 0.04 : 0), i: 'hat', d: 0.25, v: t % 1 ? 0.5 : 0.8 });
    for (const t of bassPat) p.bars[bi].push({ t, i: 'synthbass', m: deg2midi(root - 24, mode, c) + (t === 3 && r() < 0.3 ? 12 : 0), d: 0.4, v: 0.9 });
    if (bi >= 2) {
      const arp = [0, 1, 2, 3, 2, 1, 0, 1];
      arp.forEach((k, j) => p.bars[bi].push({ t: j * 0.5, i: 'harp', m: deg2midi(root + 12, mode, c + [0, 2, 3, 5][k]), d: 0.5, v: 0.6 }));
    }
  });
  return p;
}

function table(r, level) {
  const root = pick(r, [50, 52, 55, 57]);
  const mode = pick(r, ['shang', 'yu', 'zhi']);
  const p = base('table', r, {
    bpm: 96 + Math.floor(r() * 12),
    mix: { guzheng: { g: 0.5, pan: -0.25, rev: 0.3 }, erhu: { g: 0.7, pan: 0.15, rev: 0.4 }, pad: { g: 0.45, pan: 0, rev: 0.5 },
      woodblock: { g: 0.2, pan: 0.35, rev: 0.2 }, framedrum: { g: 0.45, pan: -0.1, rev: 0.2 }, bass: { g: 0.7, pan: 0, rev: 0.1 } },
  });
  const mel = melody(r, { feel: 'sparse', lo: 3, hi: 10 });
  mel.forEach((bar, bi) => {
    if (bi % 8 < 2) return;
    bar.forEach((n) => p.bars[bi].push({ t: n.t, i: 'erhu', m: deg2midi(root, mode, n.deg), d: n.d * 0.95, v: 0.7, o: { slide: n.d >= 2 ? -2 : 0 } }));
  });
  const ost = pick(r, [[0, 3, 2, 3], [0, 2, 3, 5], [0, 3, 5, 3]]);
  const prog = progression(r);
  prog.forEach((c, bi) => {
    for (let k = 0; k < 8; k++) p.bars[bi].push({ t: k * 0.5, i: 'guzheng', m: deg2midi(root - 12, mode, c + ost[k % 4]), d: 0.5, v: k % 4 === 0 ? 0.7 : 0.45 });
    p.bars[bi].push({ t: 0, i: 'bass', m: deg2midi(root - 24, mode, c), d: 2, v: 0.75 }, { t: 2.5, i: 'bass', m: deg2midi(root - 24, mode, c), d: 1, v: 0.55 });
    if (bi % 2 === 0) p.bars[bi].push({ t: 0, i: 'pad', m: chordDegs(c).map((d) => deg2midi(root, mode, d)), d: 8, v: 0.5 });
    for (const t of [0, 1, 2, 3]) p.bars[bi].push({ t, i: 'woodblock', d: 0.25, v: t === 0 ? 0.8 : 0.45 });
    if (bi >= 4) for (const t of [0, 2.5]) p.bars[bi].push({ t, i: 'framedrum', d: 0.5, v: 0.7 });
  });
  return p;
}

function demo(r, level) {
  // bright and upbeat: garden-like arpeggios over a light beat
  const p = garden(r, level);
  p.id = 'demo';
  p.bpm = 100 + Math.floor(r() * 12);
  Object.assign(p.mix, { framedrum: { g: 0.5, pan: -0.1, rev: 0.15 }, hat: { g: 0.18, pan: 0.3, rev: 0.1 }, woodblock: { g: 0.25, pan: 0.4, rev: 0.15 } });
  p.bars.forEach((bar, bi) => {
    for (let k = bar.length - 1; k >= 0; k--) if (bar[k].i === 'bird' || bar[k].i === 'water') bar.splice(k, 1);
    for (const t of [0, 1.5, 2, 3]) bar.push({ t, i: 'framedrum', d: 0.5, v: t === 0 ? 1 : 0.6 });
    for (let t = 0.5; t < 4; t += 1) bar.push({ t, i: 'hat', d: 0.25, v: 0.6 });
    if (bi % 2) bar.push({ t: 3.5, i: 'woodblock', d: 0.25, v: 0.7 });
  });
  return p;
}

function victory(r) {
  const root = 60, mode = 'gong';
  const p = base('victory', r, {
    bpm: 108, loop: false, bars: [[], [], []],
    mix: { gong: { g: 0.7, pan: 0, rev: 0.5 }, guzheng: { g: 0.6, pan: -0.2, rev: 0.4 }, strings: { g: 0.8, pan: 0, rev: 0.5 },
      dizi: { g: 0.8, pan: 0.2, rev: 0.45 }, bell: { g: 0.4, pan: 0.2, rev: 0.6 }, taiko: { g: 0.8, pan: 0, rev: 0.3 } },
  });
  p.bars[0].push({ t: 0, i: 'gong', d: 4, v: 1 }, { t: 0, i: 'taiko', d: 1, v: 1 });
  // guzheng glissando up two octaves
  for (let k = 0; k < 11; k++) p.bars[0].push({ t: 0.25 + k * 0.08, i: 'guzheng', m: deg2midi(root - 12, mode, k), d: 0.5, v: 0.6 + k * 0.02 });
  p.bars[0].push({ t: 1, i: 'strings', m: [60, 64, 67, 72], d: 7, v: 0.8 });
  const fl = [[1.5, 7, 0.5], [2, 8, 0.5], [2.5, 9, 0.5], [3, 10, 3]];
  for (const [t, d, l] of fl) p.bars[0].push({ t, i: 'dizi', m: deg2midi(root, mode, d), d: l, v: 0.85 });
  p.bars[1].push({ t: 0, i: 'taiko', d: 1, v: 0.8 }, { t: 0.5, i: 'taiko', d: 1, v: 0.9 });
  p.bars[1].push({ t: 2, i: 'bell', m: 72, d: 2, v: 0.7 }, { t: 2, i: 'bell', m: 79, d: 2, v: 0.5 });
  return p;
}

function defeat(r) {
  const root = 57, mode = 'yu';
  const p = base('defeat', r, {
    bpm: 70, loop: false, bars: [[], [], []],
    mix: { erhu: { g: 0.85, pan: 0, rev: 0.5 }, bell: { g: 0.35, pan: 0.2, rev: 0.7 }, smallgong: { g: 0.35, pan: -0.2, rev: 0.5 }, pad: { g: 0.5, pan: 0, rev: 0.6 } },
  });
  p.bars[0].push({ t: 0, i: 'pad', m: [45, 52, 57], d: 7, v: 0.6 });
  for (const [t, d, l, s] of [[0, 7, 1, 0], [1, 6, 1, 1], [2, 5, 1.5, 0], [3.5, 3, 3, -2]]) p.bars[0].push({ t, i: 'erhu', m: deg2midi(root - 12, mode, d), d: l, v: 0.8, o: { slide: s, slideTime: 0.3 } });
  p.bars[1].push({ t: 2, i: 'bell', m: 57, d: 2, v: 0.6 }, { t: 2, i: 'smallgong', m: 45, d: 2, v: 0.5 });
  return p;
}

const STYLES = { title, club, market, room, garden, city, table, demo, victory, defeat };

export const TRACK_IDS = Object.keys(STYLES);

/** Build the piece for a track and level. */
export function compose(trackId, level = 0) {
  const style = STYLES[trackId] || STYLES.title;
  const r = settings(trackId, level | 0);
  return style(r, level | 0);
}
