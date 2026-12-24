import type { Plugin } from 'vite';

/** The three banks that carry authored Tube Sort solutions, for the tests and the authoring tools. */
export const TUBE_BANKS = /\/src\/puzzles\/(levels|island-boards|variety-boards)\.ts$/;

export const dropSolutions = (source: string): string => source.replace(/("?solution"?): \[[^\]]*\]/g, '$1: []');

/** Players never download the answers: the game searches for its hints and reads no solution. */
export const dropTubeSolutions = (): Plugin => ({
  name: 'drop-tube-solutions',
  apply: 'build',
  enforce: 'pre',
  transform: (code, id) => TUBE_BANKS.test(id) ? { code: dropSolutions(code), map: null } : null,
});
