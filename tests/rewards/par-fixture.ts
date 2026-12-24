import { beforeAll, describe, expect, it } from 'vitest';
import { burstsIn, formulaPar, playOrder, type BurstRun } from '../../scripts/gold-par';
import { replayOnto } from '../../src/engine/replay';
import { LOOP_BOARDS } from '../../src/loop/boards';
import { LoopMachine } from '../../src/loop/machine';
import { initPhysics, Machine } from '../../src/machine/machine';
import { loadOf, parFor } from '../../src/rewards/gold';
import { BOARDS } from '../../src/sim/boards';
import bursts from './burst-runs.json';

/** Their authored orders survive a single burst: every quarter tried jams, or its lorries are still pouring. */
const ONE_BURST = new Set(['loop-82', 'loop-89']);

/** The peak of a recorded run, read after every tick as the game reads it. */
function peakOf(id: string, run: BurstRun): { status: string; peak: number } {
  const funnel = BOARDS.find((board) => board.id === id), loop = LOOP_BOARDS.find((board) => board.id === id);
  const machine = funnel ? new Machine(funnel) : new LoopMachine(loop!);
  const load = (): number => machine instanceof Machine ? loadOf(machine.rules.occupancy, funnel!.beltCapacity, machine.rules.funnelCount)
    : loadOf(machine.rules.occupancy, loop!.loopCapacity, machine.rules.pending);
  let peak = load();
  const watched = {
    steps: 0, actions: machine.actions, fingerprint: () => machine.fingerprint(), perform: machine.perform.bind(machine),
    step: () => { machine.step(); peak = Math.max(peak, load()); },
  };
  replayOnto(watched, { steps: run.steps, actions: run.taps.map(([step, at]) => ({ step, type: 'tap', at })) });
  const { status } = machine.rules;
  if (machine instanceof Machine) machine.world.free();
  return { status, peak };
}

/** Split over several files so that vitest plays the physical boards side by side. */
export function checkPars(ids: readonly string[]): void {
  beforeAll(initPhysics);
  describe.each(ids)('%s', (id) => {
    const capacity = BOARDS.find((board) => board.id === id)?.beltCapacity ?? LOOP_BOARDS.find((board) => board.id === id)!.loopCapacity;
    it('has a target its authored win meets, and so does a win that taps ahead about one turn in four', () => {
      const par = parFor(id)!;
      const witness = playOrder(id);
      expect(witness.status).toBe('won');
      expect(witness.peak).toBeLessThanOrEqual(par);

      const run = (bursts as unknown as Record<string, BurstRun>)[id]!;
      expect(burstsIn(run)).toBeGreaterThanOrEqual(ONE_BURST.has(id) ? 1 : Math.max(1, Math.round(run.taps.length / 4)));
      const played = peakOf(id, run);
      expect(played.status).toBe('won');
      // The formula keeps the target below a full belt where the authored win stays below it. Only the bursting win may open it further.
      expect(par).toBe(Math.max(formulaPar(witness.peak, capacity), played.peak));
    }, 60_000);
  });
}
