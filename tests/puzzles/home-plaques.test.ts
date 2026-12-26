import { describe, expect, it } from 'vitest';
import { CAMPAIGN } from '../../src/campaign';
import { homePlaques } from '../../src/puzzles/home-plaques';
import { TUBE_BOARDS } from '../../src/puzzles/levels';
import { TUBE_211 } from '../../src/puzzles/variety-boards';

describe('home plaques', () => {
  it('mark only the tall home in tube-211, with red', () => {
    const plaques = homePlaques(TUBE_211);
    expect(plaques.filter((colors) => colors.length)).toEqual([['red']]);
    expect(TUBE_211.containers![plaques.findIndex((colors) => colors.length)]!.capacity).toBe(6);
  });
  it('first appear on the campaign with the mixed-height lesson, and only on homes of another size', () => {
    const boards = CAMPAIGN.flatMap((level) => TUBE_BOARDS.filter((board) => board.id === level.id));
    const marked = boards.filter((board) => homePlaques(board).flat().length);
    expect(marked[0]!.id).toBe('tube-114');
    expect(marked.map((board) => board.id)).toEqual(boards.filter((board) => board.colorCapacities).map((board) => board.id));
    for (const board of marked) homePlaques(board).forEach((colors, index) => {
      if (colors.length) expect(board.containers![index]!.capacity, board.id).not.toBe(board.capacity);
    });
  });
  it('never stack more than two on one home', () => {
    for (const board of TUBE_BOARDS) for (const colors of homePlaques(board)) expect(colors.length, board.id).toBeLessThanOrEqual(2);
  });
});
