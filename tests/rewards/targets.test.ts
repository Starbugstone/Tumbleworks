import { describe, expect, it } from 'vitest';
import { chainTarget, encodeTargets } from '../../scripts/gold-targets';
import { CAMPAIGN, PLAY_ORDER } from '../../src/campaign';
import { TUBE_BOARDS } from '../../src/puzzles/levels';
import { solveTube, TubeRules } from '../../src/puzzles/rules';
import { Attempt, targetFor } from '../../src/rewards/gold';
import { WORKSHOP_LEVELS } from '../../src/workshop';
import { AUTOMATIC } from './target-fixture';

it('gives every registered level and Workshop project a target', () => {
  const missing = [...CAMPAIGN, ...WORKSHOP_LEVELS].filter((level) => !((targetFor(level.id) ?? 0) > 0)).map((level) => level.id);
  expect(missing).toEqual([]);
  expect(targetFor('board-3')).toBeUndefined();
});

it('writes runs of neighbouring IDs once', () => {
  expect(encodeTargets([{ id: 'loop-7', target: 9 }, { id: 'board-2', target: 14 }, { id: 'board-1', target: 15 }, { id: 'board-4', target: 13 }])).toBe('board-1 15 14\nboard-4 13\nloop-7 9');
});

it('asks for one link less than the longest chain, or the longest itself where every win reaches that one', () => {
  expect(chainTarget([8, 5, 3], 2)).toBe(5);
  expect(chainTarget([9, 9, 3], 2)).toBe(6);
  expect(chainTarget([5, 4, 2], 2)).toBe(4);
  expect(chainTarget([6, 3, 3], 2)).toBe(3);
  expect(chainTarget([4, 2], 1)).toBe(3);
  expect(chainTarget([3, 2, 2], 1)).toBe(3);
  expect(chainTarget([3, 3], 1)).toBe(3);
  expect(chainTarget([1, 1], 1)).toBe(1);
});

it('leaves the third marble to be earned on most conveyor levels past round 10', () => {
  const late = [...PLAY_ORDER.conveyor.slice(10), ...PLAY_ORDER.loop.slice(10)];
  expect(AUTOMATIC.filter((id) => !(late as readonly string[]).includes(id))).toEqual([]);
  expect(AUTOMATIC.length / late.length).toBeLessThan(0.25);
});

describe('Tube Sort targets', () => {
  it.each(PLAY_ORDER.tube)('%s allows the shortest known solution and a few moves more', (id) => {
    const board = TUBE_BOARDS.find((candidate) => candidate.id === id)!;
    const shortest = Math.min(board.solution.length, solveTube(board, new TubeRules(board).state)?.length ?? Infinity);
    expect(targetFor(id)).toBe(shortest + Math.max(1, Math.round(0.15 * shortest)));
    const rules = new TubeRules(board), attempt = new Attempt(rules.actions, targetFor(id), true);
    for (const move of board.solution) { rules.move(move.from, move.to); attempt.observe(rules.state.moves); }
    expect(rules.status).toBe('won');
    expect(attempt.gold).toBe(3);
  }, 30_000);
});
