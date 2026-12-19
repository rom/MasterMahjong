// Player settings, kept in localStorage. Operator defaults come from
// /api/config (applyServerDefaults) and are used until the player changes
// a value.

import { bus } from './bus.js';

const KEY = 'mastermahjong.settings.v1';

export const DEFAULT_KEYS = {
  up: ['ArrowUp', 'KeyW'],
  down: ['ArrowDown', 'KeyS'],
  left: ['ArrowLeft', 'KeyA'],
  right: ['ArrowRight', 'KeyD'],
  select: ['Space', 'Enter'],
  back: ['Escape', 'Backspace'],
  hint: ['KeyH'],
  undo: ['KeyZ', 'KeyU'],
  redo: ['KeyY'],
  shuffle: ['KeyR'],
  pause: ['KeyP'],
  view: ['KeyV'],
  rotateLeft: ['KeyQ'],
  rotateRight: ['KeyE'],
  zoomIn: ['Equal', 'NumpadAdd'],
  zoomOut: ['Minus', 'NumpadSubtract'],
  music: ['KeyM'],
  fullscreen: ['KeyF'],
  discard: ['KeyX'],
  claim: ['KeyC'],
  pass: ['KeyN'],
  win: ['KeyK'],
};

export const DEFAULTS = {
  name: '',
  lang: 'auto', // 'auto', 'en' or 'sv'
  mode: 'solitaire',
  layout: 'turtle',
  difficulty: 'normal',
  tileset: 'ivory',
  scene: 'room',
  autoScene: true, // pick the scene from the level
  view: '3d',
  theme: 'imperial',
  accent: '',
  ruleset: 'hongkong',
  players: 4,
  music: true,
  sound: true,
  musicVolume: 0.55,
  sfxVolume: 0.8,
  voice: true, // characters' speech bubbles and voice blips
  intro: true,
  animSpeed: 1, // 0.5 .. 2
  reduceMotion: false,
  quality: 'auto', // low, medium, high, auto
  highlightFree: true,
  showIndices: false,
  hints: true,
  autoShuffle: true,
  confirmQuit: true,
  showTimer: true,
  keys: DEFAULT_KEYS,
  cameraTilt: 0.5,
};

let server = {};
let values = load();

function load() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '{}');
    return v && typeof v === 'object' ? v : {};
  } catch (e) { return {}; }
}

function save() {
  try { localStorage.setItem(KEY, JSON.stringify(values)); } catch (e) { /* private mode */ }
}

export const settings = {
  get(k) {
    if (k in values) return values[k];
    if (k in server) return server[k];
    const d = DEFAULTS[k];
    return d && typeof d === 'object' ? structuredClone(d) : d;
  },
  set(k, v) {
    values[k] = v;
    save();
    bus.emit('settings', k, v);
  },
  reset(k) {
    if (k) delete values[k]; else values = {};
    save();
    bus.emit('settings', k || '*');
  },
  all() {
    const out = {};
    for (const k of Object.keys(DEFAULTS)) out[k] = this.get(k);
    return out;
  },
  /** key bindings: action -> [codes] */
  keys() { return { ...DEFAULT_KEYS, ...(values.keys || {}) }; },
  /** true when the reduced-motion preference is on (player or OS) */
  reducedMotion() {
    return !!this.get('reduceMotion') || (globalThis.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  },
};

export function applyServerDefaults(cfg) {
  server = {};
  for (const k of ['lang', 'mode', 'layout', 'difficulty', 'tileset', 'scene', 'view', 'theme', 'ruleset', 'players', 'music', 'sound', 'intro']) {
    if (cfg && cfg[k] !== undefined && cfg[k] !== '') server[k] = cfg[k];
  }
}
