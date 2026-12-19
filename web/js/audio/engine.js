// The audio engine: the mixing graph (music and effect buses, reverb,
// ducking, limiter) and the music player that schedules a composed piece
// bar by bar with a look-ahead clock.
//
//   voices -> channel (gain, pan) -> track fade -> music bus -> duck -> master -> limiter -> out
//                                 \-> track reverb send -> reverb ----^
//   effects -> sfx bus -> master (and a small room reverb)
//
// Works with an AudioContext or an OfflineAudioContext (renderPiece).

import { Instruments } from './instruments.js';
import { compose } from './composer.js';

const PLUCKED = new Set(['guzheng', 'pipa', 'guqin', 'bass', 'harp']);
const DRUMS = new Set(['kick', 'snare', 'hat', 'ride', 'brush', 'woodblock', 'framedrum', 'taiko']);
const METAL = new Set(['gong', 'smallgong', 'bell', 'chime']);

// loudness trims so all instruments sit together before the mix gains
const TRIM = {
  guzheng: 0.55, pipa: 0.5, guqin: 0.6, bass: 0.75, harp: 0.4, piano: 0.45,
  kick: 0.8, snare: 0.5, hat: 0.3, ride: 0.3, brush: 0.5, woodblock: 0.45, framedrum: 0.6, taiko: 0.8,
  gong: 0.6, smallgong: 0.4, bell: 0.35, chime: 0.3,
  dizi: 1, xiao: 1, erhu: 1, lead: 1, pad: 1, strings: 1, synthbass: 1, water: 1, bird: 1,
};

// loudness of each style measured offline (RMS of a 20 s render) and
// evened out so switching scenes does not jump in volume (target ~ -17 dB)
const TRACK_GAIN = {
  title: 0.9, club: 1.05, market: 1.45, room: 1.1, garden: 0.8, city: 0.85, table: 1.6, demo: 0.8, victory: 0.75, defeat: 1.5,
};

export class Engine {
  constructor(ctx, opts = {}) {
    this.ctx = ctx;
    this.inst = new Instruments(ctx);
    if (opts.offline) this.inst.maxVoices = Infinity;
    const c = ctx;
    this.limiter = c.createDynamicsCompressor();
    this.limiter.threshold.value = -8;
    this.limiter.knee.value = 6;
    this.limiter.ratio.value = 12;
    this.limiter.attack.value = 0.003;
    this.limiter.release.value = 0.2;
    this.master = c.createGain();
    this.master.gain.value = 0.9;
    this.master.connect(this.limiter).connect(c.destination);

    this.duckGain = c.createGain();
    this.musicBus = c.createGain();
    this.musicBus.connect(this.duckGain).connect(this.master);
    this.reverb = c.createConvolver();
    this.reverb.buffer = this.inst.reverbIR(2.8);
    this.reverb.connect(this.musicBus);

    this.sfxBus = c.createGain();
    this.sfxBus.connect(this.master);
    this.sfxVerb = c.createConvolver();
    this.sfxVerb.buffer = this.inst.reverbIR(1.2);
    this.sfxSend = c.createGain();
    this.sfxSend.gain.value = 0.25;
    this.sfxSend.connect(this.sfxVerb).connect(this.sfxBus);
  }

  setMusicGain(v, ramp = 0.2) { this.ramp(this.musicBus.gain, v, ramp); }
  setSfxGain(v, ramp = 0.05) { this.ramp(this.sfxBus.gain, v, ramp); }
  duck(on) { this.ramp(this.duckGain.gain, on ? 0.4 : 1, on ? 0.25 : 0.8); }

  ramp(param, v, sec) {
    const t = this.ctx.currentTime;
    param.cancelScheduledValues(t);
    param.setValueAtTime(param.value, t);
    param.linearRampToValueAtTime(v, t + Math.max(0.005, sec));
  }
}

/** Plays one piece: schedules its bars ahead of time, loops, fades. */
export class Player {
  constructor(engine, piece) {
    this.e = engine;
    this.piece = piece;
    const ctx = engine.ctx;
    this.out = ctx.createGain();
    this.out.gain.value = 0;
    this.out.connect(engine.musicBus);
    this.wet = ctx.createGain();
    this.wet.gain.value = 0;
    this.wet.connect(engine.reverb);
    this.channels = {};
    for (const [name, m] of Object.entries(piece.mix)) {
      const g = ctx.createGain();
      g.gain.value = m.g;
      let node = g;
      if (ctx.createStereoPanner) {
        const p = ctx.createStereoPanner();
        p.pan.value = m.pan || 0;
        g.connect(p);
        node = p;
      }
      node.connect(this.out);
      const send = ctx.createGain();
      send.gain.value = m.rev || 0;
      node.connect(send).connect(this.wet);
      let input = g;
      if (piece.sidechain === name) {
        const sc = ctx.createGain();
        sc.connect(g);
        input = sc;
        this.sc = sc;
      }
      this.channels[name] = input;
    }
    this.spb = 60 / piece.bpm;
    this.barLen = this.spb * piece.bpb;
    this.bar = 0;
    this.next = 0;
    this.ended = false;
  }

  start(time, fade = 1.5) {
    this.next = time;
    const level = TRACK_GAIN[this.piece.id] ?? 1;
    const g = this.out.gain, w = this.wet.gain;
    for (const p of [g, w]) { p.setValueAtTime(0, time); p.linearRampToValueAtTime(level, time + Math.max(0.01, fade)); }
  }

  /** Schedule everything that starts before `until`. */
  schedule(until) {
    while (!this.ended && this.next < until) {
      const bars = this.piece.bars;
      if (this.bar >= bars.length) {
        if (!this.piece.loop) { this.ended = true; break; }
        this.bar = 0;
        this.pass = (this.pass || 0) + 1;
      }
      this.playBar(bars[this.bar], this.next);
      this.bar++;
      this.next += this.barLen;
    }
  }

  playBar(events, t0) {
    const swing = this.piece.swing;
    for (const ev of events) {
      let beat = ev.t;
      if (swing) {
        const f = beat % 1;
        if (Math.abs(f - 0.5) < 1e-6) beat = Math.floor(beat) + swing;
      }
      const t = t0 + beat * this.spb;
      this.play(ev, t);
    }
  }

  play(ev, t) {
    const inst = this.e.inst;
    const out = this.channels[ev.i];
    if (!out) return;
    const v = (ev.v ?? 0.8) * (TRIM[ev.i] ?? 1);
    if (!(v > 0.001)) return;
    const d = (ev.d || 1) * this.spb;
    const o = ev.o || {};
    const notes = Array.isArray(ev.m) ? ev.m : [ev.m];
    const i = ev.i;
    if (PLUCKED.has(i)) for (const m of notes) inst.pluckNote(i, t, m, d, v, out, o);
    else if (i === 'piano') for (const m of notes) inst.piano(t, m, d, v, out);
    else if (DRUMS.has(i)) {
      inst.drum(i, t, v, out);
      if (i === 'kick' && this.sc) {
        const g = this.sc.gain;
        g.setValueAtTime(1, Math.max(0, t - 0.005));
        g.linearRampToValueAtTime(0.3, t + 0.01);
        g.linearRampToValueAtTime(1, t + this.spb * 0.45);
      }
    } else if (METAL.has(i)) inst.metal(i, t, ev.m, v, out);
    else if (i === 'dizi') inst.flute(t, ev.m, d, v, out, o);
    else if (i === 'xiao') inst.flute(t, ev.m, d, v, out, { ...o, xiao: true });
    else if (i === 'erhu') inst.erhu(t, ev.m, d, v, out, o);
    else if (i === 'lead') {
      if (o.voice === 'lead_erhu') inst.erhu(t, ev.m, d, v * 1.1, out, o);
      else if (o.voice === 'lead_dizi') inst.flute(t, ev.m, d, v * 1.1, out, o);
      else if (o.voice === 'lead_piano') inst.piano(t, ev.m, d, v * 0.6, out);
      else inst.lead(t, ev.m, d, v, out, o);
    } else if (i === 'pad') inst.pad(t, notes, d, v, out);
    else if (i === 'strings') inst.pad(t, notes, d, v * 1.1, out, { strings: true, attack: Math.min(1.5, d * 0.3), bright: 1.4 });
    else if (i === 'synthbass') inst.synthBass(t, ev.m, d, v, out);
    else if (i === 'water') inst.water(t, d, v, out, o.seed || 1);
    else if (i === 'bird') inst.bird(t, v, out, o.seed || 1);
  }

  /**
   * Pre-render the string and piano buffers this piece needs, a few per
   * task, so the first bars do not stall the main thread.
   */
  warm() {
    const inst = this.e.inst;
    const jobs = new Map();
    for (const bar of this.piece.bars) for (const ev of bar) {
      const notes = Array.isArray(ev.m) ? ev.m : [ev.m];
      for (const m of notes) {
        if (typeof m !== 'number') continue;
        if (PLUCKED.has(ev.i)) jobs.set(ev.i + m, () => inst.pluck(ev.i, m));
        else if (ev.i === 'piano' || (ev.i === 'lead' && ev.o && ev.o.voice === 'lead_piano')) jobs.set('p' + m, () => inst.pianoBuf(m));
      }
      if (DRUMS.has(ev.i)) jobs.set(ev.i, () => inst.drumBuf(ev.i));
      if (METAL.has(ev.i)) jobs.set(ev.i, () => inst.metalBuf(ev.i));
    }
    const list = [...jobs.values()];
    const step = () => {
      const t0 = Date.now();
      while (list.length && Date.now() - t0 < 8) list.shift()();
      if (list.length && !this.ended) setTimeout(step, 16);
    };
    setTimeout(step, 0);
  }

  /** Fade out from `time`, then disconnect. */
  stop(time, fade = 1.5) {
    for (const p of [this.out.gain, this.wet.gain]) {
      p.cancelScheduledValues(time);
      p.setValueAtTime(p.value, time);
      p.linearRampToValueAtTime(0, time + Math.max(0.01, fade));
    }
    this.ended = true;
    const ms = (fade + 4) * 1000;
    setTimeout(() => { try { this.out.disconnect(); this.wet.disconnect(); } catch (e) { /* gone */ } }, ms);
  }

  /** Length of one pass in seconds. */
  get duration() { return this.piece.bars.length * this.barLen; }
}

/**
 * Render a track offline (tests, the dev page). Returns an AudioBuffer.
 */
export async function renderPiece(trackId, level = 0, seconds = 20, sampleRate = 44100) {
  const OAC = globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext;
  const ctx = new OAC(2, Math.ceil(seconds * sampleRate), sampleRate);
  const e = new Engine(ctx, { offline: true });
  const p = new Player(e, compose(trackId, level));
  p.start(0.05, 0.05);
  p.schedule(seconds);
  return ctx.startRendering();
}
