// The table game engine: a pure state machine without DOM.
//
// Seats are numbered 0..n-1 in turn order (play passes to seat+1, the
// player on your right). Seat 0 is the human in the views. The controller
// asks pending() what decision is needed and answers with discard(),
// tsumo(), kong(), resolveClaims() or nextHand(). Every change is reported
// through onEvent(type, data) so the views can animate it.
//
// Tile sets by player count:
//   4 players  the full set (136 tiles, + 8 flowers/seasons when the
//              ruleset uses them)
//   3 players  characters 2-8 removed, like Japanese sanma (108 + bonus)
//   2 players  all characters removed (100 + bonus)

import { buildSet, isBonus, SUITS } from '../core/tiles.js';
import { rng, shuffle } from '../core/rng.js';
import { getRuleset } from './rules/index.js';
import { IDX, idx, toCounts, shanten, waits, N_KINDS } from './hand.js';

export const MATCH_LENGTHS = ['hand', 'east', 'full'];

/** Build the tiles for a player count and ruleset. */
export function tilesFor(n, rules) {
  let tiles = buildSet({ bonus: !!rules.useBonus });
  if (n === 3) tiles = tiles.filter((t) => !(t.kind[0] === 'c' && t.kind[1] >= '2' && t.kind[1] <= '8'));
  if (n === 2) tiles = tiles.filter((t) => t.kind[0] !== 'c');
  return tiles.map((t, i) => ({ id: i, kind: t.kind }));
}

export class Engine {
  /**
   * opts: { ruleset, players, seed, matchLength, luck: [bool per seat],
   *         onEvent(type, data) }
   */
  constructor(opts = {}) {
    this.rules = getRuleset(opts.ruleset);
    this.n = Math.max(2, Math.min(4, opts.players || 4));
    this.rand = rng(opts.seed >>> 0 || 1);
    this.matchLength = MATCH_LENGTHS.includes(opts.matchLength) ? opts.matchLength : 'east';
    this.luck = opts.luck || [];
    this.onEvent = opts.onEvent || (() => {});
    this.scores = new Array(this.n).fill(this.rules.startScore);
    this.dealer = 0;
    this.firstDealer = 0;
    this.round = 0; // prevailing wind index
    this.handNo = 0;
    this.honba = 0;
    this.riichiSticks = 0;
    this.history = [];
    this.phase = 'idle';
    this.allTiles = tilesFor(this.n, this.rules);
    this.chowAllowed = this.rules.allowChow(this.n);
  }

  emit(type, data = {}) { this.onEvent(type, data); }

  seatWind(s) { return 27 + ((s - this.dealer + this.n) % this.n); }
  seatNo(s) { return (s - this.dealer + this.n) % this.n; }
  roundWind() { return 27 + (this.round % 4); }

  // --- hand set-up ------------------------------------------------------------

  startHand() {
    const n = this.n;
    const tiles = this.allTiles.map((t) => ({ id: t.id, kind: t.kind }));
    shuffle(tiles, this.rand);
    tiles.forEach((t, i) => { t.slot = i; });
    this.wallSize = tiles.length;
    this.dice = [1 + Math.floor(this.rand() * 6), 1 + Math.floor(this.rand() * 6)];
    this.breakAt = ((this.dice[0] + this.dice[1]) * 7) % 4;
    this.dead = tiles.splice(tiles.length - 14, 14);
    this.wall = tiles;
    this.hands = Array.from({ length: n }, () => []);
    this.melds = Array.from({ length: n }, () => []);
    this.discards = Array.from({ length: n }, () => []);
    this.bonus = Array.from({ length: n }, () => []);
    this.riichi = Array.from({ length: n }, () => ({ declared: false, double: false, ippatsu: false, at: -1, furiten: false }));
    this.firstGo = new Array(n).fill(true);
    this.calls = 0;
    this.turn = this.dealer;
    this.drawn = null;
    this.afterKong = false;
    this.lastDiscard = null;
    this.claimOptions = null;
    this.pendingKong = null;
    this.result = null;
    this.discardCount = 0;
    this.doraIndicators = [];
    this.uraIndicators = [];
    if (this.rules.riichi) this.revealDora();
    this.phase = 'dealing';
    this.emit('handStart', { dealer: this.dealer, round: this.round, handNo: this.handNo, dice: this.dice });
    // deal 13 each, dealer draws the 14th as a normal turn
    for (let k = 0; k < 13; k++) for (let i = 0; i < n; i++) this.hands[(this.dealer + i) % n].push(this.wall.shift());
    this.emit('deal', {});
    for (let i = 0; i < n; i++) this.replaceBonus((this.dealer + i) % n, true);
    this.sortAll();
    this.startTurn(this.dealer, false);
  }

  revealDora() {
    const k = this.doraIndicators.length;
    const tile = this.dead[4 + k * 2];
    const ura = this.dead[5 + k * 2];
    if (!tile) return;
    tile.indicator = true;
    this.doraIndicators.push(tile);
    this.uraIndicators.push(ura);
    this.emit('dora', { tile });
  }

  sortAll() { for (const h of this.hands) sortTiles(h); }

  /** move bonus tiles out of the hand and draw replacements */
  replaceBonus(s, quiet = false) {
    let found = true;
    while (found) {
      found = false;
      for (const t of [...this.hands[s]]) {
        if (!isBonus(t.kind)) continue;
        found = true;
        this.hands[s].splice(this.hands[s].indexOf(t), 1);
        this.bonus[s].push(t);
        this.emit('flower', { seat: s, tile: t, quiet });
        const r = this.takeReplacement();
        if (!r) return false;
        this.hands[s].push(r);
        if (!quiet) this.drawn = r;
      }
    }
    return true;
  }

  takeReplacement() {
    if (this.wall.length === 0 && this.dead.length === 0) return null;
    const t = this.dead.pop();
    if (this.wall.length) this.dead.unshift(this.wall.pop());
    return t;
  }

  wallLeft() { return this.wall.length; }

  // --- turns -------------------------------------------------------------------

  startTurn(s, draw = true, replacement = false) {
    this.turn = s;
    this.phase = 'turn';
    this.claimOptions = null;
    if (!draw) {
      // dealer's first turn: their 14th tile comes from the wall now
      if (this.hands[s].length % 3 === 1) return this.drawFor(s, false);
      this.drawn = null;
      this.emit('turn', { seat: s });
      return;
    }
    this.drawFor(s, replacement);
  }

  drawFor(s, replacement) {
    if (!replacement && this.wall.length === 0) return this.exhaustiveDraw();
    if (!replacement && this.luck[s] && this.rand() < 0.22) this.luckyDraw(s);
    const t = replacement ? this.takeReplacement() : this.wall.shift();
    if (!t) return this.exhaustiveDraw();
    this.hands[s].push(t);
    this.drawn = t;
    this.afterKong = replacement;
    this.emit('draw', { seat: s, tile: t, replacement });
    if (isBonus(t.kind)) {
      this.hands[s].splice(this.hands[s].indexOf(t), 1);
      this.bonus[s].push(t);
      this.emit('flower', { seat: s, tile: t });
      return this.drawFor(s, true);
    }
    this.turn = s;
    this.phase = 'turn';
    this.emit('turn', { seat: s });
  }

  /** insane AI edge: pick the most useful of the next few wall tiles */
  luckyDraw(s) {
    const look = Math.min(4, this.wall.length);
    if (look < 2) return;
    const c = this.countsOf(s);
    const open = this.melds[s].length;
    let bestK = 0, bestS = 99;
    for (let k = 0; k < look; k++) {
      const i = IDX[this.wall[k].kind];
      if (i === undefined) continue;
      c[i]++;
      const sh = shanten(c, open);
      c[i]--;
      if (sh < bestS) { bestS = sh; bestK = k; }
    }
    if (bestK) {
      const a = this.wall[0], b = this.wall[bestK];
      const tmp = a.kind; a.kind = b.kind; b.kind = tmp;
    }
  }

  countsOf(s, extraKind) {
    const c = toCounts(this.hands[s].map((t) => t.kind));
    if (extraKind) c[IDX[extraKind]]++;
    return c;
  }

  /** what has to be decided now */
  pending() {
    switch (this.phase) {
      case 'turn': return { kind: 'turn', seat: this.turn, ...this.turnOptions(this.turn) };
      case 'claims': return { kind: 'claims', tile: this.lastDiscard.tile, from: this.lastDiscard.seat, robKong: !!this.pendingKong, options: this.claimOptions };
      case 'handOver': return { kind: 'handOver', result: this.result };
      case 'matchOver': return { kind: 'matchOver', result: this.result };
      default: return { kind: this.phase };
    }
  }

  turnOptions(s) {
    const hand = this.hands[s];
    const o = { canTsumo: false, kongs: [], riichiDiscards: null, mustDiscard: null, drawn: this.drawn ? this.drawn.id : null, tsumoResult: null };
    if (this.drawn) {
      const res = this.scoreHand(s, this.drawn.kind, true);
      if (res && res.valid) { o.canTsumo = true; o.tsumoResult = res; }
    }
    const canKong = this.wall.length > 0 && (this.dead.length > 0);
    const rii = this.riichi[s].declared;
    if (canKong && hand.length % 3 === 2) {
      const c = this.countsOf(s);
      for (let i = 0; i < N_KINDS; i++) {
        if (c[i] !== 4) continue;
        if (rii && !this.riichiKongOk(s, i)) continue;
        o.kongs.push({ kind: KINDS_AT(i), type: 'concealed' });
      }
      if (!rii) {
        for (const m of this.melds[s]) {
          if (m.type === 'pung' && hand.some((t) => t.kind === m.tiles[0].kind)) o.kongs.push({ kind: m.tiles[0].kind, type: 'added' });
        }
      }
    }
    if (rii && this.drawn) o.mustDiscard = this.drawn.id;
    if (this.rules.riichi && !rii && this.melds[s].every((m) => !m.open) && this.scores[s] >= 1000 && this.wall.length >= this.n && hand.length % 3 === 2) {
      const list = [];
      const c = this.countsOf(s);
      const open = this.melds[s].length;
      const ok = new Map();
      for (const t of hand) {
        if (!ok.has(t.kind)) {
          const i = IDX[t.kind];
          c[i]--;
          ok.set(t.kind, shanten(c, open) === 0);
          c[i]++;
        }
        if (ok.get(t.kind)) list.push(t.id);
      }
      if (list.length) o.riichiDiscards = list;
    }
    return o;
  }

  riichiKongOk(s, i) {
    // only the drawn tile, and the waits must not change
    if (!this.drawn || IDX[this.drawn.kind] !== i) return false;
    const c = this.countsOf(s);
    c[i]--;
    const before = waits(c, this.melds[s].length).join(',');
    c[i] -= 3;
    const after = waits(c, this.melds[s].length + 1).join(',');
    return before === after && before !== '';
  }

  // --- actions ------------------------------------------------------------------

  discard(s, tileId, opts = {}) {
    if (this.phase !== 'turn' || s !== this.turn) throw new Error('not your turn');
    const hand = this.hands[s];
    const k = hand.findIndex((t) => t.id === tileId);
    if (k < 0) throw new Error('tile not in hand');
    if (hand.length % 3 !== 2) throw new Error('nothing to discard');
    const ri = this.riichi[s];
    if (ri.declared && this.drawn && tileId !== this.drawn.id) throw new Error('after riichi only the drawn tile may be discarded');
    const t = hand.splice(k, 1)[0];
    sortTiles(hand);
    let declare = false;
    if (opts.riichi && this.rules.riichi && !ri.declared) {
      const c = this.countsOf(s);
      if (shanten(c, this.melds[s].length) === 0 && this.scores[s] >= 1000) {
        declare = true;
        ri.declared = true;
        ri.double = this.firstGo[s] && this.calls === 0;
        ri.ippatsu = true;
        ri.at = this.discards[s].length;
        this.scores[s] -= 1000;
        this.riichiSticks++;
      }
    } else if (ri.ippatsu) {
      ri.ippatsu = false;
    }
    this.firstGo[s] = false;
    this.discards[s].push({ tile: t, riichi: declare, claimed: false, turn: this.discardCount++ });
    this.lastDiscard = { seat: s, tile: t };
    this.drawn = null;
    this.afterKong = false;
    this.emit('discard', { seat: s, tile: t, riichi: declare });
    if (declare) this.emit('riichi', { seat: s });
    this.openClaims(s, t);
  }

  isFuriten(s) {
    if (!this.rules.riichi) return false;
    if (this.riichi[s].furiten) return true;
    const c = this.countsOf(s);
    const w = waits(c, this.melds[s].length);
    const own = new Set(this.discards[s].map((d) => IDX[d.tile.kind]));
    return w.some((i) => own.has(i));
  }

  openClaims(from, t, robKong = false) {
    const n = this.n;
    const options = {};
    let any = false;
    const lastTile = this.wall.length === 0;
    for (let d = 1; d < n; d++) {
      const s = (from + d) % n;
      const o = { win: false, pung: false, kong: false, chows: [] };
      const res = this.scoreHand(s, t.kind, false, { robbingKong: robKong, lastTile: lastTile && !robKong });
      if (res && res.valid && !this.isFuriten(s)) { o.win = true; o.winResult = res; }
      if (!robKong && !lastTile && !this.riichi[s].declared) {
        const cnt = this.hands[s].filter((x) => x.kind === t.kind).length;
        if (cnt >= 2) o.pung = true;
        if (cnt >= 3 && this.dead.length > 0) o.kong = true;
        if (this.chowAllowed && s === (from + 1) % n && t.kind[0] !== 'w' && t.kind[0] !== 'r') {
          const su = t.kind[0], r = Number(t.kind[1]);
          const has = (x) => x >= 1 && x <= 9 && this.hands[s].some((h) => h.kind === su + x);
          for (const [a, b] of [[r - 2, r - 1], [r - 1, r + 1], [r + 1, r + 2]]) if (has(a) && has(b)) o.chows.push([su + a, su + b]);
        }
      }
      if (o.win || o.pung || o.kong || o.chows.length) { options[s] = o; any = true; }
    }
    if (!any) {
      if (robKong) return this.finishAddedKong();
      return this.startTurn((from + 1) % n, true);
    }
    this.claimOptions = options;
    this.phase = 'claims';
    this.emit('claimsOpen', { from, tile: t, seats: Object.keys(options).map(Number), robKong });
  }

  /**
   * decisions: { [seat]: { type: 'win'|'kong'|'pung'|'chow'|'pass', chow: [k1,k2] } }
   * missing seats pass.
   */
  resolveClaims(decisions = {}) {
    if (this.phase !== 'claims') throw new Error('no claims open');
    const { seat: from, tile } = this.lastDiscard;
    const n = this.n;
    const order = [];
    for (let d = 1; d < n; d++) order.push((from + d) % n);
    const opt = this.claimOptions;
    const dec = (s) => decisions[s] || { type: 'pass' };
    const robKong = !!this.pendingKong;
    // passing on a win in riichi means temporary furiten for the hand
    for (const s of order) if (opt[s] && opt[s].win && dec(s).type !== 'win' && this.riichi[s].declared) this.riichi[s].furiten = true;
    const winner = order.find((s) => opt[s] && opt[s].win && dec(s).type === 'win');
    if (winner !== undefined) {
      return this.declareWin(winner, from, tile, { robbingKong: robKong, lastTile: this.wall.length === 0 && !robKong });
    }
    if (robKong) return this.finishAddedKong();
    const pk = order.find((s) => opt[s] && ((opt[s].kong && dec(s).type === 'kong') || (opt[s].pung && dec(s).type === 'pung')));
    if (pk !== undefined) {
      const type = dec(pk).type;
      return this.claim(pk, type, tile, from);
    }
    const ch = order.find((s) => opt[s] && opt[s].chows.length && dec(s).type === 'chow');
    if (ch !== undefined) {
      let pair = dec(ch).chow;
      if (!pair || !opt[ch].chows.some((c) => c[0] === pair[0] && c[1] === pair[1])) pair = opt[ch].chows[0];
      return this.claim(ch, 'chow', tile, from, pair);
    }
    this.emit('claimsClosed', {});
    this.startTurn((from + 1) % n, true);
  }

  claim(s, type, tile, from, chowPair) {
    const hand = this.hands[s];
    const take = (kind) => { const k = hand.findIndex((t) => t.kind === kind); return hand.splice(k, 1)[0]; };
    let tiles;
    if (type === 'chow') tiles = [take(chowPair[0]), take(chowPair[1]), tile];
    else if (type === 'pung') tiles = [take(tile.kind), take(tile.kind), tile];
    else tiles = [take(tile.kind), take(tile.kind), take(tile.kind), tile];
    tiles.sort((a, b) => IDX[a.kind] - IDX[b.kind]);
    const disc = this.discards[from];
    const d = disc[disc.length - 1];
    if (d && d.tile === tile) d.claimed = true;
    const meld = { type, tiles, open: true, from, claimed: tile.id };
    this.melds[s].push(meld);
    this.calls++;
    for (const r of this.riichi) r.ippatsu = false;
    this.firstGo.fill(false);
    this.emit('claim', { seat: s, type, tiles, from, tile, meld });
    this.turn = s;
    if (type === 'kong') return this.drawFor(s, true);
    this.drawn = null;
    this.phase = 'turn';
    this.emit('turn', { seat: s, afterClaim: true });
  }

  kong(s, kind) {
    if (this.phase !== 'turn' || s !== this.turn) throw new Error('not your turn');
    const hand = this.hands[s];
    const inHand = hand.filter((t) => t.kind === kind);
    const pung = this.melds[s].find((m) => m.type === 'pung' && m.tiles[0].kind === kind);
    for (const r of this.riichi) r.ippatsu = false;
    if (inHand.length === 4) {
      for (const t of inHand) hand.splice(hand.indexOf(t), 1);
      const meld = { type: 'kong', tiles: inHand, open: false, from: null };
      this.melds[s].push(meld);
      this.calls++;
      this.emit('kong', { seat: s, type: 'concealed', meld });
      if (this.rules.riichi) this.revealDora();
      return this.drawFor(s, true);
    }
    if (pung && inHand.length >= 1) {
      const t = inHand[0];
      hand.splice(hand.indexOf(t), 1);
      this.pendingKong = { seat: s, meld: pung, tile: t };
      this.lastDiscard = { seat: s, tile: t };
      this.drawn = null;
      this.emit('kongAttempt', { seat: s, tile: t });
      return this.openClaims(s, t, true);
    }
    throw new Error('no kong possible');
  }

  finishAddedKong() {
    const { seat: s, meld, tile } = this.pendingKong;
    this.pendingKong = null;
    meld.type = 'kong';
    meld.tiles.push(tile);
    this.calls++;
    this.emit('kong', { seat: s, type: 'added', meld });
    if (this.rules.riichi) this.revealDora();
    this.turn = s;
    this.drawFor(s, true);
  }

  tsumo(s) {
    if (this.phase !== 'turn' || s !== this.turn || !this.drawn) throw new Error('cannot declare a self-drawn win');
    const tile = this.drawn;
    const res = this.scoreHand(s, tile.kind, true);
    if (!res || !res.valid) throw new Error('not a winning hand');
    return this.declareWin(s, null, tile, {});
  }

  // --- scoring --------------------------------------------------------------------

  /** Score seat's hand with winKind added (discard) or as held (self-drawn). */
  scoreHand(s, winKind, selfDrawn, extra = {}) {
    if (IDX[winKind] === undefined) return null;
    const c = selfDrawn ? this.countsOf(s) : this.countsOf(s, winKind);
    const open = this.melds[s].length;
    if (shanten(c, open, this.rules.special) !== -1) return null;
    const ctx = this.scoreContext(s, winKind, selfDrawn, c, extra);
    const res = this.rules.score(ctx);
    return res;
  }

  scoreContext(s, winKind, selfDrawn, c, extra = {}) {
    const ri = this.riichi[s];
    const isDealer = s === this.dealer;
    const noCalls = this.calls === 0;
    return {
      concealed: c,
      melds: this.melds[s].map((m) => ({ type: m.type, i: Math.min(...m.tiles.map((t) => IDX[t.kind])), open: m.open })),
      winTile: IDX[winKind],
      selfDrawn,
      seatWind: this.seatWind(s),
      roundWind: this.roundWind(),
      dealer: isDealer,
      seatNo: this.seatNo(s),
      bonus: this.bonus[s].map((t) => t.kind),
      players: this.n,
      dora: this.doraIndicators.map((t) => IDX[t.kind]),
      ura: this.uraIndicators.filter(Boolean).map((t) => IDX[t.kind]),
      flags: {
        lastTile: !!extra.lastTile || (selfDrawn && this.wall.length === 0 && !this.afterKong),
        kongReplacement: selfDrawn && this.afterKong,
        robbingKong: !!extra.robbingKong,
        riichi: ri.declared && !ri.double,
        doubleRiichi: ri.double,
        ippatsu: ri.declared && ri.ippatsu,
        heavenly: selfDrawn && isDealer && this.firstGo[s] && noCalls,
        earthly: selfDrawn && !isDealer && this.firstGo[s] && noCalls,
      },
    };
  }

  declareWin(s, from, tile, extra) {
    const selfDrawn = from === null;
    const res = this.scoreHand(s, tile.kind, selfDrawn, extra);
    const deltas = this.rules.settle({ winner: s, from, n: this.n, dealer: this.dealer, result: res });
    if (this.riichiSticks) { deltas[s] += this.riichiSticks * 1000; this.riichiSticks = 0; }
    for (let i = 0; i < this.n; i++) this.scores[i] += deltas[i];
    if (!selfDrawn) {
      const d = this.discards[from][this.discards[from].length - 1];
      if (d && d.tile === tile) d.claimed = true;
      if (!this.hands[s].includes(tile)) this.hands[s].push(tile);
    }
    if (this.pendingKong) this.pendingKong = null;
    const result = {
      type: 'win', winner: s, from, tile, selfDrawn, score: res, deltas,
      hand: this.hands[s].slice(), melds: this.melds[s].map((m) => ({ ...m, tiles: m.tiles.slice() })), bonus: this.bonus[s].slice(),
      seatWind: this.seatWind(s), roundWind: this.roundWind(), dealer: this.dealer,
      dora: this.doraIndicators.slice(), ura: this.uraIndicators.slice(),
    };
    this.emit('win', result);
    this.endHand(result, s === this.dealer);
  }

  exhaustiveDraw() {
    const tenpai = this.hands.map((h, s) => shanten(this.countsOf(s), this.melds[s].length, this.rules.special) === 0);
    let deltas = new Array(this.n).fill(0);
    if (this.rules.drawSettle) deltas = this.rules.drawSettle({ tenpai, n: this.n });
    for (let i = 0; i < this.n; i++) this.scores[i] += deltas[i];
    const result = { type: 'draw', tenpai, deltas };
    this.emit('drawGame', result);
    const dealerStays = this.rules.riichi ? tenpai[this.dealer] : true;
    this.endHand(result, dealerStays);
  }

  endHand(result, dealerStays) {
    this.drawn = null;
    result.scores = this.scores.slice();
    this.history.push({ handNo: this.handNo, round: this.round, dealer: this.dealer, type: result.type, winner: result.winner, deltas: result.deltas });
    this.handNo++;
    let over = false;
    if (this.matchLength === 'hand') over = true;
    if (dealerStays) this.honba++;
    else {
      this.honba = 0;
      this.dealer = (this.dealer + 1) % this.n;
      if (this.dealer === this.firstDealer) this.round++;
    }
    const rounds = this.matchLength === 'east' ? 1 : this.n === 4 ? 2 : 1;
    // "full" is East and South (hanchan) for 4 players, one round otherwise
    if (this.matchLength !== 'hand' && this.round >= (this.matchLength === 'full' ? rounds : 1)) over = true;
    if (this.rules.riichi && this.scores.some((v) => v < 0)) over = true;
    // safety: never more than 4 hands per dealer seat per round
    if (this.handNo >= this.n * 4 * (this.matchLength === 'full' ? 2 : 1) + 4) over = true;
    result.matchOver = over;
    this.result = result;
    this.phase = over ? 'matchOver' : 'handOver';
    this.emit(over ? 'matchOver' : 'handOver', result);
  }

  nextHand() {
    if (this.phase !== 'handOver') throw new Error('hand not over');
    this.startHand();
  }

  /** final ranking [{ seat, score }] best first */
  standings() {
    return this.scores.map((score, seat) => ({ seat, score })).sort((a, b) => b.score - a.score || a.seat - b.seat);
  }

  // --- information helpers for AI and views ---------------------------------------

  /** counts of tiles visible to seat s (own hand excluded) */
  visibleCounts(s) {
    const v = new Int8Array(N_KINDS);
    const add = (t) => { const i = IDX[t.kind]; if (i !== undefined) v[i]++; };
    for (const d of this.discards) for (const x of d) if (!x.claimed) add(x.tile);
    for (const ms of this.melds) for (const m of ms) for (const t of m.tiles) add(t);
    for (const t of this.doraIndicators) add(t);
    return v;
  }

  /** check of tile conservation (tests) */
  allTilesNow() {
    const out = [...this.wall, ...this.dead];
    for (let s = 0; s < this.n; s++) {
      out.push(...this.hands[s], ...this.bonus[s]);
      for (const m of this.melds[s]) out.push(...m.tiles);
      for (const d of this.discards[s]) if (!d.claimed) out.push(d.tile);
    }
    if (this.pendingKong) out.push(this.pendingKong.tile);
    return out;
  }
}

function KINDS_AT(i) { return Object.keys(IDX)[i]; }

export function sortTiles(h) {
  return h.sort((a, b) => (IDX[a.kind] ?? 99) - (IDX[b.kind] ?? 99) || a.id - b.id);
}

export { idx, SUITS };
