// Regenerates the README pictures in docs/images and the arcade cover.
//
//   node tools/screenshots.mjs [baseURL] [outDir]
//
// Needs Playwright with Chromium. scripts/screenshots.sh starts a server and
// calls this; run it directly against a server you already have.
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const base = (process.argv[2] || 'http://127.0.0.1:8080').replace(/\/$/, '');
const out = process.argv[3] || 'docs/images';
mkdirSync(out, { recursive: true });
mkdirSync('docs/arcade', { recursive: true });

const KEY = 'mastermahjong.settings.v1';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await chromium.launch({
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
});

async function page(settings, { w = 1600, h = 900, scale = 1, device } = {}) {
  const ctx = device
    ? await browser.newContext({ ...device })
    : await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: scale });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => console.warn('  pageerror:', e.message));
  await p.addInitScript(([k, s]) => {
    localStorage.setItem(k, JSON.stringify({ intro: false, music: false, sfx: false, voice: false, autoScene: false, ...s }));
    sessionStorage.setItem('mm.intro', '1');
  }, [KEY, settings]);
  return p;
}

/** Plays `pairs` hinted moves so the board looks like a game in progress. */
async function advance(p, pairs, hint = true) {
  await p.evaluate(async ([pairs, hint]) => {
    const g = window.mmApp && window.mmApp.game;
    if (!g || !g.board || !g.board.hint) return;
    for (let i = 0; i < pairs; i++) {
      const h = g.board.hint();
      if (!h) break;
      for (const t of h) g.select(t.id);
      await new Promise((r) => setTimeout(r, 700));
    }
    if (hint && g.doHint) g.doHint();
  }, [pairs, hint]);
}

async function shot(name, settings, { url = '/?intro=0', wait = 5000, pairs = 0, then, file, ...opt } = {}) {
  const p = await page(settings, opt);
  await p.goto(base + url);
  await sleep(wait);
  if (pairs) await advance(p, pairs);
  if (then) await then(p);
  await sleep(1200);
  const path = file || join(out, name + '.jpg');
  await p.screenshot({ path, type: 'jpeg', quality: 88 });
  console.log('  wrote', path);
  await p.context().close();
}

/** Plays `turns` of the human seat in the table game (discard, pass). */
const playTable = (turns) => async (p) => {
  for (let i = 0; i < turns; i++) {
    await p.evaluate(() => { const g = window.mmApp.game; if (!g) return; g.action('discard'); g.action('discard'); g.action('pass'); });
    await sleep(900);
  }
};
const game = (mode) => `/?intro=0&play=${mode}`;
const click = (sel) => async (p) => { await p.locator(sel).first().click(); await sleep(1200); };

console.log('screenshots from', base);
await shot('title', { scene: 'room' }, { wait: 4500 });
await shot('solitaire-3d', { view: '3d', mode: 'solitaire', layout: 'turtle', scene: 'club', tileset: 'ivory' }, { url: game('solitaire'), wait: 7000, pairs: 6 });
await shot('solitaire-2d', { view: '2d', mode: 'solitaire', layout: 'butterfly', scene: 'garden', tileset: 'jade', theme: 'jade' }, { url: game('solitaire'), wait: 5000, pairs: 8 });
await shot('market-3d', { view: '3d', mode: 'solitaire', layout: 'fortress', scene: 'market', tileset: 'porcelain' }, { url: game('solitaire'), wait: 7000, pairs: 4 });
await shot('city-night', { view: '3d', mode: 'solitaire', layout: 'castle', scene: 'city', tileset: 'neon', theme: 'neon' }, { url: game('solitaire'), wait: 7000, pairs: 3 });
await shot('connect', { view: '2d', mode: 'connect', scene: 'room', tileset: 'parchment' }, { url: game('connect'), wait: 5000, pairs: 6 });
await shot('table', { view: '3d', mode: 'table', ruleset: 'hongkong', players: 4, scene: 'club' }, { url: game('table'), wait: 8000, then: playTable(14) });
await shot('setup', { scene: 'garden' }, { wait: 4000, then: click('.title-screen .btn.primary') });
await shot('settings-sv', { scene: 'city', lang: 'sv' }, { wait: 4000, then: click('.title-screen .menu .btn:nth-child(4)') });
await shot('characters', { scene: 'market' }, { wait: 4000, then: async (p) => { await click('.title-screen .menu .btn:nth-child(6)')(p); await sleep(2500); } });
await shot('film', { scene: 'city' }, { wait: 3000, then: async (p) => { p.evaluate(() => window.mmApp.film('intro')).catch(() => {}); await sleep(18000); } });
await shot('phone', { view: '3d', mode: 'solitaire', layout: 'turtle', scene: 'garden' }, { url: game('solitaire'), wait: 7000, pairs: 3, w: 390, h: 844, scale: 2 });
await shot('cover', { view: '3d', mode: 'solitaire', layout: 'turtle', scene: 'club' }, { url: game('solitaire'), wait: 7000, pairs: 5, w: 960, h: 600, file: 'docs/arcade/cover.jpg' });

await browser.close();
