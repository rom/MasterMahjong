# String catalogs

One file per area, each `export default { en: {...}, sv: {...} }` and
registered in `index.js`. Every key must exist in both languages
(`node --test web/js/i18n/` checks this). See `../core/i18n.js`.

| File | Owner area |
|------|------------|
| `ui.js` | menus, settings, HUD, top 10, dialogs |
| `solitaire.js` | solitaire modes, layouts, messages |
| `table.js` | table game: claims, rulesets, yaku/faan names, AI lines |
| `characters.js` | character names, titles, speech lines |
| `cinema.js` | film subtitles and title cards |
| `scenes.js` | scene names and blurbs |
| `audio.js` | track names |
