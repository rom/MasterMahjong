// Animated characters of Master Mahjong.
//
//   const c = createCharacter('master', { size: 360 });
//   host.appendChild(c.el);
//   c.setExpression('happy'); await c.say('Welcome!'); await c.gesture('bow');
//
// All characters share one requestAnimationFrame ticker, which stops when
// the page is hidden or no character is alive.

import { Rig, EXPRESSIONS, GESTURES } from './rig.js';
import { DESIGNS } from './cast.js';
import { t } from '../core/i18n.js';
import { settings } from '../core/settings.js';

const META = [
  { id: 'master', color: '#d8b04e', scene: 'room' },
  { id: 'mei', color: '#d21f3c', scene: 'garden' },
  { id: 'bao', color: '#e8a04a', scene: 'market' },
  { id: 'zhou', color: '#1f9a62', scene: 'club' },
  { id: 'kenta', color: '#2ad1ff', scene: 'city' },
  { id: 'fong', color: '#b8659a', scene: 'market' },
];

/** The cast. name, title and blurb are translated on every access. */
export const CHARACTERS = META.map((m) => ({
  ...m,
  get name() { return t(`char.${m.id}.name`); },
  get title() { return t(`char.${m.id}.title`); },
  get blurb() { return t(`char.${m.id}.blurb`); },
}));

export const EXPRESSION_NAMES = Object.keys(EXPRESSIONS);
export const GESTURE_NAMES = Object.keys(GESTURES);

export function characterInfo(id) { return CHARACTERS.find((c) => c.id === id) || CHARACTERS[0]; }

// --- shared ticker ---------------------------------------------------------------

const live = new Set();
let raf = 0, last = 0;

function tick(now) {
  raf = 0;
  if (document.hidden || live.size === 0) { last = 0; return; }
  const dt = last ? Math.min(0.1, (now - last) / 1000) : 1 / 60;
  last = now;
  const reduced = settings.reducedMotion();
  for (const r of live) {
    if (!r.el.isConnected) continue;
    r.rig.reduced = reduced;
    try { r.rig.update(dt); } catch (e) { console.error(e); live.delete(r); }
  }
  raf = requestAnimationFrame(tick);
}

function ensureTicker() {
  if (!raf && live.size && !document.hidden) { last = 0; raf = requestAnimationFrame(tick); }
}
document.addEventListener('visibilitychange', ensureTicker);

// --- speech --------------------------------------------------------------------

function typeText(el, text, ms, onDone) {
  const chars = [...text];
  const per = Math.max(18, Math.min(55, (ms * 0.6) / Math.max(1, chars.length)));
  let i = 0;
  el.textContent = '';
  const id = setInterval(() => {
    i++;
    el.textContent = chars.slice(0, i).join('');
    if (i >= chars.length) { clearInterval(id); onDone && onDone(); }
  }, per);
  return () => clearInterval(id);
}

/**
 * Create a character. opts: size (px height, default 360), mirror,
 * mood (initial expression), animate (default true), portrait (head and
 * shoulders crop, for seats), bubble ('top' | 'side', default top).
 */
export function createCharacter(id, opts = {}) {
  const design = DESIGNS[id] || DESIGNS.master;
  const portrait = !!opts.portrait;
  const rig = new Rig(design, { mood: opts.mood || 'neutral', portrait });
  const el = document.createElement('div');
  el.className = 'mm-char' + (portrait ? ' mm-char-portrait' : '') + (opts.mirror ? ' mm-char-mirror' : '');
  el.dataset.character = id;
  el.style.setProperty('--char-color', characterInfo(id).color);
  el.appendChild(rig.svg);
  const bubble = document.createElement('div');
  bubble.className = 'mm-bubble' + (opts.bubble === 'side' ? ' mm-bubble-side' : '');
  bubble.setAttribute('role', 'status');
  bubble.setAttribute('aria-live', 'polite');
  const btext = document.createElement('span');
  bubble.appendChild(btext);
  el.appendChild(bubble);

  const aspect = portrait ? 228 / 232 : 400 / 500;
  const setSize = (px) => {
    el.style.height = px + 'px';
    el.style.width = Math.round(px * aspect) + 'px';
    el.style.setProperty('--char-size', px + 'px');
  };
  setSize(opts.size || 360);

  const entry = { el, rig };
  const animate = opts.animate !== false;
  if (animate) { live.add(entry); ensureTicker(); }
  else rig.update(0.016);

  let sayTimer = 0, stopType = null, sayRes = null;
  const api = {
    el, id,
    setExpression(e) { rig.setExpression(e); if (!animate) for (let i = 0; i < 60; i++) rig.update(0.05); },
    say(text, ms = 2600) {
      clearTimeout(sayTimer);
      if (stopType) stopType();
      if (sayRes) { sayRes(); sayRes = null; }
      return new Promise((res) => {
        sayRes = res;
        const voice = settings.get('voice') !== false;
        bubble.classList.add('show');
        rig.talkSeed = Math.random() * 10;
        rig.talkUntil = rig.time + (ms * 0.6) / 1000;
        if (voice) blip(id);
        stopType = typeText(btext, String(text), ms, () => { rig.talkUntil = Math.min(rig.talkUntil, rig.time + 0.15); });
        sayTimer = setTimeout(() => {
          bubble.classList.remove('show');
          rig.talkUntil = 0;
          const r = sayRes; sayRes = null; r && r();
        }, ms);
      });
    },
    hush() { clearTimeout(sayTimer); if (stopType) stopType(); bubble.classList.remove('show'); rig.talkUntil = 0; if (sayRes) { sayRes(); sayRes = null; } },
    /** Lip-sync for ms without a bubble (films show subtitles instead). */
    talk(ms = 2000) { rig.talkSeed = Math.random() * 10; rig.talkUntil = rig.time + ms / 1000; },
    gesture(gname) { return rig.playGesture(gname); },
    lookAt(x, y) {
      if (x === null || x === undefined) { rig.lookLocked = false; return; }
      rig.lookLocked = true;
      rig.lookTarget = { x: Math.max(-1, Math.min(1, x)), y: Math.max(-1, Math.min(1, y || 0)) };
    },
    setSize,
    destroy() {
      api.hush();
      live.delete(entry);
      el.remove();
    },
  };
  return api;
}

let audioMod = null;
import('../audio/audio.js').then((m) => { audioMod = m.audio || m.default || null; }).catch(() => {});
function blip(id) {
  try { audioMod && audioMod.sfx && audioMod.sfx('typing'); } catch (e) { /* no audio */ }
}

/** A card for menus: animated portrait, name and title. */
export function characterCard(id, opts = {}) {
  const info = characterInfo(id);
  const card = document.createElement('div');
  card.className = 'mm-char-card';
  card.style.setProperty('--char-color', info.color);
  const c = createCharacter(id, { size: opts.size || 150, portrait: true, mood: opts.mood || 'neutral', animate: opts.animate !== false });
  const frame = document.createElement('div');
  frame.className = 'mm-char-card-frame';
  frame.appendChild(c.el);
  const name = document.createElement('div');
  name.className = 'mm-char-card-name';
  name.textContent = info.name;
  const title = document.createElement('div');
  title.className = 'mm-char-card-title';
  title.textContent = info.title;
  card.append(frame, name, title);
  card.character = c;
  card.addEventListener('pointerenter', () => { c.setExpression('happy'); });
  card.addEventListener('pointerleave', () => { c.setExpression(opts.mood || 'neutral'); });
  return card;
}
