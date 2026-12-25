import { beforeAll, describe, expect, it } from 'vitest';
import type { ReplayAction } from '../../src/engine/replay';
import { LOOP_BOARDS } from '../../src/loop/boards';
import { LoopMachine } from '../../src/loop/machine';
import { initPhysics, Machine } from '../../src/machine/machine';
import { TUBE_BOARDS } from '../../src/puzzles/levels';
import { TubeRules } from '../../src/puzzles/rules';
import { Attempt } from '../../src/rewards/gold';
import { Combo } from '../../src/rewards/combo';
import { BOARDS } from '../../src/sim/boards';

const tap = (step: number): ReplayAction => ({ step, type: 'tap', at: 0 });
const undo = (step: number): ReplayAction => ({ step, type: 'undo' });

describe('one attempt', () => {
  it('keeps the highest measure of the line being played and rewinds it with each undo', () => {
    const actions: ReplayAction[] = [];
    const attempt = new Attempt(actions, 9);
    attempt.observe(4);
    actions.push(tap(1)); attempt.observe(4); attempt.observe(9);
    actions.push(tap(2)); attempt.observe(15); attempt.observe(6);
    expect(attempt.best).toBe(15);
    actions.push(undo(3)); attempt.observe(9);
    expect(attempt.best).toBe(9);
    actions.push(undo(4)); attempt.observe(3);
    expect(attempt.best).toBe(4);
    actions.push(tap(5)); attempt.observe(7);
    expect(attempt.best).toBe(7);
  });

  it('reads several actions between two looks in order, including a tap that was undone at once', () => {
    const actions: ReplayAction[] = [];
    const attempt = new Attempt(actions, 9);
    actions.push(tap(1)); attempt.observe(8);
    actions.push(tap(1), undo(1), tap(1), tap(1), undo(1)); attempt.observe(5);
    expect(attempt.best).toBe(8);
    actions.push(undo(1)); attempt.observe(5);
    expect(attempt.best).toBe(8);
    actions.push(undo(1)); attempt.observe(0);
    expect(attempt.best).toBe(0);
  });

  it('awards solved, then no hint, then the target, and a hint outlives undo', () => {
    const actions: ReplayAction[] = [];
    const chain = (target: number | undefined, best: number, moves = false): number => {
      const attempt = new Attempt(actions, target, moves);
      attempt.observe(best);
      return attempt.gold;
    };
    expect([chain(4, 3), chain(4, 4), chain(4, 5), chain(undefined, 0)]).toEqual([2, 3, 3, 3]);
    expect([chain(12, 11, true), chain(12, 12, true), chain(12, 13, true)]).toEqual([3, 3, 2]);

    const attempt = new Attempt(actions, 1);
    actions.push(tap(1)); attempt.observe(2);
    attempt.hinted = true;
    actions.push(undo(1)); attempt.observe(0);
    actions.push(tap(2)); attempt.observe(2);
    // The hint costs its own marble; the chain made on this line still earns its one.
    expect([attempt.gold, attempt.seats]).toEqual([2, [0, 2]]);
  });

  it('takes back a chain with the tap that made it, and keeps the one before', () => {
    const actions: ReplayAction[] = [], combo = new Combo(3), attempt = new Attempt(actions, 3);
    const finish = (at: number): void => { combo.finish(at); attempt.observe(combo.count); };
    actions.push(tap(1)); attempt.observe(combo.count); finish(1); finish(2);
    actions.push(tap(150)); attempt.observe(combo.count); finish(3); finish(4);
    expect([attempt.best, attempt.reached]).toEqual([4, true]);
    actions.push(undo(300)); combo.clear(); attempt.observe(combo.count);
    expect([attempt.best, attempt.reached]).toEqual([2, false]);
    finish(5);
    expect(attempt.best).toBe(2);
  });
});

describe('beside the real machines', () => {
  beforeAll(initPhysics);

  /** The load stands in for the chain: it changes every tick. Its peak in a fresh game given only the surviving taps must be what the tracker says after the detour. */
  it('rewinds overlapping Loop Sort pours to exactly the peak of the line without them', () => {
    const board = LOOP_BOARDS.find((candidate) => candidate.id === 'loop-31')!;
    const run = (detour: boolean): { peak: number; print: string } => {
      const machine = new LoopMachine(board);
      const load = (): number => machine.rules.occupancy;
      const attempt = new Attempt(machine.actions, undefined);
      const step = (ticks: number): void => { for (let i = 0; i < ticks; i++) { machine.step(); attempt.observe(load()); } };
      step(3); expect(machine.tap(0).ok).toBe(true); step(20);
      if (detour) {
        const before = attempt.best;
        expect(machine.tap(1).ok).toBe(true); step(25);
        expect(machine.tap(2).ok).toBe(true); step(150);
        expect(attempt.best).toBeGreaterThan(before);
        machine.undo(); attempt.observe(load());
        machine.undo(); attempt.observe(load());
        expect(attempt.best).toBe(before);
      }
      step(400);
      return { peak: attempt.best, print: machine.fingerprint() };
    };
    expect(run(true)).toEqual(run(false));
  });

  it('does the same while Funnel Sort marbles are still falling, and leaves the machine untouched', () => {
    const board = BOARDS.find((candidate) => candidate.id === 'board-31')!;
    const run = (watch: boolean, detour: boolean): { peak: number; print: string } => {
      const machine = new Machine(board);
      const load = (): number => machine.rules.occupancy + machine.rules.funnelCount;
      const attempt = new Attempt(machine.actions, undefined);
      const step = (ticks: number): void => { for (let i = 0; i < ticks; i++) { machine.step(); if (watch) attempt.observe(load()); } };
      step(2); machine.tap(0); step(30);
      if (detour) { machine.tap(1); step(140); machine.undo(); if (watch) attempt.observe(load()); }
      step(300);
      const print = machine.fingerprint();
      machine.world.free();
      return { peak: attempt.best, print };
    };
    const plain = run(true, false);
    expect(run(true, true)).toEqual(plain);
    expect(run(false, true).print).toBe(plain.print);
  }, 60_000);

  it('follows Tube Sort moves back and forth', () => {
    const board = TUBE_BOARDS.find((candidate) => candidate.id === 'tube-31')!;
    const rules = new TubeRules(board);
    const attempt = new Attempt(rules.actions, undefined, true);
    for (const move of board.solution.slice(0, 3)) { rules.move(move.from, move.to); attempt.observe(rules.state.moves); }
    rules.undo(); attempt.observe(rules.state.moves);
    rules.undo(); attempt.observe(rules.state.moves);
    expect(attempt.best).toBe(1);
  });
});
