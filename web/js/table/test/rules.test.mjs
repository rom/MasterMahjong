import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toCounts, IDX } from '../hand.js';
import { getRuleset, RULESETS } from '../rules/index.js';

const E = IDX.wE, S = IDX.wS;
function ctx(hand, win, o = {}) {
  return {
    concealed: toCounts(hand.split(/\s+/)), winTile: IDX[win], selfDrawn: !!o.tsumo,
    melds: (o.melds || []).map(([type, k, open = true]) => ({ type, i: IDX[k], open })),
    seatWind: o.seat ?? S, roundWind: o.round ?? E, dealer: !!o.dealer, seatNo: o.seatNo ?? 1,
    bonus: o.bonus || [], players: 4, dora: (o.dora || []).map((k) => IDX[k]), ura: [],
    flags: { riichi: !!o.riichi, ...(o.flags || {}) },
  };
}
const ids = (r) => r.items.map((i) => i.id).sort();

test('all rulesets exist', () => {
  assert.deepEqual(RULESETS.map((r) => r.id), ['hongkong', 'riichi', 'chinese', 'classic', 'chicken']);
});

test('hong kong: full flush self-drawn', () => {
  const r = getRuleset('hongkong').score(ctx('b1 b1 b1 b2 b3 b4 b5 b6 b7 b8 b8 b8 b9 b9', 'b9', { tsumo: true }));
  assert.ok(r.valid);
  assert.deepEqual(ids(r), ['fullFlush', 'noBonus', 'selfDrawn']);
  assert.equal(r.value, 9);
});

test('hong kong: great dragons + own flower + concealed', () => {
  const r = getRuleset('hongkong').score(ctx('rR rR rR rG rG rG rW rW rW b1 b2 b3 d5 d5', 'd5', { bonus: ['f2'], seatNo: 1 }));
  assert.deepEqual(ids(r), ['bigDragons', 'concealed', 'ownBonus']);
  assert.equal(r.value, 10);
  assert.equal(r.points, 128);
});

test('hong kong: thirteen orphans is a limit hand', () => {
  const r = getRuleset('hongkong').score(ctx('b1 b9 c1 c9 d1 d9 wE wS wW wN rR rG rW rW', 'rW'));
  assert.equal(r.value, 13);
  assert.ok(r.limitHand);
});

test('riichi: riichi tanyao pinfu ron 30 fu = 3900', () => {
  const R = getRuleset('riichi');
  const r = R.score(ctx('c2 c3 c4 c5 c6 c7 d3 d4 d5 b6 b7 b8 d8 d8', 'b8', { riichi: true }));
  assert.deepEqual(ids(r), ['pinfu', 'riichi', 'tanyao']);
  assert.equal(r.han, 3); assert.equal(r.fu, 30);
  const d = R.settle({ winner: 1, from: 2, n: 4, dealer: 0, result: r });
  assert.deepEqual(d, [0, 3900, -3900, 0]);
});

test('riichi: seven pairs tsumo 25 fu', () => {
  const R = getRuleset('riichi');
  const r = R.score(ctx('b1 b1 b4 b4 c3 c3 d4 d4 wN wN rR rR c9 c9', 'c9', { tsumo: true }));
  assert.equal(r.fu, 25);
  assert.equal(r.han, 3);
  const d = R.settle({ winner: 1, from: null, n: 4, dealer: 0, result: r });
  assert.deepEqual(d, [-1600, 3200, -800, -800]);
});

test('riichi: open hand without yaku is not a win', () => {
  const r = getRuleset('riichi').score(ctx('c1 c2 c3 d3 d4 d5 b9 b9 b9 d8 d8', 'd8', { melds: [['chow', 'b1']] }));
  assert.equal(r.valid, false);
});

test('riichi: yakuhai with dora counts dora', () => {
  const r = getRuleset('riichi').score(ctx('c1 c2 c3 d3 d4 d5 rR rR rR d8 d8', 'd8', { melds: [['chow', 'b1']], dora: ['d7'] }));
  assert.ok(r.valid);
  assert.equal(r.han, 3);
});

test('riichi: thirteen orphans yakuman 32000 for non-dealer ron', () => {
  const R = getRuleset('riichi');
  const r = R.score(ctx('b1 b9 c1 c9 d1 d9 wE wS wW wN rR rG rW rW', 'rR'));
  assert.equal(r.yakuman, 1);
  assert.deepEqual(R.settle({ winner: 1, from: 3, n: 4, dealer: 0, result: r }), [0, 32000, 0, -32000]);
});

test('chinese: full flush passes 8, plain chows do not', () => {
  const C = getRuleset('chinese');
  const r = C.score(ctx('b1 b1 b1 b2 b3 b4 b5 b6 b7 b8 b8 b8 b9 b9', 'b9'));
  assert.ok(r.valid);
  assert.ok(ids(r).includes('fullFlush'));
  assert.ok(r.value >= 24);
  const weak = C.score(ctx('d2 d3 d4 d6 d7 d8 b7 b7', 'd8', { melds: [['chow', 'b1'], ['chow', 'c4']] }));
  assert.equal(weak.valid, false);
  assert.ok(weak.value < 8);
});

test('chinese: settle pays points + 8 / 8', () => {
  const C = getRuleset('chinese');
  const d = C.settle({ winner: 0, from: 2, n: 4, result: { points: 10 } });
  assert.deepEqual(d, [34, -8, -18, -8]);
});

test('classic: concealed dragon pung and value pair', () => {
  const r = getRuleset('classic').score(ctx('rR rR rR b1 b2 b3 c4 c5 c6 d7 d8 d9 wE wE', 'b3', { seat: E, dealer: true, seatNo: 0 }));
  assert.equal(r.basic, 30);
  assert.equal(r.doubles, 2);
  assert.equal(r.points, 120);
});

test('chicken: any hand wins', () => {
  const r = getRuleset('chicken').score(ctx('d2 d3 d4 d6 d7 d8 b7 b7', 'd8', { melds: [['chow', 'b1'], ['chow', 'c4']] }));
  assert.ok(r.valid);
  assert.equal(r.value, 1);
});
