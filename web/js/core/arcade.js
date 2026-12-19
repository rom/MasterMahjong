// Integration with the arcade launcher (github.com/rom/arcadelauncher).
//
// Inside the launcher the game runs in an iframe on its own origin and the
// launcher injects a bridge script. The bridge already handles "hold Esc to
// leave", key remapping, gamepads and boss mode, and it notices finished
// rounds when the game POSTs to /api/scores. What the game adds:
//   * an "Exit to arcade" menu entry that asks the launcher to close it,
//     with the same message the bridge sends after a held Esc;
//   * no own full-screen and exit buttons that would duplicate the
//     launcher's bar;
//   * a short Esc tap opens the pause menu, so the held Esc still reaches
//     the bridge and exits.
// Outside the launcher, Exit goes to the operator's exitURL (if any) or
// ?return=<same-origin path or URL> given by whoever opened the game.

export const framed = (() => { try { return window.parent && window.parent !== window; } catch (e) { return true; } })();
const params = new URLSearchParams(location.search);
export const inArcade = framed || params.get('arcade') === '1';

function launcherOrigin() {
  try {
    if (location.ancestorOrigins && location.ancestorOrigins.length) return location.ancestorOrigins[0];
    if (document.referrer) return new URL(document.referrer).origin;
  } catch (e) { /* ignore */ }
  return '*';
}

let exitURL = '';
export function configure(cfg) {
  exitURL = (cfg && cfg.exitURL) || '';
  const ret = params.get('return');
  if (ret) {
    try {
      const u = new URL(ret, location.href);
      if (u.protocol === 'https:' || u.protocol === 'http:') exitURL = u.href;
    } catch (e) { /* ignore */ }
  }
  if (inArcade) document.documentElement.classList.add('in-arcade');
}

export const canExit = () => framed || !!exitURL;

export function exitGame() {
  if (framed) {
    window.parent.postMessage({ source: 'arcade-bridge', type: 'exit', game: 'mastermahjong' }, launcherOrigin());
    return true;
  }
  if (exitURL) { location.href = exitURL; return true; }
  return false;
}

/** Ask the launcher to show its menu (same as F9). */
export function arcadeMenu() {
  if (framed) window.parent.postMessage({ source: 'arcade-bridge', type: 'menu', game: 'mastermahjong' }, launcherOrigin());
}
