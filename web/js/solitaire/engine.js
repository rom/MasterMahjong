// Rules of the tile-matching games. DOM-free, tested with node --test.
//
// Two board types share one interface:
//   StackBoard   Mahjong solitaire: tiles stacked in a layout. A tile is
//                free when nothing lies on it and its left or right side is
//                open. Pairs (or triples) of matching free tiles are removed.
//   ConnectBoard a flat grid: two matching tiles are removed when they can
//                be joined by a line of at most three straight segments that
//                runs through empty cells or around the border. With gravity
//                the tiles above fall down after every match.
//
// Deals are solvable by construction: kinds are assigned while removing the
// positions in a random legal order, so that order is a solution.

import { rng, shuffle } from '../core/rng.js';
import { solitaireKinds, tilesMatch, matchKey } from '../core/tiles.js';

const overlaps = (a, b) => Math.abs(a.x - b.x) < 2 && Math.abs(a.y - b.y) < 2;

export class StackBoard {
  /**
   * positions [{x, y, z}], opts: { seed, group (2|3), solvable, freeRule
   * ('classic' | 'relaxed'), kinds (custom kind list) }
   */
  constructor(positions, opts = {}) {
    this.type = 'stack';
    this.group = opts.group || 2;
    this.freeRule = opts.freeRule || 'classic';
    this.rand = rng(opts.seed || 1);
    this.tiles = positions.map((p, id) => ({ id, x: p.x, y: p.y, z: p.z, kind: '', removed: false }));
    this.buildNeighbours();
    this.history = [];
    this.future = [];
    this.deal(opts.solvable !== false, opts.kinds);
  }

  buildNeighbours() {
    // for each tile: tiles lying on it, and tiles touching its left/right side
    for (const t of this.tiles) { t.above = []; t.left = []; t.right = []; }
    for (const a of this.tiles) {
      for (const b of this.tiles) {
        if (a === b) continue;
        if (b.z === a.z + 1 && overlaps(a, b)) a.above.push(b);
        if (b.z === a.z && Math.abs(b.y - a.y) < 2) {
          if (b.x === a.x - 2) a.left.push(b);
          if (b.x === a.x + 2) a.right.push(b);
        }
      }
    }
  }

  isFree(t) {
    if (t.removed) return false;
    for (const b of t.above) if (!b.removed) return false;
    if (this.freeRule === 'relaxed') return true;
    const leftOpen = t.left.every((b) => b.removed);
    const rightOpen = t.right.every((b) => b.removed);
    return leftOpen || rightOpen;
  }

  live() { return this.tiles.filter((t) => !t.removed); }
  remaining() { let n = 0; for (const t of this.tiles) if (!t.removed) n++; return n; }
  freeTiles() { return this.tiles.filter((t) => this.isFree(t)); }

  /**
   * Assign kinds to the live tiles. solvable: by simulated removal; else
   * a plain shuffle (may be unsolvable, like a real shuffled wall).
   */
  deal(solvable = true, kinds) {
    const live = this.live();
    const groups = kinds ? chunk(kinds, this.group) : solitaireKinds(live.length, this.group);
    // use exactly the groups needed, shuffled
    const need = live.length / this.group;
    let pool = shuffle(groups.slice(0, need).map((g) => g.slice()), this.rand);
    if (!solvable) {
      const flat = shuffle(pool.flat(), this.rand);
      live.forEach((t, i) => { t.kind = flat[i]; });
      return true;
    }
    for (let attempt = 0; attempt < 60; attempt++) {
      const order = this.randomRemovalOrder(live);
      if (!order) continue;
      pool = shuffle(pool, this.rand);
      order.forEach((ids, gi) => {
        const g = shuffle(pool[gi].slice(), this.rand);
        ids.forEach((t, j) => { t.kind = g[j]; });
      });
      return true;
    }
    // give up on solvability (only possible for pathological layouts)
    const flat = shuffle(pool.flat(), this.rand);
    live.forEach((t, i) => { t.kind = flat[i]; });
    return false;
  }

  /** A random sequence of groups of positions that can be removed in order. */
  randomRemovalOrder(live) {
    const saved = live.map((t) => t.removed);
    const order = [];
    let left = live.length;
    while (left > 0) {
      const free = live.filter((t) => !t.removed && this.isFree(t));
      if (free.length < this.group) break;
      // prefer tiles that unblock others and pairs far apart: keeps deals interesting
      shuffle(free, this.rand);
      free.sort((a, b) => b.z - a.z + (this.rand() - 0.5) * 2);
      const g = [free[0]];
      for (let i = 1; g.length < this.group && i < free.length; i++) g.push(free[i]);
      // if picking two from the same short row would make the rest
      // unremovable we just retry the whole order
      for (const t of g) t.removed = true;
      order.push(g);
      left -= this.group;
    }
    live.forEach((t, i) => { t.removed = saved[i]; });
    return left === 0 ? order : null;
  }

  /** Can these tiles be removed together? */
  canRemove(ts) {
    if (ts.length !== this.group) return false;
    if (new Set(ts).size !== ts.length) return false;
    if (!ts.every((t) => this.isFree(t))) return false;
    return ts.every((t) => tilesMatch(t.kind, ts[0].kind));
  }

  remove(ts) {
    if (!this.canRemove(ts)) return false;
    for (const t of ts) t.removed = true;
    this.history.push({ type: 'remove', ids: ts.map((t) => t.id) });
    this.future = [];
    return true;
  }

  undo() {
    const h = this.history.pop();
    if (!h) return null;
    if (h.type === 'remove') for (const id of h.ids) this.tiles[id].removed = false;
    if (h.type === 'shuffle') for (const [id, k] of h.before) this.tiles[id].kind = k;
    this.future.push(h);
    return h;
  }

  redo() {
    const h = this.future.pop();
    if (!h) return null;
    if (h.type === 'remove') for (const id of h.ids) this.tiles[id].removed = true;
    if (h.type === 'shuffle') for (const [id, k] of h.after) this.tiles[id].kind = k;
    this.history.push(h);
    return h;
  }

  /** All removable groups among the free tiles. */
  moves(limit = Infinity) {
    const by = new Map();
    for (const t of this.freeTiles()) {
      const k = matchKey(t.kind);
      if (!by.has(k)) by.set(k, []);
      by.get(k).push(t);
    }
    const out = [];
    for (const list of by.values()) {
      if (list.length < this.group) continue;
      for (const g of combinations(list, this.group)) {
        out.push(g);
        if (out.length >= limit) return out;
      }
    }
    return out;
  }

  hasMoves() { return this.moves(1).length > 0; }

  /** Rearrange the live tiles' kinds into a solvable state. */
  shuffleLive() {
    const live = this.live();
    const before = live.map((t) => [t.id, t.kind]);
    const kinds = live.map((t) => t.kind);
    // regroup kinds by match key into groups
    const by = new Map();
    for (const k of kinds) { const m = matchKey(k); if (!by.has(m)) by.set(m, []); by.get(m).push(k); }
    const groups = [];
    for (const list of by.values()) for (let i = 0; i + this.group <= list.length; i += this.group) groups.push(list.slice(i, i + this.group));
    const ok = this.deal(true, groups.flat());
    const after = live.map((t) => [t.id, t.kind]);
    this.history.push({ type: 'shuffle', before, after });
    this.future = [];
    return ok;
  }

  /**
   * A hint: a removable group, chosen to keep the game going: prefer
   * groups that free covered tiles, and complete sets (all copies free).
   */
  hint() {
    const ms = this.moves(400);
    if (!ms.length) return null;
    let best = null, bestScore = -Infinity;
    for (const g of ms) {
      let s = 0;
      for (const t of g) {
        s += t.z * 3;
        // how many tiles become free / less blocked
        for (const b of this.tiles) if (!b.removed && (b.left.includes(t) || b.right.includes(t))) s += 1;
      }
      const all = this.live().filter((t) => tilesMatch(t.kind, g[0].kind)).length;
      if (all === g.length) s += 4;
      if (s > bestScore) { bestScore = s; best = g; }
    }
    return best;
  }

  /** Quick depth-limited solver: is the board still solvable? (best effort) */
  solvable(budget = 20000) {
    const memo = new Set();
    let steps = 0;
    const key = () => this.tiles.map((t) => (t.removed ? 0 : 1)).join('');
    const rec = () => {
      if (this.remaining() === 0) return true;
      if (++steps > budget) return null;
      const k = key();
      if (memo.has(k)) return false;
      const ms = this.moves(60);
      for (const g of ms) {
        for (const t of g) t.removed = true;
        const r = rec();
        for (const t of g) t.removed = false;
        if (r !== false) return r;
      }
      memo.add(k);
      return false;
    };
    return rec();
  }
}

export class ConnectBoard {
  /**
   * cols x rows grid. opts: { seed, gravity, turns (max bends, default 2),
   * fill (0..1, default 1) }
   */
  constructor(cols, rows, opts = {}) {
    this.type = 'connect';
    this.group = 2;
    this.cols = cols; this.rows = rows;
    this.gravity = !!opts.gravity;
    this.maxTurns = opts.turns ?? 2;
    this.rand = rng(opts.seed || 1);
    this.tiles = [];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      this.tiles.push({ id: this.tiles.length, col: c, row: r, x: c * 2, y: r * 2, z: 0, kind: '', removed: false });
    }
    this.history = [];
    this.future = [];
    this.deal();
  }

  at(c, r) {
    if (c < 0 || r < 0 || c >= this.cols || r >= this.rows) return null;
    return this.grid[r * this.cols + c];
  }

  rebuildGrid() {
    this.grid = new Array(this.cols * this.rows).fill(null);
    for (const t of this.tiles) if (!t.removed) this.grid[t.row * this.cols + t.col] = t;
  }

  deal() {
    const n = this.tiles.length;
    const kinds = solitaireKinds(n, 2, { bonus: true }).flat().slice(0, n);
    for (let attempt = 0; attempt < 30; attempt++) {
      shuffle(kinds, this.rand);
      this.tiles.forEach((t, i) => { t.kind = kinds[i]; });
      this.rebuildGrid();
      if (this.hasMoves()) return;
    }
  }

  live() { return this.tiles.filter((t) => !t.removed); }
  remaining() { let n = 0; for (const t of this.tiles) if (!t.removed) n++; return n; }
  isFree(t) { return !t.removed; }
  freeTiles() { return this.live(); }

  /**
   * Path between a and b: list of [col, row] corners (with the border
   * ring at -1 and cols/rows), or null.
   */
  path(a, b) {
    if (a === b || a.removed || b.removed || !tilesMatch(a.kind, b.kind)) return null;
    const C = this.cols + 2, R = this.rows + 2;
    const empty = (c, r) => {
      if (c === b.col && r === b.row) return true;
      if (c < -1 || r < -1 || c > this.cols || r > this.rows) return false;
      const t = this.at(c, r);
      return !t;
    };
    // BFS over (cell, direction) with turn counts
    const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    const best = new Map();
    const queue = [];
    for (let d = 0; d < 4; d++) queue.push({ c: a.col, r: a.row, d, turns: 0, prev: null });
    while (queue.length) {
      const cur = queue.shift();
      const [dc, dr] = DIRS[cur.d];
      let c = cur.c + dc, r = cur.r + dr;
      while (empty(c, r)) {
        const node = { c, r, d: cur.d, turns: cur.turns, prev: cur };
        if (c === b.col && r === b.row) return tracePath(node, a);
        const key = (r + 1) * C * 4 + (c + 1) * 4 + cur.d;
        if (!best.has(key) || best.get(key) > cur.turns) {
          best.set(key, cur.turns);
          if (cur.turns < this.maxTurns) {
            for (let nd = 0; nd < 4; nd++) if (nd !== cur.d && (nd ^ 1) !== cur.d) queue.push({ c, r, d: nd, turns: cur.turns + 1, prev: node });
          }
        }
        c += dc; r += dr;
      }
    }
    void R;
    return null;
  }

  canRemove(ts) { return ts.length === 2 && !!this.path(ts[0], ts[1]); }

  remove(ts) {
    const p = this.canRemove(ts) ? this.path(ts[0], ts[1]) : null;
    if (!p) return false;
    for (const t of ts) t.removed = true;
    const moved = [];
    if (this.gravity) {
      // tiles fall down within their column
      for (let c = 0; c < this.cols; c++) {
        const col = this.tiles.filter((t) => t.col === c && !t.removed).sort((x, y) => y.row - x.row);
        let r = this.rows - 1;
        for (const t of col) {
          if (t.row !== r) { moved.push([t.id, t.row, r]); t.row = r; t.y = r * 2; }
          r--;
        }
      }
    }
    this.rebuildGrid();
    this.history.push({ type: 'remove', ids: ts.map((t) => t.id), moved, path: p });
    this.future = [];
    this.lastPath = p;
    return true;
  }

  undo() {
    const h = this.history.pop();
    if (!h) return null;
    if (h.type === 'remove') {
      for (const [id, from] of h.moved.slice().reverse()) { const t = this.tiles[id]; t.row = from; t.y = from * 2; }
      for (const id of h.ids) this.tiles[id].removed = false;
    }
    if (h.type === 'shuffle') for (const [id, k] of h.before) this.tiles[id].kind = k;
    this.rebuildGrid();
    this.future.push(h);
    return h;
  }

  redo() {
    const h = this.future.pop();
    if (!h) return null;
    if (h.type === 'remove') {
      for (const id of h.ids) this.tiles[id].removed = true;
      for (const [id, , to] of h.moved) { const t = this.tiles[id]; t.row = to; t.y = to * 2; }
    }
    if (h.type === 'shuffle') for (const [id, k] of h.after) this.tiles[id].kind = k;
    this.rebuildGrid();
    this.history.push(h);
    return h;
  }

  moves(limit = Infinity) {
    const out = [];
    const by = new Map();
    for (const t of this.live()) { const k = matchKey(t.kind); if (!by.has(k)) by.set(k, []); by.get(k).push(t); }
    for (const list of by.values()) {
      for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
        if (this.path(list[i], list[j])) { out.push([list[i], list[j]]); if (out.length >= limit) return out; }
      }
    }
    return out;
  }

  hasMoves() { return this.moves(1).length > 0; }

  hint() {
    const ms = this.moves(50);
    return ms.length ? ms[Math.floor(this.rand() * Math.min(ms.length, 3))] : null;
  }

  shuffleLive() {
    const live = this.live();
    const before = live.map((t) => [t.id, t.kind]);
    for (let attempt = 0; attempt < 40; attempt++) {
      const kinds = shuffle(live.map((t) => t.kind), this.rand);
      live.forEach((t, i) => { t.kind = kinds[i]; });
      if (this.hasMoves()) break;
    }
    this.history.push({ type: 'shuffle', before, after: live.map((t) => [t.id, t.kind]) });
    this.future = [];
    return true;
  }

  solvable() { return this.hasMoves() || this.remaining() === 0; }
}

function tracePath(node, a) {
  const pts = [];
  let n = node;
  while (n) { pts.push([n.c, n.r]); n = n.prev; }
  pts.push([a.col, a.row]);
  pts.reverse();
  // keep only corners
  const out = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const [px, py] = out[out.length - 1], [cx, cy] = pts[i], [nx, ny] = pts[i + 1];
    const d1 = [Math.sign(cx - px), Math.sign(cy - py)], d2 = [Math.sign(nx - cx), Math.sign(ny - cy)];
    if (d1[0] !== d2[0] || d1[1] !== d2[1]) out.push(pts[i]);
  }
  out.push(pts[pts.length - 1]);
  return out.filter((p, i) => i === 0 || p[0] !== out[i - 1]?.[0] || p[1] !== out[i - 1]?.[1]);
}

function chunk(arr, n) {
  const out = [];
  for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n));
  return out;
}

function* combinations(list, k, start = 0, acc = []) {
  if (acc.length === k) { yield acc.slice(); return; }
  for (let i = start; i < list.length; i++) {
    acc.push(list[i]);
    yield* combinations(list, k, i + 1, acc);
    acc.pop();
  }
}
