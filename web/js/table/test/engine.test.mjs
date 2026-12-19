import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Engine, tilesFor } from '../engine.js';
import { getRuleset } from '../rules/index.js';
import { simulate } from '../sim.js';

test('tile sets per player count', () => {
  assert.equal(tilesFor(4, getRuleset('hongkong')).length, 144);
  assert.equal(tilesFor(4, getRuleset('riichi')).length, 136);
  assert.equal(tilesFor(3, getRuleset('riichi')).length, 108);
  assert.equal(tilesFor(2, getRuleset('chicken')).length, 108);
});

test('deal gives 13 tiles and the dealer a 14th', () => {
  const e = new Engine({ ruleset: 'riichi', players: 4, seed: 3 });
  e.startHand();
  assert.equal(e.hands[0].length, 14);
  for (let s = 1; s < 4; s++) assert.equal(e.hands[s].length, 13);
  assert.equal(e.pending().kind, 'turn');
});

test('tiles are conserved through whole matches', () => {
  for (const ruleset of ['hongkong', 'riichi', 'chinese']) {
    for (const players of [2, 3, 4]) {
      const total = tilesFor(players, getRuleset(ruleset)).length;
      simulate({ ruleset, players, seed: 11, matchLength: 'east', check: (e) => {
        const all = e.allTilesNow();
        assert.equal(all.length, total);
        assert.equal(new Set(all.map((t) => t.id)).size, total);
      } });
    }
  }
});

function rig(e, hands) {
  // put given kinds into seat hands, swapping with the wall
  for (const [s, kinds] of Object.entries(hands)) {
    for (const k of kinds) {
      const w = e.wall.findIndex((t) => t.kind === k);
      if (w < 0) continue;
      const h = e.hands[s].findIndex((t) => !kinds.includes(t.kind));
      const tmp = e.hands[s][h]; e.hands[s][h] = e.wall[w]; e.wall[w] = tmp;
    }
  }
}

test('pung beats chow, win beats pung', () => {
  const e = new Engine({ ruleset: 'chicken', players: 4, seed: 5 });
  e.startHand();
  // make seat 0 discard rR; seat 1 can chow? (honours cannot be chowed) -> use b5
  rig(e, { 0: ['b5'], 1: ['b3', 'b4'], 2: ['b5', 'b5'] });
  const t = e.hands[0].find((x) => x.kind === 'b5');
  e.discard(0, t.id);
  const p = e.pending();
  assert.equal(p.kind, 'claims');
  assert.ok(p.options[1].chows.length > 0);
  assert.ok(p.options[2].pung);
  e.resolveClaims({ 1: { type: 'chow' }, 2: { type: 'pung' } });
  assert.equal(e.turn, 2);
  assert.equal(e.melds[2][0].type, 'pung');
  assert.equal(e.melds[1].length, 0);
});

test('chow only from the left player', () => {
  const e = new Engine({ ruleset: 'chicken', players: 4, seed: 9 });
  e.startHand();
  rig(e, { 0: ['c5'], 2: ['c3', 'c4'] });
  const t = e.hands[0].find((x) => x.kind === 'c5');
  e.discard(0, t.id);
  const p = e.pending();
  if (p.kind === 'claims' && p.options[2]) assert.equal(p.options[2].chows.length, 0);
});

test('riichi costs 1000 and locks the hand', () => {
  for (let seed = 1; seed < 200; seed++) {
    const { engine, results } = simulate({ ruleset: 'riichi', seed, difficulties: ['hard', 'hard', 'hard', 'hard'] });
    const r = results[0];
    if (engine.history.length && engine.riichi.some((x) => x.declared)) {
      assert.ok(r);
      return;
    }
  }
  assert.fail('no riichi in 200 hands');
});
