import { describe, expect, it } from 'vitest';
import { replayLog, replayOnto } from '../../src/engine/replay';
import { SWITCH_BOARDS } from '../../src/switch/boards';
import { BUTTON, HINT, SwitchMachine, type MachineEvent } from '../../src/switch/machine';
import { FORKS, TIMING, type SwitchDef } from '../../src/switch/rules';

const [warmUp, real, twist] = SWITCH_BOARDS as [SwitchDef, SwitchDef, SwitchDef];
const run = (game: SwitchMachine, ticks: number): MachineEvent[] => Array.from({ length: ticks }, () => game.step()).flat();
function finish(game: SwitchMachine): MachineEvent[] {
  const events: MachineEvent[] = [];
  for (let i = 0; i < 1000 && game.phase !== 'set' && game.phase !== 'won'; i++) events.push(...game.step());
  return events;
}
function solve(game: SwitchMachine): void {
  for (const fork of FORKS) for (let taps = 0; game.program[fork] !== game.board.solution[fork]; taps++) {
    if (taps > 3) throw new Error('A setting is at most three taps away');
    expect(game.tap(fork)).toBe('set');
  }
}

describe('switch machine play', () => {
  it.each(SWITCH_BOARDS)('$id is won by its answer, with 24 landings, and only then', (board) => {
    const game = new SwitchMachine(board);
    solve(game);
    expect(game.tap(BUTTON)).toBe('started');
    const events = finish(game);
    expect(game.phase).toBe('won');
    expect(events.filter((event) => event.type === 'land')).toHaveLength(24);
    expect(events.at(-1)).toEqual({ type: 'won' });
    expect(game.sorted).toBe(8);
    expect(game.runs).toBe(1);
    expect(game.tap(BUTTON)).toBe('refused');
    expect(game.tap(0)).toBe('refused');
  });

  it('stops a wrong run, shows it, runs it back and keeps the settings and the mark', () => {
    const game = new SwitchMachine(warmUp);
    game.tap(BUTTON);
    const { failure } = game.plan;
    const events = run(game, game.plan.end);
    expect(events.at(-1)).toEqual({ type: 'wrong' });
    expect(game.phase).toBe('stop');
    expect(game.mark).toEqual(failure);
    run(game, TIMING.show);
    expect(game.phase).toBe('back');
    let last = game.clock;
    while (game.phase === 'back') { game.step(); expect(game.clock).toBeLessThanOrEqual(last); last = game.clock; }
    expect(game).toMatchObject({ phase: 'set', clock: 0, mark: failure, runs: 1 });
    expect(game.program).toEqual(warmUp.start);
    game.tap(0);
    expect(game.mark).toBeNull();
  });

  it('answers the next tap at once while a mistake is on show or running back', () => {
    for (const after of [0, 10, TIMING.show + 5]) {
      const fork = new SwitchMachine(real);
      fork.tap(BUTTON);
      run(fork, fork.plan.end + after);
      expect(fork.tap(1)).toBe('set');
      expect(fork).toMatchObject({ phase: 'set', clock: 0 });
      const button = new SwitchMachine(real);
      button.tap(BUTTON);
      run(button, button.plan.end + after);
      expect(button.tap(BUTTON), 'one press is a new run').toBe('started');
      expect(button).toMatchObject({ phase: 'run', clock: 0, mark: null, runs: 1 });
    }
  });

  it('locks the forks while marbles roll, and a second press stops the run', () => {
    const game = new SwitchMachine(real);
    game.tap(BUTTON);
    run(game, 20);
    const before = game.fingerprint();
    expect(game.tap(0)).toBe('refused');
    expect(game.fingerprint()).toBe(before);
    expect(game.tap(BUTTON)).toBe('put-away');
    expect(game.phase).toBe('back');
    game.step();
    expect(game.tap(BUTTON), 'also while the stopped run goes back').toBe('started');
    run(game, 20);
    game.tap(BUTTON);
    finish(game);
    expect(game).toMatchObject({ phase: 'set', clock: 0, mark: null });
  });

  it('counts programs, not presses: watching the same one again is free', () => {
    const game = new SwitchMachine(real);
    game.tap(BUTTON); finish(game);
    game.tap(BUTTON); finish(game);
    expect(game.runs).toBe(1);
    game.tap(0);
    game.tap(BUTTON); finish(game);
    expect(game.runs).toBe(2);
  });

  it('leaves pinned forks alone and lets them work', () => {
    const game = new SwitchMachine(warmUp);
    expect([game.tap(1), game.tap(2)]).toEqual(['refused', 'refused']);
    expect(game.actions).toEqual([]);
    solve(game);
    game.tap(BUTTON);
    const sides = new Set<number>();
    while (game.phase === 'run') { game.step(); sides.add(game.side(2)); }
    expect([...sides].sort()).toEqual([0, 1]);
  });

  it('sets and pins the first wrong fork on a hint, and undo takes both back', () => {
    const game = new SwitchMachine(real), start = game.snapshot();
    expect(game.tap(HINT)).toBe('set');
    expect(game.program[0]).toBe(real.solution[0]);
    expect(game.pinned(0)).toBe(true);
    expect(game.tap(0)).toBe('refused');
    expect(game.undo()).toBe(true);
    expect(game.snapshot()).toEqual(start);
    for (let i = 0; i < 4; i++) game.tap(HINT);
    expect(game.program).toEqual(real.solution);
    expect(game.tap(HINT)).toBe('refused');
  });

  it('undoes the last change across runs, also in the middle of one and after the win', () => {
    const game = new SwitchMachine(twist);
    expect(game.undo()).toBe(false);
    game.tap(0);
    const program = game.program;
    game.tap(1); game.tap(BUTTON); run(game, 30);
    expect(game.undo()).toBe(true);
    expect(game).toMatchObject({ program, phase: 'set', clock: 0, runs: 1 });
    solve(game); game.tap(BUTTON); finish(game);
    expect(game.phase).toBe('won');
    expect(game.undo()).toBe(true);
    expect(game.phase).toBe('set');
    expect(game.program).not.toEqual(twist.solution);
  });

  it('replays to the same state from its log, whatever was tapped and when', () => {
    for (const board of SWITCH_BOARDS) for (let seed = 1; seed <= 12; seed++) {
      const game = new SwitchMachine(board);
      let value = seed * 7919;
      const next = (limit: number): number => { value = (value * 1103515245 + 12345) % 2147483648; return Math.floor(value / 65536) % limit; };
      for (let i = 0; i < 60; i++) {
        const choice = next(8);
        if (choice === 7) game.undo(); else if (choice === 6) game.tap(BUTTON); else game.tap(choice);
        run(game, next(150));
      }
      const copy = new SwitchMachine(board);
      replayOnto(copy, replayLog(board.id, game));
      expect(copy.fingerprint()).toBe(game.fingerprint());
      expect(copy.snapshot()).toEqual(game.snapshot());
      expect(copy.actions).toEqual(game.actions);
    }
  });

  it('starts over exactly: a new machine is the state a restart returns to', () => {
    const game = new SwitchMachine(real);
    for (const fork of FORKS) game.tap(fork);
    while (game.canUndo) game.undo();
    expect(game.snapshot()).toEqual(new SwitchMachine(real).snapshot());
  });
});
