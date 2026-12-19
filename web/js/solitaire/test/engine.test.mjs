import { test } from 'node:test';
import assert from 'node:assert/strict';
import { StackBoard, ConnectBoard } from '../engine.js';
import { LAYOUTS, build } from '../layouts.js';
import { tilesMatch } from '../../core/tiles.js';

function playOut(b) {
  // greedy play using hints; returns true when cleared
  for (let i = 0; i < 1000 && b.remaining() > 0; i++) {
    const h = b.hint();
    if (!h) return false;
    assert.ok(b.remove(h));
  }
  return b.remaining() === 0;
}

test('every layout builds with an even, supported, overlap-free set', () => {
  for (const l of LAYOUTS) {
    const p = build(l.id);
    assert.ok(p.length >= 20, l.id);
    assert.equal(p.length % 2, 0, l.id);
    for (const a of p) {
      if (a.z > 0) assert.ok(p.some((q) => q.z === a.z - 1 && Math.abs(q.x - a.x) < 2 && Math.abs(q.y - a.y) < 2), `${l.id} unsupported`);
      for (const b of p) if (a !== b && a.z === b.z) assert.ok(Math.abs(a.x - b.x) >= 2 || Math.abs(a.y - b.y) >= 2, `${l.id} overlap`);
    }
    assert.equal(build(l.id, 3).length % 3, 0);
  }
});

test('turtle has 144 tiles', () => assert.equal(build('turtle').length, 144));

test('solvable deals can be cleared (the deal order is a solution)', () => {
  for (const l of LAYOUTS) {
    for (let seed = 1; seed <= 3; seed++) {
      const b = new StackBoard(build(l.id), { seed });
      const r = b.solvable(200000);
      assert.notEqual(r, false, `${l.id} seed ${seed} unsolvable`);
    }
  }
});

test('kinds come in matching pairs', () => {
  const b = new StackBoard(build('turtle'), { seed: 7 });
  const count = new Map();
  for (const t of b.tiles) { const k = t.kind[0] === 'f' ? 'F' : t.kind[0] === 's' ? 'S' : t.kind; count.set(k, (count.get(k) || 0) + 1); }
  for (const [k, n] of count) assert.equal(n % 2, 0, k);
});

test('free rule: covered and enclosed tiles are not free', () => {
  const b = new StackBoard([{ x: 0, y: 0, z: 0 }, { x: 2, y: 0, z: 0 }, { x: 4, y: 0, z: 0 }, { x: 2, y: 0, z: 1 }], { seed: 1 });
  assert.equal(b.isFree(b.tiles[0]), true);
  assert.equal(b.isFree(b.tiles[1]), false); // covered and enclosed
  assert.equal(b.isFree(b.tiles[3]), true);
});

test('remove, undo and redo', () => {
  const b = new StackBoard(build('small'), { seed: 3 });
  const h = b.hint();
  assert.ok(tilesMatch(h[0].kind, h[1].kind));
  assert.ok(b.remove(h));
  const n = b.remaining();
  b.undo();
  assert.equal(b.remaining(), n + 2);
  b.redo();
  assert.equal(b.remaining(), n);
});

test('shuffle keeps the multiset of kinds', () => {
  const b = new StackBoard(build('turtle'), { seed: 11 });
  for (let i = 0; i < 20; i++) b.remove(b.hint());
  const before = b.live().map((t) => t.kind).sort().join();
  b.shuffleLive();
  assert.equal(b.live().map((t) => t.kind).sort().join(), before);
  assert.notEqual(b.solvable(200000), false);
});

test('triples', () => {
  const b = new StackBoard(build('turtle', 3), { seed: 5, group: 3 });
  assert.equal(b.tiles.length % 3, 0);
  assert.notEqual(b.solvable(200000), false);
});

test('connect: paths with at most two turns, through the border', () => {
  const b = new ConnectBoard(4, 3, { seed: 1 });
  for (const t of b.tiles) t.kind = 'b1';
  b.rebuildGrid();
  // two corner tiles connect around the border
  assert.ok(b.path(b.at(0, 0), b.at(3, 0)));
  // inner tiles are enclosed
  b.tiles.forEach((t) => { t.kind = 'c' + ((t.id % 9) + 1); });
  b.at(1, 1).kind = 'd5'; b.at(2, 1).kind = 'd5';
  b.rebuildGrid();
  assert.ok(b.path(b.at(1, 1), b.at(2, 1)), 'adjacent');
});

test('connect: games can be played out with shuffles', () => {
  for (const gravity of [false, true]) {
    const b = new ConnectBoard(12, 6, { seed: 9, gravity });
    for (let i = 0; i < 500 && b.remaining(); i++) {
      let h = b.hint();
      if (!h) { b.shuffleLive(); h = b.hint(); }
      if (!h) break;
      assert.ok(b.remove(h));
    }
    assert.equal(b.remaining(), 0);
  }
});
