// Tweening and easing on requestAnimationFrame. Durations are scaled by the
// player's animation speed; with reduced motion they complete at once.
import { settings } from './settings.js';

export const ease = {
  linear: (t) => t,
  inQuad: (t) => t * t,
  outQuad: (t) => 1 - (1 - t) * (1 - t),
  inOutQuad: (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
  outCubic: (t) => 1 - Math.pow(1 - t, 3),
  inCubic: (t) => t * t * t,
  inOutCubic: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  outBack: (t) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); },
  outElastic: (t) => (t === 0 || t === 1 ? t : Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1),
};

export function scaledDuration(ms) {
  if (settings.reducedMotion()) return 0;
  const s = Number(settings.get('animSpeed')) || 1;
  return ms / Math.max(0.25, Math.min(4, s));
}

/** Run fn(progress 0..1) over ms; resolves when done. */
export function tween(ms, fn, easing = ease.outCubic) {
  const dur = scaledDuration(ms);
  return new Promise((resolve) => {
    if (dur <= 0) { fn(1); resolve(); return; }
    const t0 = performance.now();
    const step = (now) => {
      const p = Math.min(1, (now - t0) / dur);
      fn(easing(p));
      if (p < 1) requestAnimationFrame(step); else resolve();
    };
    requestAnimationFrame(step);
  });
}

export const wait = (ms) => new Promise((r) => setTimeout(r, scaledDuration(ms)));
export const lerp = (a, b, t) => a + (b - a) * t;
