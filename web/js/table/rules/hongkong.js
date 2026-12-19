// Hong Kong Old Style. Faan are counted, capped at the limit (13), and
// turned into points with the classic doubling table. Minimum 1 faan
// (casual tables; many clubs play 3, see minValue).
import { best, features, standardSettle } from './common.js';

const POINTS = [1, 2, 4, 8, 16, 24, 32, 48, 64, 96, 128, 192, 256, 384];
const LIMIT = 13;

export default {
  id: 'hongkong',
  unit: 'faan',
  minValue: 1,
  limit: LIMIT,
  startScore: 0,
  useBonus: true,
  special: true,
  allowChow: () => true,

  score(ctx) {
    const r = best(ctx, (arr) => {
      const f = features(ctx, arr);
      const items = [];
      const add = (id, v, vars) => items.push({ id, value: v, vars });
      let limit = false;
      const lim = (id) => { add(id, LIMIT); limit = true; };
      if (arr.shape === 'orphans') lim('thirteenOrphans');
      if (f.nineGates) lim('nineGates');
      if (f.bigWinds) lim('bigWinds');
      if (f.allHonors && arr.shape !== 'pairs') lim('allHonors');
      if (ctx.flags.heavenly) lim('heavenly');
      if (ctx.flags.earthly) lim('earthly');
      if (arr.shape === 'regular' && f.kongs.length === 4) lim('fourKongs');
      if (arr.shape === 'regular' && f.concealedPungs.length === 4) lim('fourConcealedPungs');
      if (f.allTerminals) lim('allTerminals');
      if (limit) {
        const top = items.reduce((a, b) => (b.value > a.value ? b : a));
        return { value: LIMIT, items: [top], limitHand: true };
      }
      if (ctx.selfDrawn) add('selfDrawn', 1);
      if (f.closedHand && !ctx.selfDrawn) add('concealed', 1);
      if (arr.shape === 'pairs') add('sevenPairs', 4);
      if (arr.shape === 'regular' && f.pungs.length === 0) add('allChows', 1);
      if (arr.shape === 'regular' && f.chows.length === 0) add('allPungs', 3);
      if (f.pureOneSuit) add('fullFlush', 7);
      else if (f.oneSuitHonors) add('halfFlush', 3);
      if (f.allTermHonor && !f.allTerminals) add('mixedTerminals', 4);
      if (f.bigDragons) add('bigDragons', 8);
      else if (f.smallDragons) add('smallDragons', 5);
      else for (const p of f.dragonPungs) add('dragonPung', 1, { tile: p.i });
      if (f.smallWinds) add('smallWinds', 10);
      for (const p of f.windPungs) {
        if (p.i === ctx.seatWind) add('seatWind', 1);
        if (p.i === ctx.roundWind) add('roundWind', 1);
      }
      if (ctx.flags.lastTile) add(ctx.selfDrawn ? 'lastTileDraw' : 'lastTileClaim', 1);
      if (ctx.flags.kongReplacement) add('kongReplacement', 1);
      if (ctx.flags.robbingKong) add('robbingKong', 1);
      // flowers and seasons: own number scores, none at all scores too
      const own = String(ctx.seatNo + 1);
      if (ctx.bonus.length === 0) add('noBonus', 1);
      for (const b of ctx.bonus) if (b[1] === own) add('ownBonus', 1, { tile: b });
      if (['f1', 'f2', 'f3', 'f4'].every((k) => ctx.bonus.includes(k))) add('allFlowers', 1);
      if (['s1', 's2', 's3', 's4'].every((k) => ctx.bonus.includes(k))) add('allSeasons', 1);
      let value = items.reduce((a, b) => a + b.value, 0);
      if (value > LIMIT) value = LIMIT;
      return { value, items };
    });
    if (!r) return { valid: false, value: 0, items: [] };
    return { ...r, valid: r.value >= this.minValue, points: POINTS[Math.min(r.value, LIMIT)] };
  },

  // "half-spicy" payment: on a discard the discarder pays double the
  // points and the other players half of that; on a self-draw everyone
  // pays double the points.
  settle({ winner, from, n, result }) {
    const amount = result.points * 2;
    return standardSettle({ winner, from, n, amount, discarderShare: 1, othersShare: 0.5 });
  },
};
