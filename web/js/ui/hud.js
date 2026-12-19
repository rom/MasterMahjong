// In-game heads-up display: score, time, tiles left, race players and the
// action buttons (hint, undo, shuffle, view, pause). The table game draws
// its own seat panels; the HUD then only shows the menu buttons.

import { h, icon, clear } from './dom.js';
import { t, fmtNum } from '../core/i18n.js';
import { settings } from '../core/settings.js';
import { difficultyName } from '../core/constants.js';

const fmtTime = (s) => {
  s = Math.max(0, Math.floor(s));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, '0')}`;
};

export class Hud {
  constructor(root, app) {
    this.root = root;
    this.app = app;
    this.state = null;
    this.cfg = null;
  }

  show(cfg) {
    this.cfg = cfg;
    this.root.hidden = false;
    this.render();
  }

  hide() { this.root.hidden = true; clear(this.root); this.cfg = null; }

  /** Space the board must leave free, in css px. */
  insets() {
    const narrow = innerWidth < 700;
    const em = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    if (this.cfg && this.cfg.mode === 'table') return { top: em * 3.6, bottom: 0, left: 0, right: 0 };
    return { top: em * (narrow ? 4.2 : 4.6), bottom: narrow ? em * 4.4 : em * 1.2, left: em * 0.6, right: em * 0.6 };
  }

  layout() { if (this.cfg) this.app.game?.setInsets?.(this.insets()); }

  btn(name, action, label, badge) {
    const b = h('button.icon-btn', { title: label, 'aria-label': label, on: { click: () => { this.app.onAction(action); } } }, icon(name));
    if (badge !== undefined) b.appendChild(h('span.badge', { text: badge }));
    return b;
  }

  render() {
    if (!this.cfg) return;
    clear(this.root);
    const c = this.cfg;
    const s = this.state || {};
    const table = c.mode === 'table';
    const demo = !!c.demo;
    const top = h('div.hud-top');
    if (!table) {
      top.append(
        h('div.stat.title.hide-narrow', h('span.k', { text: t('mode.' + c.mode) }), h('span.v', { text: c.mode === 'connect' || c.mode === 'gravity' ? difficultyName(c.difficulty) : t('layout.' + (s.layout || c.layout)) })),
      );
      if (!s.zen) top.append(h('div.stat', h('span.k', { text: t('hud.score') }), h('span.v', { text: fmtNum(s.score || 0) + (s.combo > 1 ? ` ×${s.combo}` : '') })));
      if (settings.get('showTimer') || s.timed) {
        const warn = s.timed && s.timeLeft < 15;
        top.append(h('div.stat' + (warn ? '.warn' : ''), h('span.k', { text: s.timed ? t('hud.timeLeft') : t('hud.time') }), h('span.v', { text: fmtTime(s.timed ? s.timeLeft : s.elapsed || 0) })));
      }
      top.append(h('div.stat', h('span.k', { text: t('hud.tiles') }), h('span.v', { text: `${s.tilesLeft ?? '–'}` })));
      top.append(h('div.stat.hide-narrow', h('span.k', { text: t('hud.moves') }), h('span.v', { text: `${s.moves ?? '–'}` })));
      if (s.race) {
        const rb = h('div.race-bar');
        s.race.names.forEach((n, i) => rb.append(h('div.stat' + (i === s.race.turn ? '.on' : ''), h('span.k', { text: n }),
          h('span.v', { text: fmtNum(s.race.scores[i]) + (i === s.race.turn ? ` · ${Math.ceil(s.race.turnLeft)}s` : '') }))));
        top.append(rb);
      }
    }
    top.append(h('div.hud-spacer'));
    const tools = h('div.hud-group');
    if (!demo && !table) {
      const inf = (n) => (n === Infinity || n === undefined ? '∞' : String(n));
      tools.append(this.btn('hint', 'hint', t('hud.hint'), inf(s.hintsLeft)), this.btn('undo', 'undo', t('hud.undo')),
        this.btn('shuffle', 'shuffle', t('hud.shuffle'), inf(s.shufflesLeft)));
      const u = tools.children[1];
      if (s.canUndo === false) u.disabled = true;
    }
    if (!demo) {
      const vb = this.btn('view', 'view', t('hud.view'));
      vb.appendChild(h('span.badge', { text: (s.view || settings.get('view')).toUpperCase() }));
      tools.append(vb, this.btn('pause', 'pause', t('hud.pause')));
    }
    top.append(tools);
    this.root.append(top);
    // narrow screens: move the tools to a bottom bar for the thumbs
    if (innerWidth < 700 && !table && !demo) {
      const bottom = h('div.hud-bottom');
      bottom.append(tools);
      this.root.append(bottom);
    }
  }

  update(state) {
    this.state = state;
    const sig = [state.view, state.zen, !!state.race, state.timed, state.canUndo, state.hintsLeft, state.shufflesLeft, innerWidth < 700, settings.get('showTimer'), state.race && state.race.turn].join('|');
    if (sig !== this.sig) { this.sig = sig; this.render(); return; }
    // only the numbers changed: patch the text of the existing nodes
    const fresh = document.createElement('div');
    const keep = this.root;
    this.root = fresh;
    this.render();
    this.root = keep;
    const a = keep.querySelectorAll('.stat .v'), b = fresh.querySelectorAll('.stat .v');
    if (a.length !== b.length) { this.render(); return; }
    a.forEach((el, i) => { if (el.textContent !== b[i].textContent) el.textContent = b[i].textContent; });
    const wa = keep.querySelectorAll('.stat'), wb = fresh.querySelectorAll('.stat');
    wa.forEach((el, i) => { if (wb[i] && el.className !== wb[i].className) el.className = wb[i].className; });
  }

  flash() { /* reserved for button feedback */ }
}
