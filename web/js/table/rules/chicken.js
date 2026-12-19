// Chicken Hand: the friendliest rules. Any complete hand wins, even a
// "chicken" with no patterns. A few simple bonuses add points. Discarder
// pays on a discard, everyone pays on a self-draw.
import { best, features, standardSettle } from './common.js';

export default {
  id: 'chicken',
  unit: 'pts',
  minValue: 0,
  startScore: 0,
  useBonus: true,
  special: true,
  allowChow: () => true,

  score(ctx) {
    const r = best(ctx, (arr) => {
      const f = features(ctx, arr);
      const items = [{ id: 'win', value: 1 }];
      const add = (id, v) => items.push({ id, value: v });
      if (ctx.selfDrawn) add('selfDrawn', 1);
      if (f.closedHand && ctx.melds.length === 0) add('concealed', 1);
      if (arr.shape === 'pairs') add('sevenPairs', 2);
      if (arr.shape === 'orphans') add('thirteenOrphans', 6);
      if (arr.shape === 'regular' && f.chows.length === 0) add('allPungs', 2);
      if (f.pureOneSuit) add('fullFlush', 4); else if (f.oneSuitHonors) add('halfFlush', 2);
      if (f.bigDragons) add('bigDragons', 4); else if (f.dragonPungs.length) add('dragonPung', f.dragonPungs.length);
      if (ctx.bonus.length) add('flowers', ctx.bonus.length);
      const value = items.reduce((a, b) => a + b.value, 0);
      return { value, items };
    });
    if (!r) return { valid: false, value: 0, items: [] };
    return { ...r, valid: true, points: r.value };
  },

  settle({ winner, from, n, result }) {
    return standardSettle({ winner, from, n, amount: result.points * 10 });
  },
};
