// Chinese Official rules (MCR / Guobiao), a faithful subset of the 81 fan
// with the main exclusion rules. A win needs 8 points not counting
// flowers. Payment: the discarder pays points + 8 and every other player
// 8; on a self-draw everyone pays points + 8.
import {
  DRAGON_IDX, WIND_IDX, best, features, outsideHand, mixedTripleChow, pureStraight, mixedStraight,
  triplePung, identicalChows,
} from './common.js';
import { isTermOrHonorIdx, suitIdx } from '../hand.js';

export default {
  id: 'chinese',
  unit: 'fan',
  minValue: 8,
  startScore: 0,
  useBonus: true,
  special: true,
  allowChow: () => true,

  score(ctx) {
    const r = best(ctx, (arr) => {
      const f = features(ctx, arr);
      const items = [];
      const has = new Set();
      const add = (id, v, vars) => { items.push({ id, value: v, vars }); has.add(id); };
      const excl = (...ids) => ids.some((i) => has.has(i));
      const closed = f.closedHand;
      const reg = arr.shape === 'regular';
      // 88
      if (f.bigWinds) add('bigWinds', 88);
      if (f.bigDragons) add('bigDragons', 88);
      if (f.allGreen) add('allGreen', 88);
      if (f.nineGates) add('nineGates', 88);
      if (reg && f.kongs.length === 4) add('fourKongs', 88);
      if (arr.shape === 'orphans') add('thirteenOrphans', 88);
      // 64
      if (f.allTerminals) add('allTerminals', 64);
      if (f.smallWinds) add('smallWinds', 64);
      if (f.smallDragons) add('smallDragons', 64);
      if (f.allHonors) add('allHonors', 64);
      if (reg && f.concealedPungs.length === 4) add('fourConcealedPungs', 64);
      // 32
      if (reg && f.kongs.length === 3) add('threeKongs', 32);
      if (f.allTermHonor && !excl('allTerminals', 'allHonors', 'thirteenOrphans')) add('allTermHonor', 32);
      // 24
      if (arr.shape === 'pairs') add('sevenPairs', 24);
      if (f.pureOneSuit && !excl('nineGates')) add('fullFlush', 24);
      // 16
      if (reg && pureStraight(arr.sets)) add('pureStraight', 16);
      if (reg && triplePung(arr.sets)) add('triplePung', 16);
      if (reg && f.concealedPungs.length === 3) add('threeConcealedPungs', 16);
      if (reg && f.tiles.every((i) => i < 27 && i % 9 >= 3 && i % 9 <= 5) && arr.sets.every((s) => (s.type === 'chow' ? s.i % 9 <= 4 && s.i % 9 >= 2 : s.i % 9 === 4)) && arr.pair % 9 === 4) add('allFives', 16);
      // 12
      if (f.windPungs.length === 3 && !excl('smallWinds', 'bigWinds')) add('bigThreeWinds', 12);
      // 8
      if (reg && mixedStraight(arr.sets)) add('mixedStraight', 8);
      if (reg && mixedTripleChow(arr.sets)) add('mixedTripleChow', 8);
      if (ctx.flags.lastTile) add(ctx.selfDrawn ? 'lastTileDraw' : 'lastTileClaim', 8);
      if (ctx.flags.kongReplacement) add('kongReplacement', 8);
      if (ctx.flags.robbingKong) add('robbingKong', 8);
      // 6
      if (reg && f.chows.length === 0 && !excl('fourConcealedPungs', 'allTerminals', 'allHonors', 'bigWinds', 'fourKongs')) add('allPungs', 6);
      if (f.oneSuitHonors && !excl('allHonors')) add('halfFlush', 6);
      if (new Set(f.tiles.map((i) => (i < 27 ? suitIdx(i) : i < 31 ? 3 : 4))).size === 5) add('allTypes', 6);
      if (ctx.melds.length === 4 && ctx.melds.every((m) => m.open) && !ctx.selfDrawn) add('meldedHand', 6);
      if (f.dragonPungs.length === 2 && !excl('smallDragons', 'bigDragons')) add('twoDragonPungs', 6);
      // 4
      if (reg && outsideHand(arr) && !excl('allTermHonor', 'allTerminals', 'allHonors')) add('outsideHand', 4);
      if (closed && ctx.selfDrawn && ctx.melds.length === 0 && !excl('nineGates', 'thirteenOrphans', 'sevenPairs', 'fourConcealedPungs')) add('fullyConcealed', 4);
      // 2
      if (!excl('bigDragons', 'smallDragons', 'twoDragonPungs')) for (const p of f.dragonPungs) add('dragonPung', 2, { tile: p.i });
      for (const p of f.windPungs) {
        if (excl('bigWinds', 'smallWinds', 'bigThreeWinds')) break;
        if (p.i === ctx.roundWind) add('roundWind', 2);
        if (p.i === ctx.seatWind) add('seatWind', 2);
      }
      if (closed && !ctx.selfDrawn && ctx.melds.length === 0 && !excl('sevenPairs', 'thirteenOrphans', 'nineGates', 'fourConcealedPungs')) add('concealed', 2);
      if (reg && f.pungs.length === 0 && !WIND_IDX.includes(arr.pair) && !DRAGON_IDX.includes(arr.pair)) add('allChows', 2);
      if (f.allSimples && !excl('allFives')) add('allSimples', 2);
      if (reg && f.concealedPungs.length === 2) add('twoConcealedPungs', 2);
      if (reg && f.kongs.some((k) => k.concealed) && f.kongs.length < 3) add('concealedKong', 2);
      // 1
      if (reg && !excl('fullFlush', 'nineGates')) {
        const ic = identicalChows(arr.sets);
        for (let k = 0; k < ic; k++) add('pureDoubleChow', 1);
        if (!excl('mixedTripleChow')) {
          const ch = arr.sets.filter((s) => s.type === 'chow');
          let mixedDouble = false;
          for (const a of ch) for (const b of ch) if (a !== b && a.i % 9 === b.i % 9 && suitIdx(a.i) !== suitIdx(b.i)) mixedDouble = true;
          if (mixedDouble) add('mixedDoubleChow', 1);
        }
      }
      if (reg && !excl('allTermHonor', 'allTerminals', 'allHonors', 'outsideHand', 'thirteenOrphans', 'bigWinds', 'smallWinds', 'bigDragons', 'smallDragons')) {
        for (const p of f.pungs) if (isTermOrHonorIdx(p.i) && !DRAGON_IDX.includes(p.i) && p.i !== ctx.seatWind && p.i !== ctx.roundWind) add('terminalPung', 1);
      }
      if (reg) for (const k of f.kongs) if (!k.concealed) add('meldedKong', 1);
      if (f.suits.size === 2 && !excl('allTypes')) add('voidedSuit', 1);
      if (!f.honors && !excl('fullFlush', 'allSimples', 'allTerminals', 'nineGates', 'allGreen', 'allFives')) add('noHonors', 1);
      if (reg && ['penchan', 'kanchan', 'tanki'].includes(arr.wait) && !excl('sevenPairs', 'thirteenOrphans', 'nineGates', 'meldedHand')) {
        add(arr.wait === 'penchan' ? 'edgeWait' : arr.wait === 'kanchan' ? 'closedWait' : 'singleWait', 1);
      }
      if (ctx.selfDrawn && !excl('fullyConcealed', 'lastTileDraw', 'kongReplacement')) add('selfDrawn', 1);
      let value = items.reduce((a, b) => a + b.value, 0);
      if (value === 0) { add('chickenHand', 8); value = 8; }
      // flowers count but not towards the minimum
      const flowers = ctx.bonus.length;
      if (flowers) items.push({ id: 'flowers', value: flowers, vars: { n: flowers }, bonus: true });
      return { value, total: value + flowers, items };
    });
    if (!r) return { valid: false, value: 0, items: [] };
    return { ...r, valid: r.value >= this.minValue, points: r.total };
  },

  settle({ winner, from, n, result }) {
    const d = new Array(n).fill(0);
    for (let s = 0; s < n; s++) {
      if (s === winner) continue;
      const pay = from === null || from === undefined ? result.points + 8 : s === from ? result.points + 8 : 8;
      d[s] -= pay; d[winner] += pay;
    }
    return d;
  },
};
