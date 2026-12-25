import { describe, expect, it } from 'vitest';
import { encodePars } from '../../scripts/gold-par';
import { CAMPAIGN, PLAY_ORDER } from '../../src/campaign';
import { TUBE_BOARDS } from '../../src/puzzles/levels';
import { solveTube, TubeRules } from '../../src/puzzles/rules';
import { Attempt, parFor } from '../../src/rewards/gold';
import { WORKSHOP_LEVELS } from '../../src/workshop';

it('gives every registered level and Workshop project a target', () => {
  const missing = [...CAMPAIGN, ...WORKSHOP_LEVELS].filter((level) => !((parFor(level.id) ?? 0) > 0)).map((level) => level.id);
  expect(missing).toEqual([]);
  expect(parFor('board-3')).toBeUndefined();
});

it('writes runs of neighbouring IDs once', () => {
  expect(encodePars([{ id: 'loop-7', par: 9 }, { id: 'board-2', par: 14 }, { id: 'board-1', par: 15 }, { id: 'board-4', par: 13 }])).toBe('board-1 15 14\nboard-4 13\nloop-7 9');
});

describe('Tube Sort targets', () => {
  it.each(PLAY_ORDER.tube)('%s allows the shortest known solution and a few moves more', (id) => {
    const board = TUBE_BOARDS.find((candidate) => candidate.id === id)!;
    const shortest = Math.min(board.solution.length, solveTube(board, new TubeRules(board).state)?.length ?? Infinity);
    expect(parFor(id)).toBe(shortest + Math.max(1, Math.round(0.15 * shortest)));
    const rules = new TubeRules(board), attempt = new Attempt(rules.actions, 0);
    for (const move of board.solution) { rules.move(move.from, move.to); attempt.observe(rules.state.moves); }
    expect(rules.status).toBe('won');
    expect(attempt.gold(parFor(id))).toBe(3);
  }, 30_000);
});
