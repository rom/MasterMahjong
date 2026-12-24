// The language flags in the top right corner, and the picker in Settings.
// Flags are inline SVG (emoji flags do not render on every system).

import { h } from './dom.js';
import { settings } from '../core/settings.js';
import { bus } from '../core/bus.js';
import { LANGUAGES, getLang, t } from '../core/i18n.js';

let uid = 0;
const NS = 'http://www.w3.org/2000/svg';

const DRAW = {
  // United Kingdom (Union Jack), drawn on the usual 60×30 grid.
  en(id) {
    return `<svg viewBox="0 0 60 30" preserveAspectRatio="xMidYMid slice" xmlns="${NS}" aria-hidden="true">
      <clipPath id="${id}t"><path d="M30,15 h30 v15 z v15 h-30 z h-30 v-15 z v-15 h30 z"/></clipPath>
      <rect width="60" height="30" fill="#012169"/>
      <path d="M0,0 L60,30 M60,0 L0,30" stroke="#fff" stroke-width="6"/>
      <path d="M0,0 L60,30 M60,0 L0,30" clip-path="url(#${id}t)" stroke="#C8102E" stroke-width="4"/>
      <path d="M30,0 v30 M0,15 h60" stroke="#fff" stroke-width="10"/>
      <path d="M30,0 v30 M0,15 h60" stroke="#C8102E" stroke-width="6"/>
    </svg>`;
  },
  // Sweden, 16×10 with the cross at 5–7 / 4–6.
  sv() {
    return `<svg viewBox="0 0 16 10" preserveAspectRatio="xMidYMid slice" xmlns="${NS}" aria-hidden="true">
      <rect width="16" height="10" fill="#006AA7"/>
      <rect x="5" width="2" height="10" fill="#FECC02"/>
      <rect y="4" width="16" height="2" fill="#FECC02"/>
    </svg>`;
  },
};

/** A flag element for a language id. */
export function flag(langId) {
  const el = h('span.flag');
  const draw = DRAW[langId];
  if (draw) el.innerHTML = draw(`mmflag${++uid}`);
  else el.textContent = langId.toUpperCase();
  return el;
}

function globe() {
  const el = h('span.flag.flag-auto');
  el.innerHTML = `<svg viewBox="0 0 24 24" xmlns="${NS}" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6">
    <circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.6 2.6 3.8 5.6 3.8 9s-1.2 6.4-3.8 9c-2.6-2.6-3.8-5.6-3.8-9S9.4 5.6 12 3z"/></svg>`;
  return el;
}

function choose(id) {
  try { globalThis.mmAudio?.sfx('select'); } catch (e) { /* ignore */ }
  settings.set('lang', id);
}

/** Put the language flags in the corner, on top of the screens. CSS hides them during play. */
export function mountFlags(root) {
  const box = h('div.lang-flags', { role: 'radiogroup', 'aria-label': 'Language · Språk' }, LANGUAGES.map((l) => h('button', {
    type: 'button', role: 'radio', lang: l.id, title: l.native, 'aria-label': l.native, on: { click: () => choose(l.id) },
  }, flag(l.id))));
  // the game must not see these presses, nor lose the focus to them
  for (const ev of ['pointerdown', 'mousedown', 'keydown', 'keyup']) {
    box.addEventListener(ev, (e) => { e.stopPropagation(); if (ev === 'mousedown') e.preventDefault(); });
  }
  const mark = () => { for (const b of box.children) b.setAttribute('aria-checked', String(b.lang === getLang())); };
  bus.on('lang', mark);
  mark();
  root.append(box);
}

/** The buttons in Settings: every language, or follow the browser. */
export function languagePicker() {
  const active = settings.get('lang');
  const choices = [...LANGUAGES.map((l) => ({ id: l.id, label: l.native, icon: flag(l.id) })),
    { id: 'auto', label: t('set.lang.auto'), icon: globe() }];
  return h('div.lang-picker', { role: 'group', 'aria-label': t('set.lang') },
    choices.map((c) => h('button.lang-btn', {
      type: 'button',
      title: c.label,
      'aria-label': c.label,
      'aria-pressed': String(c.id === active),
      lang: c.id === 'auto' ? undefined : c.id,
      on: { click: () => { if (settings.get('lang') !== c.id) choose(c.id); } },
    }, c.icon, h('span.lang-name', { text: c.label }))));
}
