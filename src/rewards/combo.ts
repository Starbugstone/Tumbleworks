/**
 * How long a chain waits for the next finish, in simulation seconds. Funnel Sort boxes finish a median 0.8 s apart, so a
 * longer window would chain every calm win; lorries take several seconds each.
 */
export const CHAIN_SECONDS = { funnel: 0.7, loop: 4 } as const;

/** Finishes that follow each other closely, for the counter pill and the pitch of the finish. Presentation only: rules never see it. */
export class Combo {
  /** Finishes in the current streak. The first one only opens the window. */
  count = 0;
  private last = 0;

  /** `window` is in the units of the `now` passed below: simulation seconds, or accepted moves where the game has no clock. */
  constructor(private readonly window: number) {}

  /** Another container is finished; returns how many finishes it follows, 0 for a lone one. */
  finish(now: number): number {
    this.count = this.alive(now) ? this.count + 1 : 1;
    this.last = now;
    return this.count - 1;
  }

  /** A finish now would still link: the end of the window counts, so the second move after a finish does too. */
  alive(now: number): boolean { return this.count > 0 && now - this.last <= this.window + 1e-6; } // seconds made of ticks carry rounding
  /** How much of the window is left, from 1 to 0. */
  left(now: number): number { return this.alive(now) ? 1 - (now - this.last) / this.window : 0; }
  clear(): void { this.count = 0; }
}
