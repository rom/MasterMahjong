// Film sequences: the opening film, victory and defeat, chapter openers
// for each scene and an attract-mode teaser.
//
//   const film = playFilm('intro', document.body, { playerName: 'Ada' });
//   await film.done;            // resolves when it ends or is skipped
//   film.skip();                // ends it now
//
// A film is a short async script run against a Film stage: a letterboxed
// view with a camera (CSS transforms over a live scene canvas), actors
// (animated characters), particle effects, subtitles and title cards.
// Every wait() rejects once the film is skipped, so scripts simply stop.

import { createCharacter, characterInfo } from '../characters/index.js';
import { t } from '../core/i18n.js';
import { settings } from '../core/settings.js';
import { loadFaceFonts } from '../tiles/faces.js';
import { FX, tileSprite } from './fx.js';

export const FILMS = ['intro', 'victory', 'defeat', 'chapter-club', 'chapter-market', 'chapter-room', 'chapter-garden', 'chapter-city', 'demo'];

/** The character who hosts each scene. */
export const SCENE_HOSTS = { club: 'zhou', market: 'bao', room: 'master', garden: 'mei', city: 'kenta' };

const SKIP = Symbol('skip');
let scenesMod = null;
let audioMod = null;
const modsReady = Promise.all([
  import('../scenes/index.js').then((m) => { scenesMod = m; }).catch(() => {}),
  import('../audio/audio.js').then((m) => { audioMod = m.audio || m.default || null; }).catch(() => {}),
]);

function music(id) { try { audioMod && audioMod.music && audioMod.music(id); } catch (e) { /* no audio */ } }
function sfx(id) { try { audioMod && audioMod.sfx && audioMod.sfx(id); } catch (e) { /* no audio */ } }

const el = (tag, cls, parent) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (parent) parent.appendChild(e);
  return e;
};

// --- fallback backdrop if the scenes module is unavailable --------------------------

const FALLBACK = {
  club: ['#2a0d12', '#6b1d22', '#d9a441'], market: ['#120a1e', '#4a1a2a', '#ff8a3c'], room: ['#1c120a', '#5a3a20', '#e8c07a'],
  garden: ['#0a1426', '#24405a', '#f4e8c0'], city: ['#05060f', '#1a1240', '#ff2e88'],
};
function fallbackScene(id, canvas) {
  const [a, b, c] = FALLBACK[id] || FALLBACK.room;
  let w = 1, h = 1;
  const draw = () => {
    const g = canvas.getContext('2d');
    const gr = g.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, a); gr.addColorStop(1, b);
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    const rg = g.createRadialGradient(w * 0.5, h * 0.4, 0, w * 0.5, h * 0.4, h * 0.6);
    rg.addColorStop(0, c + '66'); rg.addColorStop(1, c + '00');
    g.fillStyle = rg; g.fillRect(0, 0, w, h);
  };
  return {
    start() {}, stop() {}, destroy() {},
    resize(cw, ch, dpr) { w = canvas.width = Math.round(cw * dpr); h = canvas.height = Math.round(ch * dpr); draw(); },
  };
}

// --- the stage ---------------------------------------------------------------------

class Film {
  constructor(host, opts) {
    this.opts = opts;
    this.reduced = settings.reducedMotion();
    this.over = false;
    this.timers = new Set();
    this.waiters = new Set();
    this.anims = new Set();
    this.actors = new Map();
    this.scenes = [];
    this.root = el('div', 'mm-film');
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-label', t('film.aria'));
    this.stage = el('div', 'mm-film-stage', this.root);
    this.cam = el('div', 'mm-film-cam', this.stage);
    this.doors = null;
    this.grade = el('div', 'mm-film-grade', this.stage);
    this.actorLayer = el('div', 'mm-film-actors', this.stage);
    this.fxCanvas = el('canvas', 'mm-film-fx', this.stage);
    this.titleEl = el('div', 'mm-film-title', this.stage);
    this.captionEl = el('div', 'mm-film-caption', this.stage);
    this.subEl = el('div', 'mm-film-sub', this.stage);
    el('div', 'mm-film-bar top', this.root);
    el('div', 'mm-film-bar bottom', this.root);
    this.fadeEl = el('div', 'mm-film-fade', this.root);
    if (opts.skippable !== false) {
      const sk = el('div', 'mm-film-skip', this.root);
      sk.textContent = t('film.skip');
    }
    host.appendChild(this.root);
    this.fx = new FX(this.fxCanvas, { reduced: this.reduced });
    this.onResize = () => this.resize();
    window.addEventListener('resize', this.onResize);
    this.resize();
    this.fx.start();
  }

  get W() { return this.stage.clientWidth || innerWidth; }
  get H() { return this.stage.clientHeight || innerHeight; }

  resize() {
    const dpr = Math.min(devicePixelRatio || 1, 1.5);
    const cw = this.cam.clientWidth || this.W * 1.24, ch = this.cam.clientHeight || this.H * 1.24;
    for (const s of this.scenes) { try { s.scene.resize(cw, ch, dpr); } catch (e) { /* ignore */ } }
    this.fx.resize(this.W, this.H, devicePixelRatio || 1);
    for (const a of this.actors.values()) a.c.setSize(Math.round(this.H * a.size));
  }

  // timing
  wait(ms) {
    if (this.over) return Promise.reject(SKIP);
    return new Promise((res, rej) => {
      const w = { rej };
      const id = setTimeout(() => { this.timers.delete(id); this.waiters.delete(w); res(); }, ms);
      this.timers.add(id);
      this.waiters.add(w);
    });
  }
  later(ms, fn) {
    const id = setTimeout(() => { this.timers.delete(id); if (!this.over) fn(); }, ms);
    this.timers.add(id);
  }

  // look
  fade(toBlack, ms = 900) {
    this.fadeEl.style.transitionDuration = ms + 'ms';
    this.fadeEl.style.opacity = toBlack ? 1 : 0;
    return this.wait(ms);
  }
  letterbox(on) { this.root.classList.toggle('letterbox', on); }

  setScene(id, opts = {}) {
    const canvas = el('canvas', 'mm-film-scene', this.cam);
    let scene;
    try {
      scene = scenesMod ? scenesMod.createScene(id, canvas, { quality: 'high', reducedMotion: this.reduced, seed: opts.seed || 7 }) : fallbackScene(id, canvas);
    } catch (e) {
      console.warn('film scene', id, e);
      scene = fallbackScene(id, canvas);
    }
    const entry = { id, canvas, scene };
    this.scenes.push(entry);
    const dpr = Math.min(devicePixelRatio || 1, 1.5);
    try { scene.resize(this.cam.clientWidth || this.W * 1.24, this.cam.clientHeight || this.H * 1.24, dpr); scene.start(); } catch (e) { console.warn(e); }
    if (opts.filter) canvas.style.filter = opts.filter;
    // cross-fade: the new canvas fades in over the old one, which is then dropped
    canvas.style.transitionDuration = (opts.fade ?? 1200) + 'ms';
    requestAnimationFrame(() => requestAnimationFrame(() => canvas.classList.add('on')));
    const old = this.scenes.slice(0, -1);
    this.later((opts.fade ?? 1200) + 100, () => {
      for (const o of old) { try { o.scene.destroy(); } catch (e) { /* ignore */ } o.canvas.remove(); }
      this.scenes = this.scenes.filter((s) => !old.includes(s));
    });
    return entry;
  }

  /** Move the camera: {x, y} in % of the view, z = zoom, r = roll (deg). */
  camera(from, to, ms, easing = 'cubic-bezier(.45,.05,.35,1)') {
    const tf = (p) => `translate(${p.x || 0}%, ${p.y || 0}%) scale(${p.z || 1}) rotate(${p.r || 0}deg)`;
    if (this.reduced) { this.cam.style.transform = tf(to); return; }
    const a = this.cam.animate([{ transform: tf(from) }, { transform: tf(to) }], { duration: ms, easing, fill: 'forwards' });
    this.anims.add(a);
  }

  caption(text, ms) {
    this.captionEl.textContent = text;
    this.captionEl.classList.add('show');
    this.later(ms, () => this.captionEl.classList.remove('show'));
  }

  title(html, ms, place = '') {
    this.titleEl.className = 'mm-film-title' + (place ? ' ' + place : '');
    this.titleEl.innerHTML = '';
    for (const [cls, text] of html) {
      const d = el('div', cls, this.titleEl);
      if (text !== undefined) d.textContent = text;
    }
    this.titleEl.classList.add('show');
    if (ms) this.later(ms, () => this.titleEl.classList.remove('show'));
    return this.titleEl;
  }
  hideTitle() { this.titleEl.classList.remove('show'); }

  /** Show a subtitle for a speaking character, with lip-sync. */
  async line(actorId, key, vars, ms) {
    const text = t(key, vars);
    ms = ms || Math.max(2000, Math.min(5600, 700 + text.length * 42));
    const a = this.actors.get(actorId);
    this.subEl.innerHTML = '';
    const info = characterInfo(a ? a.charId : actorId);
    this.subEl.style.setProperty('--speaker', info.color);
    const b = el('b', '', this.subEl);
    b.textContent = info.name;
    this.subEl.appendChild(document.createTextNode(text));
    this.subEl.classList.add('show');
    if (a) a.c.talk(Math.min(ms - 400, 400 + text.length * 45));
    await this.wait(ms);
    this.subEl.classList.remove('show');
    await this.wait(250);
  }

  /**
   * Bring a character on stage. x: horizontal centre (0..1), size: height
   * as a fraction of the stage height, from: 'left' | 'right' | 'below' |
   * 'fade', walk: bob while entering.
   */
  enter(charId, { x = 0.5, size = 0.66, from = 'right', ms = 1400, mood = 'neutral', mirror = false, walk = true, key } = {}) {
    const c = createCharacter(charId, { size: Math.round(this.H * size), mood, mirror });
    const wrap = el('div', 'mm-film-actor', this.actorLayer);
    wrap.appendChild(c.el);
    const w = this.H * size * 0.8;
    wrap.style.left = `calc(${(x * 100).toFixed(2)}% - ${(w / 2).toFixed(0)}px)`;
    const id = key || charId;
    this.actors.set(id, { c, wrap, size, charId });
    const off = from === 'left' ? -(x * this.W + w) : from === 'right' ? (1 - x) * this.W + w : 0;
    const frames = [];
    if (from === 'below') frames.push({ transform: `translateY(${this.H * 0.6}px)`, opacity: 1 }, { transform: 'none', opacity: 1 });
    else if (from === 'fade') frames.push({ opacity: 0, transform: 'scale(.96)' }, { opacity: 1, transform: 'none' });
    else {
      const steps = walk ? 8 : 1;
      for (let i = 0; i <= steps; i++) {
        const k = i / steps;
        const e = 1 - Math.pow(1 - k, 2);
        const bob = walk && i < steps ? -Math.abs(Math.sin(k * Math.PI * 4)) * this.H * 0.012 : 0;
        frames.push({ transform: `translate(${(off * (1 - e)).toFixed(1)}px, ${bob.toFixed(1)}px) rotate(${walk && i < steps ? (i % 2 ? 1.2 : -1.2) : 0}deg)`, offset: k });
      }
    }
    if (this.reduced) ms = 300;
    const a = wrap.animate(frames, { duration: ms, easing: from === 'fade' || from === 'below' ? 'cubic-bezier(.2,.8,.3,1)' : 'linear', fill: 'both' });
    this.anims.add(a);
    if (from === 'left') c.lookAt(1, 0); else if (from === 'right') c.lookAt(-1, 0);
    this.later(ms, () => c.lookAt(null));
    return c;
  }

  exit(id, to = 'right', ms = 900) {
    const a = this.actors.get(id);
    if (!a) return;
    const dx = to === 'left' ? -this.W : to === 'right' ? this.W : 0;
    const anim = a.wrap.animate([{ transform: 'none', opacity: 1 }, { transform: `translateX(${dx}px)`, opacity: to === 'fade' ? 0 : 1 }], { duration: ms, easing: 'cubic-bezier(.5,0,.75,0)', fill: 'forwards' });
    this.anims.add(anim);
    this.later(ms + 50, () => { a.c.destroy(); a.wrap.remove(); this.actors.delete(id); });
  }

  clearActors() { for (const id of [...this.actors.keys()]) this.exit(id, 'fade', 500); }

  showDoors() {
    this.doors = el('div', 'mm-film-doors', this.stage);
    for (const side of ['l', 'r']) {
      const d = el('div', 'mm-film-door ' + side, this.doors);
      const k = el('div', 'knocker', d);
      k.style[side === 'l' ? 'right' : 'left'] = '24px';
    }
    this.stage.insertBefore(this.doors, this.grade);
  }
  openDoors() { if (this.doors) this.doors.classList.add('open'); }

  /** Tiles fly in and land in an arc around the centre (logo). */
  tileArc(n = 11, { cy = 0.79, rx = 0.36, ry = 0.07, size = 0.075, kinds } = {}) {
    const W = this.W, H = this.H;
    const ks = kinds || ['wE', 'wS', 'rR', 'c1', 'd1', 'b1', 'rG', 'f1', 's1', 'wW', 'wN', 'rW', 'd9'];
    for (let i = 0; i < n; i++) {
      const k = i / (n - 1);
      const y1 = H * cy - Math.sin(k * Math.PI) * H * ry;
      const fromLeft = Math.random() < 0.5;
      this.fx.spawn('fly', {
        kind: ks[i % ks.length], x0: fromLeft ? -W * 0.1 : W * 1.1, y0: H * (0.2 + Math.random() * 0.8),
        x1: W * (0.5 + (k - 0.5) * rx * 2), y1,
        a1: (k - 0.5) * 0.5, size, dur: this.reduced ? 0.3 : 1.1 + Math.random() * 0.3, delay: this.reduced ? 0 : i * 0.09,
        onLand: () => { if (i % 3 === 0) sfx('click'); },
      });
    }
  }

  async run(script) {
    try {
      await modsReady;
      await loadFaceFonts();
      await this.fade(false, 700);
      await script(this);
      await this.fade(true, 700);
    } catch (e) {
      if (e !== SKIP) console.error('film', e);
    }
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.over = true;
    for (const id of this.timers) clearTimeout(id);
    for (const w of this.waiters) w.rej(SKIP);
    for (const a of this.anims) { try { a.cancel(); } catch (e) { /* ignore */ } }
    for (const a of this.actors.values()) a.c.destroy();
    for (const s of this.scenes) { try { s.scene.destroy(); } catch (e) { /* ignore */ } }
    this.fx.stop();
    this.fx.clear();
    window.removeEventListener('resize', this.onResize);
    this.root.remove();
  }
}

// --- scripts -----------------------------------------------------------------------

const SCRIPTS = {
  async intro(f, o) {
    const name = o.playerName || t('film.intro.traveller');
    music('title');
    f.letterbox(true);
    // 1. the city at night
    f.setScene('city', { fade: 10 });
    f.camera({ x: -5, y: 2, z: 1.16 }, { x: 4, y: -1, z: 1.04 }, 7200);
    const stopL = f.fx.emit('lantern', 1.6);
    await f.wait(700);
    f.caption(t('film.intro.cap1'), 3600);
    await f.wait(4000);
    // 2. the lantern market
    f.setScene('market');
    f.camera({ x: 3, y: 0, z: 1.02 }, { x: -3, y: -2, z: 1.14 }, 6500);
    stopL();
    f.fx.expire('lantern', 2);
    f.caption(t('film.intro.cap2'), 3000);
    await f.wait(600);
    const bao = f.enter('bao', { x: 0.72, size: 0.6, from: 'right', mood: 'happy', ms: 1100 });
    await f.wait(1000);
    bao.gesture('wave');
    await f.line('bao', 'film.intro.bao', { name });
    f.exit('bao', 'right');
    // 3. the club doors open
    f.setScene('club', { fade: 300 });
    f.showDoors();
    f.camera({ x: 0, y: 0, z: 1.22 }, { x: 0, y: -1, z: 1.04 }, 4600);
    await f.wait(500);
    sfx('gong');
    f.openDoors();
    f.fx.emit('dust', 6, { duration: 20 });
    await f.wait(1500);
    // 4. Master Long
    const m = f.enter('master', { x: 0.3, size: 0.72, from: 'left', ms: 1500 });
    await f.wait(1500);
    m.gesture('bow');
    m.setExpression('happy');
    await f.line('master', 'film.intro.m1', { name });
    m.gesture('fan');
    m.setExpression('smug');
    await f.line('master', 'film.intro.m2', { name });
    m.setExpression('happy');
    m.gesture('point');
    await f.line('master', 'film.intro.m3', { name });
    // 5. the title
    f.exit('master', 'fade', 700);
    f.grade.style.transition = 'background 1s'; f.grade.style.background = 'rgba(0,0,0,.55)';
    f.fx.emit('tile', 14, { duration: 1.4 });
    await f.wait(600);
    f.tileArc(11);
    await f.wait(900);
    sfx('gong');
    f.title([['han', '麻將大師'], ['rule'], ['latin', 'MASTER MAHJONG'], ['small', t('film.intro.tagline')]], 0, 'high');
    f.fx.emit('petal', 10, { duration: 6 });
    f.fx.emit('dust', 12, { duration: 6, color: '#ffe0a0' });
    await f.wait(4200);
  },

  async victory(f, o) {
    const d = o.data || {};
    const scene = d.scene || 'club';
    const who = d.character || SCENE_HOSTS[scene] || 'master';
    music('victory');
    sfx('win');
    f.letterbox(true);
    f.setScene(scene, { fade: 10 });
    f.camera({ x: 0, y: 0, z: 1.12 }, { x: 0, y: -2, z: 1.02 }, 7000);
    f.fx.onBoom = () => sfx('select');
    f.fx.emit('rocket', 1.4, { duration: 6.5, xmin: 0.42, xmax: 0.95 });
    f.fx.emit('petal', 6, { duration: 7 });
    await f.wait(500);
    const c = f.enter(who, { x: 0.22, size: 0.66, from: 'left', mood: 'laugh' });
    await f.wait(1300);
    c.gesture('cheer');
    const tt = f.title([['latin', t('film.victory.title')], ['score', '0'], ['small', o.playerName ? t('film.victory.player', { name: o.playerName }) : '']], 0, 'right');
    const scoreEl = tt.querySelector('.score');
    const target = Math.max(0, Math.round(Number(o.score) || 0));
    if (!target) scoreEl.remove();
    const t0 = performance.now();
    const count = () => {
      if (f.over || !scoreEl.isConnected) return;
      const k = Math.min(1, (performance.now() - t0) / 1600);
      scoreEl.textContent = Math.round(target * (1 - Math.pow(1 - k, 3))).toLocaleString();
      if (k < 1) requestAnimationFrame(count);
    };
    if (target) requestAnimationFrame(count);
    await f.wait(1400);
    c.setExpression('happy');
    await f.line(who, `film.victory.line${1 + Math.floor(Math.random() * 3)}`, { name: o.playerName || '' }, 3000);
    c.gesture('clap');
    await f.wait(1200);
  },

  async defeat(f, o) {
    const d = o.data || {};
    const scene = d.scene || 'room';
    const who = d.character || SCENE_HOSTS[scene] || 'master';
    music('defeat');
    sfx('lose');
    f.letterbox(true);
    f.setScene(scene, { fade: 10, filter: 'saturate(.35) brightness(.6)' });
    f.camera({ x: 0, y: -2, z: 1.02 }, { x: 0, y: 1, z: 1.1 }, 5600);
    f.fx.emit('petal', 3, { duration: 6, color: '#c9a0b0' });
    await f.wait(300);
    const c = f.enter(who, { x: 0.25, size: 0.64, from: 'fade', mood: 'sad' });
    f.title([['latin', t('film.defeat.title')], ['small', t('film.defeat.sub')]], 0, 'right');
    await f.wait(1100);
    c.gesture('shake');
    await f.line(who, 'film.defeat.line', {}, 2800);
    c.setExpression('neutral');
    c.gesture('nod');
    await f.wait(700);
  },

  async demo(f) {
    music('demo');
    f.letterbox(true);
    const shots = [['garden', 'mei', 'happy', 'wave'], ['city', 'kenta', 'smug', 'point'], ['market', 'bao', 'laugh', 'cheer'], ['club', 'zhou', 'smug', 'fan']];
    let i = 0;
    for (const [scene, who, mood, g] of shots) {
      f.setScene(scene, { fade: i ? 500 : 10 });
      const dir = i % 2 ? 1 : -1;
      f.camera({ x: dir * 4, y: 0, z: 1.14 }, { x: -dir * 3, y: -1, z: 1.04 }, 3200);
      f.clearActors();
      const c = f.enter(who, { x: i % 2 ? 0.74 : 0.26, size: 0.62, from: i % 2 ? 'right' : 'left', mood, ms: 900 });
      f.fx.emit('tile', 2.5, { duration: 2.6 });
      if (scene === 'garden') f.fx.emit('petal', 8, { duration: 3 });
      f.caption(t(`film.demo.cap${i + 1}`), 2600);
      await f.wait(1000);
      c.gesture(g);
      await f.wait(2000);
      i++;
    }
    f.clearActors();
    f.grade.style.transition = 'background .8s'; f.grade.style.background = 'rgba(0,0,0,.5)';
    f.tileArc(9, { size: 0.08 });
    await f.wait(1000);
    f.title([['han', '麻將大師'], ['rule'], ['latin', 'MASTER MAHJONG']], 0, 'high');
    const press = el('div', 'mm-film-press', f.stage);
    press.textContent = t('film.demo.press');
    f.fx.emit('dust', 10, { duration: 5, color: '#ffe0a0' });
    await f.wait(4500);
  },
};

for (const scene of ['club', 'market', 'room', 'garden', 'city']) {
  SCRIPTS['chapter-' + scene] = async (f, o) => {
    const who = SCENE_HOSTS[scene];
    music(scene);
    f.letterbox(true);
    f.setScene(scene, { fade: 10 });
    f.camera({ x: -4, y: 1, z: 1.15 }, { x: 3, y: -1, z: 1.03 }, 5600);
    if (scene === 'garden') f.fx.emit('petal', 6, { duration: 6 });
    if (scene === 'city' || scene === 'market') f.fx.emit('lantern', 1, { duration: 6 });
    if (scene === 'club' || scene === 'room') f.fx.emit('dust', 6, { duration: 6 });
    const level = o.data && o.data.level ? t('film.chapter.level', { n: o.data.level }) : t('film.chapter.kicker');
    f.title([['small', level], ['latin', t(`scene.${scene}.name`)], ['rule']], 2600, 'left');
    await f.wait(1500);
    const c = f.enter(who, { x: 0.76, size: 0.62, from: 'right', mood: 'happy', ms: 1100 });
    await f.wait(1200);
    c.gesture(who === 'master' || who === 'zhou' ? 'fan' : 'wave');
    await f.line(who, `film.chapter.${scene}`, { name: o.playerName || '' });
  };
}

/**
 * Play a film in host (an element filling the screen; the film covers the
 * viewport). opts: onEnd, skippable (default true), playerName, score,
 * data ({ scene, character, level }). Returns { done, skip }.
 */
export function playFilm(name, host = document.body, opts = {}) {
  const script = SCRIPTS[name];
  const film = new Film(host, opts);
  let finish;
  const done = new Promise((res) => { finish = res; });
  let ended = false;
  const end = () => {
    if (ended) return;
    ended = true;
    removeListeners();
    film.destroy();
    try { opts.onEnd && opts.onEnd(); } catch (e) { console.error(e); }
    finish();
  };
  const skip = () => {
    if (ended) return;
    film.over = true;
    for (const w of film.waiters) w.rej(SKIP);
    // a short fade to black, then end
    film.fadeEl.style.transitionDuration = '250ms';
    film.fadeEl.style.opacity = 1;
    setTimeout(end, 260);
  };
  const onKey = (e) => {
    if (['Escape', 'Enter', 'Space', ' ', 'NumpadEnter'].includes(e.code || e.key) || e.key === ' ') { e.preventDefault(); e.stopPropagation(); skip(); }
  };
  const onPointer = (e) => { e.preventDefault(); skip(); };
  const removeListeners = () => {
    window.removeEventListener('keydown', onKey, true);
    film.root.removeEventListener('pointerdown', onPointer);
  };
  if (opts.skippable !== false) {
    window.addEventListener('keydown', onKey, true);
    film.root.addEventListener('pointerdown', onPointer);
  }
  if (!script) { console.warn('unknown film', name); setTimeout(end, 0); return { done, skip }; }
  film.run((f) => script(f, opts)).then(end);
  return { done, skip };
}

export { tileSprite };
