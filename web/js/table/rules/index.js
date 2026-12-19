// The scoring systems of the table game. Names and descriptions are i18n
// keys: table.rules.<id>.name / .desc.
import hongkong from './hongkong.js';
import riichi from './riichi.js';
import chinese from './chinese.js';
import classic from './classic.js';
import chicken from './chicken.js';

export const RULESETS = [hongkong, riichi, chinese, classic, chicken];
export const getRuleset = (id) => RULESETS.find((r) => r.id === id) || hongkong;
