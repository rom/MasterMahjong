// Server API: configuration and top 10 lists. Everything degrades
// gracefully when the server is unreachable (scores are then kept in
// localStorage only).

const LOCAL = 'mastermahjong.localscores.v1';

async function json(url, opts) {
  const r = await fetch(url, { credentials: 'same-origin', ...opts });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(body.error || r.statusText); e.status = r.status; throw e; }
  return body;
}

export async function getConfig() {
  try { return await json('/api/config'); } catch (e) { return {}; }
}

function localAll() { try { return JSON.parse(localStorage.getItem(LOCAL) || '[]'); } catch (e) { return []; } }

export async function getScores(mode, difficulty) {
  try {
    const q = new URLSearchParams({ mode, difficulty });
    const r = await json('/api/scores?' + q);
    return { entries: r.entries || [], online: true };
  } catch (e) {
    const entries = localAll().filter((x) => (mode === 'all' || x.mode === mode) && (difficulty === 'all' || x.difficulty === difficulty))
      .sort((a, b) => b.score - a.score).slice(0, 10);
    return { entries, online: false };
  }
}

export async function qualifies(mode, difficulty, score) {
  try {
    const q = new URLSearchParams({ mode, difficulty, score });
    return (await json('/api/scores/qualifies?' + q)).qualifies;
  } catch (e) {
    const t = localAll().filter((x) => x.mode === mode && x.difficulty === difficulty).sort((a, b) => b.score - a.score);
    return score > 0 && (t.length < 10 || score > t[9].score);
  }
}

export async function submitScore(sub) {
  const local = localAll();
  local.push({ ...sub, date: new Date().toISOString() });
  try { localStorage.setItem(LOCAL, JSON.stringify(local.sort((a, b) => b.score - a.score).slice(0, 300))); } catch (e) { /* full */ }
  try {
    return await json('/api/scores', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(sub) });
  } catch (e) {
    return { rank: 0, entries: null, error: e.message };
  }
}
