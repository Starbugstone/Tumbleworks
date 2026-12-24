import type { KeyValueStore } from 'playgama-consent';
import { stored } from './choice';

export const LAST_KEY = 'tumbleworks.breaks.preview.last';
export const GAP_MS = 10 * 60 * 1000;
/** Stops 1 to 3 introduce the games: nothing is asked or offered there. */
export const FIRST_STOP = 3;
/** At least one stop without an offer between two. */
const STOPS_BETWEEN = 1;

/** When a stop may carry an offer. The ten minutes survive a reload; the stops count again from each page load. */
export class Pace {
  private since = 0;
  private declined = false;

  constructor(private readonly storage: KeyValueStore | null, private readonly everyStop: boolean, private readonly now: () => number = Date.now) {}

  /** `stop` counts from zero. The first stop is the tutorial, for testers too. */
  past(stop: number): boolean { return stop >= (this.everyStop ? 1 : FIRST_STOP); }

  /** Counts a finished stop, and says whether it may carry an offer. */
  due(): boolean {
    if (this.declined) return false;
    if (this.everyStop) return true;
    const rested = this.since++ >= STOPS_BETWEEN;
    if (!rested || this.elapsed() < GAP_MS) return false;
    this.since = 0;
    return true;
  }

  /** Starts the ten minutes. False when another tab just did, or when they cannot be kept: such a break never opens. */
  begin(): boolean { return (this.everyStop || this.elapsed() >= GAP_MS) && this.mark(); }

  /** "Not now" holds for the rest of the visit. */
  decline(): void { this.declined = true; }

  private mark(): boolean { return stored(this.storage, LAST_KEY, String(this.now())); }

  /** A time from a clock set ahead starts again as now, so it always runs out. */
  private elapsed(): number {
    let last = 0;
    try { last = Number(this.storage?.getItem(LAST_KEY)) || 0; } catch { return 0; }
    const elapsed = this.now() - last;
    if (elapsed < 0) this.mark();
    return Math.max(0, elapsed);
  }
}
