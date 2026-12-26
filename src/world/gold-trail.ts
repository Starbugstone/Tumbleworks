import type { WorldChapter, WorldLevel, WorldProgress, WorldStop } from './progression';

export interface GoldGoal { readonly index: number; readonly level: WorldLevel; readonly stop: WorldStop; readonly gold: number }

/** Once every registered stop is built, the map's next goal is the gold still missing on the island in view. */
export const campaignBuilt = (progress: WorldProgress): boolean => progress.frontier >= progress.stops.length;

/**
 * Picks the puzzle to replay for gold: the nearest to three marbles first, in campaign order. A puzzle already tried
 * steps aside until the others have had a turn, so a hard one is never the only offer. Nothing here is saved.
 */
export class GoldTrail {
  private readonly tried = new Set<string>();

  next(chapter: WorldChapter, goldOf: (id: string) => number): GoldGoal | null {
    const missing = chapter.stops.flatMap(stop => stop.levels.map((level, at): GoldGoal => ({ index: stop.firstLevel + at, level, stop, gold: goldOf(level.id) })))
      .filter(goal => goal.gold < 3);
    const fresh = missing.filter(goal => !this.tried.has(goal.level.id));
    const offered = fresh.length ? fresh : missing;
    return offered.find(goal => goal.gold === 2) ?? offered[0] ?? null;
  }

  /** The player took this goal. Taking one again means the whole island has had its turn. */
  take(goal: GoldGoal, chapter: WorldChapter): void {
    if (this.tried.has(goal.level.id)) for (const level of chapter.stops.flatMap(stop => stop.levels)) this.tried.delete(level.id);
    this.tried.add(goal.level.id);
  }
}
