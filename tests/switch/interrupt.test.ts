import { afterEach, describe, expect, it, vi } from 'vitest';
import { SWITCH_BOARDS } from '../../src/switch/boards';
import { planRun, programOf } from '../../src/switch/rules';
import { report, settings, tight } from '../fixtures/switch-settings';
import { rooms } from '../fixtures/switch-stage';
import { sweep, type Sweep } from '../fixtures/switch-sweep';
afterEach(() => vi.unstubAllGlobals());
vi.setConfig({ testTimeout: 60_000 });

describe('what still swings when a run is cut short', () => {
  it.each([
    ['the beam that just turned, at a Stop between two ticks', { moments: [223], cuts: ['stop'], alphas: [0.5] }],
    ['a jar that hops while its marbles rise out of it', { moments: [258], cuts: ['stop'], alphas: [0, 0.5, 0.99] }],
    ['a jar put back to rest under marbles that still leave', { moments: [135], cuts: ['undo'], alphas: [0, 0.5, 0.99] }],
  ] as [string, Sweep][])('%s, stays out of every marble', (_, only) => {
    const room = rooms();
    sweep('switch-2', programOf('rLlr'), false, room, only);
    expect(tight(room)).toEqual([]);
  });

  describe.each([false, true])('with reduced motion %s', (reduced) => {
    it.each(SWITCH_BOARDS.map((board) => [board.id, board.solution.join('')] as const).concat([['switch-1', 'LLrL'], ['switch-2', 'LlLl'], ['switch-3', 'rLlR']]))('%s %s keeps every marble out of every part, whatever is pressed', (id, name) => {
      const room = rooms(), program = programOf(name), { end, failure } = planRun(program, SWITCH_BOARDS.find((board) => board.id === id)!.delivery), step = failure ? 29 : 59;
      sweep(id, program, reduced, room, { moments: Array.from({ length: Math.floor((end + (failure ? 70 : -1)) / step) }, (_, i) => (i + 1) * step), alphas: [0.5] });
      expect(tight(room)).toEqual([]);
    });
  });
});

/** `SWEEP=1/4` cuts in at every tick of every measured setting, in every way, and takes the first of four shares: minutes each. */
const [share, shares] = (process.env['SWEEP'] ?? '0/1').split('/').map(Number) as [number, number];
const all = SWITCH_BOARDS.flatMap((board) => settings(board).flatMap((program) => [false, true].map((reduced) => ({ id: board.id, program, reduced }))));
describe.runIf(share > 0)('the whole sweep', () => {
  it.each(all.filter((_, index) => index % shares === share - 1).map((each) => ({ ...each, name: each.program.join('') })))('$id $name, reduced motion $reduced', ({ id, program, reduced, name }) => {
    const room = rooms(), { cases, frames } = sweep(id, program, reduced, room);
    report(`${id} ${name} ${reduced ? 'stepped' : 'moving'} ${cases} cuts ${frames} frames`, room);
    expect(tight(room)).toEqual([]);
  }, 1_800_000);
});
