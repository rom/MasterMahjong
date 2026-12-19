// Registers every string catalog. Import once at start-up (main.js).
import { registerStrings } from '../core/i18n.js';
import ui from './ui.js';
import solitaire from './solitaire.js';
import table from './table.js';
import characters from './characters.js';
import cinema from './cinema.js';
import scenes from './scenes.js';
import audio from './audio.js';

for (const c of [ui, solitaire, table, characters, cinema, scenes, audio]) registerStrings(c);
