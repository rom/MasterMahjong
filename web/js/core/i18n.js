// Internationalisation. English ('en') and Swedish ('sv') are built in.
//
// Strings live in catalogs, one per area of the game (web/js/i18n/*.js),
// each exporting { en: {...}, sv: {...} } and registered with
// registerStrings(). Keys are dotted ids ("menu.play"). Values may contain
// {name} placeholders, and a plural form as an object { one, other }.
//
//   t('hud.pairsLeft', { n: 12 })      -> "12 pairs left" / "12 par kvar"
//
// The language is the player's setting 'lang' ('auto' follows the browser),
// else the operator default from /api/config. Changing it emits
// bus 'lang' so open screens can re-render; elements with data-i18n are
// updated automatically by translateDom().

import { bus } from './bus.js';

export const LANGUAGES = [
  { id: 'en', name: 'English', native: 'English' },
  { id: 'sv', name: 'Swedish', native: 'Svenska' },
];

const catalogs = { en: {}, sv: {} };
let lang = 'en';
let fallback = 'en'; // the operator's default, for browsers with neither language

/** Add strings: { en: {key: value}, sv: {...} }. Later registrations win. */
export function registerStrings(cat) {
  for (const l of Object.keys(cat)) {
    if (!catalogs[l]) catalogs[l] = {};
    Object.assign(catalogs[l], cat[l]);
  }
}

/** Resolve 'auto' to a supported language. */
export function resolveLang(pref) {
  if (pref && pref !== 'auto' && catalogs[pref]) return pref;
  const nav = (globalThis.navigator && (navigator.languages || [navigator.language])) || [];
  for (const n of nav) {
    const base = String(n || '').toLowerCase().split('-')[0];
    if (catalogs[base] && LANGUAGES.some((l) => l.id === base)) return base;
  }
  return fallback;
}

/** The operator's default from /api/config. */
export function setFallbackLang(l) { fallback = catalogs[l] ? l : 'en'; }

export function setLang(pref) {
  const next = resolveLang(pref);
  if (next === lang) return;
  lang = next;
  if (globalThis.document) {
    document.documentElement.lang = lang;
    translateDom(document);
  }
  bus.emit('lang', lang);
}

export const getLang = () => lang;

/** Translate key with vars. Falls back to English, then to the key. */
export function t(key, vars) {
  let v = catalogs[lang][key];
  if (v === undefined) v = catalogs.en[key];
  if (v === undefined) return key;
  if (typeof v === 'object') {
    const n = vars && typeof vars.n === 'number' ? vars.n : 0;
    v = (n === 1 ? v.one : v.other) ?? v.other ?? '';
  }
  if (vars) v = v.replace(/\{(\w+)\}/g, (m, k) => (vars[k] !== undefined ? String(vars[k]) : m));
  return v;
}

/** true when key exists in the current or English catalog */
export const hasString = (key) => key in catalogs[lang] || key in catalogs.en;

/**
 * Update elements marked data-i18n="key" (textContent),
 * data-i18n-title, data-i18n-aria and data-i18n-placeholder.
 */
export function translateDom(root) {
  if (!root || !root.querySelectorAll) return;
  for (const el of root.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);
  for (const el of root.querySelectorAll('[data-i18n-title]')) el.title = t(el.dataset.i18nTitle);
  for (const el of root.querySelectorAll('[data-i18n-aria]')) el.setAttribute('aria-label', t(el.dataset.i18nAria));
  for (const el of root.querySelectorAll('[data-i18n-placeholder]')) el.placeholder = t(el.dataset.i18nPlaceholder);
}

/** Number formatting in the current language (1 234 in Swedish). */
export const fmtNum = (n) => new Intl.NumberFormat(lang === 'sv' ? 'sv-SE' : 'en-US').format(n);
export const fmtDate = (d) => new Intl.DateTimeFormat(lang === 'sv' ? 'sv-SE' : 'en-GB', { dateStyle: 'medium' }).format(new Date(d));
