// DOM overlay of the table game: seat panels with portraits, the action
// bar (claims, riichi, tsumo, hint), callouts and the result panels.

import { t } from '../core/i18n.js';
import { getFace } from '../tiles/faces.js';
import { positionsFor, toWorld } from './layout.js';
import { createCharacter, characterInfo } from '../characters/index.js';

const WIND_IDS = ['E', 'S', 'W', 'N'];
const WIND_CHARS = ['東', '南', '西', '北'];
const POS_CLASS = ['bottom', 'right', 'top', 'left'];

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

/** small tile image for buttons and panels */
export function tileImg(setId, kind, w = 40) {
  const c = getFace(setId, kind, Math.ceil(w * Math.min(3, window.devicePixelRatio || 1)));
  const img = document.createElement('canvas');
  img.width = c.width; img.height = c.height;
  img.getContext('2d').drawImage(c, 0, 0);
  img.className = 'mm-tt-tile';
  img.style.width = w + 'px';
  img.style.height = Math.round(w * 4 / 3) + 'px';
  return img;
}

export class TableUI {
  constructor(root, ctl) {
    this.ctl = ctl;
    this.root = el('div', 'mm-tt-ui');
    root.appendChild(this.root);
    this.seatEls = [];
    this.chars = [];
    this.bar = el('div', 'mm-tt-bar');
    this.prompt = el('div', 'mm-tt-prompt');
    this.root.append(this.prompt, this.bar);
    this.panel = null;
  }

  destroy() {
    for (const c of this.chars) try { c && c.destroy(); } catch (e) { /* ignore */ }
    this.root.remove();
  }

  buildSeats() {
    for (const c of this.chars) try { c && c.destroy(); } catch (e) { /* ignore */ }
    for (const e of this.seatEls) e.remove();
    this.seatEls = []; this.chars = [];
    const ctl = this.ctl;
    const pos = positionsFor(ctl.engine.n);
    for (let s = 0; s < ctl.engine.n; s++) {
      const p = pos[s];
      const box = el('div', `mm-tt-seat mm-tt-seat-${POS_CLASS[p]}`);
      const portrait = el('div', 'mm-tt-portrait');
      const info = el('div', 'mm-tt-info');
      const name = el('div', 'mm-tt-name');
      const meta = el('div', 'mm-tt-meta');
      const wind = el('span', 'mm-tt-wind');
      const score = el('span', 'mm-tt-score');
      const flags = el('span', 'mm-tt-flags');
      meta.append(wind, score, flags);
      info.append(name, meta);
      box.append(portrait, info);
      const charId = ctl.seatChar[s];
      let ch = null;
      if (charId) {
        try {
          const size = this.portraitSize();
          ch = createCharacter(charId, { size, portrait: true, bubble: p === 1 ? 'side' : 'top' });
          portrait.appendChild(ch.el);
        } catch (e) { ch = null; }
      }
      if (!ch) {
        const badge = el('div', 'mm-tt-badge', (ctl.seatName(s)[0] || '?').toUpperCase());
        portrait.appendChild(badge);
      }
      this.root.appendChild(box);
      this.seatEls.push(box);
      this.chars.push(ch);
      box._parts = { name, wind, score, flags };
    }
    this.update();
  }

  portraitSize() {
    const w = this.root.clientWidth || window.innerWidth;
    const h = this.root.clientHeight || window.innerHeight;
    const m = Math.min(w, h);
    return Math.round(Math.max(46, Math.min(150, m * 0.11)));
  }

  /** position panels around the table */
  layout() {
    const v = this.ctl.view;
    if (!v || !v.G) return;
    const eng = this.ctl.engine;
    const pos = positionsFor(eng.n);
    const W = this.root.clientWidth, H = this.root.clientHeight;
    const portrait = W / H < 0.85;
    this.root.classList.toggle('mm-tt-portrait-mode', portrait);
    for (let s = 0; s < this.seatEls.length; s++) {
      const box = this.seatEls[s];
      const p = pos[s];
      box.style.left = box.style.top = box.style.right = box.style.bottom = '';
      if (p === 0) {
        const r = v.tableRect();
        box.style.left = '12px';
        box.style.bottom = Math.max(8, H - r.rackTop + 8) + 'px';
      } else if (p === 2) {
        // beside the top player's hand, not over it
        const [x2] = v.screenOf(-(v.G.L / 2 + 1), -v.G.handR);
        if (portrait) { box.style.left = '50%'; box.style.top = '6px'; } else { box.style.left = Math.max(110, x2 - 70) + 'px'; box.style.top = '8px'; }
      } else {
        const [x, z] = toWorld(p, 0, v.G.wallR);
        const [sx, sy] = v.screenOf(x, z);
        void sx;
        box.style.top = Math.max(60, Math.min(H - 200, sy - 40)) + 'px';
        if (p === 1) box.style.right = '8px'; else box.style.left = '8px';
      }
    }
    const r = v.tableRect();
    this.bar.style.bottom = Math.max(6, H - r.rackTop + 10) + 'px';
    this.prompt.style.bottom = Math.max(6, H - r.rackTop + 10) + 'px';
  }

  update() {
    const ctl = this.ctl;
    const eng = ctl.engine;
    for (let s = 0; s < this.seatEls.length; s++) {
      const box = this.seatEls[s];
      const { name, wind, score, flags } = box._parts;
      name.textContent = ctl.seatName(s);
      const w = eng.seatWind(s) - 27;
      wind.textContent = WIND_CHARS[w];
      wind.title = t('table.wind.' + WIND_IDS[w]);
      wind.classList.toggle('dealer', s === eng.dealer);
      score.textContent = eng.scores[s].toLocaleString();
      flags.textContent = '';
      if (s === eng.dealer) flags.appendChild(el('span', 'mm-tt-dealer', t('table.dealer')));
      if (eng.riichi && eng.riichi[s] && eng.riichi[s].declared) flags.appendChild(el('span', 'mm-tt-riichi', t('table.claim.riichi')));
      box.classList.toggle('active', eng.turn === s && eng.phase === 'turn');
    }
  }

  character(s) { return this.chars[s] || null; }

  say(s, key, n = 1, ms = 2400) {
    const c = this.chars[s];
    if (!c) return;
    const k = `${key}.${1 + Math.floor(Math.random() * n)}`;
    try { c.say(t(k), ms); } catch (e) { /* ignore */ }
  }

  mood(s, expr, gesture) {
    const c = this.chars[s];
    if (!c) return;
    try { c.setExpression(expr); if (gesture) c.gesture(gesture); } catch (e) { /* ignore */ }
  }

  /** big calligraphy callout near a seat */
  callout(s, text, kind = '') {
    const v = this.ctl.view;
    if (!v || !v.G) return;
    const pos = positionsFor(this.ctl.engine.n)[s];
    const [x, z] = toWorld(pos, 0, v.G.pondStart + 2.5);
    const [sx, sy] = v.screenOf(x, z);
    const c = el('div', 'mm-tt-callout ' + kind, text);
    c.style.left = sx + 'px';
    c.style.top = sy + 'px';
    this.root.appendChild(c);
    setTimeout(() => c.remove(), 1700);
  }

  setPrompt(text) {
    this.prompt.textContent = text || '';
    this.prompt.classList.toggle('show', !!text);
  }

  clearActions() {
    this.bar.textContent = '';
    this.bar.classList.remove('show');
    clearInterval(this.timer);
    this.timer = 0;
  }

  /**
   * buttons: [{ label, kind, tiles?: [kinds], onClick, primary }]
   * timeout: seconds before onTimeout is called (0 = none)
   */
  showActions(buttons, timeout = 0, onTimeout = null) {
    this.clearActions();
    if (!buttons.length) return;
    for (const b of buttons) {
      const btn = el('button', 'mm-tt-btn ' + (b.kind || '') + (b.primary ? ' primary' : ''));
      btn.type = 'button';
      if (b.tiles) {
        const tiles = el('span', 'mm-tt-btn-tiles');
        for (const k of b.tiles) tiles.appendChild(tileImg(this.ctl.tileset, k, 22));
        btn.appendChild(tiles);
      }
      btn.appendChild(el('span', 'mm-tt-btn-label', b.label));
      btn.addEventListener('click', (e) => { e.stopPropagation(); b.onClick(); });
      this.bar.appendChild(btn);
    }
    if (timeout > 0) {
      const ring = el('div', 'mm-tt-timer');
      const num = el('span', '', String(timeout));
      ring.appendChild(num);
      this.bar.appendChild(ring);
      let left = timeout;
      ring.style.setProperty('--p', '1');
      this.timer = setInterval(() => {
        if (this.ctl.paused) return;
        left--;
        num.textContent = String(Math.max(0, left));
        ring.style.setProperty('--p', String(left / timeout));
        if (left <= 0) { clearInterval(this.timer); this.timer = 0; onTimeout && onTimeout(); }
      }, 1000);
    }
    this.bar.classList.add('show');
  }

  closePanel() {
    if (this.panel) { this.panel.remove(); this.panel = null; }
  }

  /** end of hand: winning hand, breakdown and payments */
  showHandResult(result, onContinue, auto = 0) {
    this.closePanel();
    const ctl = this.ctl;
    const eng = ctl.engine;
    const p = el('div', 'mm-tt-panel');
    const card = el('div', 'mm-tt-card');
    p.appendChild(card);
    if (result.type === 'win') {
      const human = result.winner === ctl.humanSeat && !ctl.demo;
      card.appendChild(el('h2', 'mm-tt-title', human ? t('table.end.youWin') : t('table.end.wins', { name: ctl.seatName(result.winner) })));
      const how = result.selfDrawn ? t('table.end.selfDrawn') : result.score.items.some((i) => i.id === 'robbingKong' || i.id === 'chankan')
        ? t('table.end.robbed', { name: ctl.seatName(result.from) }) : t('table.end.onDiscard', { name: ctl.seatName(result.from) });
      card.appendChild(el('div', 'mm-tt-sub', how));
      // the hand
      const handRow = el('div', 'mm-tt-hand');
      const tw = Math.max(22, Math.min(46, (Math.min(window.innerWidth, 900) - 80) / 18));
      const concealed = result.hand.filter((x) => x !== result.tile).sort((a, b) => a.kind.localeCompare(b.kind) || 0);
      const order = ctl.sortTiles(concealed.slice());
      for (const x of order) handRow.appendChild(tileImg(ctl.tileset, x.kind, tw));
      const win = tileImg(ctl.tileset, result.tile.kind, tw);
      win.classList.add('win');
      handRow.appendChild(el('span', 'mm-tt-gap'));
      handRow.appendChild(win);
      for (const m of result.melds) {
        handRow.appendChild(el('span', 'mm-tt-gap'));
        for (const x of m.tiles) handRow.appendChild(tileImg(ctl.tileset, x.kind, tw * 0.85));
      }
      if (result.bonus.length) {
        handRow.appendChild(el('span', 'mm-tt-gap'));
        for (const x of result.bonus) handRow.appendChild(tileImg(ctl.tileset, x.kind, tw * 0.7));
      }
      card.appendChild(handRow);
      if (result.dora && result.dora.length && eng.rules.riichi) {
        const d = el('div', 'mm-tt-dora');
        d.appendChild(el('span', '', t('table.end.dora') + ':'));
        for (const x of result.dora) d.appendChild(tileImg(ctl.tileset, x.kind, 22));
        card.appendChild(d);
      }
      // breakdown
      const list = el('div', 'mm-tt-breakdown');
      const unit = eng.rules.unit;
      for (const it of result.score.items) {
        const row = el('div', 'mm-tt-row');
        row.appendChild(el('span', 'n', t('table.p.' + it.id)));
        let v;
        if (it.yakuman) v = t('table.unit.yakuman') + (it.yakuman > 1 ? ` ×${it.yakuman}` : '');
        else if (it.double) v = t('table.unit.double', { n: it.value });
        else v = t('table.unit.' + unit, { n: it.value });
        row.appendChild(el('span', 'v', v));
        list.appendChild(row);
      }
      const tot = el('div', 'mm-tt-row total');
      tot.appendChild(el('span', 'n', t('table.end.total')));
      let totText = t('table.unit.' + unit, { n: result.score.value });
      if (eng.rules.riichi) {
        totText = (result.score.limitName ? t('table.limit.' + result.score.limitName) + ' · ' : '') +
          (result.score.yakuman ? '' : t('table.unit.han', { n: result.score.han }) + ' ' + t('table.end.fu', { n: result.score.fu }));
      } else if (unit === 'pts' && eng.rules.id === 'classic') totText = t('table.unit.pts', { n: result.score.points });
      tot.appendChild(el('span', 'v', totText));
      list.appendChild(tot);
      card.appendChild(list);
    } else {
      card.appendChild(el('h2', 'mm-tt-title', t('table.end.draw')));
      const list = el('div', 'mm-tt-breakdown');
      result.tenpai.forEach((ten, s) => {
        const row = el('div', 'mm-tt-row');
        row.appendChild(el('span', 'n', ctl.seatName(s)));
        row.appendChild(el('span', 'v', ten ? t('table.end.tenpai') : t('table.end.noten')));
        list.appendChild(row);
      });
      card.appendChild(list);
    }
    // payments
    const pay = el('div', 'mm-tt-payments');
    result.deltas.forEach((d, s) => {
      const c = el('div', 'mm-tt-pay' + (d > 0 ? ' up' : d < 0 ? ' down' : ''));
      c.appendChild(el('span', 'n', ctl.seatName(s)));
      c.appendChild(el('span', 'd', (d > 0 ? '+' : '') + d.toLocaleString()));
      c.appendChild(el('span', 's', result.scores[s].toLocaleString()));
      pay.appendChild(c);
    });
    card.appendChild(pay);
    const btn = el('button', 'mm-tt-btn primary big', result.matchOver ? t('table.btn.finish') : t('table.btn.continue'));
    btn.type = 'button';
    let done = false;
    const go = () => { if (done) return; done = true; clearTimeout(timer); onContinue(); };
    btn.addEventListener('click', go);
    card.appendChild(btn);
    const timer = auto ? setTimeout(go, auto) : 0;
    this.panel = p;
    this.root.appendChild(p);
    requestAnimationFrame(() => p.classList.add('show'));
    setTimeout(() => btn.focus({ preventScroll: true }), 50);
    return go;
  }

  showMatchResult(standings, onFinish, auto = 0) {
    this.closePanel();
    const ctl = this.ctl;
    const p = el('div', 'mm-tt-panel');
    const card = el('div', 'mm-tt-card');
    p.appendChild(card);
    const me = standings.findIndex((x) => x.seat === ctl.humanSeat);
    card.appendChild(el('h2', 'mm-tt-title', ctl.demo ? t('table.end.matchOver') : me === 0 ? t('table.end.youWon') : t('table.end.matchOver')));
    if (!ctl.demo && me > 0) card.appendChild(el('div', 'mm-tt-sub', t('table.end.youPlaced', { place: t('table.end.place.' + (me + 1)), n: standings.length })));
    card.appendChild(el('div', 'mm-tt-sub', t('table.end.handsPlayed', { n: ctl.engine.history.length })));
    const list = el('div', 'mm-tt-standings');
    standings.forEach((x, i) => {
      const row = el('div', 'mm-tt-row' + (x.seat === ctl.humanSeat && !ctl.demo ? ' me' : ''));
      row.appendChild(el('span', 'place', String(i + 1)));
      const charId = ctl.seatChar[x.seat];
      if (charId) {
        try {
          const c = createCharacter(charId, { size: 56, portrait: true, mood: i === 0 ? 'happy' : 'neutral', animate: false });
          c.el.classList.add('mini');
          row.appendChild(c.el);
        } catch (e) { /* no portrait */ }
      }
      row.appendChild(el('span', 'n', ctl.seatName(x.seat)));
      row.appendChild(el('span', 'v', x.score.toLocaleString()));
      list.appendChild(row);
    });
    card.appendChild(list);
    const btn = el('button', 'mm-tt-btn primary big', t('table.btn.finish'));
    btn.type = 'button';
    let done = false;
    const go = () => { if (done) return; done = true; clearTimeout(timer); onFinish(); };
    btn.addEventListener('click', go);
    card.appendChild(btn);
    const timer = auto ? setTimeout(go, auto) : 0;
    this.panel = p;
    this.root.appendChild(p);
    requestAnimationFrame(() => p.classList.add('show'));
  }

  relabel() { this.update(); }
}

export { characterInfo };
