// Game modes of the tile-matching family and how difficulty changes them.

export const MODES = [
  { id: 'solitaire', board: 'stack', group: 2, scored: true, icon: '🀄' },
  { id: 'timed', board: 'stack', group: 2, scored: true, timed: true, icon: '⏳' },
  { id: 'connect', board: 'connect', group: 2, scored: true, icon: '🔗' },
  { id: 'gravity', board: 'connect', gravity: true, group: 2, scored: true, icon: '⬇' },
  { id: 'triples', board: 'stack', group: 3, scored: true, icon: '③' },
  { id: 'memory', board: 'stack', group: 2, scored: true, memory: true, icon: '🂠' },
  { id: 'zen', board: 'stack', group: 2, scored: false, zen: true, icon: '☯' },
  { id: 'daily', board: 'stack', group: 2, scored: true, daily: true, icon: '📅' },
  { id: 'race', board: 'stack', group: 2, scored: true, race: true, multi: true, icon: '⚔' },
  { id: 'table', board: 'table', scored: true, multi: true, icon: '🀫' },
];

export const getMode = (id) => MODES.find((m) => m.id === id) || MODES[0];

const INF = Infinity;

/** Difficulty parameters of the tile-matching modes. */
export const LEVELS = {
  supereasy: { hints: INF, shuffles: INF, undo: INF, solvable: true, highlight: true, autoShuffle: true, timePerTile: 6, bonusTime: 5, grid: [10, 5], turns: 3, raceTurn: 30, mult: 0.5, memoryPeek: 1600 },
  easy: { hints: 10, shuffles: 5, undo: INF, solvable: true, highlight: true, autoShuffle: true, timePerTile: 4.5, bonusTime: 4, grid: [12, 6], turns: 2, raceTurn: 25, mult: 0.75, memoryPeek: 1200 },
  normal: { hints: 5, shuffles: 3, undo: INF, solvable: true, highlight: null, autoShuffle: true, timePerTile: 3.5, bonusTime: 3, grid: [14, 7], turns: 2, raceTurn: 20, mult: 1, memoryPeek: 1000 },
  hard: { hints: 3, shuffles: 2, undo: 10, solvable: true, highlight: null, autoShuffle: false, timePerTile: 2.8, bonusTime: 2.5, grid: [16, 8], turns: 2, raceTurn: 15, mult: 1.5, memoryPeek: 800 },
  superhard: { hints: 1, shuffles: 1, undo: 3, solvable: false, highlight: false, autoShuffle: false, timePerTile: 2.2, bonusTime: 2, grid: [16, 9], turns: 2, raceTurn: 12, mult: 2, memoryPeek: 650 },
  insane: { hints: 0, shuffles: 0, undo: 0, solvable: false, highlight: false, autoShuffle: false, timePerTile: 1.7, bonusTime: 1.5, grid: [18, 8], turns: 2, raceTurn: 9, mult: 3, memoryPeek: 500 },
};

export const getLevel = (id) => LEVELS[id] || LEVELS.normal;
