// Board layouts of the solitaire games.
//
// Positions are in half-tile units: a tile at (x, y, z) covers
// [x, x+2) x [y, y+2) on level z, so tiles can sit half a tile apart.
// Layouts are described compactly:
//   rows   per layer, strings in a half-tile grid where '#' marks the
//          top-left corner of a tile;
//   height a height map in whole tiles ('1'..'9' = stack height; tiles of
//          upper levels sit on the same spot);
//   pyramid layers that shrink towards the top, offset by half a tile;
//   extra  explicit [x, y, z] positions.
// build() normalises every layout: centred, sorted and cut to a multiple of
// the group size (2 for pairs, 3 for triples) by removing top tiles.

function fromRows(layers) {
  const out = [];
  layers.forEach((rows, z) => {
    rows.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) if (row[x] === '#') out.push([x, y, z]);
    });
  });
  return out;
}

function fromHeight(map, opts = {}) {
  const out = [];
  map.forEach((row, ry) => {
    for (let rx = 0; rx < row.length; rx++) {
      const h = parseInt(row[rx], 36);
      if (!h) continue;
      for (let z = 0; z < h; z++) {
        const shift = opts.shiftUp ? z : 0;
        out.push([rx * 2 + shift, ry * 2 + shift, z]);
      }
    }
  });
  return out;
}

function rect(x0, y0, cols, rows, z, step = 2) {
  const out = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) out.push([x0 + c * step, y0 + r * step, z]);
  return out;
}

/** A centred pyramid of rectangles, each layer one tile smaller per side. */
function pyramid(cols, rows, levels, halfStep = false) {
  const out = [];
  for (let z = 0; z < levels; z++) {
    const c = cols - z * (halfStep ? 1 : 2), r = rows - z * (halfStep ? 1 : 2);
    if (c <= 0 || r <= 0) break;
    out.push(...rect(z * (halfStep ? 1 : 2), z * (halfStep ? 1 : 2), c, r, z));
  }
  return out;
}

const turtle = () => {
  const p = [];
  const rows = [[1, 12], [3, 10], [2, 11], [1, 12], [1, 12], [2, 11], [3, 10], [1, 12]];
  rows.forEach(([a, b], r) => { for (let c = a; c <= b; c++) p.push([c * 2, r * 2, 0]); });
  p.push([0, 7, 0], [26, 7, 0], [28, 7, 0]);
  p.push(...rect(8, 2, 6, 6, 1), ...rect(10, 4, 4, 4, 2), ...rect(12, 6, 2, 2, 3));
  p.push([13, 7, 4]);
  return p;
};

const dragon = () => {
  const p = [];
  // long body with a raised spine, a head on the right and a tail on the left
  p.push(...rect(4, 2, 12, 4, 0));
  p.push(...rect(6, 3, 10, 3, 1, 2).filter((_, i) => i < 30));
  p.push(...rect(8, 4, 8, 2, 2));
  p.push(...rect(10, 5, 6, 1, 3));
  p.push(...rect(28, 0, 2, 6, 0), ...rect(29, 1, 1, 4, 1));
  p.push(...rect(0, 4, 2, 2, 0), [0, 0, 0], [2, 0, 0], [0, 8, 0], [2, 8, 0]);
  p.push(...rect(6, 10, 10, 1, 0), ...rect(7, 10, 9, 1, 1));
  return p;
};

const fortress = () => {
  const p = [];
  // outer wall with towers in the corners and a keep in the middle
  p.push(...rect(0, 0, 14, 1, 0), ...rect(0, 14, 14, 1, 0), ...rect(0, 2, 1, 6, 0), ...rect(26, 2, 1, 6, 0));
  for (const [x, y] of [[0, 0], [26, 0], [0, 14], [26, 14]]) p.push([x, y, 1], [x, y, 2]);
  p.push(...pyramid(6, 4, 3).map(([x, y, z]) => [x + 8, y + 4, z]));
  p.push([13, 7, 3]);
  p.push(...rect(4, 4, 1, 4, 0), ...rect(22, 4, 1, 4, 0));
  return p;
};

const pyramidL = () => pyramid(8, 6, 5, true);

const bridge = () => {
  const p = [];
  p.push(...rect(0, 0, 3, 6, 0), ...rect(24, 0, 3, 6, 0));
  p.push(...rect(0, 0, 3, 6, 1), ...rect(24, 0, 3, 6, 1));
  p.push(...rect(6, 4, 9, 2, 0), ...rect(6, 4, 9, 2, 1), ...rect(7, 4, 8, 2, 2));
  p.push(...rect(1, 1, 2, 5, 2), ...rect(25, 1, 2, 5, 2));
  p.push(...rect(6, 0, 9, 1, 0), ...rect(6, 10, 9, 1, 0));
  return p;
};

const cat = () => fromRows([
  [
    '#.#.........................',
    '............................',
    '#.#.#.......................',
    '............................',
    '#.#.#.#.#.#.#.#.#...........',
    '............................',
    '..#.#.#.#.#.#.#.#.#.........',
    '............................',
    '..#.#.#.#.#.#.#.#.#.#.......',
    '............................',
    '..#.#.#.#.#.#.#.#.#.#.#.#...',
    '............................',
    '..#.#...#.#.......#.#...#.#.',
  ],
  [
    '............................',
    '.#..........................',
    '............................',
    '.....#.#.#.#.#.#............',
    '............................',
    '.....#.#.#.#.#.#.#..........',
    '............................',
    '.....#.#.#.#.#.#.#.#........',
  ],
  [
    '............................',
    '............................',
    '............................',
    '............................',
    '......#.#.#.#.#.............',
    '............................',
    '......#.#.#.#.#.#...........',
  ],
]);

const crab = () => {
  const p = [];
  p.push(...pyramid(8, 5, 3).map(([x, y, z]) => [x + 8, y + 4, z]));
  // claws
  for (const s of [-1, 1]) {
    const cx = s < 0 ? 0 : 28;
    p.push([cx, 0, 0], [cx + (s < 0 ? 2 : -2), 0, 0], [cx, 2, 0], [cx + (s < 0 ? 4 : -4), 2, 0], [cx + (s < 0 ? 4 : -4), 4, 0]);
    p.push([cx, 0, 1], [cx + (s < 0 ? 2 : -2), 0, 1]);
    // legs
    for (let i = 0; i < 3; i++) p.push([s < 0 ? 4 - i * 2 : 24 + i * 2, 10 + i * 2, 0], [s < 0 ? 6 - i * 2 : 22 + i * 2, 10 + i * 2, 0]);
  }
  p.push([10, 0, 0], [18, 0, 0], [10, 0, 1], [18, 0, 1]);
  return p;
};

const butterfly = () => {
  const p = [];
  for (const s of [-1, 1]) {
    const m = (x) => (s < 0 ? 14 - x - 2 : 14 + x);
    for (let r = 0; r < 8; r++) {
      const w = [5, 6, 6, 5, 4, 5, 5, 3][r];
      for (let c = 1; c <= w; c++) p.push([m(c * 2), r * 2, 0]);
      if (r > 0 && r < 7) for (let c = 2; c <= w - 1; c++) p.push([m(c * 2), r * 2, 1]);
    }
    p.push([m(4), 4, 2], [m(6), 4, 2], [m(4), 10, 2]);
  }
  p.push(...rect(14, 1, 1, 7, 0), ...rect(14, 2, 1, 6, 1), ...rect(14, 3, 1, 4, 2), [14, 7, 3]);
  p.push([12, -2, 0], [16, -2, 0]);
  return p;
};

const spider = () => {
  const p = [];
  p.push(...pyramid(6, 6, 4).map(([x, y, z]) => [x + 10, y + 6, z]));
  const legs = [[-1, -1], [1, -1], [-1, 1], [1, 1], [-1, 0], [1, 0]];
  for (const [dx, dy] of legs) {
    for (let i = 1; i <= 4; i++) {
      const x = 15 + dx * (5 + i * 2.5), y = 11 + dy * (3 + i * 2) + (dy === 0 ? (i % 2 ? -2 : 2) : 0);
      p.push([Math.round(x), Math.round(y), 0]);
    }
  }
  p.push([14, 2, 0], [16, 2, 0], [14, 2, 1], [16, 2, 1]);
  return p;
};

const castle = () => {
  const p = [];
  p.push(...rect(0, 4, 15, 6, 0));
  p.push(...rect(2, 4, 13, 6, 1).filter(([x]) => x % 4 === 2));
  for (const x of [0, 28]) for (let z = 0; z < 4; z++) p.push([x, 0, z], [x, 2, z]);
  for (let z = 0; z < 5; z++) p.push([14, 0, z]);
  p.push(...rect(10, 6, 5, 3, 2), ...rect(12, 7, 3, 2, 3));
  return p;
};

const arena = () => {
  const p = [];
  // an oval amphitheatre: rings rising outwards
  const cx = 15, cy = 9;
  for (let ring = 0; ring < 3; ring++) {
    const rx = 15 - ring * 0, ry = 9 - ring * 0;
    const n = 30 - ring * 4;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const x = Math.round((cx + Math.cos(a) * (rx - ring * 2.5)) / 1) - 1;
      const y = Math.round((cy + Math.sin(a) * (ry - ring * 1.6)) / 1) - 1;
      p.push([x, y, 2 - ring]);
      if (ring === 0) p.push([x, y, 0], [x, y, 1]);
    }
  }
  p.push(...rect(12, 7, 3, 2, 0));
  return dedupeStack(p);
};

const flower = () => {
  const p = [];
  const cx = 14, cy = 10;
  for (let petal = 0; petal < 6; petal++) {
    const a = (petal / 6) * Math.PI * 2;
    for (let d = 1; d <= 3; d++) {
      const x = Math.round(cx + Math.cos(a) * d * 4), y = Math.round(cy + Math.sin(a) * d * 3);
      p.push([x, y, 0]);
      if (d < 3) p.push([x, y, 1]);
      for (const off of [-0.5, 0.5]) {
        const b = a + off * 0.5;
        if (d > 1) p.push([Math.round(cx + Math.cos(b) * d * 4), Math.round(cy + Math.sin(b) * d * 3), 0]);
      }
    }
  }
  p.push([cx, cy, 0], [cx, cy, 1], [cx, cy, 2], [cx, cy, 3]);
  p.push([cx - 2, cy, 2], [cx + 2, cy, 2], [cx, cy - 2, 2], [cx, cy + 2, 2]);
  return dedupeStack(p);
};

const stairs = () => {
  const p = [];
  for (let s = 0; s < 5; s++) {
    for (let z = 0; z <= s; z++) p.push(...rect(s * 4, 0, 2, 5, z));
  }
  return p;
};

const cloud = () => fromHeight([
  '..1111......',
  '.122221.111.',
  '12333321222.',
  '123443323331',
  '123333322221',
  '.12222211111',
  '..111111....',
]);

const eye = () => fromHeight([
  '...11111111...',
  '.112222222211.',
  '12233333333221',
  '12334444443321',
  '12233333333221',
  '.112222222211.',
  '...11111111...',
], { shiftUp: false });

const ship = () => fromHeight([
  '......3......',
  '.....343.....',
  '......3......',
  '.....222.....',
  '1111111111111',
  '.11222222211.',
  '..111111111..',
  '...1111111...',
]);

const tower = () => {
  const p = [];
  for (let z = 0; z < 8; z++) {
    const s = Math.max(1, 4 - Math.floor(z / 2));
    p.push(...rect(8 - s + 2, 4 - s + 2, s, s, z, 2).map(([x, y, zz]) => [x + (4 - s), y + (4 - s), zz]));
  }
  p.push(...rect(0, 0, 3, 1, 0), ...rect(20, 0, 3, 1, 0), ...rect(0, 16, 3, 1, 0), ...rect(20, 16, 3, 1, 0));
  return p;
};

const mountain = () => fromHeight([
  '....1111....',
  '..11222211..',
  '.1223443221.',
  '123455554321',
  '.1223443221.',
  '..11222211..',
  '....1111....',
]);

const wall = () => {
  const p = [];
  for (let z = 0; z < 4; z++) p.push(...rect(z % 2, z * 1, 14 - (z % 2), 1, z).map(([x, y, zz]) => [x, 6, zz]));
  p.push(...rect(0, 0, 14, 1, 0), ...rect(0, 12, 14, 1, 0), ...rect(1, 0, 13, 1, 1), ...rect(1, 12, 13, 1, 1));
  return p;
};

const cross = () => fromHeight([
  '...111...',
  '...121...',
  '...232...',
  '1123432211',
  '1234543211',
  '1123432211',
  '...232...',
  '...121...',
  '...111...',
]);

const diamond = () => fromHeight([
  '....1....',
  '...121...',
  '..12321..',
  '.1234321.',
  '123454321',
  '.1234321.',
  '..12321..',
  '...121...',
  '....1....',
]);

const temple = () => {
  const p = [];
  p.push(...rect(0, 10, 16, 2, 0));
  p.push(...rect(4, 4, 12, 3, 0), ...rect(4, 4, 12, 3, 1).filter((_, i) => i % 2 === 0));
  p.push(...rect(1, 2, 15, 1, 1), ...rect(2, 2, 14, 1, 2));
  p.push(...rect(8, 0, 8, 1, 2), ...rect(9, 0, 7, 1, 3), [15, -2, 4], [15, -2, 3]);
  p.push(...rect(6, 6, 1, 2, 2), ...rect(24, 6, 1, 2, 2));
  return p;
};

const lantern = () => fromHeight([
  '...11...',
  '..2222..',
  '.233332.',
  '13444431',
  '13444431',
  '.233332.',
  '..2222..',
  '...11...',
  '...11...',
]);

const fan = () => {
  const p = [];
  const cx = 15, cy = 18;
  for (let r = 0; r < 4; r++) {
    const rad = 6 + r * 3;
    const n = 7 + r * 2;
    for (let i = 0; i < n; i++) {
      const a = Math.PI + (i / (n - 1)) * Math.PI;
      const x = Math.round(cx + Math.cos(a) * rad * 1.15), y = Math.round(cy + Math.sin(a) * rad);
      p.push([x, y, 0]);
      if (r % 2 === 1) p.push([x, y, 1]);
    }
  }
  p.push([14, 16, 0], [14, 16, 1], [14, 16, 2]);
  return dedupeStack(p);
};

const heart = () => fromHeight([
  '.122...221.',
  '12332.23321',
  '12343234321',
  '12333433321',
  '.123333321.',
  '..1232321..',
  '...12321...',
  '....121....',
  '.....1.....',
]);

const twins = () => [...pyramid(6, 6, 3).map(([x, y, z]) => [x, y, z]), ...pyramid(6, 6, 3).map(([x, y, z]) => [x + 16, y + 2, z]), ...rect(12, 4, 2, 2, 0)];

const ziggurat = () => pyramid(10, 7, 4);

const kids = () => rect(0, 0, 6, 4, 0);
const small = () => [...rect(0, 0, 8, 5, 0), ...rect(2, 2, 6, 3, 1).map(([x, y, z]) => [x, y, z])];

function dedupeStack(p) {
  // remove duplicate positions and make sure every upper tile is supported
  const seen = new Set();
  const out = [];
  for (const t of p) {
    const k = t.join(',');
    if (!seen.has(k)) { seen.add(k); out.push(t); }
  }
  return out;
}

/**
 * id, nameKey (i18n), tiles (approx.), difficulty hint (1..5), the
 * generator. Names are looked up as t('layout.<id>').
 */
export const LAYOUTS = [
  { id: 'turtle', gen: turtle, level: 3 },
  { id: 'dragon', gen: dragon, level: 3 },
  { id: 'fortress', gen: fortress, level: 3 },
  { id: 'pyramid', gen: pyramidL, level: 4 },
  { id: 'bridge', gen: bridge, level: 3 },
  { id: 'cat', gen: cat, level: 2 },
  { id: 'crab', gen: crab, level: 3 },
  { id: 'butterfly', gen: butterfly, level: 3 },
  { id: 'spider', gen: spider, level: 3 },
  { id: 'castle', gen: castle, level: 4 },
  { id: 'arena', gen: arena, level: 4 },
  { id: 'flower', gen: flower, level: 3 },
  { id: 'stairs', gen: stairs, level: 5 },
  { id: 'cloud', gen: cloud, level: 3 },
  { id: 'eye', gen: eye, level: 4 },
  { id: 'ship', gen: ship, level: 3 },
  { id: 'tower', gen: tower, level: 5 },
  { id: 'mountain', gen: mountain, level: 5 },
  { id: 'wall', gen: wall, level: 2 },
  { id: 'cross', gen: cross, level: 4 },
  { id: 'diamond', gen: diamond, level: 4 },
  { id: 'temple', gen: temple, level: 3 },
  { id: 'lantern', gen: lantern, level: 4 },
  { id: 'fan', gen: fan, level: 2 },
  { id: 'heart', gen: heart, level: 3 },
  { id: 'twins', gen: twins, level: 3 },
  { id: 'ziggurat', gen: ziggurat, level: 4 },
  { id: 'small', gen: small, level: 1 },
  { id: 'kids', gen: kids, level: 1 },
];

export function getLayout(id) { return LAYOUTS.find((l) => l.id === id) || LAYOUTS[0]; }

/**
 * Positions of a layout: [{x, y, z}] normalised so the minimum x and y are
 * 0, sorted bottom-up, with a count divisible by group.
 */
export function build(id, group = 2) {
  let pos = getLayout(id).gen().map(([x, y, z]) => ({ x, y, z }));
  // drop tiles whose support is missing: every tile above level 0 must
  // overlap at least one tile on the level below
  pos = dedupe(pos);
  let changed = true;
  while (changed) {
    changed = false;
    const keep = pos.filter((p) => p.z === 0 || pos.some((q) => q.z === p.z - 1 && Math.abs(q.x - p.x) < 2 && Math.abs(q.y - p.y) < 2));
    if (keep.length !== pos.length) { pos = keep; changed = true; }
  }
  // remove overlaps on the same level
  const out = [];
  for (const p of pos.sort((a, b) => a.z - b.z || a.y - b.y || a.x - b.x)) {
    if (!out.some((q) => q.z === p.z && Math.abs(q.x - p.x) < 2 && Math.abs(q.y - p.y) < 2)) out.push(p);
  }
  pos = out;
  // cut to a multiple of group: remove the highest, most central tiles
  while (pos.length % group !== 0) {
    let best = -1;
    for (let i = 0; i < pos.length; i++) {
      const covered = pos.some((q) => q.z === pos[i].z + 1 && Math.abs(q.x - pos[i].x) < 2 && Math.abs(q.y - pos[i].y) < 2);
      if (covered) continue;
      if (best < 0 || pos[i].z > pos[best].z) best = i;
    }
    pos.splice(best, 1);
  }
  const minX = Math.min(...pos.map((p) => p.x)), minY = Math.min(...pos.map((p) => p.y));
  for (const p of pos) { p.x -= minX; p.y -= minY; }
  return pos;
}

function dedupe(pos) {
  const seen = new Set();
  return pos.filter((p) => { const k = `${p.x},${p.y},${p.z}`; if (seen.has(k)) return false; seen.add(k); return true; });
}

/** Board size in half-tile units. */
export function bounds(pos) {
  let w = 0, h = 0, d = 0;
  for (const p of pos) { w = Math.max(w, p.x + 2); h = Math.max(h, p.y + 2); d = Math.max(d, p.z + 1); }
  return { w, h, d };
}
