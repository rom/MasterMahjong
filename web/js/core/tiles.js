// Tile model shared by every game mode.
//
// A tile *kind* is a short string:
//   b1..b9  bamboo (bams)          c1..c9  characters (cracks, wan)
//   d1..d9  dots (circles, coins)  wE wS wW wN  winds
//   rR rG rW  red, green and white dragons
//   f1..f4  flowers (plum, orchid, chrysanthemum, bamboo)
//   s1..s4  seasons (spring, summer, autumn, winter)
// A physical tile is { id, kind }. A standard set has 144 tiles: four of
// each of the 34 suit/honour kinds plus one of each flower and season.

export const SUITS = ['b', 'c', 'd'];
export const WINDS = ['wE', 'wS', 'wW', 'wN'];
export const DRAGONS = ['rR', 'rG', 'rW'];
export const FLOWERS = ['f1', 'f2', 'f3', 'f4'];
export const SEASONS = ['s1', 's2', 's3', 's4'];

export const SUIT_KINDS = SUITS.flatMap((s) => [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => s + n));
export const HONOR_KINDS = [...WINDS, ...DRAGONS];
/** the 34 kinds that come four times */
export const BASIC_KINDS = [...SUIT_KINDS, ...HONOR_KINDS];
export const BONUS_KINDS = [...FLOWERS, ...SEASONS];
export const ALL_KINDS = [...BASIC_KINDS, ...BONUS_KINDS];

export const suitOf = (k) => k[0];
export const rankOf = (k) => (SUITS.includes(k[0]) ? Number(k[1]) : 0);
export const isSuit = (k) => SUITS.includes(k[0]);
export const isHonor = (k) => k[0] === 'w' || k[0] === 'r';
export const isWind = (k) => k[0] === 'w';
export const isDragon = (k) => k[0] === 'r';
export const isBonus = (k) => k[0] === 'f' || k[0] === 's';
export const isTerminal = (k) => isSuit(k) && (k[1] === '1' || k[1] === '9');
export const isTerminalOrHonor = (k) => isTerminal(k) || isHonor(k);
export const isSimple = (k) => isSuit(k) && !isTerminal(k);

/**
 * Matching rule of the solitaire games: identical kinds match; any flower
 * matches any flower and any season any season.
 */
export function matchKey(k) {
  if (k[0] === 'f') return 'F';
  if (k[0] === 's') return 'S';
  return k;
}
export const tilesMatch = (a, b) => matchKey(a) === matchKey(b);

const NAMES = {
  b: 'Bamboo', c: 'Characters', d: 'Dots',
  wE: 'East Wind', wS: 'South Wind', wW: 'West Wind', wN: 'North Wind',
  rR: 'Red Dragon', rG: 'Green Dragon', rW: 'White Dragon',
  f1: 'Plum', f2: 'Orchid', f3: 'Chrysanthemum', f4: 'Bamboo flower',
  s1: 'Spring', s2: 'Summer', s3: 'Autumn', s4: 'Winter',
};
export function tileName(k) {
  if (isSuit(k)) return `${k[1]} ${NAMES[k[0]]}`;
  return NAMES[k] || k;
}

/** Order used to sort a hand: suits, then winds, dragons, bonus. */
export function kindOrder(k) {
  const i = ALL_KINDS.indexOf(k);
  return i < 0 ? 999 : i;
}
export const sortKinds = (arr) => arr.sort((a, b) => kindOrder(a) - kindOrder(b));

/**
 * A full set of tiles. opts:
 *   bonus   include the 8 flowers and seasons (default true)
 *   suits   which suits to include (default all three)
 *   honors  include winds and dragons (default true)
 *   copies  copies of each basic kind (default 4)
 */
export function buildSet(opts = {}) {
  const { bonus = true, suits = SUITS, honors = true, copies = 4 } = opts;
  const kinds = [];
  for (const s of suits) for (let n = 1; n <= 9; n++) for (let c = 0; c < copies; c++) kinds.push(s + n);
  if (honors) for (const k of HONOR_KINDS) for (let c = 0; c < copies; c++) kinds.push(k);
  if (bonus) kinds.push(...BONUS_KINDS);
  return kinds.map((kind, id) => ({ id, kind }));
}

/**
 * Kinds for a solitaire board of n tiles (n even), grouped in pairs of
 * matching kinds. The standard 144 tile set is used and repeated or cut as
 * needed; group = 2 for pairs, 3 for the triples variant.
 */
export function solitaireKinds(n, group = 2, opts = {}) {
  const groups = [];
  // build the groups of a standard set: each basic kind 4 copies = 2 pairs
  const unit = [];
  const per = group === 3 ? 3 : 4;
  for (const k of (opts.kinds || BASIC_KINDS)) {
    if (group === 2) { unit.push([k, k], [k, k]); } else { unit.push(Array(per).fill(k)); }
  }
  if (group === 2 && opts.bonus !== false) {
    unit.push(['f1', 'f2'], ['f3', 'f4'], ['s1', 's2'], ['s3', 's4']);
  }
  let i = 0;
  while (groups.length * group < n) {
    groups.push(unit[i % unit.length]);
    i++;
  }
  return groups;
}
