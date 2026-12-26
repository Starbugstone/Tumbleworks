import { beforeAll, expect, it } from 'vitest';
import { longestChain, playRun, windowOf, winsNeeded, type Run } from '../../scripts/gold-targets';
import { initPhysics } from '../../src/machine/machine';
import { PLAY_ORDER } from '../../src/play-order';
import { targetFor } from '../../src/rewards/gold';
import recorded from './chain-runs.json';

/** Wins recorded by scripts/gold-targets.ts: those that reach the target first, the one with the shortest best chain last. */
const RUNS = recorded as unknown as Record<string, readonly Run[]>;

/** Every recorded win has the same best chain on these levels past round 10, so their target cannot tell the wins apart. */
const SAME_CHAIN: readonly string[] = [
  'board-88',
  'loop-47', 'loop-55', 'loop-56', 'loop-60', 'loop-63', 'loop-64', 'loop-65', 'loop-73', 'loop-74', 'loop-79', 'loop-81',
  'loop-82', 'loop-84', 'loop-90', 'loop-93', 'loop-95', 'loop-97', 'loop-99', 'loop-101', 'loop-106', 'loop-109', 'loop-112',
  'loop-115', 'loop-117', 'loop-118', 'loop-123', 'loop-124', 'loop-128', 'loop-130', 'loop-131', 'loop-133', 'loop-135',
];
/** Only one recorded win beats the calmest here. A target two wins reach comes before one that is not automatic. */
const ONE_BETTER_WIN: readonly string[] = ['board-49', 'board-57', 'board-62', 'board-86', 'board-124'];
export const AUTOMATIC = [...SAME_CHAIN, ...ONE_BETTER_WIN];

/** Split over several files so that vitest plays the physical boards side by side. */
export function checkTargets(ids: readonly string[]): void {
  beforeAll(initPhysics);
  it.each(ids)('%s asks for a chain that recorded wins reach', (id) => {
    const wins = RUNS[id]!.map((run) => playRun(id, run)), target = targetFor(id)!;
    expect(wins.map((win) => win.status)).toEqual(wins.map(() => 'won'));
    const chains = wins.map((win) => longestChain(win.finishes, windowOf(id)));
    expect(chains.filter((chain) => chain >= target).length).toBeGreaterThanOrEqual(winsNeeded(id));
    expect(target).toBeLessThanOrEqual(6);
    const past = [PLAY_ORDER.conveyor, PLAY_ORDER.loop].some((order) => (order as readonly string[]).indexOf(id) >= 10);
    if (past) expect(chains.at(-1)! >= target, 'automatic').toBe(AUTOMATIC.includes(id));
  }, 60_000);
}
