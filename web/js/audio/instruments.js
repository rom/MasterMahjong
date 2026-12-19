// Synthesised instruments for the procedural music and the sound effects.
//
// Plucked strings (guzheng, pipa, guqin, upright bass, harp), the piano,
// gongs, bells and all percussion are rendered once into AudioBuffers
// (Karplus-Strong and additive synthesis in plain JavaScript) and cached
// per AudioContext, so playing a note only costs a buffer source and a
// gain node. Winds and bowed strings (dizi, xiao, erhu), pads and synth
// voices are built from oscillators in real time because they need
// vibrato, slides and long sustains.
//
// Every player works on an AudioContext or an OfflineAudioContext.

export const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

// small deterministic noise for buffer synthesis (repeatable renders)
function noiseGen(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0;
    return (s / 4294967296) * 2 - 1;
  };
}

// one biquad applied to a Float32Array in place (RBJ cookbook)
function biquad(data, sr, type, freq, q, gainDb = 0) {
  const w = (2 * Math.PI * freq) / sr, cw = Math.cos(w), sw = Math.sin(w);
  const alpha = sw / (2 * q), A = Math.pow(10, gainDb / 40);
  let b0, b1, b2, a0, a1, a2;
  if (type === 'lowpass') { b0 = (1 - cw) / 2; b1 = 1 - cw; b2 = b0; a0 = 1 + alpha; a1 = -2 * cw; a2 = 1 - alpha; }
  else if (type === 'highpass') { b0 = (1 + cw) / 2; b1 = -(1 + cw); b2 = b0; a0 = 1 + alpha; a1 = -2 * cw; a2 = 1 - alpha; }
  else if (type === 'bandpass') { b0 = alpha; b1 = 0; b2 = -alpha; a0 = 1 + alpha; a1 = -2 * cw; a2 = 1 - alpha; }
  else { // peaking
    b0 = 1 + alpha * A; b1 = -2 * cw; b2 = 1 - alpha * A; a0 = 1 + alpha / A; a1 = -2 * cw; a2 = 1 - alpha / A;
  }
  b0 /= a0; b1 /= a0; b2 /= a0; a1 /= a0; a2 /= a0;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < data.length; i++) {
    const x = data[i];
    const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = x; y2 = y1; y1 = y;
    data[i] = y;
  }
}

function normalize(data, peak = 0.9) {
  let m = 0;
  for (let i = 0; i < data.length; i++) { const a = Math.abs(data[i]); if (a > m) m = a; }
  if (m > 0) { const k = peak / m; for (let i = 0; i < data.length; i++) data[i] *= k; }
}

function fadeTail(data, sr, sec = 0.05) {
  const n = Math.min(data.length, Math.floor(sr * sec));
  for (let i = 0; i < n; i++) data[data.length - 1 - i] *= i / n;
}

// pluck timbres: decay time at middle C, brightness of the excitation,
// pluck position (comb), body resonances, length
const PLUCKS = {
  guzheng: { t60: 3.2, bright: 0.55, pos: 0.18, body: [[180, 2, 3], [950, 1.5, 3], [3200, 1, 2]], len: 2.6 },
  pipa: { t60: 1.4, bright: 0.75, pos: 0.12, body: [[400, 1.5, 4], [1800, 1.2, 4]], len: 1.3 },
  guqin: { t60: 4.5, bright: 0.25, pos: 0.25, body: [[120, 2, 4], [600, 1.5, 2]], len: 3.2 },
  bass: { t60: 1.6, bright: 0.18, pos: 0.3, body: [[90, 1.5, 5], [300, 1.2, 2]], len: 1.6 },
  harp: { t60: 1.0, bright: 0.6, pos: 0.15, body: [[2500, 1, 3]], len: 1.0 },
};

const METALS = {
  gong: { f: 72, len: 5.5, ratios: [1, 1.48, 1.92, 2.36, 2.74, 3.28, 3.9, 4.6, 5.3, 6.1, 7.4], t60: 4.5, swell: 0.18, shimmer: 0.25 },
  smallgong: { f: 230, len: 2.5, ratios: [1, 1.62, 2.1, 2.84, 3.5, 4.4], t60: 2.0, swell: 0.05, shimmer: 0.15, rise: 0.06 },
  bell: { f: 392, len: 4.0, ratios: [0.5, 1, 1.183, 1.506, 2, 2.514, 2.662, 3.011, 4.166], t60: 3.6, swell: 0, shimmer: 0 },
  chime: { f: 1046, len: 2.2, ratios: [1, 2.76, 5.4, 8.93], t60: 1.8, swell: 0, shimmer: 0 },
};

export class Instruments {
  constructor(ctx) {
    this.ctx = ctx;
    this.sr = ctx.sampleRate;
    this.cache = new Map();
    this.voices = 0;
    this.maxVoices = 72;
  }

  // --- buffers ---------------------------------------------------------------------

  buf(key, seconds, fill, channels = 1) {
    let b = this.cache.get(key);
    if (b) return b;
    const len = Math.max(1, Math.floor(seconds * this.sr));
    b = this.ctx.createBuffer(channels, len, this.sr);
    fill(b, len);
    this.cache.set(key, b);
    return b;
  }

  noise() {
    return this.buf('noise', 2, (b, len) => {
      const r = noiseGen(12345);
      const d = b.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = r();
    });
  }

  /** Karplus-Strong string. Returns { buffer, rate } where rate retunes to the exact pitch. */
  pluck(type, midi) {
    const p = PLUCKS[type];
    const f = mtof(midi);
    const N = Math.max(2, Math.round(this.sr / f));
    const f0 = this.sr / (N + 0.5);
    const key = `pluck|${type}|${N}`;
    // higher notes ring shorter: shorten the buffer
    const len = Math.max(0.35, Math.min(p.len, p.len * Math.pow(261.6 / f, 0.35)));
    const buffer = this.buf(key, len, (b, L) => {
      const d = b.getChannelData(0);
      const r = noiseGen(N * 7919 + type.length);
      // excitation: lowpassed noise with a pluck-position comb
      let lp = 0;
      const a = p.bright;
      const ex = new Float32Array(N);
      for (let i = 0; i < N; i++) { lp += a * (r() - lp); ex[i] = lp; }
      const P = Math.max(1, Math.round(N * p.pos));
      for (let i = 0; i < N && i < L; i++) d[i] = ex[i] - 0.8 * ex[(i + P) % N];
      // loss per period for the wanted T60 (scaled by pitch)
      const t60 = p.t60 * Math.pow(261.6 / f0, 0.45);
      const g = Math.pow(10, -3 / (t60 * f0));
      for (let i = N; i < L; i++) d[i] = g * (0.5 * d[i - N] + 0.5 * (i - N - 1 >= 0 ? d[i - N - 1] : 0));
      for (const [bf, bq, bg] of p.body) biquad(d, this.sr, 'peaking', bf, bq, bg);
      biquad(d, this.sr, 'highpass', 40, 0.7);
      for (let i = 0; i < 32 && i < L; i++) d[i] *= i / 32;
      normalize(d, 0.85);
      fadeTail(d, this.sr, 0.08);
    });
    return { buffer, rate: f / f0 };
  }

  /** Additive piano note with inharmonic partials, two-stage decay and hammer noise. */
  pianoBuf(midi) {
    return this.buf(`piano|${midi}`, 2.6, (b, L) => {
      const d = b.getChannelData(0);
      const f = mtof(midi), sr = this.sr, B = 0.00035;
      const maxP = Math.min(14, Math.floor(9000 / f));
      for (let n = 1; n <= maxP; n++) {
        const fn = f * n * Math.sqrt(1 + B * n * n);
        const amp = Math.pow(n, -1.15);
        const fast = Math.exp(-1 / (sr * (0.25 / (1 + 0.15 * n))));
        const slow = Math.exp(-1 / (sr * Math.max(0.3, 2.4 * Math.pow(261.6 / f, 0.5) / (1 + 0.25 * n))));
        for (const det of [-0.0008, 0.0008]) {
          const w = (2 * Math.PI * fn * (1 + det)) / sr;
          const cw = Math.cos(w), sw = Math.sin(w);
          let x = 0, y = 1, e1 = 0.55, e2 = 0.45;
          for (let i = 0; i < L; i++) {
            const nx = x * cw + y * sw; y = y * cw - x * sw; x = nx;
            e1 *= fast; e2 *= slow;
            d[i] += x * amp * (e1 + e2) * 0.5;
          }
        }
      }
      const r = noiseGen(midi * 31 + 7);
      const hl = Math.floor(sr * 0.012);
      for (let i = 0; i < hl; i++) d[i] += r() * 0.12 * (1 - i / hl);
      biquad(d, sr, 'lowpass', Math.min(9000, f * 10 + 1500), 0.7);
      for (let i = 0; i < 24; i++) d[i] *= i / 24;
      normalize(d, 0.8);
      fadeTail(d, sr, 0.1);
    });
  }

  /** Inharmonic struck metal: gong, smallgong, bell, chime. */
  metalBuf(kind) {
    const s = METALS[kind];
    return this.buf(`metal|${kind}`, s.len, (b, L) => {
      const sr = this.sr;
      for (let c = 0; c < 2; c++) {
        const d = b.getChannelData(c);
        s.ratios.forEach((ra, k) => {
          const fn = s.f * ra * (1 + (c ? 0.0015 : -0.0015) * (k % 3));
          if (fn > sr / 2.2) return;
          const amp = 1 / (1 + k * 0.45);
          const t60 = s.t60 / (1 + k * 0.22);
          const dec = Math.pow(10, -3 / (t60 * sr));
          let ph = 0, e = 1;
          const rise = s.rise || 0;
          for (let i = 0; i < L; i++) {
            const t = i / sr;
            const att = s.swell > 0 ? Math.min(1, t / (s.swell * (1 + k * 0.4))) : Math.min(1, t / 0.002);
            ph += (2 * Math.PI * fn * (1 + rise * Math.min(1, t / 0.4))) / sr;
            e *= dec;
            d[i] += Math.sin(ph) * amp * e * att;
          }
        });
        if (s.shimmer) {
          const r = noiseGen(77 + c);
          let lp = 0;
          for (let i = 0; i < L; i++) { lp += 0.2 * (r() - lp); d[i] += lp * s.shimmer * Math.exp(-i / (sr * 1.2)); }
        }
        biquad(d, sr, 'highpass', 30, 0.7);
        fadeTail(d, sr, 0.3);
      }
      let m = 0;
      for (let c = 0; c < 2; c++) for (const v of b.getChannelData(c)) m = Math.max(m, Math.abs(v));
      for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < L; i++) d[i] *= 0.85 / m; }
    }, 2);
  }

  /** Percussion buffers. */
  drumBuf(kind) {
    const sr = this.sr;
    const gens = {
      kick: [0.5, (d, L) => {
        let ph = 0;
        for (let i = 0; i < L; i++) {
          const t = i / sr;
          ph += (2 * Math.PI * (48 + 110 * Math.exp(-t * 28))) / sr;
          d[i] = Math.sin(ph) * Math.exp(-t * 7);
        }
      }],
      snare: [0.35, (d, L) => {
        const r = noiseGen(3);
        let ph = 0;
        for (let i = 0; i < L; i++) {
          const t = i / sr;
          ph += (2 * Math.PI * 190) / sr;
          d[i] = r() * Math.exp(-t * 18) * 0.7 + Math.sin(ph) * Math.exp(-t * 30) * 0.5;
        }
        biquad(d, sr, 'highpass', 300, 0.7); biquad(d, sr, 'lowpass', 7000, 0.7);
      }],
      hat: [0.12, (d, L) => {
        const r = noiseGen(5);
        for (let i = 0; i < L; i++) d[i] = r() * Math.exp(-(i / sr) * 45);
        biquad(d, sr, 'highpass', 7000, 0.7); biquad(d, sr, 'peaking', 10000, 1, 6);
      }],
      ride: [0.9, (d, L) => {
        const r = noiseGen(9);
        for (let i = 0; i < L; i++) {
          const t = i / sr;
          d[i] = r() * Math.exp(-t * 5) * 0.6 + Math.sin(2 * Math.PI * 5100 * t) * 0.1 * Math.exp(-t * 4) + Math.sin(2 * Math.PI * 3400 * t) * 0.08 * Math.exp(-t * 6);
        }
        biquad(d, sr, 'highpass', 3000, 0.7);
      }],
      brush: [0.45, (d, L) => {
        const r = noiseGen(11);
        for (let i = 0; i < L; i++) {
          const t = i / sr;
          d[i] = r() * Math.min(1, t / 0.05) * Math.exp(-Math.max(0, t - 0.05) * 9);
        }
        biquad(d, sr, 'bandpass', 3500, 0.6); biquad(d, sr, 'highpass', 900, 0.7);
      }],
      woodblock: [0.18, (d, L) => {
        let p1 = 0, p2 = 0;
        for (let i = 0; i < L; i++) {
          const t = i / sr;
          p1 += (2 * Math.PI * 820) / sr; p2 += (2 * Math.PI * 1760) / sr;
          d[i] = (Math.sin(p1) * 0.8 + Math.sin(p2) * 0.35) * Math.exp(-t * 38);
        }
      }],
      framedrum: [0.7, (d, L) => {
        const r = noiseGen(13);
        let ph = 0;
        for (let i = 0; i < L; i++) {
          const t = i / sr;
          ph += (2 * Math.PI * (110 + 40 * Math.exp(-t * 20))) / sr;
          d[i] = Math.sin(ph) * Math.exp(-t * 6) + r() * Math.exp(-t * 40) * 0.25;
        }
        biquad(d, sr, 'lowpass', 2500, 0.7);
      }],
      taiko: [1.3, (d, L) => {
        const r = noiseGen(17);
        let ph = 0, ph2 = 0;
        for (let i = 0; i < L; i++) {
          const t = i / sr;
          ph += (2 * Math.PI * (58 + 30 * Math.exp(-t * 12))) / sr;
          ph2 += (2 * Math.PI * 131) / sr;
          d[i] = Math.sin(ph) * Math.exp(-t * 3.2) + Math.sin(ph2) * Math.exp(-t * 9) * 0.3 + r() * Math.exp(-t * 30) * 0.35;
        }
        biquad(d, sr, 'lowpass', 1800, 0.7);
      }],
      clack: [0.12, (d, L) => { // tile on tile
        const r = noiseGen(19);
        let p1 = 0, p2 = 0;
        for (let i = 0; i < L; i++) {
          const t = i / sr;
          p1 += (2 * Math.PI * 2350) / sr; p2 += (2 * Math.PI * 3900) / sr;
          d[i] = r() * Math.exp(-t * 160) * 0.8 + (Math.sin(p1) * 0.5 + Math.sin(p2) * 0.3) * Math.exp(-t * 70);
        }
        biquad(d, sr, 'highpass', 600, 0.7);
      }],
      thump: [0.2, (d, L) => { // tile on a wooden table
        const r = noiseGen(23);
        let p = 0;
        for (let i = 0; i < L; i++) {
          const t = i / sr;
          p += (2 * Math.PI * (180 + 120 * Math.exp(-t * 60))) / sr;
          d[i] = Math.sin(p) * Math.exp(-t * 28) * 0.9 + r() * Math.exp(-t * 120) * 0.4;
        }
        biquad(d, sr, 'lowpass', 3000, 0.7);
      }],
    };
    const [len, fill] = gens[kind];
    return this.buf(`drum|${kind}`, len, (b, L) => {
      const d = b.getChannelData(0);
      fill(d, L);
      for (let i = 0; i < 8; i++) d[i] *= i / 8;
      normalize(d, 0.9);
      fadeTail(d, sr, 0.02);
    });
  }

  reverbIR(seconds = 2.8) {
    return this.buf(`ir|${seconds}`, seconds, (b, L) => {
      const sr = this.sr;
      for (let c = 0; c < 2; c++) {
        const d = b.getChannelData(c);
        const r = noiseGen(101 + c * 17);
        let lp = 0;
        for (let i = 0; i < L; i++) {
          const t = i / sr;
          const a = 0.55 * Math.exp(-t * 2.2) + 0.06; // darker as it decays
          lp += a * (r() - lp);
          d[i] = lp * Math.exp(-t * (6.9 / seconds)) * (t < 0.008 ? t / 0.008 : 1);
        }
        for (const [ms, g] of [[11, 0.5], [19, 0.35], [29, 0.3], [41, 0.22], [57, 0.18]]) {
          const i = Math.floor(((ms + c * 3) / 1000) * sr);
          if (i < L) d[i] += g * (c ? -1 : 1) * 0.05;
        }
      }
      let e = 0;
      for (let c = 0; c < 2; c++) for (const v of b.getChannelData(c)) e += v * v;
      const k = (1 / Math.sqrt(e / 2)) * 0.6;
      for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < L; i++) d[i] *= k; }
    }, 2);
  }

  // --- voice bookkeeping ---------------------------------------------------------------

  claim() {
    if (this.voices >= this.maxVoices) return false;
    this.voices++;
    return true;
  }

  track(node) {
    node.onended = () => { this.voices = Math.max(0, this.voices - 1); };
  }

  playBuffer(buffer, time, out, { rate = 1, gain = 1, dur = 0, release = 0.08, bend = 0, bendAt = 0.12, attack = 0 } = {}) {
    if (!this.claim()) return null;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.setValueAtTime(rate, time);
    if (bend) { // guzheng style press bend after the attack
      src.playbackRate.setValueAtTime(rate, time + bendAt);
      src.playbackRate.linearRampToValueAtTime(rate * Math.pow(2, bend / 12), time + bendAt + 0.18);
    }
    const g = ctx.createGain();
    if (attack > 0) { g.gain.setValueAtTime(0, time); g.gain.linearRampToValueAtTime(gain, time + attack); }
    else g.gain.setValueAtTime(gain, time);
    src.connect(g).connect(out);
    const natural = buffer.duration / rate;
    let end = time + natural;
    if (dur > 0 && dur < natural) {
      end = time + dur + release;
      g.gain.setValueAtTime(gain, time + dur);
      g.gain.exponentialRampToValueAtTime(0.0005, end);
    }
    src.start(time);
    src.stop(end + 0.01);
    this.track(src);
    return src;
  }

  // --- players ---------------------------------------------------------------------------

  pluckNote(type, time, midi, dur, vel, out, opts = {}) {
    const { buffer, rate } = this.pluck(type, midi);
    const r = opts.slide ? rate * Math.pow(2, opts.slide / 12) : rate;
    const src = this.playBuffer(buffer, time, out, { rate: r, gain: vel, dur: opts.damp ? dur : 0, release: 0.12, bend: opts.bend || 0 });
    if (src && opts.slide) {
      src.playbackRate.setValueAtTime(r, time + 0.03);
      src.playbackRate.exponentialRampToValueAtTime(rate, time + 0.03 + (opts.slideTime || 0.15));
    }
  }

  piano(time, midi, dur, vel, out) {
    this.playBuffer(this.pianoBuf(midi), time, out, { gain: vel, dur: dur + 0.05, release: 0.25 });
  }

  metal(kind, time, midi, vel, out) {
    const rate = midi ? mtof(midi) / METALS[kind].f : 1;
    this.playBuffer(this.metalBuf(kind), time, out, { rate, gain: vel });
  }

  drum(kind, time, vel, out, rate = 1) {
    this.playBuffer(this.drumBuf(kind), time, out, { gain: vel, rate });
  }

  /** dizi (bright) or xiao (soft, breathy, low) flute. */
  flute(time, midi, dur, vel, out, opts = {}) {
    if (!this.claim()) return;
    const ctx = this.ctx;
    const xiao = !!opts.xiao;
    const f = mtof(midi);
    const osc = ctx.createOscillator(); osc.type = 'sine';
    const osc2 = ctx.createOscillator(); osc2.type = 'triangle';
    const g2 = ctx.createGain(); g2.gain.value = xiao ? 0.12 : 0.3;
    const lfo = ctx.createOscillator(); lfo.frequency.value = xiao ? 4.6 : 5.4;
    const vib = ctx.createGain();
    vib.gain.setValueAtTime(0, time);
    vib.gain.linearRampToValueAtTime(f * (xiao ? 0.006 : 0.009), time + Math.min(0.6, dur * 0.6 + 0.1));
    lfo.connect(vib); vib.connect(osc.frequency); vib.connect(osc2.frequency);
    const from = opts.slide ? f * Math.pow(2, opts.slide / 12) : f;
    for (const o of [osc, osc2]) {
      o.frequency.setValueAtTime(from, time);
      if (opts.slide) o.frequency.exponentialRampToValueAtTime(f, time + 0.12);
    }
    const amp = ctx.createGain();
    const att = xiao ? 0.09 : 0.045, rel = xiao ? 0.25 : 0.14;
    const peak = vel * (xiao ? 0.5 : 0.42);
    amp.gain.setValueAtTime(0, time);
    amp.gain.linearRampToValueAtTime(peak * 1.15, time + att);
    amp.gain.linearRampToValueAtTime(peak, time + att + 0.08);
    amp.gain.setValueAtTime(peak, time + Math.max(att + 0.08, dur));
    amp.gain.exponentialRampToValueAtTime(0.0004, time + dur + rel);
    const nz = ctx.createBufferSource(); nz.buffer = this.noise(); nz.loop = true;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f * (xiao ? 1.5 : 2.2); bp.Q.value = 1.2;
    const ng = ctx.createGain();
    const nb = vel * (xiao ? 0.1 : 0.04);
    ng.gain.setValueAtTime(0, time);
    ng.gain.linearRampToValueAtTime(vel * (xiao ? 0.35 : 0.18), time + att * 0.7);
    ng.gain.exponentialRampToValueAtTime(nb, time + att + 0.15);
    ng.gain.setValueAtTime(nb, time + Math.max(att + 0.15, dur));
    ng.gain.exponentialRampToValueAtTime(0.0003, time + dur + rel);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = xiao ? 2200 : 5000;
    osc.connect(lp); osc2.connect(g2).connect(lp);
    nz.connect(bp).connect(ng).connect(amp);
    lp.connect(amp).connect(out);
    const end = time + dur + rel + 0.02;
    for (const o of [osc, osc2, lfo]) { o.start(time); o.stop(end); }
    nz.start(time, (midi * 0.137) % 1.5); nz.stop(end);
    this.track(osc);
  }

  /** erhu: a bowed two-string fiddle with slides and deep vibrato. */
  erhu(time, midi, dur, vel, out, opts = {}) {
    if (!this.claim()) return;
    const ctx = this.ctx;
    const f = mtof(midi);
    const osc = ctx.createOscillator(); osc.type = 'sawtooth';
    const from = opts.slide ? f * Math.pow(2, opts.slide / 12) : f;
    osc.frequency.setValueAtTime(from, time);
    if (opts.slide) osc.frequency.exponentialRampToValueAtTime(f, time + (opts.slideTime || 0.14));
    const lfo = ctx.createOscillator(); lfo.frequency.value = 5.6;
    const vib = ctx.createGain();
    vib.gain.setValueAtTime(0, time + 0.12);
    vib.gain.linearRampToValueAtTime(f * 0.016, time + Math.min(0.7, 0.12 + dur * 0.6));
    lfo.connect(vib).connect(osc.frequency);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3200; lp.Q.value = 0.5;
    const f1 = ctx.createBiquadFilter(); f1.type = 'peaking'; f1.frequency.value = 820; f1.Q.value = 2; f1.gain.value = 7;
    const f2 = ctx.createBiquadFilter(); f2.type = 'peaking'; f2.frequency.value = 2300; f2.Q.value = 3; f2.gain.value = 5;
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 280;
    const amp = ctx.createGain();
    const peak = vel * 0.2;
    amp.gain.setValueAtTime(0, time);
    amp.gain.linearRampToValueAtTime(peak * 0.7, time + 0.07);
    amp.gain.linearRampToValueAtTime(peak, time + Math.min(dur, 0.35)); // bow pressure swell
    amp.gain.setValueAtTime(peak, time + Math.max(0.35, dur));
    amp.gain.exponentialRampToValueAtTime(0.0004, time + dur + 0.18);
    const nz = ctx.createBufferSource(); nz.buffer = this.noise(); nz.loop = true;
    const nbp = ctx.createBiquadFilter(); nbp.type = 'bandpass'; nbp.frequency.value = 3000; nbp.Q.value = 0.8;
    const ng = ctx.createGain(); ng.gain.value = vel * 0.05;
    nz.connect(nbp).connect(ng).connect(amp);
    osc.connect(hp).connect(f1).connect(f2).connect(lp).connect(amp).connect(out);
    const end = time + dur + 0.22;
    osc.start(time); osc.stop(end); lfo.start(time); lfo.stop(end);
    nz.start(time, (midi * 0.071) % 1.5); nz.stop(end);
    this.track(osc);
  }

  /** Warm pad chord: detuned oscillators through a slowly opening lowpass. */
  pad(time, midis, dur, vel, out, opts = {}) {
    const ctx = this.ctx;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    const bright = opts.bright || 1;
    lp.frequency.setValueAtTime(400 * bright, time);
    lp.frequency.linearRampToValueAtTime(1400 * bright, time + Math.min(dur, 2.5));
    lp.Q.value = 0.6;
    const amp = ctx.createGain();
    const att = opts.attack ?? Math.min(1.2, dur * 0.4);
    const rel = opts.release ?? 1.2;
    const peak = (vel * 0.12) / Math.sqrt(midis.length);
    amp.gain.setValueAtTime(0, time);
    amp.gain.linearRampToValueAtTime(peak, time + att);
    amp.gain.setValueAtTime(peak, time + Math.max(att, dur));
    amp.gain.exponentialRampToValueAtTime(0.0003, time + dur + rel);
    lp.connect(amp).connect(out);
    const end = time + dur + rel + 0.05;
    for (const m of midis) {
      if (!this.claim()) break;
      const f = mtof(m);
      let last = null;
      for (const det of opts.strings ? [-9, 0, 9] : [-7, 7]) {
        const o = ctx.createOscillator();
        o.type = opts.wave || 'sawtooth';
        o.frequency.value = f;
        o.detune.value = det;
        o.connect(lp);
        o.start(time); o.stop(end);
        last = o;
      }
      this.track(last);
    }
  }

  /** Synth lead (city): square + saw with glide and vibrato. */
  lead(time, midi, dur, vel, out, opts = {}) {
    if (!this.claim()) return;
    const ctx = this.ctx;
    const f = mtof(midi);
    const o = ctx.createOscillator(); o.type = 'square';
    const o2 = ctx.createOscillator(); o2.type = 'sawtooth'; o2.detune.value = 6;
    const from = opts.slide ? f * Math.pow(2, opts.slide / 12) : f;
    for (const x of [o, o2]) {
      x.frequency.setValueAtTime(from, time);
      if (opts.slide) x.frequency.exponentialRampToValueAtTime(f, time + 0.09);
    }
    const lfo = ctx.createOscillator(); lfo.frequency.value = 5.2;
    const vib = ctx.createGain();
    vib.gain.setValueAtTime(0, time); vib.gain.linearRampToValueAtTime(f * 0.01, time + 0.5);
    lfo.connect(vib); vib.connect(o.frequency); vib.connect(o2.frequency);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 4;
    lp.frequency.setValueAtTime(3500, time); lp.frequency.exponentialRampToValueAtTime(1300, time + 0.4);
    const amp = ctx.createGain();
    const pk = vel * 0.1;
    amp.gain.setValueAtTime(0, time); amp.gain.linearRampToValueAtTime(pk, time + 0.015);
    amp.gain.setValueAtTime(pk, time + Math.max(0.02, dur));
    amp.gain.exponentialRampToValueAtTime(0.0004, time + dur + 0.15);
    o.connect(lp); o2.connect(lp); lp.connect(amp).connect(out);
    const end = time + dur + 0.2;
    for (const x of [o, o2, lfo]) { x.start(time); x.stop(end); }
    this.track(o);
  }

  synthBass(time, midi, dur, vel, out) {
    if (!this.claim()) return;
    const ctx = this.ctx;
    const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = mtof(midi);
    const s = ctx.createOscillator(); s.type = 'sine'; s.frequency.value = mtof(midi - 12);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 3;
    lp.frequency.setValueAtTime(900, time); lp.frequency.exponentialRampToValueAtTime(220, time + 0.25);
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0, time); amp.gain.linearRampToValueAtTime(vel * 0.3, time + 0.008);
    amp.gain.setValueAtTime(vel * 0.3, time + dur * 0.9);
    amp.gain.exponentialRampToValueAtTime(0.0004, time + dur + 0.06);
    const sg = ctx.createGain(); sg.gain.value = 0.8;
    o.connect(lp); s.connect(sg).connect(amp); lp.connect(amp).connect(out);
    const end = time + dur + 0.08;
    o.start(time); o.stop(end); s.start(time); s.stop(end);
    this.track(o);
  }

  /** Flowing water bed for one bar: filtered noise with a wandering band. */
  water(time, dur, vel, out, seed = 1) {
    if (!this.claim()) return;
    const ctx = this.ctx;
    const src = ctx.createBufferSource(); src.buffer = this.noise(); src.loop = true;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 2.5;
    let s = (seed % 2147483646) + 1;
    const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    bp.frequency.setValueAtTime(900 + rnd() * 900, time);
    const steps = Math.max(2, Math.floor(dur * 6));
    for (let i = 1; i <= steps; i++) bp.frequency.linearRampToValueAtTime(700 + rnd() * 1800, time + (dur * i) / steps);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, time);
    g.gain.linearRampToValueAtTime(vel * 0.25, time + 0.3);
    g.gain.setValueAtTime(vel * 0.25, time + dur - 0.05);
    g.gain.linearRampToValueAtTime(0, time + dur + 0.3);
    src.connect(bp).connect(g).connect(out);
    src.start(time, rnd() * 1.5); src.stop(time + dur + 0.35);
    this.track(src);
  }

  /** A short bird call: frequency-swept sine chirps. */
  bird(time, vel, out, seed = 1) {
    if (!this.claim()) return;
    const ctx = this.ctx;
    let s = (seed * 9301 + 49297) % 233280;
    const rnd = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
    const o = ctx.createOscillator(); o.type = 'sine';
    const g = ctx.createGain(); g.gain.value = 0;
    const n = 2 + Math.floor(rnd() * 4);
    const base = 2600 + rnd() * 1800;
    let t = time;
    for (let i = 0; i < n; i++) {
      const len = 0.05 + rnd() * 0.07;
      o.frequency.setValueAtTime(base * (0.8 + rnd() * 0.3), t);
      o.frequency.exponentialRampToValueAtTime(base * (1.1 + rnd() * 0.5), t + len);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(vel * 0.08, t + 0.01);
      g.gain.linearRampToValueAtTime(0, t + len);
      t += len + 0.03 + rnd() * 0.05;
    }
    o.connect(g).connect(out);
    o.start(time); o.stop(t + 0.05);
    this.track(o);
  }
}
