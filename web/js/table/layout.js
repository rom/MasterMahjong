// Table layout shared by the 2D and 3D views.
//
// Table units: a tile is 1 wide, TH deep and TT thick. +x is right, +z is
// towards the human player (bottom of the screen). Every seat sits at one
// of four positions: 0 bottom, 1 right, 2 top, 3 left. A position has a
// local frame: lx to the player's right, lz outwards (towards the player).
//
// layoutTable() returns a target placement for every tile on the table:
//   { x, y, z, rot (quarter turns, the side the tile is read from),
//     pose: 'flat' | 'stand', faceUp, area, seat, index, sideways }
// The human's concealed hand is returned separately (rack) because each
// view draws it its own way.

export const TW = 1;
export const TH = 4 / 3;
export const TT = 0.72;

/** screen position of each seat for a player count */
export function positionsFor(n) {
  if (n === 2) return [0, 2];
  if (n === 3) return [0, 1, 3];
  return [0, 1, 2, 3];
}

const FRAMES = [
  { R: [1, 0], O: [0, 1] },
  { R: [0, -1], O: [1, 0] },
  { R: [-1, 0], O: [0, -1] },
  { R: [0, 1], O: [-1, 0] },
];

export function toWorld(pos, lx, lz) {
  const f = FRAMES[pos];
  return [lx * f.R[0] + lz * f.O[0], lx * f.R[1] + lz * f.O[1]];
}

export function geometry(engine) {
  const n = engine.n;
  const stacks = Math.ceil(engine.wallSize / 2);
  const perSide = Math.ceil(stacks / 4);
  const L = Math.max(18, perSide);
  const wallR = L / 2 + TH / 2 + 0.15;
  const meldR = wallR + TH + 0.3;
  const handR = meldR + TH / 2 + 0.9;
  const cols = n === 4 ? 6 : n === 3 ? 7 : 10;
  const pondStart = n === 4 ? 3.15 : n === 3 ? 3.65 : 2.6;
  return { n, stacks, perSide, L, wallR, meldR, handR, cols, pondStart, extent: handR + TT + 0.4 };
}

/**
 * Compute placements. opts.reveal: show every hand face up (end of hand /
 * demo); opts.revealSeats: set of seats whose hands are face up.
 */
export function layoutTable(engine, opts = {}) {
  const G = geometry(engine);
  const out = new Map();
  const pos = positionsFor(engine.n);
  if (!engine.wall) return { G, tiles: out, rack: [] };

  // --- wall ring
  const total = G.perSide * 4;
  const offset = (engine.breakAt || 0) * G.perSide + ((engine.dice ? engine.dice[0] + engine.dice[1] : 0) % G.perSide);
  const placeWall = (t) => {
    const stack = t.slot >> 1;
    const top = (t.slot & 1) === 0;
    const k = (stack + offset) % total;
    const side = Math.floor(k / G.perSide);
    const j = k % G.perSide;
    const spacing = G.L / G.perSide;
    // walk along each side from its player's right to left (clockwise)
    const lx = G.L / 2 - spacing / 2 - j * spacing;
    const [x, z] = toWorld(side, lx, G.wallR);
    out.set(t.id, { x, z, y: top ? TT : 0, rot: side, pose: 'flat', faceUp: !!t.indicator && top, area: 'wall' });
  };
  for (const t of engine.wall) placeWall(t);
  for (const t of engine.dead) placeWall(t);
  // dora indicators are shown face up even when they are lower tiles
  for (const t of engine.doraIndicators || []) { const p = out.get(t.id); if (p) { p.faceUp = true; p.y = TT; } }

  const rack = [];
  for (let s = 0; s < engine.n; s++) {
    const p = pos[s];
    // --- discards
    const disc = engine.discards[s].filter((d) => !d.claimed);
    let row = 0, col = 0, lxRow = -G.cols / 2;
    disc.forEach((d, k) => {
      if (col >= G.cols) { row++; col = 0; lxRow = -G.cols / 2; }
      const w = d.riichi ? TH : TW;
      const lx = lxRow + w / 2;
      lxRow += w;
      col++;
      const lz = G.pondStart + TH / 2 + row * TH;
      const [x, z] = toWorld(p, lx, lz);
      out.set(d.tile.id, { x, z, y: 0, rot: d.riichi ? (p + 3) % 4 : p, pose: 'flat', faceUp: true, area: 'pond', seat: s, index: k, last: engine.lastDiscard && engine.lastDiscard.tile === d.tile });
    });
    // --- melds (flat, right side of the player, growing leftwards)
    let lx = G.L / 2 + 1.2;
    const melds = engine.melds[s];
    for (let m = 0; m < melds.length; m++) {
      const meld = melds[m];
      const tiles = meld.tiles;
      // the claimed tile lies sideways and points to the player it came from
      const ordered = tiles.slice();
      for (let k = ordered.length - 1; k >= 0; k--) {
        const t = ordered[k];
        const sideways = meld.open && t.id === meld.claimed;
        const w = sideways ? TH : TW;
        lx -= w / 2;
        const concealedKong = meld.type === 'kong' && !meld.open && (k === 0 || k === 3);
        const [x, z] = toWorld(p, lx, G.meldR + (sideways ? (TH - TW) / 2 : 0));
        out.set(t.id, { x, z, y: 0, rot: sideways ? (p + 1) % 4 : p, pose: 'flat', faceUp: !concealedKong, area: 'meld', seat: s, sideways });
        lx -= w / 2 + 0.02;
      }
      lx -= 0.35;
    }
    // --- flowers and seasons (left of the melds row)
    const bonus = engine.bonus[s];
    bonus.forEach((t, k) => {
      const [x, z] = toWorld(p, -G.L / 2 - 0.8 + k * 0.75, G.meldR);
      out.set(t.id, { x, z, y: 0, rot: p, pose: 'flat', faceUp: true, area: 'bonus', seat: s, scale: 0.72 });
    });
    // --- concealed hand
    const hand = engine.hands[s];
    const reveal = opts.reveal || (opts.revealSeats && opts.revealSeats.has(s));
    if (s === (opts.humanSeat ?? 0) && !opts.noRack) {
      hand.forEach((t, k) => rack.push({ tile: t, index: k }));
      continue;
    }
    const count = hand.length;
    const drawnId = engine.turn === s && engine.drawn ? engine.drawn.id : null;
    let hx = -count / 2 + 0.5;
    hand.forEach((t, k) => {
      const gap = t.id === drawnId ? 0.35 : 0;
      const [x, z] = toWorld(p, hx + gap, G.handR);
      hx += 1;
      out.set(t.id, {
        x, z, y: 0, rot: p, pose: reveal ? 'flat' : 'stand', faceUp: !!reveal, area: 'hand', seat: s, index: k,
      });
    });
  }
  if (engine.pendingKong) {
    const t = engine.pendingKong.tile;
    const s = engine.pendingKong.seat;
    const [x, z] = toWorld(pos[s], 0, G.meldR - TH - 0.2);
    out.set(t.id, { x, z, y: 0, rot: pos[s], pose: 'flat', faceUp: true, area: 'meld', seat: s });
  }
  return { G, tiles: out, rack };
}
