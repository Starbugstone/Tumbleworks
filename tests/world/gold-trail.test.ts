import { describe, expect, it } from 'vitest';
import { campaignBuilt, GoldTrail } from '../../src/world/gold-trail';
import { worldProgress } from '../../src/world/progression';

const levels = Array.from({ length: 20 }, (_, round) => ['conveyor', 'loop', 'tube'].map(kind => ({ id: `${kind}-${round}`, kind }))).flat();
const built = worldProgress(levels, new Set(levels.map(level => level.id)));
const [first, second] = [built.chapters[0]!, built.chapters[1]!];
const gold = (missing: Record<string, number>) => (id: string): number => missing[id] ?? 3;

describe('the gold trail', () => {
  it('waits for the last stop of the campaign, whatever order it was built in', () => {
    expect(campaignBuilt(built)).toBe(true);
    expect(campaignBuilt(worldProgress(levels, new Set(levels.slice(1).map(level => level.id))))).toBe(false);
  });

  it('goes to the exact puzzle: two marbles before one, then campaign order', () => {
    const trail = new GoldTrail();
    expect(trail.next(second, gold({ 'conveyor-10': 1, 'tube-14': 2, 'loop-12': 2 }))).toMatchObject({ index: 37, gold: 2, level: { id: 'loop-12' } });
    expect(trail.next(second, gold({ 'tube-14': 1, 'loop-19': 1 }))).toMatchObject({ index: 44, level: { id: 'tube-14' } });
    expect(trail.next(second, gold({ 'conveyor-0': 1 }))).toBeNull();
  });

  it('lets a puzzle just tried step aside until the others have had their turn', () => {
    const trail = new GoldTrail(), missing = gold({ 'loop-2': 2, 'tube-3': 2, 'conveyor-5': 1 }), order: string[] = [];
    for (let turn = 0; turn < 7; turn++) {
      const goal = trail.next(first, missing)!;
      expect(trail.next(first, missing)).toEqual(goal); // looking is not trying
      order.push(goal.level.id); trail.take(goal, first);
    }
    expect(order).toEqual(['loop-2', 'tube-3', 'conveyor-5', 'loop-2', 'tube-3', 'conveyor-5', 'loop-2']);
  });

  it('keeps one island’s turns apart from another’s, and ends when the last marble is in', () => {
    const trail = new GoldTrail(), missing = gold({ 'loop-2': 2, 'loop-12': 2 });
    trail.take(trail.next(first, missing)!, first);
    expect(trail.next(second, missing)!.level.id).toBe('loop-12');
    trail.take(trail.next(second, missing)!, second);
    expect(trail.next(first, missing)!.level.id).toBe('loop-2');
    expect(trail.next(first, gold({}))).toBeNull();
  });
});
