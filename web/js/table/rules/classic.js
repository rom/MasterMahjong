// Classic pattern scoring in the style of the early Western rule books:
// basic points for the sets, then doubles. Every player pays the winner
// the winner's score; the dealer pays and receives double. Limit 1000.
import { DRAGON_IDX, best, features } from './common.js';
import { isTermOrHonorIdx } from '../hand.js';

const LIMIT = 1000;

export default {
  id: 'classic',
  unit: 'pts',
  minValue: 0,
  startScore: 2000,
  useBonus: true,
  special: true,
  allowChow: () => true,

  score(ctx) {
    const r = best(ctx, (arr) => {
      const f = features(ctx, arr);
      const items = [];
      const add = (id, v, vars) => items.push({ id, value: v, vars });
      // limit hands
      if (arr.shape === 'orphans' || f.nineGates || f.allHonors || f.bigWinds || f.allTerminals || (arr.shape === 'regular' && f.kongs.length === 4)) {
        const id = arr.shape === 'orphans' ? 'thirteenOrphans' : f.nineGates ? 'nineGates' : f.allHonors ? 'allHonors' : f.bigWinds ? 'bigWinds' : f.allTerminals ? 'allTerminals' : 'fourKongs';
        return { value: LIMIT, points: LIMIT, items: [{ id, value: LIMIT }], doubles: 0 };
      }
      let pts = 20;
      add('mahjong', 20);
      if (arr.shape === 'pairs') { add('sevenPairs', 30); pts += 30; }
      for (const s of arr.sets) {
        if (s.type === 'chow') continue;
        let v = isTermOrHonorIdx(s.i) ? 4 : 2;
        if (s.concealed) v *= 2;
        if (s.type === 'kong') v *= 4;
        pts += v;
        add(s.type === 'kong' ? (s.concealed ? 'concealedKong' : 'meldedKong') : (s.concealed ? 'concealedPung' : 'meldedPung'), v, { tile: s.i });
      }
      if (arr.shape === 'regular' && (DRAGON_IDX.includes(arr.pair) || arr.pair === ctx.seatWind || arr.pair === ctx.roundWind)) { add('valuePair', 2); pts += 2; }
      if (ctx.selfDrawn) { add('selfDrawn', 2); pts += 2; }
      if (ctx.bonus.length) { add('flowers', ctx.bonus.length * 4, { n: ctx.bonus.length }); pts += ctx.bonus.length * 4; }
      // doubles
      let dbl = 0;
      const dbls = [];
      const double = (id, n = 1, vars) => { dbls.push({ id, value: n, double: true, vars }); dbl += n; };
      for (const p of f.dragonPungs) double('dragonPung', 1, { tile: p.i });
      for (const p of f.windPungs) { if (p.i === ctx.seatWind) double('seatWind'); if (p.i === ctx.roundWind) double('roundWind'); }
      if (arr.shape === 'regular' && f.chows.length === 0) double('allPungs');
      if (f.pureOneSuit) double('fullFlush', 3); else if (f.oneSuitHonors) double('halfFlush');
      if (f.closedHand && ctx.melds.length === 0) double('concealed');
      if (f.bigDragons) double('bigDragons', 2); else if (f.smallDragons) double('smallDragons');
      const own = String(ctx.seatNo + 1);
      if (ctx.bonus.some((b) => b[1] === own)) double('ownBonus');
      if (ctx.flags.lastTile) double(ctx.selfDrawn ? 'lastTileDraw' : 'lastTileClaim');
      if (ctx.flags.kongReplacement) double('kongReplacement');
      if (ctx.flags.robbingKong) double('robbingKong');
      const total = Math.min(LIMIT, pts * 2 ** dbl);
      return { value: total, points: total, items: [...items, ...dbls], doubles: dbl, basic: pts };
    });
    if (!r) return { valid: false, value: 0, items: [] };
    return { ...r, valid: true };
  },

  settle({ winner, from, n, dealer, result }) {
    const d = new Array(n).fill(0);
    for (let s = 0; s < n; s++) {
      if (s === winner) continue;
      const pay = result.points * (s === dealer || winner === dealer ? 2 : 1);
      d[s] -= pay; d[winner] += pay;
    }
    return d;
  },
};
