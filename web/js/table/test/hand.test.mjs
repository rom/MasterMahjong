import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toCounts, shanten, waits, kindAt, decompose, isSevenPairs, isThirteenOrphans, isNineGates, ukeire, doraOf, IDX } from '../hand.js';

const h = (s) => toCounts(s.split(/\s+/));

test('complete hands have shanten -1', () => {
  assert.equal(shanten(h('b1 b2 b3 b4 b5 b6 b7 b8 b9 c1 c1 c1 d5 d5')), -1);
  assert.equal(shanten(h('b1 b1 b2 b2 c3 c3 d4 d4 wE wE rR rR rG rG')), -1); // seven pairs
  assert.equal(shanten(h('b1 b9 c1 c9 d1 d9 wE wS wW wN rR rG rW rW')), -1); // thirteen orphans
  assert.equal(shanten(h('b1 b1 b2 b2 c3 c3 d4 d4 wE wE rR rR rG rG'), 0, false), 3);
});

test('tenpai and waits', () => {
  assert.equal(shanten(h('b1 b2 b3 b4 b5 b6 b7 b8 b9 c1 c1 c1 d5')), 0);
  assert.deepEqual(waits(h('b1 b2 b3 b4 b5 b6 b7 b8 b9 c1 c1 c1 d5')).map(kindAt), ['d5']);
  // nine gates waits on all nine
  assert.equal(waits(h('b1 b1 b1 b2 b3 b4 b5 b6 b7 b8 b9 b9 b9')).length, 9);
  // thirteen-sided wait
  assert.equal(waits(h('b1 b9 c1 c9 d1 d9 wE wS wW wN rR rG rW')).length, 13);
  // open melds reduce the tiles needed
  assert.equal(shanten(h('b2 b3 c5 c5'), 3), 0);
});

test('shanten of scattered hands', () => {
  assert.equal(shanten(h('b1 b4 b7 c2 c5 c8 d3 d6 d9 wE wS wW rR')), 6);
  assert.equal(shanten(h('b1 b2 b4 b7 c2 c3 c8 d3 d6 d9 wE wS rR')), 6);
  assert.equal(shanten(h('b1 b2 b3 c4 c5 c6 d7 d8 b5 b5 wE wS rR')), 2);
});

test('decomposition finds alternatives', () => {
  const d = decompose(h('b1 b1 b1 b2 b2 b2 b3 b3 b3 c5 c6 c7 d9 d9'));
  // three pungs or three chows
  assert.equal(d.length, 2);
  assert.ok(isSevenPairs(h('b1 b1 b2 b2 c3 c3 d4 d4 wE wE rR rR rG rG')));
  assert.ok(isThirteenOrphans(h('b1 b9 c1 c9 d1 d9 wE wS wW wN rR rG rW rW')));
  assert.ok(isNineGates(h('b1 b1 b1 b2 b3 b4 b5 b5 b6 b7 b8 b9 b9 b9')));
});

test('ukeire counts unseen tiles', () => {
  const u = ukeire(h('b1 b2 b3 b4 b5 b6 b7 b8 b9 c1 c1 c1 d5'));
  assert.equal(u.total, 3);
});

test('dora wraps', () => {
  assert.equal(doraOf(IDX.b9), IDX.b1);
  assert.equal(doraOf(IDX.wN), IDX.wE);
  assert.equal(doraOf(IDX.rW), IDX.rR);
});
