// Tiny event emitter used for decoupling game logic, renderers, audio and UI.
export class Bus {
  constructor() { this.h = new Map(); }
  on(type, fn) {
    if (!this.h.has(type)) this.h.set(type, new Set());
    this.h.get(type).add(fn);
    return () => this.off(type, fn);
  }
  once(type, fn) { const off = this.on(type, (...a) => { off(); fn(...a); }); return off; }
  off(type, fn) { const s = this.h.get(type); if (s) s.delete(fn); }
  emit(type, ...args) {
    const s = this.h.get(type);
    if (s) for (const fn of [...s]) { try { fn(...args); } catch (e) { console.error(type, e); } }
    const all = this.h.get('*');
    if (all) for (const fn of [...all]) { try { fn(type, ...args); } catch (e) { console.error(e); } }
  }
}

/** The application-wide bus. */
export const bus = new Bus();
