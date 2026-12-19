// Hand analysis: counts arrays, shanten, decompositions, waits, ukeire.
//
// Kinds are indexed 0..33 in BASIC_KINDS order: bamboo 0-8, characters
// 9-17, dots 18-26, winds 27-30 (E S W N), dragons 31-33 (R G W). A hand is
// a counts array (Int8Array(34)). Bonus tiles never enter a hand.

import { BASIC_KINDS } from '../core/tiles.js';

export const KINDS = BASIC_KINDS;
export const N_KINDS = 34;
export const IDX = Object.fromEntries(KINDS.map((k, i) => [k, i]));
export const idx = (k) => IDX[k];
export const kindAt = (i) => KINDS[i];
export const isSuitIdx = (i) => i < 27;
export const isHonorIdx = (i) => i >= 27;
export const isTermIdx = (i) => i < 27 && (i % 9 === 0 || i % 9 === 8);
export const isTermOrHonorIdx = (i) => i >= 27 || i % 9 === 0 || i % 9 === 8;
export const suitIdx = (i) => (i < 27 ? Math.floor(i / 9) : 3);
export const ORPHANS = [0, 8, 9, 17, 18, 26, 27, 28, 29, 30, 31, 32, 33];

export function toCounts(kinds) {
  const c = new Int8Array(N_KINDS);
  for (const k of kinds) { const i = IDX[k]; if (i !== undefined) c[i]++; }
  return c;
}

export function countTiles(c) { let n = 0; for (let i = 0; i < N_KINDS; i++) n += c[i]; return n; }

// --- shanten -----------------------------------------------------------------------

/**
 * Regular (4 sets + pair) shanten. openMelds = number of exposed melds
 * (they count as complete sets). -1 means complete.
 */
export function regularShanten(c, openMelds = 0) {
  let best = 8;
  const need = 4 - openMelds;
  function dfs(i, m, t, p) {
    while (i < N_KINDS && c[i] === 0) i++;
    if (i >= N_KINDS) {
      const tt = m + t > need ? need - m : t;
      const s = 8 - 2 * (m + openMelds) - tt - p;
      if (s < best) best = s;
      return;
    }
    if (c[i] >= 3) { c[i] -= 3; dfs(i, m + 1, t, p); c[i] += 3; }
    if (i < 27 && i % 9 <= 6 && c[i + 1] && c[i + 2]) {
      c[i]--; c[i + 1]--; c[i + 2]--; dfs(i, m + 1, t, p); c[i]++; c[i + 1]++; c[i + 2]++;
    }
    if (c[i] >= 2) {
      c[i] -= 2;
      if (!p) dfs(i, m, t, 1);
      if (m + t < need) dfs(i, m, t + 1, p);
      c[i] += 2;
    }
    if (m + t < need && i < 27) {
      if (i % 9 <= 7 && c[i + 1]) { c[i]--; c[i + 1]--; dfs(i, m, t + 1, p); c[i]++; c[i + 1]++; }
      if (i % 9 <= 6 && c[i + 2]) { c[i]--; c[i + 2]--; dfs(i, m, t + 1, p); c[i]++; c[i + 2]++; }
    }
    const save = c[i];
    c[i] = 0; dfs(i + 1, m, t, p); c[i] = save;
  }
  dfs(0, 0, 0, 0);
  return best;
}

export function chiitoiShanten(c) {
  let pairs = 0, kinds = 0;
  for (let i = 0; i < N_KINDS; i++) { if (c[i] >= 1) kinds++; if (c[i] >= 2) pairs++; }
  return 6 - pairs + Math.max(0, 7 - kinds);
}

export function kokushiShanten(c) {
  let kinds = 0, pair = 0;
  for (const i of ORPHANS) { if (c[i]) kinds++; if (c[i] >= 2) pair = 1; }
  return 13 - kinds - pair;
}

/** Best shanten over all hand shapes. special: allow 7 pairs / 13 orphans. */
export function shanten(c, openMelds = 0, special = true) {
  let s = regularShanten(c, openMelds);
  if (special && openMelds === 0 && countTiles(c) >= 13) {
    s = Math.min(s, chiitoiShanten(c), kokushiShanten(c));
  }
  return s;
}

export function isComplete(c, openMelds = 0, special = true) {
  return shanten(c, openMelds, special) === -1;
}

/** Kinds that complete a hand of 3n+1 concealed tiles. */
export function waits(c, openMelds = 0, special = true) {
  const out = [];
  for (let i = 0; i < N_KINDS; i++) {
    if (c[i] >= 4) continue;
    c[i]++;
    if (shanten(c, openMelds, special) === -1) out.push(i);
    c[i]--;
  }
  return out;
}

/**
 * Ukeire of a 3n+1 hand: kinds that lower the shanten and how many of each
 * are still unseen (visible = counts of tiles the player can see).
 */
export function ukeire(c, openMelds = 0, visible = null, special = true, base = null) {
  if (base === null) base = shanten(c, openMelds, special);
  let total = 0;
  const kinds = [];
  for (let i = 0; i < N_KINDS; i++) {
    const left = 4 - c[i] - (visible ? visible[i] : 0);
    if (left <= 0) continue;
    c[i]++;
    const s = shanten(c, openMelds, special);
    c[i]--;
    if (s < base) { total += left; kinds.push(i); }
  }
  return { shanten: base, total, kinds };
}

// --- decomposition -------------------------------------------------------------

/**
 * All ways to split a complete concealed counts array into sets and one
 * pair. Returns [{ pair, sets: [{ type: 'chow'|'pung', i }] }] where i is
 * the (lowest) kind index.
 */
export function decompose(c) {
  const out = [];
  const sets = [];
  const work = Int8Array.from(c);
  function rec(i, pair) {
    while (i < N_KINDS && work[i] === 0) i++;
    if (i >= N_KINDS) {
      if (pair >= 0) out.push({ pair, sets: sets.slice() });
      return;
    }
    if (pair < 0 && work[i] >= 2) { work[i] -= 2; rec(i, i); work[i] += 2; }
    if (work[i] >= 3) { work[i] -= 3; sets.push({ type: 'pung', i }); rec(i, pair); sets.pop(); work[i] += 3; }
    if (i < 27 && i % 9 <= 6 && work[i + 1] && work[i + 2]) {
      work[i]--; work[i + 1]--; work[i + 2]--;
      sets.push({ type: 'chow', i }); rec(i, pair); sets.pop();
      work[i]++; work[i + 1]++; work[i + 2]++;
    }
  }
  rec(0, -1);
  const seen = new Set();
  return out.filter((d) => {
    const key = d.pair + ':' + d.sets.map((s) => s.type[0] + s.i).sort().join(',');
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function isSevenPairs(c) {
  let pairs = 0;
  for (let i = 0; i < N_KINDS; i++) { if (c[i] === 2) pairs++; else if (c[i] !== 0) return false; }
  return pairs === 7;
}

export function isThirteenOrphans(c) {
  let n = 0, pair = false;
  for (let i = 0; i < N_KINDS; i++) {
    if (c[i] === 0) continue;
    if (!ORPHANS.includes(i)) return false;
    if (c[i] === 2) { if (pair) return false; pair = true; } else if (c[i] !== 1) return false;
    n++;
  }
  return n === 13 && pair;
}

/** Nine gates: 1112345678999 + one more of the same suit, concealed. */
export function isNineGates(c) {
  for (let s = 0; s < 3; s++) {
    let total = 0, ok = true;
    const b = s * 9;
    const need = [3, 1, 1, 1, 1, 1, 1, 1, 3];
    for (let r = 0; r < 9; r++) { total += c[b + r]; if (c[b + r] < need[r]) ok = false; }
    if (ok && total === 14) return true;
  }
  return false;
}

/** Dora: the tile after the indicator (wraps in suit, winds, dragons). */
export function doraOf(i) {
  if (i < 27) return Math.floor(i / 9) * 9 + ((i % 9) + 1) % 9;
  if (i < 31) return 27 + ((i - 27 + 1) % 4);
  return 31 + ((i - 31 + 1) % 3);
}
