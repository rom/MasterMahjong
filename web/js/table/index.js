// The table game: classic multiplayer Mahjong against computer opponents.
//
//   const game = new TableGame({ container, view: '3d', ruleset: 'riichi',
//     players: 4, difficulty: 'hard', seed, demo: false, tileset: 'ivory',
//     scene: 'club', matchLength: 'east', onEnd(result) {}, onEvent(type, data) {} });
//   game.start();
//
// The controller runs the engine, asks the AIs and the human for their
// decisions, and keeps the 2D/3D view and the DOM overlay in step.

import { Engine } from './engine.js';
import { AIPlayer, suggestDiscard, suggestClaim, levelOf } from './ai.js';
import { getRuleset, RULESETS } from './rules/index.js';
import { View2D } from './view2d.js';
import { TableUI } from './ui.js';
import { t } from '../core/i18n.js';
import { bus } from '../core/bus.js';
import { settings } from '../core/settings.js';
import { rng, randomSeed, shuffle } from '../core/rng.js';
import { audio } from '../audio/audio.js';
import { sceneInfo } from '../scenes/index.js';
import { characterInfo } from '../characters/index.js';

export { RULESETS, getRuleset };
export const CHARACTER_IDS = ['master', 'mei', 'bao', 'zhou', 'kenta', 'fong'];
export const MATCH_LENGTHS = ['hand', 'east', 'full'];

const WIND_IDS = ['E', 'S', 'W', 'N'];
const AI_DELAY = [950, 850, 750, 650, 600, 550];
const CLAIM_TIME = [0, 0, 15, 10, 7, 5];
const SCORE_FACTOR = { hongkong: 8, riichi: 0.1, chinese: 6, classic: 1, chicken: 4 };
const DIFF_MULT = [0.5, 0.75, 1, 1.5, 2, 3];

function sfx(name, opts) { try { audio.sfx(name, opts); } catch (e) { /* no audio */ } }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export class TableGame {
  constructor(opts = {}) {
    this.opts = opts;
    this.container = opts.container;
    this.demo = !!opts.demo;
    this.difficulty = opts.difficulty || 'normal';
    this.level = levelOf(this.difficulty);
    this.players = Math.max(2, Math.min(4, Number(opts.players) || 4));
    this.seed = (opts.seed >>> 0) || randomSeed();
    this.tileset = opts.tileset || settings.get('tileset') || 'ivory';
    this.sceneId = opts.scene || 'club';
    this.viewMode = opts.view === '2d' ? '2d' : '3d';
    this.humanSeat = 0;
    this.paused = false;
    this.destroyed = false;
    this.selected = null;
    this.hintId = null;
    this.turnReq = null;
    this.claimReq = null;
    this.tileMap = new Map();
    this.startedAt = 0;
    this.pausedFor = 0;
    try { this.felt = sceneInfo(this.sceneId).palette; } catch (e) { this.felt = null; }
    if (!this.felt || !this.felt.felt) this.felt = { felt: '#1f5a3e', feltDark: '#0f3324' };

    // opponents: characters drawn from the cast
    const r = rng(this.seed ^ 0x5bd1e995);
    const cast = shuffle(CHARACTER_IDS.slice(), r);
    this.seatChar = [];
    for (let s = 0; s < this.players; s++) this.seatChar.push(s === this.humanSeat && !this.demo ? null : cast.pop());

    const luck = this.seatChar.map((c, s) => this.isAI(s) && this.difficulty === 'insane');
    this.engine = new Engine({
      ruleset: opts.ruleset, players: this.players, seed: this.seed,
      matchLength: MATCH_LENGTHS.includes(opts.matchLength) ? opts.matchLength : 'east',
      luck, onEvent: (type, data) => this.onEngineEvent(type, data),
    });
    this.ais = this.seatChar.map((c, s) => (this.isAI(s) ? new AIPlayer({ seat: s, difficulty: this.demo ? (s % 2 ? 'hard' : 'superhard') : this.difficulty, character: c || 'master', seed: this.seed + s * 977 }) : null));

    this.root = document.createElement('div');
    this.root.className = 'mm-table';
    this.stage = document.createElement('div');
    this.stage.className = 'mm-tt-stage';
    this.root.appendChild(this.stage);
    this.container.appendChild(this.root);
    this.ui = new TableUI(this.root, this);

    this.tileById = (id) => this.tileMap.get(id);
    this.onResize = () => this.resize();
    this.ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => this.resize()) : null;
    if (this.ro) this.ro.observe(this.root); else window.addEventListener('resize', this.onResize);
    this.offLang = bus.on('lang', () => { this.ui.relabel(); this.refreshPrompt(); });
    this.offSettings = bus.on('settings', (k) => { if (k === 'showIndices' || k === 'tileset') this.setTileset(settings.get('tileset')); });
  }

  isAI(s) { return this.demo || s !== this.humanSeat; }

  seatName(s) {
    if (!this.isAI(s)) return settings.get('name') || t('table.you');
    try { return characterInfo(this.seatChar[s]).name; } catch (e) { return `#${s + 1}`; }
  }

  // --- life cycle -------------------------------------------------------------------

  async start() {
    await this.createView(this.viewMode);
    this.startedAt = performance.now();
    try { audio.music('table', { level: this.engine.round }); } catch (e) { /* ignore */ }
    this.engine.startHand();
    this.ui.buildSeats();
    this.resize();
    const s0 = this.seatChar.findIndex((c, s) => c && s !== this.humanSeat);
    if (s0 >= 0) setTimeout(() => this.ui.say(s0, 'table.say.start', 3), 600);
    this.run().catch((e) => { if (!this.destroyed) console.error('table game', e); });
  }

  async createView(mode) {
    if (this.view) { this.view.destroy(); this.view = null; }
    if (mode === '3d') {
      try {
        const { webglAvailable } = await import('../render/tile3d.js');
        if (webglAvailable()) {
          const { View3D } = await import('./view3d.js');
          if (this.destroyed) return;
          this.view = new View3D(this.stage, this);
          this.viewMode = '3d';
        }
      } catch (e) {
        console.warn('3D view unavailable, using 2D', e);
      }
    }
    if (!this.view) { this.view = new View2D(this.stage, this); this.viewMode = '2d'; }
    this.view.sync(true);
    this.ui.layout();
  }

  pause() {
    if (this.paused) return;
    this.paused = true;
    this.pauseStart = performance.now();
    this.root.classList.add('paused');
  }

  resume() {
    if (!this.paused) return;
    this.paused = false;
    this.pausedFor += performance.now() - this.pauseStart;
    this.root.classList.remove('paused');
    if (this.resumeWaiter) { const r = this.resumeWaiter; this.resumeWaiter = null; r(); }
  }

  destroy() {
    this.destroyed = true;
    if (this.ro) this.ro.disconnect(); else window.removeEventListener('resize', this.onResize);
    this.offLang && this.offLang();
    this.offSettings && this.offSettings();
    if (this.view) this.view.destroy();
    this.ui.destroy();
    this.root.remove();
    if (this.resumeWaiter) this.resumeWaiter();
  }

  async setView(v) {
    v = v === '2d' ? '2d' : '3d';
    if (v === this.viewMode && this.view) return;
    await this.createView(v);
    this.resize();
  }

  setTileset(id) {
    if (!id) return;
    this.tileset = id;
    if (this.view && this.view.setTileset) this.view.setTileset(id);
    if (this.view) this.view.sync();
  }

  resize() {
    if (!this.view) return;
    this.view.resize();
    this.ui.layout();
  }

  getState() {
    const e = this.engine;
    return {
      round: e.round, wind: WIND_IDS[e.round % 4], windName: t('table.wind.' + WIND_IDS[e.round % 4]),
      handNo: e.handNo + 1, dealer: e.dealer, wallLeft: e.wall ? e.wallLeft() : 0, scores: e.scores.slice(),
      turn: e.turn, phase: e.phase, ruleset: e.rules.id, players: e.n, riichiSticks: e.riichiSticks,
      seconds: this.elapsed(), names: e.scores.map((x, s) => this.seatName(s)),
    };
  }

  elapsed() {
    if (!this.startedAt) return 0;
    const now = this.paused ? this.pauseStart : performance.now();
    return Math.round((now - this.startedAt - this.pausedFor) / 1000);
  }

  // --- the main loop ------------------------------------------------------------------

  async waitUnpaused() {
    while (this.paused && !this.destroyed) await new Promise((r) => { this.resumeWaiter = r; });
  }

  async delay(ms) {
    const speed = Number(settings.get('animSpeed')) || 1;
    await sleep(ms / Math.max(0.25, speed));
    await this.waitUnpaused();
  }

  async run() {
    while (!this.destroyed) {
      await this.waitUnpaused();
      if (this.destroyed) return;
      const p = this.engine.pending();
      if (p.kind === 'turn') {
        if (this.isAI(p.seat)) await this.aiTurn(p);
        else await this.humanTurn(p);
      } else if (p.kind === 'claims') {
        await this.claims(p);
      } else if (p.kind === 'handOver') {
        await this.handOver(p.result);
      } else if (p.kind === 'matchOver') {
        await this.handOver(p.result);
        await this.matchOver();
        return;
      } else {
        return;
      }
      this.sync();
    }
  }

  sync() {
    if (this.view) this.view.sync();
    this.ui.update();
  }

  async aiTurn(p) {
    const base = this.demo ? 600 : AI_DELAY[this.level];
    await this.delay(base * (0.7 + Math.random() * 0.6));
    if (this.destroyed) return;
    const ai = this.ais[p.seat];
    const d = ai.turn(this.engine, p);
    if (d.action === 'tsumo') this.engine.tsumo(p.seat);
    else if (d.action === 'kong') this.engine.kong(p.seat, d.kind);
    else this.engine.discard(p.seat, d.tileId, { riichi: d.riichi });
  }

  humanTurn(p) {
    return new Promise((resolve) => {
      this.selected = null;
      this.hintId = null;
      this.riichiMode = false;
      this.turnReq = { p, resolve };
      this.showTurnActions();
      this.refreshPrompt();
      // after riichi the drawn tile goes automatically unless there is a choice
      if (p.mustDiscard !== null && !p.canTsumo && !p.kongs.length) {
        setTimeout(() => { if (this.turnReq && this.turnReq.p === p) this.doDiscard(p.mustDiscard); }, 700 / (Number(settings.get('animSpeed')) || 1));
      }
      if (this.view) this.view.sync();
    });
  }

  finishTurn() {
    const req = this.turnReq;
    this.turnReq = null;
    this.selected = null;
    this.hintId = null;
    this.riichiMode = false;
    this.ui.clearActions();
    this.ui.setPrompt('');
    if (req) req.resolve();
  }

  showTurnActions() {
    const req = this.turnReq;
    if (!req) return;
    const p = req.p;
    const buttons = [];
    if (p.canTsumo) buttons.push({ label: this.engine.rules.riichi ? t('table.claim.tsumo') : t('table.claim.mahjong'), kind: 'win', primary: true, onClick: () => this.doTsumo() });
    for (const k of p.kongs) {
      buttons.push({ label: k.type === 'added' ? t('table.claim.addedKong') : t('table.claim.concealedKong'), kind: 'kong', tiles: [k.kind, k.kind, k.kind, k.kind].slice(0, k.type === 'added' ? 1 : 4), onClick: () => this.doKong(k.kind) });
    }
    if (p.riichiDiscards && !this.riichiMode) buttons.push({ label: t('table.claim.riichi'), kind: 'riichi', onClick: () => { this.riichiMode = true; this.selected = null; this.showTurnActions(); this.refreshPrompt(); } });
    if (this.riichiMode) buttons.push({ label: t('table.btn.cancel'), kind: 'pass', onClick: () => { this.riichiMode = false; this.showTurnActions(); this.refreshPrompt(); } });
    if (p.mustDiscard !== null && (p.canTsumo || p.kongs.length)) {
      buttons.push({ label: t('table.claim.pass'), kind: 'pass', onClick: () => this.doDiscard(p.mustDiscard) });
    }
    if (settings.get('hints') !== false && !this.demo) buttons.push({ label: t('table.btn.hint'), kind: 'hint', onClick: () => this.action('hint') });
    this.ui.showActions(buttons);
  }

  refreshPrompt() {
    if (this.turnReq) {
      const p = this.turnReq.p;
      if (this.riichiMode) this.ui.setPrompt(t('table.prompt.riichi'));
      else if (p.mustDiscard !== null) this.ui.setPrompt(t('table.prompt.riichiLocked'));
      else if (this.selected !== null) this.ui.setPrompt(t('table.prompt.confirm'));
      else this.ui.setPrompt(t('table.prompt.yourTurn'));
    } else if (this.claimReq) {
      const p = this.claimReq.p;
      this.ui.setPrompt(t(p.robKong ? 'table.prompt.robKong' : 'table.prompt.claim', { name: this.seatName(p.from) }));
    }
  }

  canPickTile(id) {
    const req = this.turnReq;
    if (!req || this.paused) return false;
    const p = req.p;
    const inHand = this.engine.hands[this.humanSeat].some((x) => x.id === id);
    if (!inHand) return false;
    if (p.mustDiscard !== null) return id === p.mustDiscard;
    if (this.riichiMode) return p.riichiDiscards.includes(id);
    return true;
  }

  pickTile(id, pointerType) {
    if (!this.canPickTile(id)) return;
    sfx('select');
    if (this.selected === id || pointerType === 'mouse') { this.doDiscard(id); return; }
    this.selected = id;
    this.refreshPrompt();
  }

  doDiscard(id) {
    const req = this.turnReq;
    if (!req) return;
    const riichi = this.riichiMode && req.p.riichiDiscards && req.p.riichiDiscards.includes(id);
    try { this.engine.discard(this.humanSeat, id, { riichi }); } catch (e) { console.warn(e); return; }
    this.finishTurn();
  }

  doTsumo() {
    if (!this.turnReq) return;
    this.engine.tsumo(this.humanSeat);
    this.finishTurn();
  }

  doKong(kind) {
    if (!this.turnReq) return;
    this.engine.kong(this.humanSeat, kind);
    this.finishTurn();
  }

  async claims(p) {
    const dec = {};
    for (const [s, o] of Object.entries(p.options)) {
      if (this.isAI(Number(s))) dec[s] = this.ais[s].claim(this.engine, o, p.tile, p.from);
    }
    const mine = !this.demo ? p.options[this.humanSeat] : null;
    if (mine) {
      dec[this.humanSeat] = await this.humanClaim(p, mine);
    } else {
      const anyClaim = Object.values(dec).some((d) => d.type !== 'pass');
      await this.delay(anyClaim ? 350 : 120);
    }
    if (this.destroyed) return;
    this.engine.resolveClaims(dec);
  }

  humanClaim(p, o) {
    return new Promise((resolve) => {
      let done = false;
      const answer = (d) => {
        if (done) return;
        done = true;
        this.claimReq = null;
        this.hintId = null;
        this.ui.clearActions();
        this.ui.setPrompt('');
        resolve(d);
      };
      this.claimReq = { p, o, answer };
      const buttons = [];
      const k = p.tile.kind;
      if (o.win) buttons.push({ label: this.engine.rules.riichi ? t('table.claim.ron') : t('table.claim.mahjong'), kind: 'win', primary: true, tiles: [k], onClick: () => answer({ type: 'win' }) });
      if (o.kong) buttons.push({ label: t('table.claim.kong'), kind: 'kong', tiles: [k, k, k, k], onClick: () => answer({ type: 'kong' }) });
      if (o.pung) buttons.push({ label: t('table.claim.pung'), kind: 'pung', tiles: [k, k, k], onClick: () => answer({ type: 'pung' }) });
      for (const ch of o.chows) {
        const kinds = [ch[0], ch[1], k].sort();
        buttons.push({ label: t('table.claim.chow'), kind: 'chow', tiles: kinds, onClick: () => answer({ type: 'chow', chow: ch }) });
      }
      buttons.push({ label: t('table.claim.pass'), kind: 'pass', onClick: () => answer({ type: 'pass' }) });
      if (settings.get('hints') !== false) buttons.push({ label: t('table.btn.hint'), kind: 'hint', onClick: () => this.action('hint') });
      const time = CLAIM_TIME[this.level];
      this.ui.showActions(buttons, time, () => answer({ type: 'pass' }));
      this.refreshPrompt();
      sfx('tick');
    });
  }

  async handOver(result) {
    this.revealAll = true;
    this.sync();
    await this.delay(result.type === 'win' ? 1400 : 900);
    if (this.destroyed) return;
    await new Promise((resolve) => {
      this.ui.showHandResult(result, resolve, this.demo ? 6500 : 0);
    });
    this.ui.closePanel();
    this.revealAll = false;
    if (this.destroyed) return;
    if (!result.matchOver && this.engine.phase === 'handOver') {
      this.engine.nextHand();
      try { audio.music('table', { level: this.engine.round }); } catch (e) { /* ignore */ }
      this.sync();
    }
  }

  matchOver() {
    const standings = this.engine.standings();
    return new Promise((resolve) => {
      this.ui.showMatchResult(standings, () => {
        resolve();
        if (this.opts.onEnd) this.opts.onEnd(this.finalResult(standings));
      }, this.demo ? 7000 : 0);
    });
  }

  finalResult(standings) {
    const e = this.engine;
    const me = this.humanSeat;
    const place = standings.findIndex((x) => x.seat === me);
    const delta = e.scores[me] - e.rules.startScore;
    const factor = SCORE_FACTOR[e.rules.id] || 1;
    const won = place === 0 && !this.demo;
    let score = Math.round((1000 + delta * factor) * DIFF_MULT[this.level] + (won ? 2500 : 0) + (e.n - place - 1) * 300);
    score = Math.max(0, score);
    return {
      won, score, place: place + 1, seconds: this.elapsed(), ruleset: e.rules.id, players: e.n, difficulty: this.difficulty,
      hands: e.history.length,
      summary: standings.map((x, i) => ({ place: i + 1, seat: x.seat, name: this.seatName(x.seat), character: this.seatChar[x.seat], score: x.score })),
    };
  }

  // --- engine events -> sound, callouts, reactions -----------------------------------

  onEngineEvent(type, data) {
    const ui = this.ui;
    switch (type) {
      case 'handStart':
        this.tileMap = new Map();
        for (const x of [...this.engine.wall, ...this.engine.dead]) this.tileMap.set(x.id, x);
        this.revealAll = false;
        if (this.view) this.view.sync(true);
        sfx('shuffle');
        break;
      case 'deal':
        sfx('deal');
        break;
      case 'draw':
        if (!this.isAI(data.seat)) sfx('draw');
        break;
      case 'discard':
        sfx('discard');
        break;
      case 'claim':
        sfx(data.type === 'kong' ? 'kong' : 'claim');
        ui.callout(data.seat, t('table.call.' + data.type), data.type);
        if (this.isAI(data.seat) && Math.random() < 0.6) ui.say(data.seat, data.type === 'kong' ? 'table.say.kong' : 'table.say.claim', data.type === 'kong' ? 2 : 3, 1800);
        break;
      case 'kong':
        if (data.type !== 'claimed') { sfx('kong'); ui.callout(data.seat, t('table.call.kong'), 'kong'); }
        break;
      case 'riichi':
        sfx('declare');
        ui.callout(data.seat, t('table.call.riichi'), 'riichi');
        if (this.isAI(data.seat)) ui.say(data.seat, 'table.say.riichi', 2, 2000);
        break;
      case 'flower':
        if (!data.quiet) { sfx('flip'); ui.callout(data.seat, t('table.call.flower'), 'flower'); }
        break;
      case 'win': {
        const human = !this.isAI(data.winner);
        sfx(human || this.demo ? 'win' : 'lose');
        ui.callout(data.winner, data.selfDrawn ? t('table.call.tsumo') : this.engine.rules.riichi ? t('table.call.ron') : t('table.call.win'), 'win');
        if (this.isAI(data.winner)) { ui.mood(data.winner, 'laugh', 'cheer'); ui.say(data.winner, 'table.say.win', 3, 2600); }
        if (data.from !== null && this.isAI(data.from)) { ui.mood(data.from, 'sad'); setTimeout(() => ui.say(data.from, 'table.say.dealIn', 3, 2200), 900); }
        for (let s = 0; s < this.engine.n; s++) if (s !== data.winner && s !== data.from && this.isAI(s)) ui.mood(s, 'surprised');
        break;
      }
      case 'drawGame':
        sfx('gong');
        for (let s = 0; s < this.engine.n; s++) if (this.isAI(s)) ui.mood(s, 'thinking');
        { const s0 = this.seatChar.findIndex((c, s) => c && this.isAI(s)); if (s0 >= 0) ui.say(s0, 'table.say.draw', 1, 2000); }
        break;
      case 'handOver':
      case 'matchOver':
        break;
      default:
        break;
    }
    if (type === 'turn' || type === 'claimsOpen') {
      // characters look at the active seat
      for (let s = 0; s < this.engine.n; s++) {
        const c = ui.character(s);
        if (c && type === 'turn' && s === data.seat) c.setExpression(levelOf(this.difficulty) >= 3 ? 'thinking' : 'neutral');
      }
    }
    if (type !== 'handStart' && this.view && this.engine.phase !== 'dealing') this.view.sync();
    if (type === 'deal' && this.view) this.view.sync();
    ui.update();
    if (this.opts.onEvent) { try { this.opts.onEvent(type, data); } catch (e) { /* ignore */ } }
  }

  // --- view helpers -------------------------------------------------------------------

  viewOptions() {
    return { humanSeat: this.demo ? -1 : this.humanSeat, reveal: !!this.revealAll, revealSeats: this.demo ? new Set([0]) : null, noRack: this.demo };
  }

  centerLabel() {
    const e = this.engine;
    return t('table.center', { wind: t('table.wind.' + WIND_IDS[e.round % 4]), n: (e.handNo % 99) + 1, left: e.wall ? e.wallLeft() : 0 });
  }

  highlightFor(id, target) {
    if (this.hintId === id) return 'hint';
    if (this.turnReq && this.riichiMode && this.turnReq.p.riichiDiscards && this.turnReq.p.riichiDiscards.includes(id)) return 'riichi';
    if (this.claimReq && this.claimReq.p.tile.id === id) return 'claim';
    if (target && target.last && target.area === 'pond') return 'last';
    return null;
  }

  sortTiles(tiles) {
    const order = (k) => { const i = ['b', 'c', 'd', 'w', 'r', 'f', 's'].indexOf(k[0]); return i * 10 + (Number(k[1]) || 'ESWNRGW'.indexOf(k[1])); };
    return tiles.sort((a, b) => order(a.kind) - order(b.kind));
  }

  /** keyboard / gamepad actions; returns true when handled */
  action(name) {
    if (this.destroyed || this.paused) return false;
    const hand = this.engine.hands[this.humanSeat] || [];
    if (this.turnReq) {
      const p = this.turnReq.p;
      const pickable = hand.filter((x) => this.canPickTile(x.id));
      const idx = pickable.findIndex((x) => x.id === this.selected);
      switch (name) {
        case 'left': case 'right': {
          if (!pickable.length) return true;
          let i = idx < 0 ? (name === 'left' ? pickable.length - 1 : 0) : idx + (name === 'left' ? -1 : 1);
          i = (i + pickable.length) % pickable.length;
          this.selected = pickable[i].id;
          sfx('select');
          this.refreshPrompt();
          return true;
        }
        case 'select': case 'discard': case 'up':
          if (this.selected !== null && this.canPickTile(this.selected)) { this.doDiscard(this.selected); return true; }
          if (p.mustDiscard !== null) { this.doDiscard(p.mustDiscard); return true; }
          if (pickable.length) { this.selected = (p.drawn !== null && this.canPickTile(p.drawn)) ? p.drawn : pickable[pickable.length - 1].id; this.refreshPrompt(); }
          return true;
        case 'down': this.selected = null; this.refreshPrompt(); return true;
        case 'win': case 'claim':
          if (p.canTsumo) { this.doTsumo(); return true; }
          if (name === 'claim' && p.kongs.length) { this.doKong(p.kongs[0].kind); return true; }
          if (name === 'claim' && p.riichiDiscards) { this.riichiMode = !this.riichiMode; this.showTurnActions(); this.refreshPrompt(); return true; }
          return false;
        case 'pass':
          if (this.riichiMode) { this.riichiMode = false; this.showTurnActions(); this.refreshPrompt(); return true; }
          return false;
        case 'hint': {
          sfx('hint');
          if (p.canTsumo) { this.ui.setPrompt(t('table.hint.tsumo')); return true; }
          this.hintId = suggestDiscard(this.engine, this.humanSeat);
          this.selected = null;
          this.ui.setPrompt(t('table.hint.discard'));
          return true;
        }
        case 'sort': case 'undo': return false;
        default: return false;
      }
    }
    if (this.claimReq) {
      const { p, o, answer } = this.claimReq;
      switch (name) {
        case 'win': if (o.win) { answer({ type: 'win' }); return true; } return false;
        case 'claim': case 'select':
          if (o.win) answer({ type: 'win' });
          else if (o.kong) answer({ type: 'kong' });
          else if (o.pung) answer({ type: 'pung' });
          else if (o.chows.length) answer({ type: 'chow', chow: o.chows[0] });
          else answer({ type: 'pass' });
          return true;
        case 'pass': case 'back': answer({ type: 'pass' }); return true;
        case 'hint': {
          sfx('hint');
          const d = suggestClaim(this.engine, this.humanSeat, o, p.tile, p.from);
          this.ui.setPrompt(t('table.hint.claim', { action: t('table.claim.' + (d.type === 'win' ? (this.engine.rules.riichi ? 'ron' : 'mahjong') : d.type)) }));
          return true;
        }
        default: return false;
      }
    }
    if (this.ui.panel && (name === 'select' || name === 'claim')) {
      const b = this.ui.panel.querySelector('button.primary');
      if (b) { b.click(); return true; }
    }
    return false;
  }
}
