// Tile sets: the look of the tiles. Each set defines the face material,
// the inks of the artwork, the body (the coloured layers seen from the
// side, like real bone-and-bamboo tiles) and the back.
//
// Colours are CSS strings. inks: red, green, blue, black, gold and accent
// are used by the face painter (faces.js). mono: when set, every ink is
// replaced by shades of that colour (porcelain, neon).

export const TILESETS = [
  {
    id: 'ivory', name: 'Classic Ivory',
    blurb: 'Bone-white faces on emerald backs, painted in the traditional red, green and blue.',
    face: ['#fffdf4', '#f3ead3'], faceEdge: '#d9ccab', grain: 0.035,
    inks: { red: '#c1121f', green: '#0b7a3e', blue: '#16407f', black: '#1b1b1b', gold: '#b8892b', accent: '#7a1fa2' },
    body: [{ color: '#efe6cf', t: 0.55 }, { color: '#1f7a4c', t: 0.45 }], back: ['#22895a', '#155c3a'], backMark: '#e8d9a8',
  },
  {
    id: 'jade', name: 'Imperial Jade',
    blurb: 'Translucent jade faces, deep green inks and gold, cut for an emperor\'s table.',
    face: ['#e8f5e6', '#bfdcc0'], faceEdge: '#86b58c', grain: 0.06, stone: true,
    inks: { red: '#a3122a', green: '#0d5e33', blue: '#0e4a5c', black: '#10291a', gold: '#a6802a', accent: '#5b2b7a' },
    body: [{ color: '#cfe8cf', t: 0.5 }, { color: '#0f5a36', t: 0.5 }], back: ['#1c7d4e', '#0c4429'], backMark: '#d8c27a',
  },
  {
    id: 'porcelain', name: 'Blue Porcelain',
    blurb: 'Glazed white porcelain hand painted in cobalt blue, like Ming dynasty ware.',
    face: ['#ffffff', '#eef3fb'], faceEdge: '#b8c8e2', grain: 0.015, glaze: true,
    mono: '#1d3f8f',
    inks: { red: '#1d3f8f', green: '#2b5cb8', blue: '#16337a', black: '#0e2457', gold: '#3a6ad1', accent: '#244a9e' },
    body: [{ color: '#f4f7fd', t: 0.6 }, { color: '#2a4f9e', t: 0.4 }], back: ['#2d56ad', '#1a3577'], backMark: '#e9eef9',
  },
  {
    id: 'ebony', name: 'Ebony & Gold',
    blurb: 'Polished black wood inlaid with gold leaf and vermilion.',
    face: ['#2a2420', '#14110f'], faceEdge: '#5a4a32', grain: 0.05, wood: true,
    inks: { red: '#e0533c', green: '#e2c06c', blue: '#d6aa4c', black: '#f1dc9e', gold: '#f2cc6b', accent: '#e9915a' },
    body: [{ color: '#3a2f27', t: 0.55 }, { color: '#b8892b', t: 0.45 }], back: ['#c99a3a', '#7a5a1c'], backMark: '#2a2018',
  },
  {
    id: 'neon', name: 'Neon Nights',
    blurb: 'Smoked glass and glowing neon tubes for the city after dark.',
    face: ['#151526', '#0a0a16'], faceEdge: '#3b3b6e', grain: 0.02, glow: true,
    inks: { red: '#ff3b7f', green: '#3dffb5', blue: '#43c7ff', black: '#e8e8ff', gold: '#ffd166', accent: '#c77dff' },
    body: [{ color: '#262646', t: 0.55 }, { color: '#ff2e88', t: 0.45 }], back: ['#3a0f5c', '#16062a'], backMark: '#43c7ff',
  },
  {
    id: 'lacquer', name: 'Red Lacquer',
    blurb: 'Cinnabar lacquer with gold and black, the colours of good fortune.',
    face: ['#b3261e', '#7d1410'], faceEdge: '#5a0d0a', grain: 0.04,
    inks: { red: '#ffd36b', green: '#1b1b1b', blue: '#2a1a10', black: '#1a0d08', gold: '#ffd36b', accent: '#ffe7a3' },
    body: [{ color: '#8f1a14', t: 0.5 }, { color: '#1c1210', t: 0.5 }], back: ['#2a1a14', '#0d0806'], backMark: '#d4a947',
  },
  {
    id: 'parchment', name: 'Ink Wash',
    blurb: 'Rice paper and brush strokes, in the style of a scholar\'s painting.',
    face: ['#f2e6c9', '#e0cfa6'], faceEdge: '#b79d6a', grain: 0.09, paper: true,
    inks: { red: '#9e2a1f', green: '#3d4a2a', blue: '#2b2b33', black: '#191919', gold: '#7a5a2a', accent: '#5a3a5a' },
    body: [{ color: '#e6d6b0', t: 0.55 }, { color: '#5a4630', t: 0.45 }], back: ['#6b5638', '#3d2f1e'], backMark: '#e6d2a2',
  },
  {
    id: 'bigprint', name: 'Big Print',
    blurb: 'High-contrast artwork with large corner numbers, easy to read on small screens.',
    face: ['#ffffff', '#f4f4f4'], faceEdge: '#9a9a9a', grain: 0, indices: true, bold: true,
    inks: { red: '#d00000', green: '#007a1f', blue: '#0039b3', black: '#000000', gold: '#a66b00', accent: '#7a00b3' },
    body: [{ color: '#f0f0f0', t: 0.5 }, { color: '#1d4fbf', t: 0.5 }], back: ['#2a62d9', '#163d8f'], backMark: '#ffffff',
  },
];

export function getTileset(id) {
  return TILESETS.find((t) => t.id === id) || TILESETS[0];
}
