import { programOf, type SwitchDef } from './rules';

/**
 * Three puzzles on one machine. Each solution is the only program that works, and none of them is one of the eight
 * (`REJECTED`) whose failures point away from the mistake. `tests/switch/rules.test.ts` proves both. A live fork never
 * starts on its own answer, so every fork the player may set has something to do.
 */
export const SWITCH_BOARDS: readonly SwitchDef[] = [
  { id: 'switch-1', colors: { a: 'blue', b: 'white', c: 'black', d: 'orange' }, delivery: ['a', 'd', 'a', 'b', 'a', 'd', 'a', 'c'],
    pinned: [1, 2], start: programOf('LLrL'), solution: programOf('lLrl'), runs: 3 },
  { id: 'switch-2', colors: { a: 'orange', b: 'black', c: 'white', d: 'blue' }, delivery: ['c', 'a', 'd', 'a', 'b', 'a', 'd', 'a'],
    pinned: [], start: programOf('LRLL'), solution: programOf('rLlr'), runs: 3 },
  { id: 'switch-3', colors: { a: 'white', b: 'blue', c: 'orange', d: 'black' }, delivery: ['c', 'a', 'd', 'b', 'c', 'a', 'd', 'b'],
    pinned: [], start: programOf('LLLL'), solution: programOf('rllr'), runs: 3 },
];
export const REJECTED: readonly string[] = ['llll', 'lllr', 'lrll', 'lrlr', 'rrlr', 'rrrl', 'rrrr', 'rrll'];
