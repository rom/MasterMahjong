import { test } from 'node:test';
import assert from 'node:assert/strict';
import { simulate } from '../sim.js';

const HANDS = Number(process.env.MM_SIM_HANDS || 40);

for (const ruleset of ['hongkong', 'riichi', 'chinese', 'classic', 'chicken']) {
  for (const players of [4, 3, 2]) {
    test(`AI-only hands run cleanly: ${ruleset}, ${players} players`, () => {
      let wins = 0;
      for (let seed = 1; seed <= Math.ceil(HANDS / 4); seed++) {
        const { results } = simulate({ ruleset, players, seed });
        for (const r of results) if (r.type === 'win') { wins++; assert.ok(r.score.valid); }
      }
      assert.ok(wins > 0);
    });
  }
}

test('insane beats super easy', () => {
  let ins = 0, easy = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const { results } = simulate({ ruleset: 'chicken', players: 2, seed, difficulties: seed % 2 ? ['insane', 'supereasy'] : ['supereasy', 'insane'] });
    for (const r of results) if (r.type === 'win') { if ((r.winner === 0) === (seed % 2 === 1)) ins++; else easy++; }
  }
  console.log(`insane ${ins} wins, super easy ${easy} wins`);
  assert.ok(ins > easy * 3);
});
