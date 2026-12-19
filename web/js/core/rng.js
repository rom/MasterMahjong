// Seeded random numbers. Every deal, AI decision and procedural drawing
// takes its randomness from here so games and demos can be replayed.

/** mulberry32: small, fast, good enough for games. Returns a function in [0,1). */
export function rng(seed) {
  let a = (seed >>> 0) || 0x9e3779b9;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Hash a string to a 32-bit seed. */
export function hashSeed(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

export function randomSeed() {
  if (globalThis.crypto && crypto.getRandomValues) {
    const a = new Uint32Array(1);
    crypto.getRandomValues(a);
    return a[0];
  }
  return (Math.random() * 4294967296) >>> 0;
}

/** Fisher-Yates in place. */
export function shuffle(arr, rand = Math.random) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const t = arr[i]; arr[i] = arr[j]; arr[j] = t;
  }
  return arr;
}

export function pick(arr, rand = Math.random) { return arr[Math.floor(rand() * arr.length)]; }

export function range(rand, lo, hi) { return lo + (hi - lo) * rand(); }

/** Today's seed (UTC date), for the daily challenge. */
export function dailySeed(date = new Date()) {
  const s = date.getUTCFullYear() * 10000 + (date.getUTCMonth() + 1) * 100 + date.getUTCDate();
  return hashSeed('daily-' + s);
}
