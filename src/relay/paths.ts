import { hypot } from '../engine/exact-math';
import { FIRST, GUTTER, gutterY, rackPoint, SPOUT, STEP, TOP_SLOT, tubeX, type Point } from './layout';
import { CAPACITY } from './rules';

/** In a turn, a file of marbles is drawn out this much, so the short way across the bend is still a marble wide. */
const ACROSS = { bend: 0.46, drawnOut: 1.16 }, DOWN = { bend: 0.62, drawnOut: 1.3 };
const GRAIN = 0.05;

/**
 * A way through the machine, measured in the file's own length: marbles one `STEP` apart on it never meet, straight or
 * round a bend. A group therefore moves as one rigid file, and only the way itself has to be clear.
 */
export class Way {
  private readonly at: Point[] = [];
  readonly length: number;

  /** A corner in `sharp` turns too little to need rounding, and leaves its neighbours all the room. */
  constructor(corners: readonly Point[], { bend, drawnOut }: { readonly bend: number; readonly drawnOut: number }, sharp = -1) {
    const dense: { point: Point; straight: boolean }[] = [];
    corners.forEach((corner, index) => {
      const before = corners[index - 1], after = corners[index + 1];
      if (!before || !after || index === sharp) { dense.push({ point: corner, straight: true }); return; }
      const back = hypot(before.x - corner.x, before.y - corner.y, before.z - corner.z), on = hypot(after.x - corner.x, after.y - corner.y, after.z - corner.z);
      const cut = Math.min(bend, back * (index === 1 || index - 1 === sharp ? 1 : 0.5), on * (index === corners.length - 2 ? 1 : 0.5));
      for (let step = 0; step <= 16; step++) {
        const t = step / 16, a = (1 - t) * (1 - t) * cut / back, b = t * t * cut / on;
        dense.push({ straight: false, point: {
          x: corner.x + (before.x - corner.x) * a + (after.x - corner.x) * b,
          y: corner.y + (before.y - corner.y) * a + (after.y - corner.y) * b,
          z: corner.z + (before.z - corner.z) * a + (after.z - corner.z) * b,
        } });
      }
    });
    // Even steps along the file: a bend and everything between two bends is drawn out, the tube at either end is not.
    let total = 0, next = 0;
    const first = 1, last = dense.length - 2;
    for (let index = 1; index < dense.length; index++) {
      const from = dense[index - 1]!.point, to = dense[index]!.point, far = hypot(to.x - from.x, to.y - from.y, to.z - from.z);
      const long = far / (index <= first || index > last ? 1 : drawnOut);
      while (long > 0 && next <= total + long) {
        const t = (next - total) / long;
        this.at.push({ x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t, z: from.z + (to.z - from.z) * t });
        next += GRAIN;
      }
      total += long;
    }
    this.length = total;
    this.at.push(dense.at(-1)!.point);
  }

  /** How far along it is the place nearest to a point. */
  nearest(point: Point): number {
    let best = Infinity, at = 0;
    this.at.forEach((each, index) => { const far = hypot(each.x - point.x, each.y - point.y, each.z - point.z); if (far < best) { best = far; at = index; } });
    return Math.min(at * GRAIN, this.length);
  }

  /** Before its start and past its end a way goes straight on. */
  point(distance: number, into: Point): Point {
    const place = Math.max(0, Math.min(this.at.length - 2, Math.floor(distance / GRAIN)));
    const from = this.at[place]!, to = this.at[place + 1]!, span = place === this.at.length - 2 ? Math.max(1e-6, this.length - place * GRAIN) : GRAIN;
    const t = (distance - place * GRAIN) / span;
    into.x = from.x + (to.x - from.x) * t; into.y = from.y + (to.y - from.y) * t; into.z = from.z + (to.z - from.z) * t;
    return into;
  }
}

/** How far out of the rack a marble travels to pass in front of lids and tubes, and how high above the mouths. */
export const PASS = { along: 4.41, out: 1.02 } as const;
const seat = (tube: number, slot: number): Point => rackPoint(tubeX(tube), FIRST + slot * STEP, 0);
const across: Way[][] = [], down: Way[] = [], out: Way[] = [];

/** From the lowest place of one tube, out of its mouth, over the front of the rack and down to the lowest place of another. */
export function acrossWay(from: number, to: number): Way {
  const a = tubeX(from), b = tubeX(to), arch = 0.1 * Math.abs(to - from);
  return (across[from] ??= [])[to] ??= new Way([
    seat(from, 0), rackPoint(a, PASS.along, 0), rackPoint(a, PASS.along, PASS.out), rackPoint((a + b) / 2, PASS.along + arch, PASS.out + arch),
    rackPoint(b, PASS.along, PASS.out), rackPoint(b, PASS.along, 0), seat(to, 0),
  ], ACROSS);
}

/** The hand is held this far out of the rack: in front of every flight. */
export const HAND_OUT = 2.2;
/** Room for a whole tube of marbles hanging from the hand. */
const HANG_LENGTH = CAPACITY * STEP * ACROSS.drawnOut, HANG_END = PASS.along - HANG_LENGTH;
/**
 * From the lowest place of a tube into the player's hand: out of the mouth, straight on until it is in front of everything,
 * and down past its own tube, where a group hangs as it will from the finger.
 */
export const outWay = (tube: number): Way => out[tube] ??= new Way([seat(tube, 0), ...[[PASS.along, 0], [PASS.along, HAND_OUT], [HANG_END, HAND_OUT], [HANG_END - 0.1, HAND_OUT]].map(([along, reach]) => rackPoint(tubeX(tube), along!, reach!))], ACROSS);
/** File length along that way from which a marble is round the last bend, and the drawn room between two there. */
export const OUT_AT = PASS.along - FIRST + (HAND_OUT + ACROSS.bend) / ACROSS.drawnOut + 0.1, HANGING = STEP * ACROSS.drawnOut;

/**
 * From the player's hand into a tube. A group hangs down from `top`, and goes on straight up until all of the bend lies ahead
 * of it. In front of the mouth it turns in: from there on this is the way every file takes.
 */
export function handWay(top: Point, to: number): Way {
  const x = tubeX(to), hung = (up: number): Point => ({ x: top.x, y: top.y + up * Math.SQRT1_2, z: top.z - up * Math.SQRT1_2 });
  return new Way([hung(-HANG_LENGTH - 0.1), hung(-HANG_LENGTH), hung(ACROSS.bend), rackPoint(x, PASS.along, Math.abs(top.x - x) < 0.6 ? 1.6 : HAND_OUT), rackPoint(x, PASS.along, 0), seat(to, 0)], ACROSS);
}
/** File length along that way at which the marble in the hand hangs. */
export const HUNG = (HANG_LENGTH + 0.1) / ACROSS.drawnOut;
/** File length from this far in front of a mouth, clear of every flight, down to the tube's lowest place. */
export const FRONT_OF_MOUTH = PASS.along - FIRST + (PASS.out + 1.15) / ACROSS.drawnOut;

/** From the top place of a tube down through its gate, along the gutter and over the dish, where physics takes over. */
export function downWay(tube: number): Way {
  const x = tubeX(tube), side = Math.sign(x), end = side * GUTTER.end;
  const far = Math.abs(x) - GUTTER.end > 0.5;
  return down[tube] ??= new Way([
    seat(tube, TOP_SLOT), rackPoint(x, 0.05, 0),
    ...(far ? [{ x, y: gutterY(x), z: GUTTER.z }, { x: end, y: GUTTER.y, z: GUTTER.z }] : [{ x: (x + end) / 2, y: GUTTER.y + 0.02, z: GUTTER.z - 0.05 }]),
    { x: end, y: GUTTER.y - 0.02, z: -1.86 }, { x: end, y: SPOUT.y, z: SPOUT.z },
  ], DOWN, 1);
}
