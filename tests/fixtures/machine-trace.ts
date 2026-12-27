import { fingerprintOf } from '../../src/engine/replay';
import { Machine } from '../../src/machine/machine';
import type { BoardDef } from '../../src/sim/types';

/** One name for a whole game: the witness played briskly with an undo on the way, its exact state read twice a second. */
export function machineTrace(board: BoardDef, order: string, steps = 60 * 40): string {
  const machine = new Machine(board), seen: string[] = [];
  let next = 0, undone = false;
  while (machine.steps < steps) {
    machine.step();
    if (machine.steps % 30 === 0) seen.push(machine.fingerprint());
    if (machine.rules.status !== 'playing' && !machine.transferring) break;
    if (!undone && next === 2 && machine.steps % 25 === 0) { machine.undo(); next--; undone = true; continue; }
    const letter = order[next];
    if (letter && machine.steps % 10 === 0 && machine.rules.funnelCount === 0 && machine.tap(letter.charCodeAt(0) - 65).ok) next++;
  }
  const name = fingerprintOf(seen.join(), machine.fingerprint(), JSON.stringify(machine.actions), machine.rules.status);
  machine.world.free();
  return name;
}
