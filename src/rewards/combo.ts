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
  alive(now: number): boolean { return this.count > 0 && now - this.last <= this.window; }
  /** How much of the window is left, from 1 to 0. */
  left(now: number): number { return this.alive(now) ? 1 - (now - this.last) / this.window : 0; }
  clear(): void { this.count = 0; }
}
