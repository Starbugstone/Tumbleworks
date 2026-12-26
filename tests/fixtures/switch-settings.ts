import { appendFileSync } from 'node:fs';
import { programOf, type Fork, type Program, type SwitchDef } from '../../src/switch/rules';
import type { Rooms } from './switch-stage';

const ways = ['L', 'l', 'r', 'R'];
const every = (board: SwitchDef): string[] => board.start.reduce<string[]>((found, given, fork) => found.flatMap((text) => (board.pinned.includes(fork as Fork) ? [given] : ways).map((way) => text + way)), ['']);
/** The settings whose runs are measured: the winning one, and failures at every fork and in every pattern of turns. `EVERY=1` takes all there are. */
export const settings = (board: SwitchDef): readonly Program[] => (process.env['EVERY'] ? every(board) : board.id === 'switch-1' ? ['LLrL', 'lLrL', 'rLrl', 'RLrR', 'LLrR', 'lLrl']
  : ['LLLL', 'RRRR', 'llll', 'rrrr', 'LRLL', 'lRRl', 'rLlL', 'rLlR', 'rllL', 'lLlr', 'RRlr', 'LlLl', board.solution.join('')]).map(programOf);

/** Marbles touch each other and the floor they lie on; a hair of rounding is not a clip. */
export const TOUCH = -0.002;
export const tight = (room: Rooms): string[] => Object.entries(room).filter(([, { gap }]) => gap < TOUCH).map(([part, { gap, where }]) => `${part} ${gap.toFixed(4)}: ${where}`);
/** `ROOMS=<file>` keeps the numbers. */
export const report = (name: string, room: Rooms): void => { if (process.env['ROOMS']) appendFileSync(process.env['ROOMS'], `${name}\n${Object.entries(room).map(([part, { gap, where }]) => `  ${part} ${gap.toFixed(4)}  ${where}\n`).join('')}`); };
