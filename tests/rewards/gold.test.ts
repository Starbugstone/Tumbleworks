import { beforeAll, describe, expect, it } from 'vitest';
import type { ReplayAction } from '../../src/engine/replay';
import { LOOP_BOARDS } from '../../src/loop/boards';
import { LoopMachine } from '../../src/loop/machine';
import { initPhysics, Machine } from '../../src/machine/machine';
import { TUBE_BOARDS } from '../../src/puzzles/levels';
import { TubeRules } from '../../src/puzzles/rules';
import { Attempt, loadOf } from '../../src/rewards/gold';
import { BOARDS } from '../../src/sim/boards';

const tap = (step: number): ReplayAction => ({ step, type: 'tap', at: 0 });
const undo = (step: number): ReplayAction => ({ step, type: 'undo' });

describe('one attempt', () => {
  it('keeps the highest measure of the line being played and rewinds it with each undo', () => {
    const actions: ReplayAction[] = [];
    const attempt = new Attempt(actions, 2);
    attempt.observe(4);
    actions.push(tap(1)); attempt.observe(4); attempt.observe(9);
    actions.push(tap(2)); attempt.observe(15); attempt.observe(6);
    expect(attempt.peak).toBe(15);
    actions.push(undo(3)); attempt.observe(9);
    expect(attempt.peak).toBe(9);
    actions.push(undo(4)); attempt.observe(3);
    expect(attempt.peak).toBe(4);
    actions.push(tap(5)); attempt.observe(7);
    expect(attempt.peak).toBe(7);
  });

  it('reads several actions between two looks in order, including a tap that was undone at once', () => {
    const actions: ReplayAction[] = [];
    const attempt = new Attempt(actions, 0);
    actions.push(tap(1)); attempt.observe(8);
    actions.push(tap(1), undo(1), tap(1), tap(1), undo(1)); attempt.observe(5);
    expect(attempt.peak).toBe(8);
    actions.push(undo(1)); attempt.observe(5);
    expect(attempt.peak).toBe(8);
    actions.push(undo(1)); attempt.observe(0);
    expect(attempt.peak).toBe(0);
  });

  it('awards solved, then no hint, then the target, and a hint outlives undo', () => {
    const actions: ReplayAction[] = [];
    const attempt = new Attempt(actions, 0);
    actions.push(tap(1)); attempt.observe(12);
    expect([attempt.gold(12), attempt.gold(11), attempt.gold(undefined)]).toEqual([3, 2, 3]);
    attempt.hinted = true;
    actions.push(undo(1)); attempt.observe(0);
    expect(attempt.gold(12)).toBe(1);
  });

  it('counts what waits only once the belt is full', () => {
    expect([loadOf(9, 14, 6), loadOf(14, 14, 0), loadOf(14, 14, 4)]).toEqual([9, 14, 18]);
  });
});

describe('beside the real machines', () => {
  beforeAll(initPhysics);

  /** The measure of a fresh game given only the surviving taps must be what the tracker says after the detour. */
  it('rewinds overlapping Loop Sort pours to exactly the peak of the line without them', () => {
    const board = LOOP_BOARDS.find((candidate) => candidate.id === 'loop-31')!;
    const run = (detour: boolean): { peak: number; print: string } => {
      const machine = new LoopMachine(board);
      const load = (): number => loadOf(machine.rules.occupancy, board.loopCapacity, machine.rules.pending);
      const attempt = new Attempt(machine.actions, load());
      const step = (ticks: number): void => { for (let i = 0; i < ticks; i++) { machine.step(); attempt.observe(load()); } };
      step(3); expect(machine.tap(0).ok).toBe(true); step(20);
      if (detour) {
        const before = attempt.peak;
        expect(machine.tap(1).ok).toBe(true); step(25);
        expect(machine.tap(2).ok).toBe(true); step(150);
        expect(attempt.peak).toBeGreaterThan(before);
        machine.undo(); attempt.observe(load());
        machine.undo(); attempt.observe(load());
        expect(attempt.peak).toBe(before);
      }
      step(400);
      return { peak: attempt.peak, print: machine.fingerprint() };
    };
    expect(run(true)).toEqual(run(false));
  });

  it('does the same while Funnel Sort marbles are still falling, and leaves the machine untouched', () => {
    const board = BOARDS.find((candidate) => candidate.id === 'board-31')!;
    const run = (watch: boolean, detour: boolean): { peak: number; print: string } => {
      const machine = new Machine(board);
      const load = (): number => loadOf(machine.rules.occupancy, board.beltCapacity, machine.rules.funnelCount);
      const attempt = new Attempt(machine.actions, load());
      const step = (ticks: number): void => { for (let i = 0; i < ticks; i++) { machine.step(); if (watch) attempt.observe(load()); } };
      step(2); machine.tap(0); step(30);
      if (detour) { machine.tap(1); step(140); machine.undo(); if (watch) attempt.observe(load()); }
      step(300);
      const print = machine.fingerprint();
      machine.world.free();
      return { peak: attempt.peak, print };
    };
    const plain = run(true, false);
    expect(run(true, true)).toEqual(plain);
    expect(run(false, true).print).toBe(plain.print);
  }, 60_000);

  it('follows Tube Sort moves back and forth', () => {
    const board = TUBE_BOARDS.find((candidate) => candidate.id === 'tube-31')!;
    const rules = new TubeRules(board);
    const attempt = new Attempt(rules.actions, 0);
    for (const move of board.solution.slice(0, 3)) { rules.move(move.from, move.to); attempt.observe(rules.state.moves); }
    rules.undo(); attempt.observe(rules.state.moves);
    rules.undo(); attempt.observe(rules.state.moves);
    expect(attempt.peak).toBe(1);
  });
});
