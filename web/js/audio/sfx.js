// Sound effects, synthesised from the same instruments as the music: tile
// clacks on wood, pentatonic chimes, plucks, gongs and drums. Each effect is
// short and gentle; pitched effects stay in a pentatonic scale so they
// blend with whatever music is playing.

const PENTA = [0, 2, 4, 7, 9];
const pentaMidi = (base, step) => base + 12 * Math.floor(step / 5) + PENTA[((step % 5) + 5) % 5];

export const SFX_NAMES = [
  'click', 'select', 'deselect', 'match', 'nomatch', 'shuffle', 'hint', 'undo', 'redo', 'win', 'lose', 'combo',
  'tick', 'draw', 'discard', 'claim', 'kong', 'declare', 'deal', 'flip', 'menu', 'back', 'achievement', 'start',
  'gong', 'pause', 'unpause', 'timeup', 'typing',
];

// level trims so quiet UI ticks and big gongs sit at a similar loudness
const GAIN = {
  click: 3.2, select: 2.6, deselect: 2.6, undo: 3, redo: 3, menu: 2.2, back: 2.2, typing: 5, tick: 2,
  draw: 2, flip: 2, deal: 1.6, hint: 1.5, pause: 1.5, unpause: 1.5, nomatch: 1.3, combo: 1.2, claim: 1.4, discard: 1.3,
  shuffle: 1.3, gong: 0.7, win: 0.75, start: 0.8, timeup: 0.8, lose: 0.85, declare: 0.85,
};

/** Play effect `name` at time t (defaults to now) on the engine's sfx bus. */
export function playSfx(engine, name, opts = {}, t) {
  const ctx = engine.ctx;
  const I = engine.inst;
  t = t ?? ctx.currentTime + 0.005;
  const vol = (opts.volume ?? 1) * (GAIN[name] ?? 1);
  // per-effect output with pan and a little room reverb
  const out = ctx.createGain();
  out.gain.value = vol;
  let node = out;
  if (ctx.createStereoPanner) {
    const p = ctx.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, opts.pan || 0));
    out.connect(p);
    node = p;
  }
  node.connect(engine.sfxBus);
  node.connect(engine.sfxSend);
  setTimeout(() => { try { node.disconnect(); out.disconnect(); } catch (e) { /* gone */ } }, 9000);

  const pluck = (type, m, v, dt = 0, o) => I.pluckNote(type, t + dt, m, 0, v, out, o);
  const metal = (kind, m, v, dt = 0) => I.metal(kind, t + dt, m, v, out);
  const drum = (kind, v, dt = 0, rate = 1) => I.drum(kind, t + dt, v, out, rate);
  const clack = (v, dt = 0, rate = 1) => drum('clack', v, dt, rate);
  const thump = (v, dt = 0, rate = 1) => drum('thump', v, dt, rate);

  switch (name) {
    case 'click': clack(0.35, 0, 1.3); break;
    case 'select': clack(0.45, 0, 1.1); pluck('harp', 84, 0.25, 0.005); break;
    case 'deselect': clack(0.35, 0, 0.95); pluck('harp', 77, 0.18, 0.005); break;
    case 'match': {
      const c = Math.max(0, Math.min(12, opts.combo || 0));
      const base = pentaMidi(76, c);
      clack(0.5, 0, 1.05);
      metal('chime', base, 0.35, 0.02);
      metal('chime', pentaMidi(76, c + 2), 0.28, 0.1);
      pluck('guzheng', base - 12, 0.3, 0.02);
      break;
    }
    case 'nomatch': drum('woodblock', 0.55, 0, 0.7); drum('woodblock', 0.45, 0.11, 0.66); break;
    case 'shuffle': {
      for (let k = 0; k < 22; k++) {
        const dt = k * 0.032 + Math.sin(k * 12.9898) * 0.012 + 0.012;
        clack(0.18 + ((k * 7) % 5) * 0.05, dt, 0.85 + ((k * 13) % 7) * 0.06);
      }
      thump(0.35, 0.72);
      break;
    }
    case 'hint':
      [0, 2, 4, 5].forEach((s, k) => metal('chime', pentaMidi(84, s), 0.22 - k * 0.03, k * 0.06));
      break;
    case 'undo': pluck('guzheng', 74, 0.4, 0, { slide: 3, slideTime: 0.12 }); clack(0.2, 0, 0.9); break;
    case 'redo': pluck('guzheng', 74, 0.4, 0, { slide: -3, slideTime: 0.12 }); clack(0.2, 0, 1.1); break;
    case 'combo':
      [0, 2, 4].forEach((s, k) => pluck('pipa', pentaMidi(79 + 0, s + (opts.combo || 0) % 5), 0.45, k * 0.06));
      metal('chime', 91, 0.2, 0.18);
      break;
    case 'win':
      metal('gong', 0, 0.6);
      drum('taiko', 0.7);
      [0, 2, 4, 5, 7, 9, 10].forEach((s, k) => pluck('guzheng', pentaMidi(60, s), 0.45, 0.15 + k * 0.07));
      [72, 76, 79, 84].forEach((m, k) => metal('bell', m, 0.22, 0.7 + k * 0.02));
      break;
    case 'lose':
      [7, 5, 4, 2, 0].forEach((s, k) => pluck('guqin', pentaMidi(52, s) - 3 * 0, 0.5, k * 0.16));
      metal('smallgong', 45, 0.4, 0.8);
      break;
    case 'tick': drum('woodblock', 0.4, 0, 1.25); break;
    case 'draw': {
      // slide off the wall then a light tap
      const n = ctx.createBufferSource(); n.buffer = I.noise();
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.setValueAtTime(1800, t); bp.frequency.linearRampToValueAtTime(3200, t + 0.12); bp.Q.value = 1.5;
      const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.12, t + 0.04); g.gain.linearRampToValueAtTime(0, t + 0.13);
      n.connect(bp).connect(g).connect(out); n.start(t); n.stop(t + 0.15);
      clack(0.3, 0.13, 1.1);
      break;
    }
    case 'discard': thump(0.7, 0, 1 + (opts.pitch ? (opts.pitch - 1) * 0.1 : 0)); clack(0.55, 0.004, 0.95); break;
    case 'claim': clack(0.5); clack(0.45, 0.07); metal('bell', 79, 0.2, 0.08); break;
    case 'kong': for (let k = 0; k < 4; k++) clack(0.45, k * 0.06, 0.95 + k * 0.03); metal('smallgong', 57, 0.45, 0.26); break;
    case 'declare': drum('taiko', 0.75); [72, 76, 79].forEach((m) => metal('bell', m, 0.18, 0.03)); metal('smallgong', 60, 0.3, 0.02); break;
    case 'deal': for (let k = 0; k < 8; k++) clack(0.25 + (k % 2) * 0.1, k * 0.045, 0.9 + (k % 3) * 0.08); break;
    case 'flip': {
      const n = ctx.createBufferSource(); n.buffer = I.noise();
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.2;
      bp.frequency.setValueAtTime(800, t); bp.frequency.exponentialRampToValueAtTime(5000, t + 0.1);
      const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.18, t + 0.03); g.gain.linearRampToValueAtTime(0, t + 0.11);
      n.connect(bp).connect(g).connect(out); n.start(t); n.stop(t + 0.12);
      clack(0.3, 0.1, 1.2);
      break;
    }
    case 'menu': pluck('guzheng', 79, 0.3); pluck('guzheng', 86, 0.22, 0.06); break;
    case 'back': pluck('guzheng', 81, 0.28); pluck('guzheng', 74, 0.22, 0.06); break;
    case 'achievement':
      [0, 2, 4, 5, 7].forEach((s, k) => metal('chime', pentaMidi(79, s), 0.25, k * 0.07));
      metal('bell', 84, 0.25, 0.4);
      pluck('guzheng', 72, 0.35, 0.35);
      break;
    case 'start': metal('smallgong', 55, 0.5); drum('taiko', 0.6, 0.02); pluck('guzheng', 67, 0.35, 0.15); pluck('guzheng', 74, 0.35, 0.25); break;
    case 'gong': metal('gong', 0, 0.8); break;
    case 'pause': metal('chime', 84, 0.2); metal('chime', 79, 0.18, 0.12); break;
    case 'unpause': metal('chime', 79, 0.18); metal('chime', 84, 0.2, 0.12); break;
    case 'timeup': metal('gong', 0, 0.55); drum('taiko', 0.8); drum('taiko', 0.6, 0.3); break;
    case 'typing': {
      // a soft voiced blip; opts.pitch scales a ~520 Hz base for character voices
      const f = 520 * (opts.pitch || 1) * (1 + ((Math.floor(t * 997) % 7) - 3) * 0.025);
      const o = ctx.createOscillator(); o.type = 'triangle';
      o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 0.85, t + 0.05);
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f * 2; bp.Q.value = 2;
      const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.09, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0005, t + 0.06);
      const dry = ctx.createGain(); dry.gain.value = 0.6;
      o.connect(bp).connect(g).connect(out);
      o.connect(dry).connect(g);
      o.start(t); o.stop(t + 0.07);
      break;
    }
    default: break;
  }
}
