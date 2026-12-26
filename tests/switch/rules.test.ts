import { describe, expect, it } from 'vitest';
import { SWITCH_BOARDS, REJECTED } from '../../src/switch/boards';
import { alternates, capacityOf, delivered, EXITS, FORKS, GROUP, JARS, nextSetting, planRun, reaches, sideOf, TIMING, type Program, type SwitchDef } from '../../src/switch/rules';
import { COLORS } from '../../src/view/art';

const SETTINGS = ['L', 'l', 'r', 'R'] as const;
const PROGRAMS: Program[] = SETTINGS.flatMap((a) => SETTINGS.flatMap((b) => SETTINGS.flatMap((c) => SETTINGS.map((d): Program => [a, b, c, d]))));
const allowed = (board: SwitchDef): Program[] => PROGRAMS.filter((program) => board.pinned.every((fork) => program[fork] === board.solution[fork]));
const [warmUp, real, twist] = SWITCH_BOARDS as [SwitchDef, SwitchDef, SwitchDef];

/** Follows the ring and nothing else: one tap on the ringed fork, then the button. */
function ringBot(board: SwitchDef, start: Program = board.start): number {
  const program = [...start] as [...Program];
  for (let runs = 1; runs <= 60; runs++) {
    const { failure } = planRun(program, board.delivery);
    if (!failure) return runs;
    expect(board.pinned, 'a ring asks for a fork the player may set').not.toContain(failure.fork);
    program[failure.fork] = nextSetting(program[failure.fork]);
  }
  return Infinity;
}

describe('switch machine rules', () => {
  it('moves through the four settings one property at a time', () => {
    expect(['L', 'l', 'r', 'R'].map((setting) => nextSetting(setting as Program[number]))).toEqual(['l', 'r', 'R', 'L']);
    expect([0, 1, 2, 3].map((n) => sideOf('l', n))).toEqual([0, 1, 0, 1]);
    expect([0, 1, 2, 3].map((n) => sideOf('r', n))).toEqual([1, 0, 1, 0]);
    expect([0, 1, 2].map((n) => [sideOf('L', n), sideOf('R', n)])).toEqual([[0, 1], [0, 1], [0, 1]]);
  });

  it('delivers what each solution was written for', () => {
    expect(SWITCH_BOARDS.map((board) => [board.id, board.solution.join(''), board.delivery.join('')])).toEqual([
      ['switch-1', 'lLrl', 'adabadac'], ['switch-2', 'rLlr', 'cadabada'], ['switch-3', 'rllr', 'cadbcadb'],
    ]);
    for (const board of SWITCH_BOARDS) expect(delivered(board.solution, board.delivery)).toEqual(board.delivery);
  });

  it.each(SWITCH_BOARDS)('$id has one answer, and it is not one of the eight that mislead', (board) => {
    const winners = allowed(board).filter((program) => planRun(program, board.delivery).failure === null);
    expect(winners.map((program) => program.join(''))).toEqual([board.solution.join('')]);
    expect(REJECTED).not.toContain(board.solution.join(''));
  });

  it('has 32 deliveries with one answer that fill all four jars, the eight rejected ones among them', () => {
    const answers = new Map<string, string[]>();
    const eight = ['a', 'a', 'a', 'a', 'a', 'a', 'a', 'a'] as const;
    for (const program of PROGRAMS) {
      const key = delivered(program, eight).join('');
      answers.set(key, [...answers.get(key) ?? [], program.join('')]);
    }
    const unique = [...answers].filter(([key, programs]) => programs.length === 1 && new Set(key).size === 4).map(([, [program]]) => program!);
    expect(unique).toHaveLength(32);
    expect(REJECTED.filter((program) => !unique.includes(program))).toEqual([]);
  });

  it.each(SWITCH_BOARDS)('$id starts every fork the player can set away from its answer', (board) => {
    for (const fork of FORKS) {
      if (board.pinned.includes(fork)) expect(board.start[fork]).toBe(board.solution[fork]);
      else expect(board.start[fork]).not.toBe(board.solution[fork]);
    }
  });

  it.each(SWITCH_BOARDS)('$id is no trap: following only the ring wins from every program', (board) => {
    for (const program of allowed(board)) expect(ringBot(board, program)).toBeLessThan(20);
  });

  it('asks for thought before the third gold marble on the real puzzle and the twist', () => {
    expect(SWITCH_BOARDS.map((board) => ringBot(board))).toEqual([3, 11, 11]);
    for (const board of [real, twist]) expect(ringBot(board)).toBeGreaterThan(board.runs);
  });

  it('rings a wrong fork, except where the mistake is a fork above it', () => {
    const misplaced = (board: SwitchDef) => allowed(board).filter((program) => {
      const { failure } = planRun(program, board.delivery);
      return failure && program[failure.fork] === board.solution[failure.fork];
    });
    expect(misplaced(warmUp)).toEqual([]);
    for (const board of [real, twist]) {
      expect(misplaced(board)).toHaveLength(32);
      // Then fork 0 sent a group the other way round to fork 3, which is legal so far: the cause is one fork up.
      for (const program of misplaced(board)) expect(program[0]).not.toBe(board.solution[0]);
      expect(misplaced(board), 'the first run points at a real mistake').not.toContainEqual(board.start);
    }
  });

  it('has a wrong fork on the way the lost group came, whatever the settings', () => {
    for (const board of SWITCH_BOARDS) for (const program of allowed(board)) {
      const { failure, routes } = planRun(program, board.delivery);
      if (!failure) continue;
      const way = routes[failure.group]!.passes.filter((pass) => pass.tick <= failure.tick).map((pass) => pass.fork);
      expect(way.some((fork) => program[fork] !== board.solution[fork]), program.join('')).toBe(true);
    }
  });

  it('stops at the first exit, in time, that cannot reach the jar any more', () => {
    for (const board of SWITCH_BOARDS) for (const program of allowed(board)) {
      const { failure, routes, end } = planRun(program, board.delivery);
      const lost = routes.flatMap((route, group) => route.passes.filter((pass) => !reaches(EXITS[pass.fork]![pass.side]!, board.delivery[group]!)));
      expect(failure === null).toBe(lost.length === 0);
      if (failure) {
        expect(failure.tick).toBe(Math.min(...lost.map((pass) => pass.tick)));
        expect(end - failure.tick).toBe(TIMING.halt);
      }
    }
  });

  it('keeps groups in order and apart at every fork, and a free fork still while one is on it', () => {
    for (const program of PROGRAMS) {
      const { routes, rocks } = planRun(program, twist.delivery);
      for (const fork of FORKS) {
        const ticks = routes.flatMap((route) => route.passes.filter((pass) => pass.fork === fork).map((pass) => pass.tick));
        for (let i = 1; i < ticks.length; i++) expect(ticks[i]! - ticks[i - 1]!).toBeGreaterThanOrEqual(TIMING.group);
        const tail = (GROUP - 1) * TIMING.marble;
        for (const rock of rocks[fork]!) for (const tick of ticks) expect(rock > tick + tail || rock < tick - 8).toBe(true);
        if (!alternates(program[fork])) expect(rocks[fork]).toEqual([]);
      }
    }
  });

  it('makes a full run last about six seconds', () => {
    for (const board of SWITCH_BOARDS) expect(planRun(board.solution, board.delivery).end / 60).toBeLessThan(6);
  });

  it('gives each jar exactly its marbles, in colours far apart in grey', () => {
    const light = (hex: number): number => {
      const [r, g, b] = [hex >> 16, hex >> 8 & 255, hex & 255].map((v) => { const s = v / 255; return s <= .04045 ? s / 12.92 : ((s + .055) / 1.055) ** 2.4; }) as [number, number, number];
      const y = .2126 * r + .7152 * g + .0722 * b;
      return 116 * Math.cbrt(y) - 16;
    };
    for (const board of SWITCH_BOARDS) {
      expect(board.delivery).toHaveLength(8);
      expect(JARS.reduce((sum, jar) => sum + capacityOf(board, jar), 0)).toBe(24);
      const greys = JARS.map((jar) => light(COLORS[board.colors[jar]].hex)).sort((x, y) => x - y);
      for (let i = 1; i < greys.length; i++) expect(greys[i]! - greys[i - 1]!).toBeGreaterThan(20);
    }
    expect(JARS.map((jar) => capacityOf(real, jar))).toEqual([12, 3, 3, 6]);
  });
});
