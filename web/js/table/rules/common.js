// Shared helpers of the scoring systems.
//
// A scoring context (built by the engine) describes a winning hand:
//   concealed  Int8Array(34) of the concealed tiles including the winning tile
//   melds      [{ type: 'chow'|'pung'|'kong', i, open }] declared melds
//              (concealed kongs have open = false)
//   winTile    kind index of the winning tile
//   selfDrawn  won on own draw
//   seatWind, roundWind   kind index 27..30
//   dealer     winner is the dealer
//   bonus      [kind strings] flowers and seasons of the winner
//   seatNo     0..3 seat number relative to the dealer (East = 0)
//   flags      { lastTile, kongReplacement, robbingKong, riichi, doubleRiichi,
//                ippatsu, heavenly, earthly, firstTurn }
//   dora, ura  indicator kind indices (riichi)
//   players    number of players
//
// arrangements(ctx) lists every way to read the hand: regular hands with
// the wait type, seven pairs and thirteen orphans. A scoring system scores
// each one and keeps the best.

import {
  decompose, isSevenPairs, isThirteenOrphans, isNineGates, isTermIdx, isHonorIdx, isTermOrHonorIdx,
  suitIdx, N_KINDS,
} from '../hand.js';

export const DRAGON_IDX = [31, 32, 33];
export const WIND_IDX = [27, 28, 29, 30];
const GREEN = new Set([1, 2, 3, 5, 7, 32]); // b2 b3 b4 b6 b8 and green dragon

/** Ways to read a winning hand. */
export function arrangements(ctx) {
  const out = [];
  const c = ctx.concealed;
  const noMelds = ctx.melds.length === 0;
  if (noMelds && isThirteenOrphans(c)) out.push({ shape: 'orphans', sets: [], pair: -1, wait: isTenpaiThirteenWait(c, ctx.winTile) ? 'thirteen' : 'single' });
  if (noMelds && isSevenPairs(c)) out.push({ shape: 'pairs', sets: [], pair: -1, pairs: pairsOf(c), wait: 'tanki' });
  for (const d of decompose(c)) {
    // every place the winning tile could have completed
    const places = [];
    if (d.pair === ctx.winTile) places.push({ wait: 'tanki', set: -1 });
    d.sets.forEach((s, si) => {
      if (s.type === 'pung' && s.i === ctx.winTile) places.push({ wait: 'shanpon', set: si });
      if (s.type === 'chow' && ctx.winTile >= s.i && ctx.winTile <= s.i + 2) {
        const pos = ctx.winTile - s.i;
        let wait = 'ryanmen';
        if (pos === 1) wait = 'kanchan';
        else if ((pos === 2 && s.i % 9 === 0) || (pos === 0 && s.i % 9 === 6)) wait = 'penchan';
        places.push({ wait, set: si });
      }
    });
    for (const p of places) {
      const sets = d.sets.map((s, si) => ({
        type: s.type, i: s.i, open: false,
        // a pung completed by a discard counts as exposed for scoring
        byWin: si === p.set,
        concealed: !(si === p.set && s.type === 'pung' && !ctx.selfDrawn),
      }));
      for (const m of ctx.melds) sets.push({ type: m.type, i: m.i, open: m.open, concealed: !m.open, declared: true });
      out.push({ shape: 'regular', sets, pair: d.pair, wait: p.wait });
    }
  }
  return out;
}

function pairsOf(c) {
  const p = [];
  for (let i = 0; i < N_KINDS; i++) if (c[i] === 2) p.push(i);
  return p;
}

function isTenpaiThirteenWait(c, win) {
  // 13-sided wait: the 13 before winning held one of each orphan
  return c[win] === 2;
}

/** All tile kind indices of the hand (melds included, kongs count 4). */
export function allTiles(ctx) {
  const t = [];
  for (let i = 0; i < N_KINDS; i++) for (let k = 0; k < ctx.concealed[i]; k++) t.push(i);
  for (const m of ctx.melds) {
    if (m.type === 'chow') t.push(m.i, m.i + 1, m.i + 2);
    else for (let k = 0; k < (m.type === 'kong' ? 4 : 3); k++) t.push(m.i);
  }
  return t;
}

/** Features used by several systems. */
export function features(ctx, arr) {
  const tiles = allTiles(ctx);
  const suits = new Set(tiles.filter((i) => i < 27).map(suitIdx));
  const honors = tiles.some(isHonorIdx);
  const sets = arr.sets;
  const pungs = sets.filter((s) => s.type !== 'chow');
  const chows = sets.filter((s) => s.type === 'chow');
  const kongs = sets.filter((s) => s.type === 'kong');
  const closedHand = ctx.melds.every((m) => !m.open);
  const concealedPungs = pungs.filter((s) => s.concealed);
  const dragonPungs = pungs.filter((s) => DRAGON_IDX.includes(s.i));
  const windPungs = pungs.filter((s) => WIND_IDX.includes(s.i));
  const pairIdx = arr.pair;
  return {
    tiles, suits, honors, sets, pungs, chows, kongs, closedHand, concealedPungs, dragonPungs, windPungs, pairIdx,
    oneSuitHonors: suits.size === 1 && honors,
    pureOneSuit: suits.size === 1 && !honors,
    allHonors: suits.size === 0,
    allTermHonor: tiles.every(isTermOrHonorIdx),
    allTerminals: tiles.every(isTermIdx),
    allSimples: tiles.every((i) => !isTermOrHonorIdx(i)),
    allGreen: tiles.every((i) => GREEN.has(i)),
    nineGates: closedHand && ctx.melds.length === 0 && isNineGates(ctx.concealed),
    smallDragons: dragonPungs.length === 2 && DRAGON_IDX.includes(pairIdx),
    bigDragons: dragonPungs.length === 3,
    smallWinds: windPungs.length === 3 && WIND_IDX.includes(pairIdx),
    bigWinds: windPungs.length === 4,
  };
}

/** Is every set/pair touched by a terminal or honour? (outside hand) */
export function outsideHand(arr) {
  if (arr.shape !== 'regular') return false;
  const okSet = (s) => (s.type === 'chow' ? s.i % 9 === 0 || s.i % 9 === 6 : isTermOrHonorIdx(s.i));
  return arr.sets.every(okSet) && isTermOrHonorIdx(arr.pair);
}

/** Chow present in three suits with the same numbers? */
export function mixedTripleChow(sets) {
  const ch = sets.filter((s) => s.type === 'chow');
  for (const a of ch) {
    const r = a.i % 9;
    const suits = new Set(ch.filter((s) => s.i % 9 === r).map((s) => suitIdx(s.i)));
    if (suits.size === 3) return true;
  }
  return false;
}

/** 123 456 789 in one suit. */
export function pureStraight(sets) {
  const ch = sets.filter((s) => s.type === 'chow');
  for (let s = 0; s < 3; s++) {
    const b = s * 9;
    if ([0, 3, 6].every((o) => ch.some((c) => c.i === b + o))) return true;
  }
  return false;
}

/** 123 456 789 in three different suits. */
export function mixedStraight(sets) {
  const ch = sets.filter((s) => s.type === 'chow');
  const perms = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
  return perms.some((p) => [0, 3, 6].every((o, k) => ch.some((c) => c.i === p[k] * 9 + o)));
}

/** Pung of the same number in three suits. */
export function triplePung(sets) {
  const p = sets.filter((s) => s.type !== 'chow' && s.i < 27);
  for (const a of p) {
    const r = a.i % 9;
    if (new Set(p.filter((s) => s.i % 9 === r).map((s) => suitIdx(s.i))).size === 3) return true;
  }
  return false;
}

/** Number of identical chow pairs (iipeikou = 1, ryanpeikou = 2). */
export function identicalChows(sets) {
  const ch = sets.filter((s) => s.type === 'chow').map((s) => s.i).sort((a, b) => a - b);
  let n = 0;
  for (let k = 0; k + 1 < ch.length; k++) if (ch[k] === ch[k + 1]) { n++; k++; }
  return n;
}

/** Keep the best scored arrangement. score(arr) -> { value, ... } */
export function best(ctx, score) {
  let top = null;
  for (const arr of arrangements(ctx)) {
    const r = score(arr);
    if (r && (!top || r.value > top.value || (r.value === top.value && (r.tiebreak || 0) > (top.tiebreak || 0)))) top = r;
  }
  return top;
}

/** Round up to a multiple of m. */
export const roundUp = (v, m) => Math.ceil(v / m) * m;

/**
 * Payments for systems where the discarder pays a share and everyone pays
 * on a self-draw. Returns deltas per seat.
 */
export function standardSettle({ winner, from, n, amount, discarderShare = 1, othersShare = 0 }) {
  const d = new Array(n).fill(0);
  for (let s = 0; s < n; s++) {
    if (s === winner) continue;
    let pay;
    if (from === null || from === undefined) pay = amount;
    else pay = s === from ? Math.round(amount * discarderShare) : Math.round(amount * othersShare);
    d[s] -= pay;
    d[winner] += pay;
  }
  return d;
}
