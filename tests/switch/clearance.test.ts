import { afterEach, describe, expect, it, vi } from 'vitest';
import { SWITCH_BOARDS } from '../../src/switch/boards';
import { planRun } from '../../src/switch/rules';
import { report, settings, tight } from '../fixtures/switch-settings';
import { measure, openSwitch, rooms, type Rooms } from '../fixtures/switch-stage';

afterEach(() => vi.unstubAllGlobals());
vi.setConfig({ testTimeout: process.env['EVERY'] ? 1_800_000 : 60_000 });
const clear = (room: Rooms): void => expect(tight(room)).toEqual([]);

describe.each([['moving', false], ['stepped', true]] as const)('the drawn machine, %s', (name, reduced) => {
  it.each(SWITCH_BOARDS)('$id keeps every marble out of every part, there and back', (board) => {
    const room = rooms();
    for (const program of settings(board)) {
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
});
