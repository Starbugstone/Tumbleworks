/** The great dial of Starwatch Terrace: one measured star shared by its ground, its paint and its machine. */
export const STAR = {
  /** The socket: the marble's resting place is the star's centre. */
  centre: [1.7, 1.4],
  /** Corner radius of the ten-sided pool, and the paved hub in its middle. */
  pool: 8.1,
  hub: 1.75,
  water: .12,
  tongue: .44,
  terrace: .72,
} as const;

export interface StarPoint {
  /** Bearing in degrees, measured from +x towards the far side, as `heading` does. */
  readonly bearing: number;
  readonly inner: number;
  readonly shoulder: number;
  readonly tip: number;
  readonly halfWidth: number;
}
/**
 * One point per stop. The first build lays the point beside the tongue and each later one the next
 * round the dial, so the star closes on its longest point, due north, at the release gantry.
 */
export function starPoint(stop: number): StarPoint {
  const bearing = 126 + 36 * stop, north = stop === 9;
  return stop % 2 ? { bearing, inner: 1.98, shoulder: 3.05, tip: north ? 7.72 : stop === 1 ? 7.5 : 6.75, halfWidth: .92 }
    : { bearing, inner: 1.98, shoulder: 2.75, tip: 4.75, halfWidth: .70 };
}

/** A regular ten-sided outline with a corner due north. */
export const decagon = (centre: readonly [number, number], radius: number): readonly (readonly [number, number])[] =>
  Array.from({ length: 10 }, (_, i) => {
    const angle = (90 + 36 * i) * Math.PI / 180;
    return [centre[0] + radius * Math.cos(angle), centre[1] - radius * Math.sin(angle)] as const;
  });
