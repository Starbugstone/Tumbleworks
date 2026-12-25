import { describe, expect, it } from 'vitest';
import type { ResolvedConfig } from 'vite';
import { registeredBoards } from '../../scripts/registered-boards';
import { LOOP_BOARDS } from '../../src/loop/boards';
import { PLAY_ORDER } from '../../src/play-order';
import { TUBE_BOARDS } from '../../src/puzzles/levels';
import { BOARDS } from '../../src/sim/boards';

const root = process.cwd().replaceAll('\\', '/');
const plugin = registeredBoards();
(plugin.configResolved as (config: ResolvedConfig) => void)({ root } as ResolvedConfig);
const load = plugin.load as unknown as (this: { error(message: string): never }, id: string) => Promise<{ code: string } | null>;
const context = { error(message: string): never { throw new Error(message); } };

describe('the boards in a production build', () => {
  it('leaves development, tests and scripts with the whole banks', () => {
    expect(plugin.apply).toBe('build');
    expect(BOARDS.length + LOOP_BOARDS.length + TUBE_BOARDS.length).toBeGreaterThan(Object.values(PLAY_ORDER).flat().length);
  });

  it.each([
    ['/src/sim/boards.ts', 'BOARDS', BOARDS, PLAY_ORDER.conveyor],
    ['/src/loop/boards.ts', 'LOOP_BOARDS', LOOP_BOARDS, PLAY_ORDER.loop],
    ['/src/puzzles/levels.ts', 'TUBE_BOARDS', TUBE_BOARDS, PLAY_ORDER.tube],
  ] as const)('%s carries exactly the campaign, unchanged and in play order', async (path, name, bank, order) => {
    const { code } = (await load.call(context, root + path))!;
    const [, exported, json] = /^export const (\w+) = (.*);$/s.exec(code)!;
    expect(exported).toBe(name);
    // toStrictEqual tells a field that is undefined from one that is missing: JSON would drop it.
    expect(JSON.parse(json!)).toStrictEqual(order.map((id) => bank.find((board) => board.id === id)));
  }, 60_000);

  it('touches no other module', async () => {
    expect(await load.call(context, `${root}/src/sim/variety-boards.ts`)).toBeNull();
  });
});
