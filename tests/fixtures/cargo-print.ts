import type { LoopBoardDef } from '../../src/loop/types';
import type { TubeDef } from '../../src/puzzles/types';
import type { BoardDef } from '../../src/sim/types';

const COLOR = /red|blue|green|yellow|orange|black|white/g;

/** The board's cargo alone: colours renamed, columns, lanes and tubes in any order, and no title, capacity, dock or track. */
export function cargoPrint(board: BoardDef | LoopBoardDef | TubeDef): string {
  const groups = 'supplies' in board ? board.supplies.map((column) => column.map(({ color, count }) => color + count).join('/'))
    : 'lanes' in board ? board.lanes.map((lane) => lane.map((truck) => `${truck.capacity ?? ''}:${truck.segments.map(({ color, count }) => color + count).join('.')}`).join('/'))
      : board.tubes.map((tube) => tube.join('/'));
  let print = '';
  const rename = (left: readonly string[], names: ReadonlyMap<string, number>): void => {
    for (const color of left) rename(left.filter((other) => other !== color), new Map([...names, [color, names.size]]));
    if (left.length) return;
    const candidate = groups.map((text) => text.replace(COLOR, (color) => String(names.get(color)))).sort().join('|');
    if (!print || candidate < print) print = candidate;
  };
  rename([...new Set(groups.join(' ').match(COLOR))], new Map());
  return print;
}
