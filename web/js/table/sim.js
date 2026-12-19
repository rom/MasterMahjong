// Headless AI-only simulation (used by tests and for tuning).
import { Engine } from './engine.js';
import { AIPlayer } from './ai.js';

const CHARS = ['master', 'mei', 'bao', 'zhou'];

/** Play one match with AIs only. difficulties: one per seat. */
export function simulate({ ruleset = 'hongkong', players = 4, seed = 1, matchLength = 'hand', difficulties, check } = {}) {
  const diffs = difficulties || new Array(players).fill('normal');
  const luck = diffs.map((d) => d === 'insane');
  const eng = new Engine({ ruleset, players, seed, matchLength, luck });
  const ais = diffs.map((d, s) => new AIPlayer({ seat: s, difficulty: d, character: CHARS[s], seed: seed * 31 + s }));
  eng.startHand();
  const results = [];
  let guard = 0;
  for (;;) {
    if (++guard > 20000) throw new Error('simulation did not finish');
    if (check) check(eng);
    const p = eng.pending();
    if (p.kind === 'turn') {
      const d = ais[p.seat].turn(eng, p);
      if (d.action === 'tsumo') eng.tsumo(p.seat);
      else if (d.action === 'kong') eng.kong(p.seat, d.kind);
      else eng.discard(p.seat, d.tileId, { riichi: d.riichi });
    } else if (p.kind === 'claims') {
      const dec = {};
      for (const [s, o] of Object.entries(p.options)) dec[s] = ais[s].claim(eng, o, p.tile, p.from);
      eng.resolveClaims(dec);
    } else if (p.kind === 'handOver') {
      results.push(p.result);
      eng.nextHand();
    } else if (p.kind === 'matchOver') {
      results.push(p.result);
      break;
    } else throw new Error('unexpected phase ' + p.kind);
  }
  return { engine: eng, results };
}
