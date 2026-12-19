// Computer opponents for the table game.
//
// Six levels:
//   supereasy  discards almost at random, misses wins, seldom claims
//   easy       lowers its shanten, but carelessly
//   normal     shanten first, then the number of useful tiles (ukeire)
//   hard       + aims for the ruleset's patterns (flushes, value honours,
//              tanyao) and only claims when the hand keeps a way to score
//   superhard  + defence: reads riichi and big open hands, plays safe tiles
//              (genbutsu, suji, visible honours) and folds weak hands
//   insane     + sharper defence and push/fold judgement, and a luck edge:
//              on about one draw in five it gets the most useful of the
//              next four wall tiles (Engine.luckyDraw, enabled per seat)
//
// AIs only look at their own hand and the public information (discards,
// melds, dora indicators, riichi declarations).

import { IDX, KINDS, N_KINDS, shanten, ukeire, isHonorIdx, isTermOrHonorIdx, suitIdx } from './hand.js';
import { rng } from '../core/rng.js';

export const LEVELS = ['supereasy', 'easy', 'normal', 'hard', 'superhard', 'insane'];
export const levelOf = (d) => Math.max(0, LEVELS.indexOf(d));

/** Personalities of the six characters (flavour for decisions). */
export const PERSONALITIES = {
  master: { style: 'balanced', claim: 1, value: 1.2, defence: 1.2 },
  mei: { style: 'defensive', claim: 0.7, value: 1, defence: 1.5 },
  bao: { style: 'aggressive', claim: 1.5, value: 0.8, defence: 0.6 },
  zhou: { style: 'flush', claim: 0.9, value: 1.6, defence: 1 },
  kenta: { style: 'pungs', claim: 1.3, value: 1, defence: 0.8 },
  fong: { style: 'defensive', claim: 0.8, value: 1.1, defence: 1.4 },
};

export class AIPlayer {
  constructor({ seat, difficulty = 'normal', character = 'master', seed = 1 }) {
    this.seat = seat;
    this.level = levelOf(difficulty);
    this.difficulty = LEVELS[this.level];
    this.character = character;
    this.p = PERSONALITIES[character] || PERSONALITIES.master;
    this.rand = rng(seed);
  }

  /** decide a turn: { action: 'tsumo' } | { action: 'kong', kind } | { action: 'discard', tileId, riichi } */
  turn(engine, opt) {
    const s = this.seat;
    if (opt.canTsumo) {
      if (this.level > 0 || this.rand() < 0.85) return { action: 'tsumo' };
    }
    if (opt.kongs.length) {
      for (const k of opt.kongs) {
        if (this.level === 0 && this.rand() < 0.5) continue;
        if (this.kongKeepsShape(engine, k)) return { action: 'kong', kind: k.kind };
      }
    }
    if (opt.mustDiscard !== null && opt.mustDiscard !== undefined) return { action: 'discard', tileId: opt.mustDiscard };
    const choice = this.chooseDiscard(engine);
    let riichi = false;
    if (opt.riichiDiscards && opt.riichiDiscards.includes(choice)) {
      riichi = this.level === 0 ? this.rand() < 0.5 : this.shouldRiichi(engine, choice);
    } else if (opt.riichiDiscards && this.level >= 2 && !this.folding) {
      // pick the best riichi discard if it is nearly as good
      const alt = this.chooseDiscard(engine, opt.riichiDiscards);
      if (alt !== null && this.shouldRiichi(engine, alt)) return { action: 'discard', tileId: alt, riichi: true };
    }
    void s;
    return { action: 'discard', tileId: choice, riichi };
  }

  kongKeepsShape(engine, k) {
    const s = this.seat;
    const c = engine.countsOf(s);
    const open = engine.melds[s].length;
    const before = shanten(c, open);
    const i = IDX[k.kind];
    if (k.type === 'concealed') { c[i] -= 4; } else { c[i] -= 1; }
    const after = shanten(c, open + (k.type === 'concealed' ? 1 : 0));
    // an added kong does not change the shape; concealed kong is 3n+2 -> 3n+... compare loosely
    return after <= before;
  }

  shouldRiichi(engine, tileId) {
    if (engine.wallLeft() < 6) return false;
    if (this.level <= 1) return true;
    const s = this.seat;
    const c = engine.countsOf(s);
    const t = engine.hands[s].find((x) => x.id === tileId);
    c[IDX[t.kind]]--;
    const uk = ukeire(c, engine.melds[s].length, this.visible(engine), true, 0);
    if (uk.total === 0) return false;
    // defensive characters skip riichi with a poor wait when the hand already scores
    if (this.p.style === 'defensive' && uk.total <= 2 && this.level >= 4) return false;
    return true;
  }

  visible(engine) {
    return engine.visibleCounts(this.seat);
  }

  /** threat level of every opponent: 0 none .. 1 certain tenpai */
  threats(engine) {
    const out = [];
    for (let o = 0; o < engine.n; o++) {
      if (o === this.seat) continue;
      let t = 0;
      if (engine.riichi[o].declared) t = 1;
      else {
        const open = engine.melds[o].filter((m) => m.open).length;
        if (open >= 3) t = 0.7;
        else if (open === 2 && this.level >= 5) {
          // flush suspicion: open melds all in one suit
          const suits = new Set(engine.melds[o].flatMap((m) => m.tiles.map((x) => x.kind[0])).filter((k) => 'bcd'.includes(k)));
          t = suits.size === 1 ? 0.5 : 0.3;
        }
        if (this.level >= 5 && engine.discards[o].length >= 12) t = Math.max(t, 0.35);
      }
      if (t > 0) out.push({ seat: o, t });
    }
    return out;
  }

  /** safety of discarding kind index i against opponent o (0..100) */
  safety(engine, i, o) {
    const disc = engine.discards[o];
    const kinds = new Set(disc.map((d) => IDX[d.tile.kind]));
    if (kinds.has(i)) return 100; // genbutsu
    if (engine.riichi[o].declared && this.level >= 5) {
      // tiles discarded by anyone after the riichi passed safely
      const at = disc.find((d) => d.riichi);
      if (at) {
        for (let s = 0; s < engine.n; s++) for (const d of engine.discards[s]) if (d.turn > at.turn && IDX[d.tile.kind] === i) return 92;
      }
    }
    const vis = this.visible(engine)[i] + engine.countsOf(this.seat)[i];
    if (isHonorIdx(i)) return [30, 50, 75, 98][Math.min(3, vis)];
    const r = i % 9;
    const su = (x) => kinds.has(suitIdx(i) * 9 + x);
    let sj = 0;
    if (r <= 2) sj = su(r + 3) ? 60 : 0;
    else if (r >= 6) sj = su(r - 3) ? 60 : 0;
    else sj = su(r - 3) && su(r + 3) ? 60 : su(r - 3) || su(r + 3) ? 35 : 0;
    const base = r === 0 || r === 8 ? 28 : r === 1 || r === 7 ? 18 : 6;
    return Math.min(95, base + sj + (vis >= 3 ? 20 : 0));
  }

  /** pattern value bonus for keeping kind index i (higher = keep) */
  keepValue(engine, c, i) {
    if (this.level < 3) return 0;
    const s = this.seat;
    const rules = engine.rules;
    let v = 0;
    // suit distribution of hand + melds
    const per = [0, 0, 0, 0];
    for (let k = 0; k < N_KINDS; k++) per[suitIdx(k)] += c[k];
    for (const m of engine.melds[s]) per[suitIdx(IDX[m.tiles[0].kind])] += 3;
    let dom = 0;
    for (let k = 1; k < 3; k++) if (per[k] > per[dom]) dom = k;
    const flushLean = (per[dom] + per[3]) >= (this.p.style === 'flush' ? 8 : 10) && engine.melds[s].every((m) => suitIdx(IDX[m.tiles[0].kind]) === dom || suitIdx(IDX[m.tiles[0].kind]) === 3);
    const needsValue = rules.id !== 'chicken' && rules.id !== 'classic';
    if (flushLean && (needsValue || this.p.style === 'flush')) {
      if (suitIdx(i) === dom || isHonorIdx(i)) v += 3 * this.p.value; else v -= 2;
    }
    // value honours: dragons, own and prevailing wind
    const valueHonor = i >= 31 || i === engine.seatWind(s) || i === engine.roundWind();
    if (valueHonor && c[i] >= 2) v += 4 * this.p.value;
    else if (valueHonor && c[i] === 1 && needsValue) v += 0.6;
    // riichi with an open hand: tanyao needs simples
    if (rules.riichi && engine.melds[s].some((m) => m.open) && !flushLean) v += isTermOrHonorIdx(i) ? -2 : 1;
    // all pungs lovers keep pairs
    if (this.p.style === 'pungs' && c[i] >= 2) v += 1.5;
    return v;
  }

  /** choose a discard (tile id). limit: allowed tile ids */
  chooseDiscard(engine, limit = null) {
    const s = this.seat;
    const hand = engine.hands[s].filter((t) => !limit || limit.includes(t.id));
    if (!hand.length) return null;
    if (this.level === 0 && this.rand() < 0.45) return hand[Math.floor(this.rand() * hand.length)].id;
    if (this.level === 1 && this.rand() < 0.12) return hand[Math.floor(this.rand() * hand.length)].id;
    const c = engine.countsOf(s);
    const open = engine.melds[s].length;
    const visible = this.level >= 2 ? this.visible(engine) : null;
    const special = engine.rules.special;
    const threats = this.level >= 4 ? this.threats(engine) : [];
    const curSh = shanten(c, open, special);
    // push / fold
    let fold = false;
    if (threats.length) {
      const maxT = Math.max(...threats.map((x) => x.t));
      const limitSh = this.level >= 5 ? (maxT >= 1 ? 1 : 2) : 2;
      fold = maxT * this.p.defence >= 0.7 && curSh >= limitSh;
      if (this.level >= 5 && curSh === 1 && engine.wallLeft() < 20 && maxT >= 1) fold = true;
    }
    this.folding = fold;
    const seen = new Map();
    let best = null, bestScore = -Infinity;
    for (const t of hand) {
      const i = IDX[t.kind];
      if (i === undefined) continue;
      let score = seen.get(i);
      if (score === undefined) {
        c[i]--;
        const sh = shanten(c, open, special);
        let sc = -sh * 1000;
        if (this.level >= 2 && sh <= 3) sc += ukeire(c, open, visible, special, sh).total * 10;
        else sc += this.connectivity(c, i) * -5; // keep connected tiles, drop isolated ones
        c[i]++;
        sc -= this.keepValue(engine, c, i) * 25;
        if (threats.length) {
          const safe = Math.min(...threats.map((x) => this.safety(engine, i, x.seat) * x.t + 100 * (1 - x.t)));
          sc += fold ? safe * 40 : safe * (this.level >= 5 ? 3 : 1.5);
        }
        if (this.level <= 1) sc += this.rand() * 300;
        else sc += this.rand() * 2;
        seen.set(i, sc);
        score = sc;
      }
      if (score > bestScore) { bestScore = score; best = t.id; }
    }
    return best;
  }

  connectivity(c, i) {
    if (isHonorIdx(i)) return c[i] - 1;
    let n = c[i] - 1;
    const r = i % 9;
    for (const d of [-2, -1, 1, 2]) if (r + d >= 0 && r + d <= 8) n += c[i + d] ? (Math.abs(d) === 1 ? 1 : 0.5) : 0;
    return n;
  }

  /** decide a claim: { type: 'win'|'kong'|'pung'|'chow'|'pass', chow } */
  claim(engine, opt, tile, from) {
    const s = this.seat;
    if (opt.win) {
      const miss = [0.3, 0.08, 0, 0, 0, 0][this.level];
      if (this.rand() >= miss) return { type: 'win' };
    }
    if (engine.riichi[s].declared) return { type: 'pass' };
    if (this.folding && this.level >= 4) return { type: 'pass' };
    const prob = [0.15, 0.4, 0.75, 1, 1, 1][this.level] * this.p.claim;
    const i = IDX[tile.kind];
    const c = engine.countsOf(s);
    const open = engine.melds[s].length;
    const cur = shanten(c, open);
    const evalAfter = (used) => {
      const d = Int8Array.from(c);
      for (const u of used) d[u]--;
      return shanten(d, open + 1);
    };
    const tries = [];
    if (opt.kong) tries.push({ type: 'kong', used: [i, i, i] });
    if (opt.pung) tries.push({ type: 'pung', used: [i, i] });
    for (const ch of opt.chows) tries.push({ type: 'chow', chow: ch, used: [IDX[ch[0]], IDX[ch[1]]] });
    let best = null;
    for (const tr of tries) {
      let after = evalAfter(tr.used);
      if (tr.type === 'kong') after = Math.min(after, shanten((() => { const d = Int8Array.from(c); d[i] -= 3; return d; })(), open + 1));
      const improves = after < cur || (tr.type === 'kong' && after <= cur);
      if (!improves) continue;
      if (this.level >= 3 && !this.openHandCanScore(engine, tr, tile)) continue;
      // stay closed early with a good concealed hand in riichi
      if (engine.rules.riichi && this.level >= 3 && cur <= 1 && open === 0 && !(i >= 31 || i === engine.seatWind(s) || i === engine.roundWind())) continue;
      if (!best || after < best.after || (after === best.after && tr.type !== 'chow')) best = { ...tr, after };
    }
    if (best && this.rand() < prob) return { type: best.type, chow: best.chow };
    return { type: 'pass' };
  }

  /** after an open claim, can the hand still score under the ruleset? */
  openHandCanScore(engine, tr, tile) {
    const rules = engine.rules;
    if (rules.id === 'chicken' || rules.id === 'classic') return true;
    const s = this.seat;
    const i = IDX[tile.kind];
    const kinds = [...engine.hands[s].map((t) => IDX[t.kind]), ...engine.melds[s].flatMap((m) => m.tiles.map((t) => IDX[t.kind])), i];
    const valueHonor = (k) => k >= 31 || k === engine.seatWind(s) || k === engine.roundWind();
    // value pung claimed or held
    if (tr.type !== 'chow' && valueHonor(i)) return true;
    const c = new Int8Array(N_KINDS);
    for (const k of kinds) c[k]++;
    for (let k = 27; k < 34; k++) if (valueHonor(k) && c[k] >= 2) return true;
    const per = [0, 0, 0, 0];
    for (const k of kinds) per[suitIdx(k)]++;
    const dom = Math.max(per[0], per[1], per[2]);
    if (dom + per[3] >= kinds.length - 2) return true; // flush
    if (rules.riichi) return kinds.filter((k) => isTermOrHonorIdx(k)).length <= 1; // tanyao
    if (rules.id === 'hongkong') {
      if (engine.bonus[s].some((b) => b.kind[1] === String(engine.seatNo(s) + 1))) return true;
      if (tr.type !== 'chow' && engine.melds[s].every((m) => m.type !== 'chow')) return true; // all pungs
      return engine.bonus[s].length === 0 && this.level < 5; // "no flowers"
    }
    if (rules.id === 'chinese') {
      return tr.type !== 'chow' && engine.melds[s].every((m) => m.type !== 'chow') && c.filter((v) => v >= 2).length >= 3;
    }
    return true;
  }
}

/** A hint for the human: the discard a hard AI would make. */
export function suggestDiscard(engine, seat) {
  const ai = new AIPlayer({ seat, difficulty: 'superhard', character: 'master', seed: 7 });
  const opt = engine.turnOptions(seat);
  if (opt.mustDiscard !== null && opt.mustDiscard !== undefined) return opt.mustDiscard;
  return ai.chooseDiscard(engine);
}

/** Suggest the claim for the human. */
export function suggestClaim(engine, seat, opt, tile, from) {
  const ai = new AIPlayer({ seat, difficulty: 'hard', character: 'master', seed: 7 });
  ai.rand = () => 0;
  return ai.claim(engine, opt, tile, from);
}

export { KINDS };
