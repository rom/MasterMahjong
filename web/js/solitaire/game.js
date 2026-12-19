// Controller of the tile-matching games: owns the board model, the view
// (2D or 3D), the rules of the mode, scoring, timers, hints, undo and
// input. The UI shell talks to it through the same interface as the
// table game: start, pause, resume, destroy, setView, setTileset, resize,
// action(name), getState().

import { StackBoard, ConnectBoard } from './engine.js';
import { build, getLayout, LAYOUTS } from './layouts.js';
import { getMode, getLevel } from './modes.js';
import { tilesMatch } from '../core/tiles.js';
import { randomSeed, dailySeed } from '../core/rng.js';
import { Board2D } from '../render/board2d.js';
import { webglAvailable } from '../render/tile3d.js';
import { settings } from '../core/settings.js';
import { t } from '../core/i18n.js';

let Board3DClass = null;
async function load3D() {
  if (!Board3DClass) Board3DClass = (await import('../render/board3d.js')).Board3D;
  return Board3DClass;
}

const sfx = (name, opts) => { try { globalThis.mmAudio?.sfx(name, opts); } catch (e) { /* no audio */ } };

export class SolitaireGame {
  /**
   * opts: { container, mode, layout, difficulty, view, tileset, seed,
   *   players (race), playerNames, demo, felt, feltDark, onEnd(result),
   *   onEvent(type, data) }
   */
  constructor(opts) {
    this.opts = opts;
    this.mode = getMode(opts.mode);
    this.level = getLevel(opts.difficulty);
    this.container = opts.container;
    this.seed = this.mode.daily ? dailySeed() : (opts.seed || randomSeed());
    this.layoutId = this.mode.daily ? LAYOUTS[this.seed % (LAYOUTS.length - 2)].id : (opts.layout || 'turtle');
    if (!getLayout(this.layoutId)) this.layoutId = 'turtle';
    this.onEvent = opts.onEvent || (() => {});
    this.selected = [];
    this.hint = [];
    this.cursor = -1;
    this.hover = -1;
    this.score = 0;
    this.combo = 0;
    this.lastMatch = 0;
    this.hintsLeft = this.mode.zen ? Infinity : this.level.hints;
    this.shufflesLeft = this.mode.zen ? Infinity : this.level.shuffles;
    this.undoLeft = this.mode.zen ? Infinity : this.level.undo;
    this.misses = 0;
    this.elapsed = 0;
    this.paused = true;
    this.over = false;
    this.busy = false;
    this.players = this.mode.race ? Math.max(2, Math.min(4, opts.players || 2)) : 1;
    this.playerNames = opts.playerNames || [];
    this.playerScores = new Array(this.players).fill(0);
    this.turn = 0;
    this.turnLeft = this.level.raceTurn;
    this.revealed = new Set(); // memory mode: tiles shown face up for a moment
    this.buildBoard();
    if (this.mode.timed) this.timeLeft = Math.round(this.board.tiles.length * this.level.timePerTile);
    this.onPointer = this.onPointer.bind(this);
    this.onMove = this.onMove.bind(this);
  }

  buildBoard() {
    const m = this.mode;
    if (m.board === 'connect') {
      const [c, r] = this.level.grid;
      this.board = new ConnectBoard(c, r, { seed: this.seed, gravity: m.gravity, turns: this.level.turns });
    } else {
      const pos = build(this.layoutId, m.group);
      this.board = new StackBoard(pos, { seed: this.seed, group: m.group, solvable: m.zen || m.daily || this.level.solvable });
    }
    this.totalTiles = this.board.tiles.length;
  }

  async mountView(view) {
    if (this.view) { this.view.destroy(); this.view = null; }
    const want3d = view === '3d' && webglAvailable();
    const opts = { tileset: this.opts.tileset, highlightFree: this.highlightOn(), indices: settings.get('showIndices'),
      felt: this.opts.felt, feltDark: this.opts.feltDark, tilt: settings.get('cameraTilt') };
    if (want3d) {
      try {
        const B3 = await load3D();
        this.view = new B3(this.container, opts);
      } catch (e) {
        console.warn('3D view unavailable, using 2D', e);
      }
    }
    if (!this.view) this.view = new Board2D(this.container, opts);
    this.viewKind = this.view instanceof Board2D ? '2d' : '3d';
    if (this.insets) this.view.setInsets(this.insets);
    this.view.setBoard(this.board);
    this.refresh();
    const el = this.view.canvas;
    el.addEventListener('click', this.onPointer);
    el.addEventListener('pointermove', this.onMove);
    el.addEventListener('pointerleave', () => { this.hover = -1; this.refresh(); });
  }

  highlightOn() {
    if (this.level.highlight === true) return true;
    if (this.level.highlight === false) return false;
    return !!settings.get('highlightFree');
  }

  setInsets(i) { this.insets = i; this.view && this.view.setInsets(i); }

  async start() {
    await this.mountView(this.opts.view || '3d');
    this.paused = false;
    this.lastTick = performance.now();
    this.timer = setInterval(() => this.tick(), 250);
    this.emitHud();
    this.onEvent('start', { mode: this.mode.id, layout: this.layoutId, tiles: this.totalTiles });
    if (this.mode.memory) this.peekAll();
    if (this.opts.demo) this.runDemo();
  }

  tick() {
    const now = performance.now();
    const dt = (now - this.lastTick) / 1000;
    this.lastTick = now;
    if (this.paused || this.over) return;
    this.elapsed += dt;
    if (this.mode.timed) {
      const before = this.timeLeft;
      this.timeLeft -= dt;
      if (Math.ceil(before) !== Math.ceil(this.timeLeft) && this.timeLeft <= 10 && this.timeLeft > 0) sfx('tick');
      if (this.timeLeft <= 0) { this.timeLeft = 0; this.finish(false, 'timeup'); }
    }
    if (this.mode.race) {
      this.turnLeft -= dt;
      if (this.turnLeft <= 0) {
        this.playerScores[this.turn] = Math.max(0, this.playerScores[this.turn] - 50);
        this.onEvent('message', { text: t('sol.raceTimeout', { name: this.playerName(this.turn) }) });
        this.nextTurn();
      }
    }
    this.emitHud();
  }

  playerName(i) { return this.playerNames[i] || t('sol.player', { n: i + 1 }); }

  nextTurn() {
    this.turn = (this.turn + 1) % this.players;
    this.turnLeft = this.level.raceTurn;
    this.selected = [];
    this.onEvent('turn', { player: this.turn, name: this.playerName(this.turn) });
    this.refresh();
  }

  getState() {
    return {
      kind: 'solitaire', mode: this.mode.id, layout: this.layoutId, difficulty: this.opts.difficulty,
      score: Math.round(this.score), elapsed: this.elapsed, timeLeft: this.timeLeft, timed: !!this.mode.timed,
      tilesLeft: this.board.remaining(), totalTiles: this.totalTiles,
      moves: this.board.moves(999).length, combo: this.combo,
      hintsLeft: this.hintsLeft, shufflesLeft: this.shufflesLeft, undoLeft: this.undoLeft,
      canUndo: this.board.history.length > 0 && this.undoLeft > 0, canRedo: this.board.future.length > 0,
      race: this.mode.race ? { turn: this.turn, scores: this.playerScores.slice(), names: this.playerScores.map((_, i) => this.playerName(i)), turnLeft: this.turnLeft } : null,
      misses: this.misses, zen: !!this.mode.zen, view: this.viewKind, paused: this.paused, over: this.over,
    };
  }

  emitHud() { this.onEvent('hud', this.getState()); }

  refresh() {
    if (!this.view) return;
    const free = new Set();
    const dim = new Set();
    for (const tl of this.board.tiles) {
      if (tl.removed) continue;
      if (this.board.isFree(tl)) free.add(tl.id); else dim.add(tl.id);
    }
    const faceDown = new Set();
    if (this.mode.memory) for (const tl of this.board.tiles) if (!tl.removed && !this.revealed.has(tl.id)) faceDown.add(tl.id);
    this.view.sync({ selected: new Set(this.selected), hint: new Set(this.hint), cursor: this.cursor, hover: this.hover, free, dim, faceDown });
  }

  // --- input ------------------------------------------------------------------

  onPointer(e) {
    if (this.opts.demo) return;
    const id = this.view.pick(e.clientX, e.clientY);
    if (id >= 0) { this.cursor = -1; this.select(id); }
    else if (this.selected.length) { this.selected = []; this.refresh(); }
  }

  onMove(e) {
    if (e.pointerType === 'touch') return;
    const id = this.view.pick(e.clientX, e.clientY);
    const h = id >= 0 && this.board.isFree(this.board.tiles[id]) ? id : -1;
    if (h !== this.hover) { this.hover = h; this.refresh(); }
  }

  select(id) {
    if (this.paused || this.over || this.busy) return;
    const tile = this.board.tiles[id];
    if (!tile || tile.removed) return;
    if (!this.board.isFree(tile)) {
      sfx('nomatch', { volume: 0.5 });
      this.onEvent('blocked', { id });
      return;
    }
    const i = this.selected.indexOf(id);
    if (i >= 0) {
      this.selected.splice(i, 1);
      if (this.mode.memory) this.revealed.delete(id);
      sfx('deselect');
      this.refresh();
      return;
    }
    this.hint = [];
    this.selected.push(id);
    if (this.mode.memory) this.revealed.add(id);
    sfx('select');
    const group = this.board.group;
    if (this.selected.length < group) {
      // early mismatch for triples
      const ks = this.selected.map((s) => this.board.tiles[s].kind);
      if (!ks.every((k) => tilesMatch(k, ks[0]))) return this.mismatch();
      this.refresh();
      return;
    }
    const ts = this.selected.map((s) => this.board.tiles[s]);
    if (this.board.canRemove(ts)) this.match(ts);
    else this.mismatch();
  }

  mismatch() {
    sfx('nomatch');
    this.combo = 0;
    this.misses++;
    if (this.mode.memory) {
      this.busy = true;
      this.refresh();
      setTimeout(() => {
        for (const id of this.selected) this.revealed.delete(id);
        this.selected = [];
        this.busy = false;
        this.score = Math.max(0, this.score - 20 * this.level.mult);
        this.refresh();
        if (this.mode.race) this.nextTurn();
      }, this.level.memoryPeek);
      return;
    }
    // keep the last tile selected so the player can continue from it
    this.selected = [this.selected[this.selected.length - 1]];
    this.refresh();
  }

  async match(ts) {
    const now = performance.now();
    this.combo = now - this.lastMatch < 4000 ? Math.min(8, this.combo + 1) : 1;
    this.lastMatch = now;
    const path = this.board.type === 'connect' ? this.board.path(ts[0], ts[1]) : null;
    this.board.remove(ts);
    const ids = ts.map((x) => x.id);
    this.selected = [];
    this.hint = [];
    this.cursor = -1;
    if (this.mode.memory) for (const id of ids) this.revealed.delete(id);
    const pts = this.mode.scored ? Math.round(100 * this.combo * this.level.mult * (this.mode.memory ? 1.5 : 1)) : 0;
    this.score += pts;
    if (this.mode.race) this.playerScores[this.turn] += pts;
    if (this.mode.timed) this.timeLeft += this.level.bonusTime;
    sfx('match', { combo: this.combo });
    if (this.combo >= 3) sfx('combo', { combo: this.combo });
    this.onEvent('match', { ids, points: pts, combo: this.combo, at: this.view.screenOf(ids[0]) });
    this.refresh();
    this.busy = true;
    await this.view.animateRemove(ids, { path });
    this.busy = false;
    this.refresh();
    this.emitHud();
    if (this.board.remaining() === 0) return this.finish(true);
    if (this.mode.race) this.nextTurn();
    this.checkStuck();
  }

  checkStuck() {
    if (this.board.hasMoves()) return;
    if (this.shufflesLeft > 0 && (this.level.autoShuffle || settings.get('autoShuffle') || this.opts.demo)) {
      this.onEvent('message', { text: t('sol.noMovesShuffle') });
      setTimeout(() => this.doShuffle(true), 700);
    } else if (this.shufflesLeft > 0) {
      this.onEvent('message', { text: t('sol.noMoves') });
    } else if (this.undoLeft > 0 && this.board.history.length) {
      this.onEvent('message', { text: t('sol.noMovesUndo') });
    } else {
      this.finish(false, 'stuck');
    }
  }

  async doShuffle(auto = false) {
    if (this.paused || this.over || this.busy) return false;
    if (this.shufflesLeft <= 0) { sfx('nomatch'); return false; }
    this.shufflesLeft--;
    if (!this.mode.zen) this.score = Math.max(0, this.score - 200 * this.level.mult);
    this.selected = []; this.hint = [];
    sfx('shuffle');
    this.busy = true;
    await this.view.animateShuffle(() => this.board.shuffleLive());
    this.busy = false;
    this.combo = 0;
    this.refresh();
    this.emitHud();
    this.onEvent('shuffle', { auto });
    this.checkStuck();
    return true;
  }

  doHint() {
    if (this.paused || this.over || this.busy) return false;
    if (this.hintsLeft <= 0) { sfx('nomatch'); this.onEvent('message', { text: t('sol.noHints') }); return false; }
    const h = this.board.hint();
    if (!h) { this.checkStuck(); return false; }
    this.hintsLeft--;
    if (!this.mode.zen) this.score = Math.max(0, this.score - 50 * this.level.mult);
    this.hint = h.map((x) => x.id);
    if (this.mode.memory) {
      // flash the pair
      for (const id of this.hint) this.revealed.add(id);
      setTimeout(() => { for (const id of h.map((x) => x.id)) if (!this.selected.includes(id)) this.revealed.delete(id); this.refresh(); }, this.level.memoryPeek);
    }
    sfx('hint');
    this.refresh();
    this.emitHud();
    clearTimeout(this.hintTimer);
    this.hintTimer = setTimeout(() => { this.hint = []; this.refresh(); }, 4000);
    return true;
  }

  doUndo() {
    if (this.busy || this.over || this.mode.race) return false;
    if (this.undoLeft <= 0 || !this.board.history.length) { sfx('nomatch'); return false; }
    const h = this.board.undo();
    if (!h) return false;
    if (this.undoLeft !== Infinity) this.undoLeft--;
    if (!this.mode.zen) this.score = Math.max(0, this.score - 30 * this.level.mult);
    this.combo = 0;
    this.selected = [];
    if (h.type === 'shuffle') this.view.refreshFaces?.();
    sfx('undo');
    this.refresh();
    this.emitHud();
    return true;
  }

  doRedo() {
    if (this.busy || this.over || this.mode.race) return false;
    const h = this.board.redo();
    if (!h) return false;
    if (h.type === 'shuffle') this.view.refreshFaces?.();
    sfx('redo');
    this.refresh();
    this.emitHud();
    return true;
  }

  /** memory mode: show every free tile for a moment at the start */
  peekAll() {
    for (const tl of this.board.tiles) if (this.board.isFree(tl)) this.revealed.add(tl.id);
    this.refresh();
    setTimeout(() => { this.revealed.clear(); this.refresh(); }, this.level.memoryPeek * 2.5);
  }

  /** Keyboard navigation: move the cursor to the nearest free tile in a direction. */
  moveCursor(dx, dy) {
    const free = this.board.tiles.filter((x) => !x.removed && this.board.isFree(x));
    if (!free.length) return;
    if (this.cursor < 0 || this.board.tiles[this.cursor].removed) {
      this.cursor = free.sort((a, b) => a.y - b.y || a.x - b.x)[0].id;
      this.refresh();
      return;
    }
    const cur = this.view.screenOf(this.cursor);
    let best = null, bestD = Infinity;
    for (const x of free) {
      if (x.id === this.cursor) continue;
      const p = this.view.screenOf(x.id);
      const vx = p.x - cur.x, vy = p.y - cur.y;
      const along = vx * dx + vy * dy;
      if (along <= 4) continue;
      const across = Math.abs(vx * dy - vy * dx);
      const d = along + across * 2.2;
      if (d < bestD) { bestD = d; best = x; }
    }
    if (best) { this.cursor = best.id; sfx('click', { volume: 0.4 }); this.refresh(); }
  }

  action(name) {
    if (this.opts.demo) return false;
    switch (name) {
      case 'up': this.moveCursor(0, -1); return true;
      case 'down': this.moveCursor(0, 1); return true;
      case 'left': this.moveCursor(-1, 0); return true;
      case 'right': this.moveCursor(1, 0); return true;
      case 'select': if (this.cursor >= 0) { this.select(this.cursor); return true; } this.moveCursor(1, 0); return true;
      case 'hint': return this.doHint();
      case 'undo': return this.doUndo();
      case 'redo': return this.doRedo();
      case 'shuffle': return this.doShuffle();
      case 'rotateLeft': this.view.rotate?.(-Math.PI / 8); return true;
      case 'rotateRight': this.view.rotate?.(Math.PI / 8); return true;
      case 'zoomIn': this.view.setZoom?.((this.view.zoom || 1) * 1.15); return true;
      case 'zoomOut': this.view.setZoom?.((this.view.zoom || 1) / 1.15); return true;
      default: return false;
    }
  }

  // --- demo (attract mode): the computer plays --------------------------------

  async runDemo() {
    const delay = (ms) => new Promise((r) => setTimeout(r, ms));
    this.demoRunning = true;
    while (this.demoRunning && !this.over) {
      await delay(650);
      if (!this.demoRunning || this.paused || this.busy) continue;
      const h = this.board.hint();
      if (!h) { if (!this.board.remaining()) break; await this.doShuffle(true) || this.board.shuffleLive(); continue; }
      this.hint = h.map((x) => x.id); this.refresh();
      await delay(450);
      for (const x of h) {
        if (!this.demoRunning) return;
        this.cursor = x.id; this.refresh();
        await delay(260);
        this.select(x.id);
      }
    }
  }

  finish(won, reason) {
    if (this.over) return;
    this.over = true;
    this.demoRunning = false;
    clearInterval(this.timer);
    let bonus = 0;
    if (won && this.mode.scored) {
      const par = this.totalTiles * this.level.timePerTile;
      bonus = Math.round((2000 + Math.max(0, par - this.elapsed) * 10) * this.level.mult);
      if (this.mode.timed) bonus += Math.round(this.timeLeft * 25 * this.level.mult);
      this.score += bonus;
    }
    if (won) { sfx('win'); this.view.celebrate?.(); } else sfx('lose');
    this.emitHud();
    let winner = null;
    if (this.mode.race) {
      const best = Math.max(...this.playerScores);
      winner = this.playerScores.indexOf(best);
    }
    const result = {
      kind: 'solitaire', won, reason, mode: this.mode.id, layout: this.layoutId, difficulty: this.opts.difficulty,
      score: Math.round(this.score), bonus, seconds: Math.max(1, Math.round(this.elapsed)), tiles: this.totalTiles,
      tilesLeft: this.board.remaining(), misses: this.misses, seed: this.seed,
      race: this.mode.race ? { scores: this.playerScores.slice(), names: this.playerScores.map((_, i) => this.playerName(i)), winner } : null,
    };
    setTimeout(() => this.opts.onEnd && this.opts.onEnd(result), won ? 1600 : 900);
  }

  pause() { this.paused = true; this.emitHud(); }
  resume() { this.paused = false; this.lastTick = performance.now(); this.emitHud(); }

  async setView(v) {
    if (v === this.viewKind) return;
    await this.mountView(v);
    this.emitHud();
  }

  setTileset(id) { this.opts.tileset = id; this.view && this.view.setTileset(id); }
  setFelt(felt, dark) { this.opts.felt = felt; this.opts.feltDark = dark; this.view?.setFelt?.(felt, dark); }
  setOption(k, v) {
    if (k === 'highlightFree') this.view?.setOption('highlightFree', this.highlightOn());
    if (k === 'showIndices') this.view?.setOption('indices', v);
  }
  resize() { this.view && this.view.resize(); }

  destroy() {
    this.demoRunning = false;
    this.over = true;
    clearInterval(this.timer);
    clearTimeout(this.hintTimer);
    if (this.view) this.view.destroy();
  }
}
