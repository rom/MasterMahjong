// Master Mahjong: application shell. Boots the client, owns the background
// scene, the music, the current game and the screens, and wires input.

import { settings, applyServerDefaults } from './core/settings.js';
import { bus } from './core/bus.js';
import { getLang, setLang, setFallbackLang, t, translateDom } from './core/i18n.js';
import './i18n/index.js';
import { getConfig } from './core/api.js';
import * as arcade from './core/arcade.js';
import { loadFaceFonts, clearFaceCache } from './tiles/faces.js';
import { LAYOUTS } from './solitaire/layouts.js';
import { getMode } from './solitaire/modes.js';
import { SCENES } from './core/constants.js';
import { initInput, setHandler } from './ui/input.js';
import { toast, popup } from './ui/dom.js';
import { Hud } from './ui/hud.js';
import { mountFlags } from './ui/flags.js';
import * as screens from './ui/screens.js';

/** Load a module that another part of the team owns; null if missing. */
async function optional(path) {
  try { return await import(path); } catch (e) { console.warn('optional module', path, e); return null; }
}

const app = {
  cfg: {},
  game: null,
  gameOpts: null,
  scene: null,
  sceneId: null,
  demo: false,
  mods: {},

  async boot() {
    initInput();
    this.cfg = await getConfig();
    applyServerDefaults(this.cfg);
    arcade.configure(this.cfg);
    setFallbackLang(this.cfg.lang);
    setLang(settings.get('lang'));
    translateDom(document);
    mountFlags(document.getElementById('app'));
    this.applyLook();
    const [scenes, characters, cinema, audioMod] = await Promise.all([
      optional('./scenes/index.js'), optional('./characters/index.js'), optional('./cinema/index.js'), optional('./audio/audio.js'),
    ]);
    this.mods = { scenes, characters, cinema };
    this.audio = audioMod && audioMod.audio;
    globalThis.mmAudio = this.audio || null;
    await loadFaceFonts();
    this.hud = new Hud(document.getElementById('hud'), this);
    this.setScene(settings.get('scene'));
    window.addEventListener('resize', () => this.resize());
    window.addEventListener('orientationchange', () => setTimeout(() => this.resize(), 200));
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.game && !this.demo && !this.game.over) this.pause();
    });
    bus.on('settings', (k, v) => this.onSetting(k, v));
    bus.on('lang', () => { translateDom(document); screens.relabel(); this.hud.render(); });
    // the first user gesture unlocks audio
    const unlock = () => { try { this.audio?.init(); } catch (e) { /* ignore */ } };
    window.addEventListener('pointerdown', unlock, { once: true, capture: true });
    window.addEventListener('keydown', unlock, { once: true, capture: true });
    setHandler((a, e) => this.onAction(a, e));
    document.getElementById('app').classList.remove('booting');
    this.resize();

    const params = new URLSearchParams(location.search);
    if (this.cfg.demo || params.get('demo') === '1') return this.startDemo();
    if (params.get('play')) return this.play({ mode: params.get('play') });
    const seen = sessionStorage.getItem('mm.intro');
    if (settings.get('intro') && !seen && this.mods.cinema && !arcade.inArcade && params.get('intro') !== '0') {
      sessionStorage.setItem('mm.intro', '1');
      await this.film('intro');
    }
    this.toTitle();
  },

  applyLook() {
    const root = document.documentElement;
    root.dataset.theme = settings.get('theme');
    const acc = settings.get('accent');
    if (acc) root.style.setProperty('--accent', acc); else root.style.removeProperty('--accent');
    root.classList.toggle('reduce-motion', !!settings.get('reduceMotion'));
  },

  onSetting(k, v) {
    if (['theme', 'accent', 'reduceMotion', '*'].includes(k)) this.applyLook();
    if (k === 'lang' || k === '*') {
      const before = getLang();
      setLang(settings.get('lang'));
      if (getLang() === before) screens.relabel(); // the picker in Settings shows the new choice
    }
    if (k === 'scene' && !this.game) this.setScene(v);
    if (k === 'quality' || k === 'reduceMotion') { this.scene?.setQuality?.(this.quality()); this.scene?.setReducedMotion?.(settings.reducedMotion()); }
    if (k === 'tileset' && this.game) this.game.setTileset(v);
    if (k === 'view' && this.game) this.game.setView(v);
    if ((k === 'highlightFree' || k === 'showIndices') && this.game) { if (k === 'showIndices') clearFaceCache(); this.game.setOption?.(k, v); }
  },

  quality() {
    const q = settings.get('quality');
    if (q !== 'auto') return q;
    const px = innerWidth * innerHeight * (devicePixelRatio || 1);
    const mobile = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
    return mobile ? 'medium' : px > 9e6 ? 'medium' : 'high';
  },

  setScene(id) {
    if (!SCENES.some((s) => s.id === id)) id = 'room';
    if (this.sceneId === id && this.scene) return;
    const canvas = document.getElementById('bg');
    if (this.scene) { this.scene.destroy(); this.scene = null; }
    this.sceneId = id;
    document.documentElement.dataset.scene = id;
    const mod = this.mods.scenes;
    if (mod) {
      try {
        this.scene = mod.createScene(id, canvas, { quality: this.quality(), reducedMotion: settings.reducedMotion(), seed: 7 });
        this.scene.resize(innerWidth, innerHeight, devicePixelRatio || 1);
        this.scene.start();
      } catch (e) { console.error('scene', e); this.scene = null; }
    }
    if (!this.scene) {
      // fallback backdrop
      const c = canvas.getContext('2d');
      canvas.width = innerWidth; canvas.height = innerHeight;
      const g = c.createRadialGradient(innerWidth / 2, innerHeight / 2, 10, innerWidth / 2, innerHeight / 2, Math.max(innerWidth, innerHeight) * 0.7);
      g.addColorStop(0, '#4a1c14'); g.addColorStop(1, '#0d0605');
      c.fillStyle = g; c.fillRect(0, 0, innerWidth, innerHeight);
    }
  },

  palette() {
    try { return this.mods.scenes?.sceneInfo(this.sceneId)?.palette || {}; } catch (e) { return {}; }
  },

  music(track, level) {
    try { if (this.audio) this.audio.music(track, { level }); } catch (e) { /* ignore */ }
  },

  resize() {
    this.scene?.resize(innerWidth, innerHeight, devicePixelRatio || 1);
    this.hud?.layout();
    this.game?.resize();
  },

  async film(name, opts = {}) {
    const cin = this.mods.cinema;
    if (!cin) return;
    const host = document.getElementById('cinema');
    host.hidden = false;
    this.inFilm = true;
    try {
      const f = cin.playFilm(name, host, { playerName: settings.get('name'), ...opts });
      this.filmCtl = f;
      await f.done;
    } catch (e) { console.error('film', e); }
    this.inFilm = false;
    this.filmCtl = null;
    host.hidden = true;
    host.textContent = '';
  },

  toTitle() {
    this.endGame();
    this.demo = false;
    this.setScene(settings.get('scene'));
    this.music('title');
    screens.title(this);
    this.armAttract();
  },

  /** Start the attract-mode demo after a while on the title screen. */
  armAttract() {
    clearTimeout(this.attractTimer);
    const s = Number(this.cfg.attractAfter ?? 90);
    if (!s) return;
    const reset = () => { clearTimeout(this.attractTimer); this.attractTimer = setTimeout(() => { if (screens.current() === 'title' && !this.game) this.startDemo(); }, s * 1000); };
    if (!this._attractBound) {
      this._attractBound = true;
      for (const ev of ['pointerdown', 'keydown', 'pointermove', 'wheel']) window.addEventListener(ev, () => { if (screens.current() === 'title') reset(); }, { passive: true });
    }
    reset();
  },

  /** Demo mode: the computer plays random modes, layouts and scenes until a key is pressed. */
  async startDemo() {
    clearTimeout(this.attractTimer);
    this.demo = true;
    screens.closeAll();
    const stop = (e) => {
      if (!this.demo) return;
      if (e && e.type === 'keydown' && e.repeat) return;
      this.stopDemo();
    };
    this._demoStop = stop;
    setTimeout(() => {
      window.addEventListener('keydown', stop, { capture: true });
      window.addEventListener('pointerdown', stop, { capture: true });
    }, 600);
    let round = 0;
    const next = async () => {
      if (!this.demo) return;
      round++;
      const tableRound = round % 3 === 0;
      const modes = ['solitaire', 'connect', 'triples', 'gravity', 'solitaire', 'memory'];
      const layout = LAYOUTS[Math.floor(Math.random() * (LAYOUTS.length - 2))].id;
      const scene = SCENES[Math.floor(Math.random() * SCENES.length)].id;
      const views = ['3d', '2d'];
      const tilesets = ['ivory', 'jade', 'porcelain', 'ebony', 'neon', 'lacquer', 'parchment'];
      await this.play({
        mode: tableRound ? 'table' : modes[round % modes.length], layout, scene, demo: true,
        view: views[round % 2], tileset: tilesets[round % tilesets.length], difficulty: 'hard', players: 4,
        onDemoEnd: () => setTimeout(next, 2500),
      });
    };
    if (this.mods.cinema && round === 0) { /* teaser */ await this.film('demo'); }
    if (this.demo) next();
  },

  stopDemo() {
    if (!this.demo) return;
    this.demo = false;
    window.removeEventListener('keydown', this._demoStop, { capture: true });
    window.removeEventListener('pointerdown', this._demoStop, { capture: true });
    this.filmCtl?.skip();
    document.querySelector('.demo-banner')?.remove();
    setTimeout(() => this.toTitle(), 50);
  },

  /** Build the options of a game from settings plus overrides. */
  gameConfig(over = {}) {
    const c = {
      mode: settings.get('mode'), layout: settings.get('layout'), difficulty: settings.get('difficulty'),
      view: settings.get('view'), tileset: settings.get('tileset'), ruleset: settings.get('ruleset'),
      players: settings.get('players'), matchLength: settings.get('matchLength') || 'hand', ...over,
    };
    if (!over.scene) {
      const idx = Math.max(0, LAYOUTS.findIndex((l) => l.id === c.layout));
      c.scene = settings.get('autoScene') ? SCENES[idx % SCENES.length].id : settings.get('scene');
      if (c.mode === 'table' && settings.get('autoScene')) c.scene = 'club';
    }
    c.level = Math.max(0, LAYOUTS.findIndex((l) => l.id === c.layout));
    return c;
  },

  async play(over = {}) {
    clearTimeout(this.attractTimer);
    const c = this.gameConfig(over);
    this.endGame();
    screens.closeAll();
    this.gameOpts = c;
    this.setScene(c.scene);
    const pal = this.palette();
    const stage = document.getElementById('stage');
    const onEvent = (type, data) => this.onGameEvent(type, data);
    const onEnd = (r) => this.onGameEnd(r);
    if (c.mode === 'table') {
      const mod = await optional('./table/index.js');
      if (!mod) { toast(t('ui.notAvailable')); return this.toTitle(); }
      this.game = new mod.TableGame({ container: stage, view: c.view, ruleset: c.ruleset, players: c.players, difficulty: c.difficulty,
        demo: !!c.demo, tileset: c.tileset, scene: c.scene, matchLength: c.demo ? 'hand' : c.matchLength, onEnd, onEvent, playerName: settings.get('name') });
      this.music('table', c.level);
    } else {
      const { SolitaireGame } = await import('./solitaire/game.js');
      this.game = new SolitaireGame({ container: stage, mode: c.mode, layout: c.layout, difficulty: c.difficulty, view: c.view,
        tileset: c.tileset, demo: !!c.demo, players: c.players, playerNames: c.playerNames, felt: pal.felt, feltDark: pal.feltDark, seed: c.seed, onEnd, onEvent });
      this.music(c.scene, c.level);
    }
    this.hud.show(c);
    if (c.demo) {
      document.querySelector('.demo-banner')?.remove();
      const b = document.createElement('div');
      b.className = 'demo-banner';
      b.textContent = t('ui.demo');
      const s = document.createElement('small'); s.textContent = t('ui.demoStop'); b.appendChild(s);
      document.getElementById('app').appendChild(b);
    }
    this.game.setInsets?.(this.hud.insets());
    await this.game.start();
    document.getElementById('app').classList.remove('paused');
  },

  onGameEvent(type, data) {
    if (type === 'hud') this.hud.update(data);
    else if (type === 'match' && data.points && data.at) {
      popup(`+${data.points}` + (data.combo > 1 ? `  ×${data.combo}` : ''), data.at.x, data.at.y, data.combo >= 4);
    } else if (type === 'message' && data.text) toast(data.text);
    else if (type === 'turn' && data.name) toast(t('sol.turn', { name: data.name }), 1600);
  },

  async onGameEnd(r) {
    if (this.demo) { const g = this.gameOpts; if (g && g.onDemoEnd) g.onDemoEnd(); return; }
    this.hud.hide();
    const mode = getMode(this.gameOpts.mode);
    if (r.won && this.mods.cinema && !settings.reducedMotion()) {
      this.music(null);
      await this.film('victory', { score: r.score, data: r });
    }
    this.music(r.won ? 'victory' : 'defeat');
    screens.results(this, r, mode);
  },

  endGame() {
    if (this.game) { this.game.destroy(); this.game = null; }
    this.hud?.hide();
    document.getElementById('app').classList.remove('paused');
  },

  pause() {
    if (!this.game || this.game.over || this.demo) return;
    this.game.pause();
    document.getElementById('app').classList.add('paused');
    try { this.audio?.sfx('pause'); } catch (e) { /* ignore */ }
    screens.pause(this);
  },

  resume() {
    screens.closeAll();
    document.getElementById('app').classList.remove('paused');
    this.game?.resume();
    try { this.audio?.sfx('unpause'); } catch (e) { /* ignore */ }
  },

  restart() { this.play({ ...this.gameOpts, seed: undefined }); },

  exit() { arcade.exitGame(); },

  toggleView() {
    const v = settings.get('view') === '3d' ? '2d' : '3d';
    settings.set('view', v);
    toast(v === '3d' ? t('ui.view3d') : t('ui.view2d'), 1400);
  },

  toggleMusic() {
    settings.set('music', !settings.get('music'));
    toast(settings.get('music') ? t('ui.musicOn') : t('ui.musicOff'), 1400);
  },

  fullscreen() {
    if (arcade.framed) return;
    const d = document;
    if (d.fullscreenElement) d.exitFullscreen?.(); else d.documentElement.requestFullscreen?.().catch(() => {});
  },

  /** Global actions; returns true when handled. */
  onAction(a, e) {
    if (this.inFilm) { if (['select', 'back', 'pause'].includes(a)) { this.filmCtl?.skip(); return true; } return false; }
    if (screens.handle(a, e)) return true;
    if (a === 'music') { this.toggleMusic(); return true; }
    if (a === 'fullscreen') { this.fullscreen(); return true; }
    if (this.game && !this.demo && !screens.current()) {
      if (a === 'pause' || a === 'back') { this.pause(); return true; }
      if (a === 'view') { this.toggleView(); return true; }
      if (this.game.action(a)) { this.hud.flash?.(a); return true; }
    }
    return false;
  },
};

globalThis.mmApp = app;
app.boot().catch((e) => {
  console.error(e);
  document.getElementById('app').classList.remove('booting');
});
