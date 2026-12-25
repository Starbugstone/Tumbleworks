import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { expect, it } from 'vitest';
import { dropSolutions, TUBE_BANKS } from '../../scripts/drop-tube-solutions';
import { TUBE_ISLAND_BOARDS } from '../../src/puzzles/island-boards';
import { validateTubeDef } from '../../src/puzzles/rules';

const bank = (name: string): string => readFileSync(new URL(`../../src/puzzles/${name}.ts`, import.meta.url), 'utf8');

it('removes the answers from the players’ boards and nothing else', async () => {
  const code = stripTypeScriptTypes(dropSolutions(bank('island-boards')));
  const shipped = await import(/* @vite-ignore */ `data:text/javascript,${encodeURIComponent(code)}`) as { TUBE_ISLAND_BOARDS: typeof TUBE_ISLAND_BOARDS };
  expect(shipped.TUBE_ISLAND_BOARDS).toEqual(TUBE_ISLAND_BOARDS.map(board => ({ ...board, solution: [] })));
  for (const board of shipped.TUBE_ISLAND_BOARDS) expect(() => validateTubeDef(board)).not.toThrow();
});

it.each(['levels', 'island-boards', 'variety-boards'])('leaves no answer in %s', name => {
  expect(`/app/src/puzzles/${name}.ts`).toMatch(TUBE_BANKS);
  expect(bank(name)).toMatch(/"?solution"?: \[\s*\{/);
  expect(dropSolutions(bank(name))).not.toMatch(/"?solution"?: \[[^\]]/);
});

it('also removes them from the bank the build writes with only its registered boards', () => {
  const written = `export const TUBE_BOARDS = ${JSON.stringify(TUBE_ISLAND_BOARDS)};`;
  expect(dropSolutions(written)).toBe(`export const TUBE_BOARDS = ${JSON.stringify(TUBE_ISLAND_BOARDS.map(board => ({ ...board, solution: [] })))};`);
});
