import { beforeAll, describe, expect, it } from 'vitest';
import { cloneTubeState } from '../../src/puzzles/rules';
import { RELAY_BOARDS } from '../../src/relay/boards';
import { initPhysics, RelayMachine } from '../../src/relay/machine';
import { copyRules, machineBoard, moveRack, openCrate, rackBoard, solveRelay } from '../../src/relay/rules';
import { settle } from '../../src/sim/solver';
import { explore, wanted } from './graph';
import { UNASKED } from './lines';

beforeAll(initPhysics);

/** One position in forty, or with `HINTS=1/4` every one a player can reach, in four shares: under a minute each. */
const [share, EVERY] = (process.env['HINTS'] ?? '1/40').split('/').map(Number) as [number, number];

describe.each(RELAY_BOARDS)('$id', (def) => {
  const board = rackBoard(def), funnel = machineBoard(def);

  it('never tips a crate no front box wants while there is a win without it, and else as few as any win', () => {
    const { nodes, win, careful, spare } = explore(def), told = { careful: 0, other: 0, lost: 0, rolling: 0, soon: 0 };
    nodes.forEach((node, index) => {
      if (index % EVERY !== share - 1 || node.won || node.jammed) return;
      const found = solveRelay(board, node.rack, node.machine);
      if (win[index]! < 0) { expect(found).toMatchObject({ line: null, exhaustive: true }); told.lost++; return; }
      const rack = cloneTubeState(node.rack), machine = copyRules(node.machine);
      let others = 0;
      for (const action of found.line!) {
        if (action.type === 'move') { expect(moveRack(board, rack, action.from, action.to).ok).toBe(true); continue; }
        const asked = wanted(machine), color = openCrate(rack, action.tube);
        if (!asked.includes(color)) others++;
        machine.release(funnel.supplies.findIndex((supply) => supply[0]!.color === color));
        settle(machine);
      }
      expect(machine.status).toBe('won');
      expect(found.soon).toBe(false);
      expect(others, `position ${index}`).toBe(spare[index]);
      if (careful[index]! >= 0) { expect(others).toBe(0); expect(found.line!.length).toBe(careful[index]); told.careful++; } else { expect(others).toBeGreaterThan(0); told.other++; }
    });
    // And while the marbles of a tip are still rolling, when the boxes on show are not yet those the search ends up with.
    nodes.forEach((node, index) => node.actions.forEach((action, way) => {
      const after = node.next[way]!;
      if ((index + way) % EVERY !== share - 1 || action.type !== 'tip' || careful[after]! <= 0) return;
      const rack = cloneTubeState(node.rack), machine = copyRules(node.machine), color = openCrate(rack, action.tube);
      machine.release(funnel.supplies.findIndex((supply) => supply[0]!.color === color));
      const found = solveRelay(board, rack, machine), [first] = found.line!;
      expect(found.line!.length).toBe(careful[after]);
      told.rolling++;
      if (found.soon) told.soon++;
      if (first!.type !== 'tip') { expect(found.soon).toBe(false); return; }
      const next = rack.tubes[first!.tube]![0]!;
      expect(wanted(nodes[after]!.machine)).toContain(next);
      expect(wanted(machine).includes(next), 'a box that is not in front yet is waited for').toBe(!found.soon);
    }));
    expect(told.careful).toBeGreaterThan(0);
    if (process.env['HINTS']) console.log(def.id, nodes.length, told);
  }, 600_000);

  it.each([1, 20])('wins on the real machine by hints alone, asked every %i ticks, tipping what a front box wants at that moment', (pace) => {
    const game = new RelayMachine(def);
    let waits = 0, tips = 0, others = 0;
    while (game.status === 'playing' && game.steps < 60 * 120) {
      const next = game.hint();
      if (next === 'undo' || next === null) throw new Error(`${next} at ${game.steps}`);
      if (next === 'wait') { waits++; for (let tick = 0; tick < 12; tick++) game.step(); continue; }
      if (next.type === 'move') expect(game.move(next.from, next.to).ok).toBe(true);
      else { if (!wanted(game.machine.rules).includes(game.rack.tubes[next.tube]![0]!)) others++; expect(game.tip(next.tube)).toBe('tipped'); tips++; }
      // The last tip leaves nothing to ask.
      if (game.rack.tubes.every((tube) => !tube.length)) break;
      for (let tick = 0; tick < pace; tick++) game.step();
    }
    while ((game.status === 'playing' || game.moving) && game.steps < 60 * 180) game.step();
    expect(game.status).toBe('won');
    expect(game.machine.recoveries).toEqual({ nudges: 0, teleports: 0, bounces: 0 });
    expect(others).toBe(UNASKED[def.id]);
    expect(tips).toBe(def.docks.flat().length / 2);
    if (process.env['HINTS']) console.log(def.id, { pace, waits, tips, others, steps: game.steps });
    game.dispose();
  }, 60_000);
});
