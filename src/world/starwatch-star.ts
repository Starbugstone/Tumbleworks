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
  /** The inlay's place along the point and to its left, and its size. */
  readonly stud: readonly [along: number, left: number, size: number];
}
/**
 * One point per stop. The first build lays the point beside the tongue and each later one the next
 * round the dial, so the star closes on its longest point, due north, at the release gantry.
 */
export function starPoint(stop: number): StarPoint {
  const bearing = 126 + 36 * stop, shoulder = stop % 2 ? 3.05 : 2.75;
  // The causeway crosses the ridges of the two points beside it, so their inlays sit on the open faces.
  const stud = stop === 1 ? [3.34, -.41, 1] as const : stop === 2 ? [2.98, .385, .7] as const : [shoulder, 0, 1] as const;
  return stop % 2 ? { bearing, inner: 1.98, shoulder, tip: stop === 9 ? 7.72 : stop === 1 ? 7.35 : 6.75, halfWidth: .92, stud }
    : { bearing, inner: 1.98, shoulder, tip: 4.75, halfWidth: .70, stud };
}

/** A regular ten-sided outline with a corner due north. */
export const decagon = (centre: readonly [number, number], radius: number): readonly (readonly [number, number])[] =>
  Array.from({ length: 10 }, (_, i) => {
    const angle = (90 + 36 * i) * Math.PI / 180;
    return [centre[0] + radius * Math.cos(angle), centre[1] - radius * Math.sin(angle)] as const;
  });
