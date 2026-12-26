import { appendFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SWITCH_BOARDS } from '../../src/switch/boards';
import { FORKS, planRun, programOf, type Program, type SwitchDef } from '../../src/switch/rules';
import { measure, openSwitch, rooms, type Rooms } from '../fixtures/switch-stage';

afterEach(() => vi.unstubAllGlobals());
vi.setConfig({ testTimeout: 60_000 });
const named = (board: SwitchDef): readonly string[] => ['switch-1'].includes(board.id) ? ['LLrL', 'lLrL', 'rLrl', 'RLrR', 'LLrR', 'lLrl']
  : ['LLLL', 'RRRR', 'llll', 'rrrr', 'LRLL', 'lRRl', 'rLlL', 'rLlR', 'rllL', 'lLlr', 'RRlr', 'LlLl', board.solution.join('')];
const programs = (board: SwitchDef): readonly Program[] => named(board).map(programOf);

/** Marbles touch each other and the floor they lie on; a hair of rounding is not a clip. */
const TOUCH = -0.002;
function clear(room: Rooms): void {
  const bad = Object.entries(room).filter(([, { gap }]) => gap < TOUCH).map(([part, { gap, where }]) => `${part} ${gap.toFixed(4)}: ${where}`);
  expect(bad).toEqual([]);
}
/** `ROOMS=<file>` keeps the numbers of a run that passes. */
const report = (name: string, room: Rooms): void => { if (process.env['ROOMS']) appendFileSync(process.env['ROOMS'], `${name}\n${Object.entries(room).map(([part, { gap, where }]) => `  ${part} ${gap.toFixed(4)}  ${where}\n`).join('')}`); };

describe.each([['moving', false], ['stepped', true]] as const)('the drawn machine, %s', (name, reduced) => {
  it.each(SWITCH_BOARDS)('$id keeps every marble out of every part, there and back', (board) => {
    const room = rooms();
    for (const program of programs(board)) {
      const { runtime, view, set } = openSwitch(board.id, reduced);
      set(program);
      const tick = (): void => { runtime.step(); runtime.render(0, 1 / 60); measure(view, room, () => `${program.join('')} ${runtime.machine.phase} ${runtime.machine.clock.toFixed(1)}`); };
      for (let i = 0; i < 30; i++) runtime.step();
      runtime.activate('plunger');
      do tick(); while (runtime.machine.phase !== 'set' && runtime.machine.phase !== 'won');
      // A win ends at the last landing; the way back is only drawn for a run that was stopped by hand.
      if (runtime.machine.phase === 'won') {
        runtime.undo(); set(program); runtime.activate('plunger');
        for (let i = 0; i < planRun(program, board.delivery).end - 4; i++) runtime.step();
        runtime.activate('plunger');
        do tick(); while ((runtime.machine.phase as string) !== 'set');
      }
      for (let i = 0; i < 12; i++) tick();
      runtime.dispose();
    }
    report(`${board.id} ${name}`, room);
    clear(room);
  });

  it.each(SWITCH_BOARDS)('$id keeps them apart when a tap, a press or an undo cuts in anywhere', (board) => {
    const room = rooms(), start = board.start.join('');
    const { end } = planRun(board.start, board.delivery), live = FORKS.find((fork) => !board.pinned.includes(fork))!;
    for (const [action, moments] of [['fork', [end, end + 4, end + 9, end + 30, end + 52, end + 60, end + 66]], ['plunger', [end, end + 4, end + 9, end + 30, end + 52, end + 60, end + 66]], ['undo', [20, 45, 60, 75, end - 3, end + 5, end + 55]]] as const) for (const moment of moments) {
      const { runtime, view } = openSwitch(board.id, reduced);
      const tick = (): void => { runtime.step(); runtime.render(0, 1 / 60); measure(view, room, () => `${start} ${action}@${moment} ${runtime.machine.phase} ${runtime.machine.clock.toFixed(1)}`); };
      if (action === 'undo') { runtime.activate(`fork${live}`); for (let i = 0; i < 3; i++) runtime.activate(`fork${live}`); runtime.activate(`fork${live}`); }
      for (let i = 0; i < 30; i++) runtime.step();
      runtime.activate('plunger');
      for (let i = 0; i < moment; i++) { runtime.step(); runtime.render(0, 1 / 60); }
      if (action === 'fork') runtime.activate(`fork${live}`); else if (action === 'plunger') runtime.activate('plunger'); else runtime.undo();
      for (let i = 0; i < 50; i++) tick();
      if (action === 'fork') { runtime.activate('plunger'); for (let i = 0; i < 60; i++) tick(); }
      runtime.dispose();
    }
    report(`${board.id} ${name} cut in`, room);
    clear(room);
  });
});
