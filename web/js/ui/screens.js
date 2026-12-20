// Menu screens: title, game setup, settings, top 10, help, characters,
// pause and results. Screens stack in #screens; the top one receives the
// input actions. Every visible string goes through t().

import { languagePicker } from './flags.js';
import { h, clear, icon, toast } from './dom.js';
import { t, fmtNum, fmtDate } from '../core/i18n.js';
import { settings, DEFAULT_KEYS } from '../core/settings.js';
import { DIFFICULTIES, SCENES } from '../core/constants.js';
import { MODES, getMode, getLevel } from '../solitaire/modes.js';
import { LAYOUTS, build, bounds } from '../solitaire/layouts.js';
import { TILESETS } from '../tiles/tilesets.js';
import { getFace, clearFaceCache } from '../tiles/faces.js';
import { captureKey, keyName, menuNav } from './input.js';
import * as arcade from '../core/arcade.js';
import { getScores, qualifies, submitScore } from '../core/api.js';

const root = () => document.getElementById('screens');
const stack = []; // { name, el, onAction, rebuild }

export function current() { return stack.length ? stack[stack.length - 1].name : null; }

function sfx(n) { try { globalThis.mmAudio?.sfx(n); } catch (e) { /* ignore */ } }

function push(name, build, opts = {}) {
  const el = h('div.screen' + (opts.dim ? '.dim' : ''), { dataset: { screen: name } });
  const entry = { name, el, build, opts };
  entry.rebuild = () => { clear(el); el.append(build(entry)); };
  entry.rebuild();
  root().append(el);
  stack.push(entry);
  setTimeout(() => {
    const f = el.querySelector('[autofocus]') || el.querySelector('.btn.primary, .btn, button');
    if (f && !('ontouchstart' in window)) f.focus({ preventScroll: true });
  }, 30);
  return entry;
}

export function pop() {
  const e = stack.pop();
  if (!e) return;
  e.opts.onClose && e.opts.onClose();
  e.el.classList.add('leaving');
  setTimeout(() => e.el.remove(), 250);
  sfx('back');
}

export function closeAll() {
  while (stack.length) { const e = stack.pop(); e.el.remove(); }
}

/** Re-render every open screen (language change). */
export function relabel() { for (const e of stack) e.rebuild(); }

/** Route an input action to the top screen. */
export function handle(action, e) {
  const top = stack[stack.length - 1];
  if (!top) return false;
  if (top.opts.onAction && top.opts.onAction(action, e)) return true;
  if (action === 'back' || action === 'pause') {
    if (top.opts.noBack) return true;
    const b = top.el.querySelector('[data-back]');
    if (b) { b.click(); return true; }
    return true;
  }
  return menuNav(action, e);
}

function header(title, onBack) {
  return h('header',
    h('h2', { text: title }),
    h('button.icon-btn', { 'aria-label': t('ui.close'), title: t('ui.close'), dataset: { back: '1' }, on: { click: onBack || pop } }, icon('close')));
}

// --- title ---------------------------------------------------------------------

export function title(app) {
  closeAll();
  push('title', () => {
    const menu = h('div.menu',
      h('button.btn.primary', { autofocus: true, on: { click: () => { sfx('start'); setup(app); } } }, t('menu.play')),
      h('button.btn', { on: { click: () => { sfx('start'); app.play(); } } }, t('menu.quick')),
      h('button.btn', { on: { click: () => top10(app) } }, t('menu.top10')),
      h('button.btn', { on: { click: () => settingsScreen(app) } }, t('menu.settings')),
      h('button.btn', { on: { click: () => help(app) } }, t('menu.help')),
      h('button.btn', { on: { click: () => gallery(app) } }, t('menu.characters')),
      h('button.btn', { on: { click: () => app.startDemo() } }, t('menu.demo')),
      arcade.canExit() ? h('button.btn.ghost', { on: { click: () => app.exit() } }, arcade.framed ? t('menu.exitArcade') : t('menu.exit')) : null,
    );
    const left = h('div.title-left',
      h('div.logo', h('span.cjk', { text: '麻將大師' }), h('span.latin', { text: 'Master Mahjong' }), h('span.tag', { text: t('title.tagline') })),
      h('div.panel.ornate', { style: { padding: '1.2rem' } }, menu));
    const right = h('div.title-right');
    const chars = app.mods.characters;
    app._titleChar?.destroy?.(); // a rebuild (language change) replaces it
    app._titleChar = null;
    if (chars) {
      try {
        const size = Math.min(innerHeight * 0.85, 900);
        const c = chars.createCharacter('master', { size, animate: true });
        right.append(c.el);
        setTimeout(() => {
          if (app._titleChar !== c) return;
          const name = settings.get('name');
          c.setExpression?.('happy');
          c.say?.(name ? t('title.greetName', { name }) : t('title.greet'), 4200);
          c.gesture?.('wave');
        }, 1200);
        app._titleChar = c;
      } catch (e) { console.warn(e); }
    }
    return h('div.title-screen', left, right,
      h('div.title-lang', languagePicker({ compact: true })),
      h('div.title-foot', { text: `v${app.cfg.version || 'dev'} · ${t('title.foot')}` }));
  }, { noBack: true, onClose: () => { app._titleChar?.destroy?.(); } });
}

// --- setup ------------------------------------------------------------------------

function layoutThumb(id, w = 220, hgt = 138) {
  const c = document.createElement('canvas');
  const dpr = Math.min(2, devicePixelRatio || 1);
  c.width = w * dpr; c.height = hgt * dpr;
  const x = c.getContext('2d');
  x.scale(dpr, dpr);
  const pos = build(id);
  const b = bounds(pos);
  const s = Math.min((w - 16) / (b.w / 2 + b.d * 0.1), (hgt - 16) / ((b.h / 2) * 1.33 + b.d * 0.1));
  const ox = (w - (b.w / 2) * s) / 2, oy = (hgt - (b.h / 2) * s * 1.33) / 2;
  pos.sort((a, c2) => a.z - c2.z || a.y - c2.y || a.x - c2.x);
  for (const p of pos) {
    const px = ox + (p.x / 2) * s - p.z * s * 0.1, py = oy + (p.y / 2) * s * 1.33 - p.z * s * 0.1;
    x.fillStyle = '#1f7a4c'; x.fillRect(px + s * 0.1, py + s * 0.1, s * 0.94, s * 1.28);
    const shade = 225 + p.z * 6;
    x.fillStyle = `rgb(${shade},${shade - 8},${shade - 30})`;
    x.fillRect(px, py, s * 0.94, s * 1.28);
    x.strokeStyle = 'rgba(0,0,0,.35)'; x.lineWidth = 0.6; x.strokeRect(px, py, s * 0.94, s * 1.28);
  }
  return c;
}

export function setup(app) {
  const st = {
    mode: settings.get('mode'), difficulty: settings.get('difficulty'), layout: settings.get('layout'),
    scene: settings.get('scene'), autoScene: settings.get('autoScene'), ruleset: settings.get('ruleset'),
    players: settings.get('players'), matchLength: settings.get('matchLength') || 'hand', view: settings.get('view'),
  };
  let rulesets = null;
  import('../table/rules/index.js').then((m) => { rulesets = m.RULESETS; entry.rebuild(); }).catch(() => {});
  const entry = push('setup', (en) => {
    const mode = getMode(st.mode);
    const cards = (items, key, render) => h('div.cards' + (key === 'layout' ? '.small' : ''), items.map((it) => {
      const b = h('button.card' + (st[key] === it.id ? '.on' : ''), { on: { click: () => { st[key] = it.id; sfx('select'); en.rebuild(); const f = en.el.querySelector(`[data-id="${it.id}"][data-key="${key}"]`); f && f.focus(); } }, dataset: { id: it.id, key } }, ...render(it));
      return b;
    }));
    const body = h('div.body');
    body.append(h('h3', { text: t('setup.mode') }),
      cards(MODES, 'mode', (m) => [h('span.icon', { text: m.icon }), h('span.name', { text: t('mode.' + m.id) }), h('span.desc', { text: t('mode.' + m.id + '.desc') })]));
    body.append(h('h3', { text: t('setup.difficulty') }), h('div.pills', DIFFICULTIES.map((d, i) =>
      h('button.pill' + (st.difficulty === d.id ? '.on' : ''), { on: { click: () => { st.difficulty = d.id; sfx('select'); en.rebuild(); } } },
        t('diff.' + d.id), h('span.lvl', { text: '●'.repeat(i + 1) })))));
    body.append(h('p.muted', { text: mode.id === 'table' ? t('diff.table.' + st.difficulty) : t('diff.sol', describeLevel(st.difficulty)) }));
    if (mode.board === 'stack') {
      body.append(h('h3', { text: t('setup.layout') }), cards(LAYOUTS, 'layout', (l) => [layoutThumb(l.id), h('span.name', { text: t('layout.' + l.id) }),
        h('span.meta', { text: `${build(l.id, mode.group).length} ${t('setup.tiles')} · ${'★'.repeat(l.level)}` })]));
    }
    if (mode.id === 'table') {
      body.append(h('h3', { text: t('setup.rules') }));
      if (rulesets) {
        body.append(cards(rulesets, 'ruleset', (r) => [h('span.name', { text: t('table.rules.' + r.id) !== 'table.rules.' + r.id ? t('table.rules.' + r.id) : r.name }),
          h('span.desc', { text: t('table.rules.' + r.id + '.desc') !== 'table.rules.' + r.id + '.desc' ? t('table.rules.' + r.id + '.desc') : (r.description || '') })]));
      }
      body.append(h('h3', { text: t('setup.players') }), h('div.pills', [2, 3, 4].map((n) =>
        h('button.pill' + (st.players === n ? '.on' : ''), { on: { click: () => { st.players = n; en.rebuild(); } } }, t('setup.nPlayers', { n })))));
      body.append(h('h3', { text: t('setup.match') }), h('div.pills', ['hand', 'east', 'full'].map((m) =>
        h('button.pill' + (st.matchLength === m ? '.on' : ''), { on: { click: () => { st.matchLength = m; en.rebuild(); } } }, t('setup.match.' + m)))));
    }
    if (mode.race) {
      body.append(h('h3', { text: t('setup.players') }), h('div.pills', [2, 3, 4].map((n) =>
        h('button.pill' + (st.players === n ? '.on' : ''), { on: { click: () => { st.players = n; en.rebuild(); } } }, t('setup.nPlayers', { n })))),
      h('p.muted', { text: t('setup.raceInfo') }));
    }
    body.append(h('h3', { text: t('setup.scene') }), h('div.pills',
      h('button.pill' + (st.autoScene ? '.on' : ''), { on: { click: () => { st.autoScene = true; en.rebuild(); } } }, t('setup.sceneAuto')),
      SCENES.map((s) => h('button.pill' + (!st.autoScene && st.scene === s.id ? '.on' : ''), { on: { click: () => { st.autoScene = false; st.scene = s.id; app.setScene(s.id); en.rebuild(); } } },
        sceneName(app, s.id)))));
    body.append(h('h3', { text: t('setup.view') }), h('div.pills', ['3d', '2d'].map((v) =>
      h('button.pill' + (st.view === v ? '.on' : ''), { on: { click: () => { st.view = v; en.rebuild(); } } }, v.toUpperCase()))));
    const start = () => {
      for (const k of ['mode', 'difficulty', 'layout', 'scene', 'autoScene', 'ruleset', 'players', 'matchLength', 'view']) settings.set(k, st[k]);
      sfx('start');
      app.play();
    };
    return h('div.sheet.panel.ornate', header(t('setup.title')), body,
      h('footer', h('button.btn.ghost', { dataset: { back: '1' }, on: { click: pop } }, t('ui.back')),
        h('button.btn.primary', { on: { click: start } }, t('setup.start'))));
  }, { dim: true });
}

function describeLevel(id) {
  const l = getLevel(id);
  const n = (v) => (v === Infinity ? '∞' : String(v));
  return { hints: n(l.hints), shuffles: n(l.shuffles), undo: n(l.undo), solvable: l.solvable ? t('ui.yes') : t('ui.no') };
}

function sceneName(app, id) {
  const k = 'scene.' + id + '.name';
  const v = t(k);
  return v === k ? (SCENES.find((s) => s.id === id)?.name || id) : v;
}

// --- settings -----------------------------------------------------------------------

export function settingsScreen(app, tab = 'general') {
  let cur = tab;
  push('settings', (en) => {
    const tabs = ['general', 'display', 'audio', 'controls', 'gameplay'];
    const tabBar = h('div.tabs', tabs.map((id) => h('button.tab' + (cur === id ? '.on' : ''), { on: { click: () => { cur = id; en.rebuild(); } } }, t('set.tab.' + id))));
    const body = h('div.body');
    const row = (label, hint, control) => h('div.row', h('div.label', h('span', { text: label }), hint ? h('span.hint', { text: hint }) : null), control);
    const sw = (k) => {
      const input = h('input', { type: 'checkbox', 'aria-label': t('set.' + k) });
      input.checked = !!settings.get(k);
      input.addEventListener('change', () => settings.set(k, input.checked));
      return h('span.switch', input, h('i'));
    };
    const select = (k, opts, after) => {
      const s = h('select', { 'aria-label': t('set.' + k), on: { change: () => { const v = typeof settings.get(k) === 'number' ? Number(s.value) : s.value; settings.set(k, v); after && after(v); } } },
        opts.map(([v, label]) => h('option', { value: v, text: label })));
      s.value = String(settings.get(k));
      return s;
    };
    const range = (k, min, max, step) => {
      const r = h('input', { type: 'range', min, max, step, 'aria-label': t('set.' + k) });
      r.value = settings.get(k);
      r.addEventListener('input', () => settings.set(k, Number(r.value)));
      return r;
    };
    if (cur === 'general') {
      const name = h('input', { type: 'text', maxLength: 16, value: settings.get('name') || '', placeholder: t('set.namePh'), 'aria-label': t('set.name') });
      name.addEventListener('change', () => settings.set('name', name.value.trim().slice(0, 16)));
      body.append(
        row(t('set.lang'), t('set.lang.hint'), languagePicker({ auto: true })),
        row(t('set.name'), t('set.name.hint'), name),
        row(t('set.difficulty'), null, select('difficulty', DIFFICULTIES.map((d) => [d.id, t('diff.' + d.id)]))),
        row(t('set.intro'), t('set.intro.hint'), sw('intro')),
        row(t('set.confirmQuit'), null, sw('confirmQuit')),
        row(t('set.reset'), t('set.reset.hint'), h('button.btn.small', { on: { click: () => { settings.reset(); toast(t('set.resetDone')); en.rebuild(); } } }, t('set.resetBtn'))),
      );
    }
    if (cur === 'display') {
      const themes = ['imperial', 'jade', 'sakura', 'midnight', 'neon', 'ink', 'contrast'];
      const accent = h('input', { type: 'color', value: settings.get('accent') || '#e8b84a', 'aria-label': t('set.accent') });
      accent.addEventListener('input', () => settings.set('accent', accent.value));
      body.append(
        row(t('set.theme'), null, select('theme', themes.map((id) => [id, t('theme.' + id)]))),
        row(t('set.accent'), t('set.accent.hint'), h('span', accent, ' ', h('button.btn.small', { on: { click: () => { settings.set('accent', ''); en.rebuild(); } } }, t('set.default')))),
        row(t('set.view'), t('set.view.hint'), select('view', [['3d', '3D'], ['2d', '2D']])),
        row(t('set.scene'), null, select('scene', SCENES.map((s) => [s.id, sceneName(app, s.id)]), (v) => app.setScene(v))),
        row(t('set.autoScene'), t('set.autoScene.hint'), sw('autoScene')),
        row(t('set.quality'), t('set.quality.hint'), select('quality', ['auto', 'high', 'medium', 'low'].map((q) => [q, t('set.quality.' + q)]))),
        row(t('set.animSpeed'), null, range('animSpeed', 0.5, 2, 0.25)),
        row(t('set.reduceMotion'), t('set.reduceMotion.hint'), sw('reduceMotion')),
        row(t('set.cameraTilt'), t('set.cameraTilt.hint'), range('cameraTilt', 0, 1, 0.05)),
        row(t('set.showIndices'), t('set.showIndices.hint'), sw('showIndices')),
      );
      body.append(h('h3', { text: t('set.tileset') }));
      body.append(h('div.cards', TILESETS.map((ts) => {
        const prev = h('div.tileset-preview', ['d1', 'b1', 'c5', 'wE', 'rR', 'f1'].map((k) => {
          const src = getFace(ts.id, k, 96);
          const c = document.createElement('canvas'); c.width = src.width; c.height = src.height;
          c.getContext('2d').drawImage(src, 0, 0);
          return c;
        }));
        return h('button.card' + (settings.get('tileset') === ts.id ? '.on' : ''), { on: { click: () => { settings.set('tileset', ts.id); clearFaceCache(); en.rebuild(); } } },
          prev, h('span.name', { text: t('tileset.' + ts.id) }), h('span.desc', { text: t('tileset.' + ts.id + '.desc') }));
      })));
    }
    if (cur === 'audio') {
      body.append(
        row(t('set.music'), t('set.music.hint'), sw('music')),
        row(t('set.musicVolume'), null, range('musicVolume', 0, 1, 0.05)),
        row(t('set.sound'), null, sw('sound')),
        row(t('set.sfxVolume'), null, range('sfxVolume', 0, 1, 0.05)),
        row(t('set.voice'), t('set.voice.hint'), sw('voice')),
      );
    }
    if (cur === 'controls') {
      const keys = settings.keys();
      const km = h('div.keymap');
      for (const action of Object.keys(DEFAULT_KEYS)) {
        const caps = h('span', { style: { display: 'inline-flex', gap: '.3rem', flexWrap: 'wrap' } });
        (keys[action] || []).forEach((code, i) => {
          caps.append(h('button.keycap', { title: t('set.keys.remove'), on: { click: () => {
            const k = settings.keys(); k[action] = k[action].filter((_, j) => j !== i); settings.set('keys', k); en.rebuild();
          } } }, keyName(code)));
        });
        const add = h('button.keycap.add', { title: t('set.keys.add') }, '+');
        add.addEventListener('click', () => {
          add.classList.add('listening'); add.textContent = t('set.keys.press');
          captureKey((code) => {
            const k = settings.keys();
            // a key belongs to one action only
            for (const a of Object.keys(k)) k[a] = k[a].filter((c) => c !== code);
            k[action] = [...(k[action] || []), code].slice(-3);
            settings.set('keys', k);
            en.rebuild();
          });
        });
        caps.append(add);
        km.append(h('div.row', h('span.label', { text: t('act.' + action) }), caps));
      }
      body.append(h('p.muted', { text: t('set.keys.info') }), km,
        h('p', h('button.btn.small', { on: { click: () => { settings.reset('keys'); en.rebuild(); } } }, t('set.keys.reset'))),
        h('p.muted', { text: t('set.pad.info') }));
    }
    if (cur === 'gameplay') {
      body.append(
        row(t('set.highlightFree'), t('set.highlightFree.hint'), sw('highlightFree')),
        row(t('set.autoShuffle'), t('set.autoShuffle.hint'), sw('autoShuffle')),
        row(t('set.showTimer'), null, sw('showTimer')),
      );
    }
    return h('div.sheet.panel.ornate', header(t('set.title')), tabBar, body,
      h('footer', h('button.btn.primary', { dataset: { back: '1' }, on: { click: pop } }, t('ui.done'))));
  }, { dim: true });
}

// --- top 10 --------------------------------------------------------------------------

export function top10(app, opts = {}) {
  let mode = opts.mode || settings.get('mode');
  let diff = opts.difficulty || settings.get('difficulty');
  let data = null;
  const load = (en) => {
    data = null;
    getScores(mode, diff).then((r) => { data = r; en.rebuild(); });
  };
  const entry = push('top10', (en) => {
    const modes = MODES.filter((m) => m.scored);
    const body = h('div.body');
    body.append(h('div.tabs', modes.map((m) => h('button.tab' + (m.id === mode ? '.on' : ''), { on: { click: () => { mode = m.id; load(en); en.rebuild(); } } }, t('mode.' + m.id)))));
    body.append(h('div.pills', { style: { marginBottom: '.8rem' } }, DIFFICULTIES.map((d) => h('button.pill' + (d.id === diff ? '.on' : ''), { on: { click: () => { diff = d.id; load(en); en.rebuild(); } } }, t('diff.' + d.id)))));
    if (!data) body.append(h('div.empty', { text: t('ui.loading') }));
    else if (!data.entries.length) body.append(h('div.empty', { text: t('top.empty') }));
    else {
      const tb = h('table.scores', h('thead', h('tr', h('th', { text: '#' }), h('th', { text: t('top.name') }), h('th.hide-narrow', { text: mode === 'table' ? t('top.rules') : t('top.layout') }),
        h('th', { text: t('top.time') }), h('th.hide-narrow', { text: t('top.date') }), h('th.r', { text: t('top.score') }))));
      const tbody = h('tbody');
      data.entries.forEach((e, i) => {
        const me = opts.highlight && e.name === opts.highlight.name && e.score === opts.highlight.score;
        const detail = mode === 'table' ? (e.ruleset ? t('table.rules.' + e.ruleset) : '') : (e.layout ? t('layout.' + e.layout) : '');
        tbody.append(h('tr' + (me ? '.me' : ''), h('td.rank', { text: String(i + 1) }), h('td', { text: e.name }), h('td.hide-narrow', { text: detail }),
          h('td', { text: `${Math.floor(e.seconds / 60)}:${String(e.seconds % 60).padStart(2, '0')}` }), h('td.hide-narrow', { text: e.date ? fmtDate(e.date) : '' }),
          h('td.score', { text: fmtNum(e.score) })));
      });
      tb.append(tbody);
      body.append(tb);
      if (!data.online) body.append(h('p.muted', { text: t('top.offline') }));
    }
    return h('div.sheet.panel.ornate', header(t('top.title') + ' · ' + t('mode.' + mode)), body,
      h('footer', h('button.btn.primary', { dataset: { back: '1' }, on: { click: () => { pop(); opts.after && opts.after(); } } }, t('ui.done'))));
  }, { dim: true });
  load(entry);
}

// --- help ------------------------------------------------------------------------------

export function help(app) {
  push('help', () => {
    const body = h('div.body.help');
    for (const sec of ['basics', 'free', 'modes', 'table', 'difficulty', 'scoring', 'controls', 'arcade']) {
      body.append(h('h3', { text: t('help.' + sec + '.title') }));
      for (const para of t('help.' + sec).split('\n')) body.append(h('p', { text: para }));
    }
    const keys = settings.keys();
    const ul = h('ul');
    for (const a of Object.keys(DEFAULT_KEYS)) ul.append(h('li', h('kbd', { text: (keys[a] || []).map(keyName).join(' / ') || '–' }), ' ', t('act.' + a)));
    body.append(ul);
    return h('div.sheet.panel.ornate', header(t('help.title')), body,
      h('footer', h('button.btn.primary', { dataset: { back: '1' }, on: { click: pop } }, t('ui.done'))));
  }, { dim: true });
}

// --- characters --------------------------------------------------------------------------

export function gallery(app) {
  const live = [];
  push('gallery', () => {
    const body = h('div.body');
    const mod = app.mods.characters;
    if (!mod) body.append(h('div.empty', { text: t('ui.notAvailable') }));
    else {
      const g = h('div.gallery');
      for (const c of mod.CHARACTERS) {
        try {
          const card = mod.characterCard ? mod.characterCard(c.id) : h('div.card', { text: c.name });
          card.setAttribute('tabindex', '0');
          g.append(card);
        } catch (e) { console.warn(e); }
      }
      body.append(g);
    }
    return h('div.sheet.panel.ornate', header(t('menu.characters')), body,
      h('footer', h('button.btn.primary', { dataset: { back: '1' }, on: { click: pop } }, t('ui.done'))));
  }, { dim: true, onClose: () => live.forEach((c) => c.destroy?.()) });
}

// --- pause and confirm ----------------------------------------------------------------------

export function pause(app) {
  push('pause', () => h('div.dialog.panel.ornate',
    h('h2', { text: t('pause.title') }),
    h('div.btns.vertical',
      h('button.btn.primary', { autofocus: true, dataset: { back: '1' }, on: { click: () => app.resume() } }, t('pause.resume')),
      h('button.btn', { on: { click: () => confirm(t('pause.restartQ'), () => app.restart()) } }, t('pause.restart')),
      h('button.btn', { on: { click: () => { app.toggleView(); } } }, t('pause.view')),
      h('button.btn', { on: { click: () => settingsScreen(app) } }, t('menu.settings')),
      h('button.btn', { on: { click: () => help(app) } }, t('menu.help')),
      h('button.btn', { on: { click: () => confirm(t('pause.quitQ'), () => app.toTitle()) } }, t('pause.quit')),
      arcade.canExit() ? h('button.btn.ghost', { on: { click: () => confirm(t('pause.quitQ'), () => app.exit()) } }, arcade.framed ? t('menu.exitArcade') : t('menu.exit')) : null,
    )), { dim: true, noBack: false });
}

export function confirm(question, yes) {
  if (!settings.get('confirmQuit')) { closeAll(); yes(); return; }
  push('confirm', () => h('div.dialog.panel',
    h('p', { text: question }),
    h('div.btns',
      h('button.btn', { dataset: { back: '1' }, on: { click: pop } }, t('ui.no')),
      h('button.btn.primary', { autofocus: true, on: { click: () => { closeAll(); yes(); } } }, t('ui.yes')))), { dim: true });
}

// --- results ---------------------------------------------------------------------------------

export function results(app, r, mode) {
  const g = app.gameOpts;
  let state = { rank: null, submitted: false, qualifies: false };
  const scored = mode.scored && r.score > 0 && !r.race;
  if (scored) qualifies(g.mode, g.difficulty, r.score).then((q) => { state.qualifies = q; entry.rebuild(); });
  const entry = push('results', (en) => {
    const lines = h('div.result-lines');
    const add = (k, v) => lines.append(h('div', { text: k }), h('div', { text: v }));
    if (r.kind === 'solitaire') {
      add(t('res.time'), `${Math.floor(r.seconds / 60)}:${String(r.seconds % 60).padStart(2, '0')}`);
      add(t('res.tilesLeft'), String(r.tilesLeft));
      if (r.bonus) add(t('res.bonus'), fmtNum(r.bonus));
      if (r.misses) add(t('res.misses'), String(r.misses));
    }
    if (g.mode === 'table' && Array.isArray(r.summary)) {
      add(t('res.time'), `${Math.floor(r.seconds / 60)}:${String(r.seconds % 60).padStart(2, '0')}`);
      for (const s of r.summary) add(`${s.place}. ${s.name}`, fmtNum(s.score));
    } else if (r.summary) for (const s of r.summary) add(s.label || t(s.key || ''), String(s.value));
    if (r.race) r.race.names.forEach((n, i) => add(n + (i === r.race.winner ? ' 🏆' : ''), fmtNum(r.race.scores[i])));
    const title = r.race ? t('res.raceWinner', { name: r.race.names[r.race.winner] })
      : g.mode === 'table' ? (r.won ? t('table.end.youWon') : t('table.end.youPlaced', { place: t('table.end.place.' + (r.place || 1)), n: r.players || 4 }))
      : r.won ? t('res.won') : t(r.reason === 'timeup' ? 'res.timeup' : 'res.lost');
    const parts = [h('h2', { text: title })];
    if (mode.scored && !r.race) parts.push(h('div.result-score', { text: fmtNum(r.score) }));
    parts.push(lines);
    if (scored && state.qualifies && !state.submitted) {
      const name = h('input', { type: 'text', maxLength: 16, value: settings.get('name') || '', placeholder: t('set.namePh'), 'aria-label': t('set.name'), autofocus: true });
      const send = async () => {
        const n = name.value.trim();
        if (!n) { name.focus(); return; }
        settings.set('name', n);
        state.submitted = true;
        const res = await submitScore({ name: n, score: r.score, mode: g.mode, difficulty: g.difficulty, layout: r.layout || '', ruleset: r.ruleset || '', seconds: r.seconds, players: r.players || 0, tiles: r.tiles || 0 });
        state.rank = res.rank;
        sfx('achievement');
        top10(app, { mode: g.mode, difficulty: g.difficulty, highlight: { name: CleanName(n), score: r.score } });
        en.rebuild();
      };
      name.addEventListener('keydown', (e) => { if (e.key === 'Enter') send(); });
      parts.push(h('p', { text: t('res.newHigh') }), h('div.name-entry', name, h('button.btn.primary', { on: { click: send } }, t('res.save'))));
    }
    if (state.rank) parts.push(h('p', { text: t('res.rank', { n: state.rank }) }));
    const nextLayout = () => {
      const i = LAYOUTS.findIndex((l) => l.id === g.layout);
      const next = LAYOUTS[(i + 1) % LAYOUTS.length].id;
      settings.set('layout', next);
      app.play({ ...g, layout: next, scene: undefined, seed: undefined });
    };
    parts.push(h('div.btns',
      h('button.btn.primary', { autofocus: !scored || !state.qualifies, on: { click: () => app.restart() } }, t('res.again')),
      r.won && mode.board === 'stack' && !mode.daily ? h('button.btn', { on: { click: nextLayout } }, t('res.next')) : null,
      h('button.btn', { on: { click: () => top10(app, { mode: g.mode, difficulty: g.difficulty }) } }, t('menu.top10')),
      h('button.btn.ghost', { dataset: { back: '1' }, on: { click: () => app.toTitle() } }, t('res.menu'))));
    return h('div.dialog.panel.ornate', ...parts);
  }, { dim: true });
}

function CleanName(n) { return n.trim().replace(/\s+/g, ' ').slice(0, 16); }
