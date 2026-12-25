import type { Plugin } from 'vite';

const BANKS = [
  ['/src/sim/boards.ts', 'BOARDS', 'conveyor'],
  ['/src/loop/boards.ts', 'LOOP_BOARDS', 'loop'],
  ['/src/puzzles/levels.ts', 'TUBE_BOARDS', 'tube'],
] as const;

/**
 * Production carries only the levels in `PLAY_ORDER`. The banks keep every definition for development (`?try=`), tests and
 * the authoring scripts; `build` replaces each bank module with its registered boards, in play order.
 */
export function registeredBoards(): Plugin {
  let root = '';
  const replaced = new Set<string>();
  return {
    name: 'registered-boards',
    apply: 'build',
    enforce: 'pre',
    configResolved(config) { root = config.root.replaceAll('\\', '/'); },
    buildStart() { replaced.clear(); },
    async load(id) {
      const bank = BANKS.find(([path]) => id.replaceAll('\\', '/') === root + path);
      if (!bank) return null;
      const { runnerImport } = await import('vite');
      const [path, name, kind] = bank;
      const { module: banks } = await runnerImport<Record<string, readonly { readonly id: string }[]>>(root + path);
      const { module: { PLAY_ORDER } } = await runnerImport<typeof import('../src/play-order')>(`${root}/src/play-order.ts`);
      const boards = PLAY_ORDER[kind].map((level) => {
        const board = banks[name]!.find((candidate) => candidate.id === level);
        if (!board) this.error(`Registered boards: ${path} has no ${level}`);
        return board;
      });
      replaced.add(path);
      return { code: `export const ${name} = ${JSON.stringify(boards)};`, map: null };
    },
    buildEnd(error) {
      if (!error && replaced.size !== BANKS.length) this.error('Registered boards: a bank module was not replaced');
    },
  };
}
