// Japanese Riichi Mahjong. One yaku (dora excluded) is required. Han and
// fu give the base points with the usual limits (mangan, haneman, baiman,
// sanbaiman, yakuman). Red fives are not used. Honba are not counted;
// riichi deposits go to the next winner.
import { DRAGON_IDX, best, features, outsideHand, mixedTripleChow, pureStraight, identicalChows, roundUp } from './common.js';
import { isTermOrHonorIdx, doraOf, N_KINDS } from '../hand.js';

function basePoints(han, fu, yakuman) {
  if (yakuman) return 8000 * yakuman;
  if (han >= 13) return 8000;
  if (han >= 11) return 6000;
  if (han >= 8) return 4000;
  if (han >= 6) return 3000;
  if (han >= 5) return 2000;
  return Math.min(2000, fu * 2 ** (han + 2));
}

export function limitName(han, fu, yakuman) {
  if (yakuman) return yakuman > 1 ? 'multiYakuman' : 'yakuman';
  if (han >= 13) return 'kazoeYakuman';
  if (han >= 11) return 'sanbaiman';
  if (han >= 8) return 'baiman';
  if (han >= 6) return 'haneman';
  if (han >= 5 || fu * 2 ** (han + 2) >= 2000) return 'mangan';
  return '';
}

function fuOf(ctx, arr, f, pinfu) {
  if (arr.shape === 'pairs') return 25;
  if (pinfu && ctx.selfDrawn) return 20;
  let fu = 20;
  if (f.closedHand && !ctx.selfDrawn) fu += 10;
  if (ctx.selfDrawn) fu += 2;
  for (const s of arr.sets) {
    if (s.type === 'chow') continue;
    let v = isTermOrHonorIdx(s.i) ? 4 : 2;
    if (s.concealed) v *= 2;
    if (s.type === 'kong') v *= 4;
    fu += v;
  }
  const p = arr.pair;
  if (DRAGON_IDX.includes(p)) fu += 2;
  if (p === ctx.seatWind) fu += 2;
  if (p === ctx.roundWind) fu += 2;
  if (arr.wait === 'kanchan' || arr.wait === 'penchan' || arr.wait === 'tanki') fu += 2;
  if (fu === 20) fu = 30; // open pinfu shape won by discard
  return roundUp(fu, 10);
}

export default {
  id: 'riichi',
  unit: 'han',
  minValue: 1,
  startScore: 25000,
  useBonus: false,
  special: true,
  riichi: true,
  deadWall: 14,
  // three-player riichi (sanma) has no chi
  allowChow: (n) => n === 4,

  score(ctx) {
    const r = best(ctx, (arr) => {
      const f = features(ctx, arr);
      const items = [];
      const add = (id, v, vars) => items.push({ id, value: v, vars });
      const closed = f.closedHand;
      // --- yakuman
      let ym = 0;
      const yak = (id, n = 1) => { items.push({ id, value: 13 * n, yakuman: n }); ym += n; };
      if (arr.shape === 'orphans') yak('thirteenOrphans', arr.wait === 'thirteen' ? 2 : 1);
      if (arr.shape === 'regular' && f.concealedPungs.length === 4) yak('fourConcealedPungs', arr.wait === 'tanki' ? 2 : 1);
      if (f.bigDragons) yak('bigDragons');
      if (f.bigWinds) yak('bigWinds', 2);
      else if (f.smallWinds) yak('smallWinds');
      if (f.allHonors) yak('allHonors');
      if (f.allTerminals) yak('allTerminals');
      if (f.allGreen) yak('allGreen');
      if (f.nineGates) yak('nineGates');
      if (arr.shape === 'regular' && f.kongs.length === 4) yak('fourKongs');
      if (ctx.flags.heavenly) yak('heavenly');
      if (ctx.flags.earthly) yak('earthly');
      if (ym) return { value: 13 * ym, han: 13 * ym, fu: 0, yakuman: ym, items: items.filter((i) => i.yakuman) };

      // --- regular yaku
      if (ctx.flags.doubleRiichi) add('doubleRiichi', 2);
      else if (ctx.flags.riichi) add('riichi', 1);
      if (ctx.flags.ippatsu) add('ippatsu', 1);
      if (closed && ctx.selfDrawn) add('menzenTsumo', 1);
      if (f.allSimples) add('tanyao', 1);
      const pinfu = closed && arr.shape === 'regular' && f.pungs.length === 0 && arr.wait === 'ryanmen' &&
        !DRAGON_IDX.includes(arr.pair) && arr.pair !== ctx.seatWind && arr.pair !== ctx.roundWind;
      if (pinfu) add('pinfu', 1);
      if (arr.shape === 'regular') {
        const ic = closed ? identicalChows(arr.sets) : 0;
        if (ic === 2) add('ryanpeikou', 3); else if (ic === 1) add('iipeikou', 1);
        for (const p of f.dragonPungs) add('yakuhaiDragon', 1, { tile: p.i });
        for (const p of f.windPungs) {
          if (p.i === ctx.seatWind) add('seatWind', 1);
          if (p.i === ctx.roundWind) add('roundWind', 1);
        }
        if (mixedTripleChow(arr.sets)) add('sanshoku', closed ? 2 : 1);
        if (pureStraight(arr.sets)) add('ittsu', closed ? 2 : 1);
        if (outsideHand(arr) && !f.allTermHonor) {
          if (f.honors) add('chanta', closed ? 2 : 1); else add('junchan', closed ? 3 : 2);
        }
        if (f.chows.length === 0) add('toitoi', 2);
        if (f.concealedPungs.length === 3) add('sanankou', 2);
        if (f.kongs.length === 3) add('sankantsu', 2);
        if (f.smallDragons) add('shousangen', 2);
      }
      if (arr.shape === 'pairs') add('chiitoitsu', 2);
      if (f.allTermHonor) add('honroutou', 2);
      if (f.pureOneSuit) add('chinitsu', closed ? 6 : 5);
      else if (f.oneSuitHonors) add('honitsu', closed ? 3 : 2);
      if (ctx.flags.lastTile) add(ctx.selfDrawn ? 'haitei' : 'houtei', 1);
      if (ctx.flags.kongReplacement) add('rinshan', 1);
      if (ctx.flags.robbingKong) add('chankan', 1);
      const yakuHan = items.reduce((a, b) => a + b.value, 0);
      if (yakuHan === 0) return { value: 0, han: 0, fu: 0, items: [], noYaku: true, tiebreak: -1 };
      // --- dora
      let dora = 0, ura = 0;
      const tiles = f.tiles;
      for (const ind of ctx.dora || []) { const d = doraOf(ind); dora += tiles.filter((t) => t === d).length; }
      if (ctx.flags.riichi || ctx.flags.doubleRiichi) for (const ind of ctx.ura || []) { const d = doraOf(ind); ura += tiles.filter((t) => t === d).length; }
      if (dora) add('dora', dora);
      if (ura) add('uraDora', ura);
      const han = yakuHan + dora + ura;
      const fu = fuOf(ctx, arr, f, pinfu);
      const base = basePoints(han, fu, 0);
      return { value: han, han, fu, items, tiebreak: base, base };
    });
    if (!r || r.noYaku || r.value === 0) return { valid: false, value: 0, items: r ? r.items : [], noYaku: true };
    const base = basePoints(r.han, r.fu, r.yakuman || 0);
    return { ...r, valid: true, base, limitName: limitName(r.han, r.fu, r.yakuman || 0), points: base };
  },

  settle({ winner, from, n, dealer, result }) {
    const d = new Array(n).fill(0);
    const base = result.base;
    const up = (v) => roundUp(v, 100);
    const isDealer = winner === dealer;
    if (from === null || from === undefined) {
      for (let s = 0; s < n; s++) {
        if (s === winner) continue;
        const pay = isDealer ? up(base * 2) : up(base * (s === dealer ? 2 : 1));
        d[s] -= pay; d[winner] += pay;
      }
    } else {
      const pay = up(base * (isDealer ? 6 : 4));
      d[from] -= pay; d[winner] += pay;
    }
    return d;
  },

  /** exhaustive draw: noten players pay tenpai players 3000 in total */
  drawSettle({ tenpai, n }) {
    const d = new Array(n).fill(0);
    const ten = tenpai.filter(Boolean).length;
    if (ten === 0 || ten === n) return d;
    const total = n === 4 ? 3000 : 2000;
    for (let s = 0; s < n; s++) d[s] = tenpai[s] ? total / ten : -total / (n - ten);
    return d;
  },
};

export { basePoints };
// exported for tests
export const _N = N_KINDS;
