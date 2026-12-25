/** A poured marble flicks up out of its tube, arcs over the rims between and drops into its destination. */
const LIFT_END = .24;
const CROSSING = 1 - 2 * LIFT_END;
/** How far the arc rises above the height that already clears every rim on its way: more for a longer pour. */
export const arcHeight = (distance: number): number => Math.min(.25 * distance, .35 + .08 * distance);

/** A loaded marble stretches to .54 and the torus stands .07 above its centre. */
export const RIM_CLEARANCE = .76;

/** Seconds one marble takes to cover a distance on the deck. */
export const flightSeconds = (distance: number): number => .27 + .016 * distance;

/** The next marble of a chain leaves once the one before it is a marble's width ahead, even on the slowest stretch of the path. */
export const chainSeconds = (distance: number): number =>
  1.18 * CROSSING * flightSeconds(distance) / Math.min(distance, 4 * arcHeight(distance));

export function rackFlightAcross(u: number): number {
  return Math.max(0, Math.min(1, (u - LIFT_END) / CROSSING));
}

export function rackFlightY(from: number, to: number, clearance: number, u: number, arc: number): number {
  const crossing = Math.max(from, to, clearance);
  if (u > LIFT_END && u < 1 - LIFT_END) {
    const t = (u - LIFT_END) / CROSSING;
    return crossing + arc * 4 * t * (1 - t);
  }
  // Both ends meet the arc at its own slope, so nothing hangs at the corner.
  const s = Math.max(0, u < .5 ? u : 1 - u) / LIFT_END, base = u < .5 ? from : to, rise = crossing - base;
  const slope = rise > 0 ? Math.min(2, 4 * arc * LIFT_END / CROSSING / rise) : 0;
  return base + rise * ((2 - slope) * s + (slope - 1) * s * s);
}
