// Animated background scenes. Each scene is drawn procedurally on a 2D
// canvas behind the board: club, market, room, garden and city.
//
//   const s = createScene('garden', canvas, { quality: 'high', seed: 7 });
//   s.resize(innerWidth, innerHeight, devicePixelRatio); s.start();

import { t } from '../core/i18n.js';
import { createRunner } from './common.js';
import club from './club.js';
import market from './market.js';
import room from './room.js';
import garden from './garden.js';
import city from './city.js';

const DEFS = { club, market, room, garden, city };

export const SCENE_IDS = ['club', 'market', 'room', 'garden', 'city'];

/** Name (in the current language), blurb and colour palette of a scene. */
export function sceneInfo(id) {
  const def = DEFS[id] || DEFS.room;
  return {
    id: def.id,
    name: t(`scene.${def.id}.name`),
    blurb: t(`scene.${def.id}.blurb`),
    palette: { ...def.palette },
  };
}

/**
 * Create a scene on canvas. opts: { quality: 'high'|'medium'|'low',
 * reducedMotion, seed, dpr }. Returns { id, start, stop, resize, setQuality,
 * setReducedMotion, renderOnce, destroy, setFocus }.
 */
export function createScene(id, canvas, opts = {}) {
  return createRunner(DEFS[id] || DEFS.room, canvas, opts);
}
