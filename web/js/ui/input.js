// Keyboard and gamepad input. Physical keys are mapped to actions with the
// player's bindings (Settings > Controls); the gamepad is mapped to the
// same actions so the whole game works with a controller on a TV.
// Menus use spatial navigation between focusable elements.

import { settings } from '../core/settings.js';
import { bus } from '../core/bus.js';

const PAD = { 0: 'select', 1: 'back', 2: 'hint', 3: 'undo', 4: 'rotateLeft', 5: 'rotateRight', 6: 'zoomOut', 7: 'zoomIn', 8: 'view', 9: 'pause', 12: 'up', 13: 'down', 14: 'left', 15: 'right' };

let handler = null; // (action, event) => bool
let capture = null; // key capture for rebinding

/** Set the active action handler (screen or game). */
export function setHandler(fn) { handler = fn; }

/** Capture the next key press (for rebinding). */
export function captureKey(fn) { capture = fn; }

export function actionsFor(code) {
  const keys = settings.keys();
  const out = [];
  for (const [a, codes] of Object.entries(keys)) if (codes.includes(code)) out.push(a);
  return out;
}

function onKey(e) {
  if (capture) {
    e.preventDefault(); e.stopPropagation();
    const fn = capture; capture = null;
    fn(e.code);
    return;
  }
  const tag = (e.target && e.target.tagName) || '';
  if (tag === 'INPUT' && e.target.type === 'text') {
    if (e.code === 'Escape') e.target.blur();
    return;
  }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const actions = actionsFor(e.code);
  if (!actions.length) return;
  for (const a of actions) {
    if (dispatch(a, e)) { e.preventDefault(); return; }
  }
}

function dispatch(action, e) {
  bus.emit('input', action);
  if (handler && handler(action, e)) return true;
  return menuNav(action, e);
}

/** Spatial navigation between focusable controls of the top screen. */
export function menuNav(action, e) {
  const dirs = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
  const root = document.querySelector('#screens > .screen:last-child') || document;
  if (action === 'select') {
    const a = document.activeElement;
    if (a && a !== document.body && root.contains(a) && (e?.code !== 'Enter' && e?.code !== 'Space')) { a.click(); return true; }
    return false;
  }
  if (action === 'back') {
    const b = root.querySelector('[data-back]');
    if (b) { b.click(); return true; }
    return false;
  }
  const d = dirs[action];
  if (!d) return false;
  const a = document.activeElement;
  if (a && (a.tagName === 'INPUT' && a.type === 'range') && d[0]) return false;
  if (a && a.tagName === 'SELECT') return false;
  const items = [...root.querySelectorAll('button:not([disabled]), [tabindex="0"], input, select, a[href]')].filter((x) => x.offsetParent !== null);
  if (!items.length) return false;
  if (!a || !root.contains(a) || a === document.body) { items[0].focus(); return true; }
  const r = a.getBoundingClientRect();
  const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  let best = null, bestD = Infinity;
  for (const it of items) {
    if (it === a) continue;
    const q = it.getBoundingClientRect();
    const x = q.left + q.width / 2, y = q.top + q.height / 2;
    const along = (x - cx) * d[0] + (y - cy) * d[1];
    if (along <= 2) continue;
    const across = Math.abs((x - cx) * d[1] - (y - cy) * d[0]);
    const dist = along + across * 2.5;
    if (dist < bestD) { bestD = dist; best = it; }
  }
  if (best) { best.focus(); best.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); return true; }
  return false;
}

// --- gamepad -------------------------------------------------------------------
const prev = new Map();
const repeat = new Map();
function pollPads(now) {
  requestAnimationFrame(pollPads);
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  for (const p of pads) {
    if (!p) continue;
    const state = prev.get(p.index) || {};
    const axes = { 12: p.axes[1] < -0.5, 13: p.axes[1] > 0.5, 14: p.axes[0] < -0.5, 15: p.axes[0] > 0.5 };
    for (const [i, action] of Object.entries(PAD)) {
      const pressed = (p.buttons[i] && p.buttons[i].pressed) || axes[i];
      const key = p.index + ':' + i;
      if (pressed && !state[i]) { dispatch(action, null); repeat.set(key, now + 380); }
      else if (pressed && ['up', 'down', 'left', 'right'].includes(action) && now > (repeat.get(key) || Infinity)) { dispatch(action, null); repeat.set(key, now + 120); }
      state[i] = pressed;
    }
    prev.set(p.index, state);
  }
}

export function initInput() {
  window.addEventListener('keydown', onKey);
  if (navigator.getGamepads) requestAnimationFrame(pollPads);
}

/** Readable name of a key code. */
export function keyName(code) {
  if (!code) return '';
  const m = /^Key([A-Z])$/.exec(code) || /^Digit(\d)$/.exec(code);
  if (m) return m[1];
  const names = { ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Space: 'Space', Enter: 'Enter', Escape: 'Esc', Backspace: '⌫',
    Equal: '=', Minus: '-', NumpadAdd: 'Num +', NumpadSubtract: 'Num -', ShiftLeft: 'Shift', ShiftRight: 'R-Shift', Tab: 'Tab' };
  return names[code] || code.replace(/^Numpad/, 'Num ');
}
