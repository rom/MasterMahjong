// Master Mahjong audio: procedural background music and sound effects.
//
//   import { audio } from './audio/audio.js';
//   audio.init();                          // from a user gesture
//   audio.music('garden', { level: 3 });   // each level has its own piece
//   audio.sfx('match', { combo: 2 });
//
// No audio files: every instrument is synthesised with the Web Audio API
// (see instruments.js), every piece is composed from a seed (composer.js)
// and scheduled bar by bar (engine.js). All methods are safe no-ops when
// Web Audio is unavailable.

import { settings } from '../core/settings.js';
import { bus } from '../core/bus.js';
import { Engine, Player } from './engine.js';
import { compose } from './composer.js';
import { playSfx, SFX_NAMES } from './sfx.js';

export { SFX_NAMES };

/** Music tracks. Callers show t(nameKey); name is the English fallback. */
export const TRACKS = [
  { id: 'title', nameKey: 'track.title', name: 'The Master\'s Theme', scene: null },
  { id: 'club', nameKey: 'track.club', name: 'Jade Dragon Lounge', scene: 'club' },
  { id: 'market', nameKey: 'track.market', name: 'Lantern Market Bustle', scene: 'market' },
  { id: 'room', nameKey: 'track.room', name: 'Tea in the Scholar\'s Room', scene: 'room' },
  { id: 'garden', nameKey: 'track.garden', name: 'Moon Garden Stream', scene: 'garden' },
  { id: 'city', nameKey: 'track.city', name: 'Neon Rain', scene: 'city' },
  { id: 'table', nameKey: 'track.table', name: 'Four Winds at the Table', scene: null },
  { id: 'demo', nameKey: 'track.demo', name: 'Wind Through the Tiles', scene: null },
  { id: 'victory', nameKey: 'track.victory', name: 'Victory Fanfare', scene: null, loop: false },
  { id: 'defeat', nameKey: 'track.defeat', name: 'Falling Petals', scene: null, loop: false },
];

const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
const LOOKAHEAD = 0.35; // seconds scheduled ahead
const TICK_MS = 60;
const FADE = 1.5;

let ctx = null;
let engine = null;
let player = null;
let timer = null;
let want = null; // { trackId, level } requested (also before init)
let musicOn = !!settings.get('music');
let sfxOn = !!settings.get('sound');
let musicVol = Number(settings.get('musicVolume') ?? 0.55);
let sfxVol = Number(settings.get('sfxVolume') ?? 0.8);
let userSuspended = false;
let gestureHooked = false;
const lastSfx = new Map();

// perceptual volume curve
const curve = (v) => Math.pow(Math.max(0, Math.min(1, v)), 1.6);

function applyGains(ramp) {
  if (!engine) return;
  engine.setMusicGain(musicOn ? curve(musicVol) : 0, ramp);
  engine.setSfxGain(sfxOn ? curve(sfxVol) : 0, 0.05);
}

function ensure() {
  if (engine) return true;
  if (!AC) return false;
  try {
    ctx = new AC({ latencyHint: 'interactive' });
    engine = new Engine(ctx);
    applyGains(0.01);
  } catch (e) {
    ctx = null; engine = null;
    return false;
  }
  return true;
}

function tick() {
  if (!ctx || !player) return;
  if (ctx.state !== 'running') return;
  player.schedule(ctx.currentTime + LOOKAHEAD);
  if (player.ended && player.piece.loop === false && ctx.currentTime > player.next + 4) {
    player = null;
    want = null;
  }
}

function startTimer() {
  if (timer) return;
  timer = setInterval(tick, TICK_MS);
}

function startWanted() {
  if (!engine || !want || !musicOn) return;
  if (player && player.trackId === want.trackId && player.level === want.level && !player.ended) return;
  const now = ctx.currentTime;
  if (player) player.stop(now, FADE);
  const piece = compose(want.trackId, want.level);
  player = new Player(engine, piece);
  player.warm();
  player.trackId = want.trackId;
  player.level = want.level;
  player.start(now + 0.08, player.piece.loop === false ? 0.05 : FADE);
  player.schedule(now + LOOKAHEAD);
  startTimer();
}

function hookGesture() {
  if (gestureHooked || !globalThis.document) return;
  gestureHooked = true;
  const go = () => {
    audio.unlock();
    if (ctx && ctx.state === 'running') {
      document.removeEventListener('pointerdown', go, true);
      document.removeEventListener('keydown', go, true);
      document.removeEventListener('touchend', go, true);
    }
  };
  document.addEventListener('pointerdown', go, true);
  document.addEventListener('keydown', go, true);
  document.addEventListener('touchend', go, true);
}

export const audio = {
  /** Create or resume the AudioContext. Call from a user gesture. */
  init() {
    if (!ensure()) return false;
    if (ctx.state === 'suspended' && !userSuspended && !(globalThis.document && document.hidden)) {
      ctx.resume().then(() => startWanted()).catch(() => {});
    }
    startWanted();
    return true;
  },

  unlock() { return this.init(); },

  /** Play a track; opts.level selects the per-level piece. null stops. */
  music(trackId, opts = {}) {
    if (!trackId) { this.stopMusic(); return; }
    const level = Math.max(0, Math.floor(opts.level || 0));
    if (want && want.trackId === trackId && want.level === level && player && !player.ended) return;
    want = { trackId, level };
    hookGesture();
    if (engine) startWanted();
  },

  stopMusic(fadeSec = 1) {
    want = null;
    if (player && ctx) player.stop(ctx.currentTime, fadeSec);
    player = null;
  },

  sfx(name, opts = {}) {
    if (!sfxOn || !engine || !ctx || ctx.state !== 'running') return;
    // de-bounce identical effects fired in the same instant
    const now = ctx.currentTime;
    const last = lastSfx.get(name) || 0;
    if (now - last < (name === 'typing' ? 0.035 : 0.025)) return;
    lastSfx.set(name, now);
    try { playSfx(engine, name, opts); } catch (e) { /* never break the game for a sound */ }
  },

  setMusicVolume(v) { musicVol = Math.max(0, Math.min(1, Number(v) || 0)); applyGains(0.2); },
  setSfxVolume(v) { sfxVol = Math.max(0, Math.min(1, Number(v) || 0)); applyGains(0.05); },

  setMusicEnabled(b) {
    musicOn = !!b;
    applyGains(0.6);
    if (musicOn) startWanted();
    else if (player && ctx) {
      // keep the request so turning music on resumes the same piece
      const w = want;
      player.stop(ctx.currentTime, 0.6);
      player = null;
      want = w;
    }
  },
  setSfxEnabled(b) { sfxOn = !!b; applyGains(0.05); },

  /** Lower the music under dialogue. */
  duck(on) { if (engine) engine.duck(!!on); },

  suspend() {
    userSuspended = true;
    if (ctx && ctx.state === 'running') ctx.suspend().catch(() => {});
  },
  resume() {
    userSuspended = false;
    if (ctx && !(globalThis.document && document.hidden)) ctx.resume().catch(() => {});
  },

  get current() { return want ? { ...want } : null; },

  /** The AudioContext (null before init), for diagnostics. */
  get context() { return ctx; },
};

bus.on('settings', (key, value) => {
  if (key === '*' || key === undefined) {
    musicOn = !!settings.get('music');
    sfxOn = !!settings.get('sound');
    musicVol = Number(settings.get('musicVolume') ?? 0.55);
    sfxVol = Number(settings.get('sfxVolume') ?? 0.8);
    applyGains(0.3);
    if (musicOn) startWanted();
    return;
  }
  if (key === 'music') audio.setMusicEnabled(value);
  else if (key === 'sound') audio.setSfxEnabled(value);
  else if (key === 'musicVolume') audio.setMusicVolume(value);
  else if (key === 'sfxVolume') audio.setSfxVolume(value);
});

if (globalThis.document) {
  document.addEventListener('visibilitychange', () => {
    if (!ctx) return;
    if (document.hidden) ctx.suspend().catch(() => {});
    else if (!userSuspended) ctx.resume().catch(() => {});
  });
}
