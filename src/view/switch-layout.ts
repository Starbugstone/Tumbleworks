import { EXITS, GROUP, TIMING, type Fork, type Jar, type Side } from '../switch/rules';

/**
 * Where everything stands on the wall, in its own plane: x right, y up, about 36 phone pixels to a unit. Every groove is
 * the space round a marble's path, so the walls cannot stand in a marble's way (`tests/switch/layout.test.ts`).
 */
export interface Flat { x: number; y: number }

export const RADIUS = 0.28;
/** Half a groove: a marble and the air on each side of it. */
export const GROOVE = 0.35;
/** The wall's face is z = 0. Grooves and jars are sunk to this. */
export const FLOOR = -0.6;
export const MARBLE_Z = FLOOR + RADIUS + 0.03;
export const WALL = { half: 5.12, top: 7.84, bottom: -7.86, panel: 4.84 } as const;

export const FORK_AT: readonly Flat[] = [{ x: 0, y: 3.55 }, { x: -2.57, y: 0.8 }, { x: 2.57, y: 0.8 }, { x: 0, y: -1.95 }];
/** A fork's beam: how far it tilts, its half length and the height of the face marbles roll on. */
export const BEAM = { tilt: 0.35, half: 0.72, top: 0.14 } as const;
export const HUB = { drop: 0.88, radius: 0.54 } as const;
/** Round a fork that lost a group: its beam and its hub together. */
export const RING = { radius: 1.12, drop: 0.34 } as const;
export const BUTTON_AT: Flat = { x: 0, y: 1.15 };

const JAR_X: Readonly<Record<Jar, number>> = { a: -3.6, b: -1.3, c: 1.3, d: 3.6 };
/** A jar's inside holds three across; every mouth is level, and a jar for fewer marbles stands on a taller foot. */
export const JAR = { half: 0.88, wall: 0.1, mouth: -3.78, row: 0.566, column: 0.575, rows: 4, foot: -7.42 } as const;
export const jarX = (jar: Jar): number => JAR_X[jar];
export const jarFloor = (capacity: number): number => JAR.mouth - 0.12 - capacity / GROUP * JAR.row;
/** Left, right, then the middle: the one in the middle never has to pass a neighbour. */
export const slotAt = (jar: Jar, capacity: number, slot: number): Flat => ({
  x: JAR_X[jar] + [-1, 1, 0][slot % GROUP]! * JAR.column,
  y: jarFloor(capacity) + RADIUS + Math.floor(slot / GROUP) * JAR.row,
});

const CUPS = 8, PITCH = 1.16, HEAP = 0.287;
export const QUEUE = { half: 4.7, top: 7.46, base: 6.58, pitch: PITCH } as const;
export const cupAt = (group: number): Flat => ({ x: (group - (CUPS - 1) / 2) * PITCH, y: QUEUE.base });
/** The run under the cups falls gently from both ends to the hole in the middle. */
export const gutter = (x: number): number => 5.02 + Math.abs(x) * 0.105;
/** Three marbles heaped in a cup. The one nearest the hole leaves first and the top one last. */
export function heapAt(group: number, marble: number): Flat {
  const cup = cupAt(group), toHole = cup.x < 0 ? 1 : -1;
  return marble === 2 ? { x: cup.x, y: cup.y + 0.494 } : { x: cup.x + (marble ? -1 : 1) * toHole * HEAP, y: cup.y };
}

/** A path with its corners rounded, resampled evenly so a place along it is one lookup. */
export class Track {
  readonly length: number;
  private readonly points: Flat[] = [];
  private static readonly STEP = 0.02;

  constructor(corners: readonly (Flat & { readonly round?: number })[]) {
    const dense: Flat[] = [corners[0]!];
    for (let i = 1; i < corners.length - 1; i++) {
      const at = corners[i]!, a = corners[i - 1]!, b = corners[i + 1]!;
      const la = Math.hypot(a.x - at.x, a.y - at.y), lb = Math.hypot(b.x - at.x, b.y - at.y);
      const ua = { x: (a.x - at.x) / la, y: (a.y - at.y) / la }, ub = { x: (b.x - at.x) / lb, y: (b.y - at.y) / lb };
      const inner = Math.acos(Math.max(-1, Math.min(1, ua.x * ub.x + ua.y * ub.y)));
      if (inner > Math.PI - 0.01) { dense.push(at); continue; }
      const radius = Math.min(at.round ?? 0.5, Math.min(la, lb) * 0.49 * Math.tan(inner / 2)), reach = radius / Math.tan(inner / 2);
      const start = { x: at.x + ua.x * reach, y: at.y + ua.y * reach }, end = { x: at.x + ub.x * reach, y: at.y + ub.y * reach };
      const mid = { x: ua.x + ub.x, y: ua.y + ub.y }, out = radius / Math.sin(inner / 2) / Math.hypot(mid.x, mid.y);
      const centre = { x: at.x + mid.x * out, y: at.y + mid.y * out };
      const from = Math.atan2(start.y - centre.y, start.x - centre.x);
      let sweep = Math.atan2(end.y - centre.y, end.x - centre.x) - from;
      if (sweep > Math.PI) sweep -= Math.PI * 2; else if (sweep < -Math.PI) sweep += Math.PI * 2;
      const steps = Math.max(3, Math.ceil(Math.abs(sweep) / 0.09));
      for (let k = 0; k <= steps; k++) dense.push({ x: centre.x + Math.cos(from + sweep * k / steps) * radius, y: centre.y + Math.sin(from + sweep * k / steps) * radius });
    }
    dense.push(corners.at(-1)!);
    let walked = 0, next = 0;
    for (let i = 1; i < dense.length; i++) {
      const a = dense[i - 1]!, b = dense[i]!, span = Math.hypot(b.x - a.x, b.y - a.y);
      for (; next <= walked + span; next += Track.STEP) {
        const t = span ? (next - walked) / span : 0;
        this.points.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
      }
      walked += span;
    }
    this.points.push(dense.at(-1)!);
    this.length = walked;
  }

  at(distance: number, into: Flat): Flat {
    const place = Math.max(0, Math.min(this.length, distance)) / Track.STEP, index = Math.min(Math.floor(place), this.points.length - 2), t = Math.min(1, place - index);
    const a = this.points[index]!, b = this.points[index + 1]!;
    into.x = a.x + (b.x - a.x) * t;
    into.y = a.y + (b.y - a.y) * t;
    return into;
  }

  /** The path as a few straight pieces, for the groove round it. */
  outline(step = 0.14): Flat[] {
    const count = Math.max(1, Math.ceil(this.length / step));
    return Array.from({ length: count + 1 }, (_, i) => this.at(this.length * i / count, { x: 0, y: 0 }));
  }
}

/** Where a marble's path meets the beam, above the pivot, and the point over it where one stretch hands over to the next. */
/** How far out a marble is carried before it turns down: past the beam's end by more than its own turn. */
const OFF = 1.04;
const LAND = (BEAM.top + RADIUS + 0.012) / Math.cos(BEAM.tilt), BEND = 0.3;
const STATION = LAND + BEND * Math.tan((Math.PI / 2 - BEAM.tilt) / 2);
const sign = (side: Side): number => side ? 1 : -1;
/** Down onto the beam and off its low end. */
const across = (fork: Fork, side: Side): (Flat & { round?: number })[] => {
  const { x, y } = FORK_AT[fork]!, off = OFF;
  return [{ x, y: y + STATION }, { x, y: y + LAND, round: BEND }, { x: x + sign(side) * off, y: y + LAND - off * Math.tan(BEAM.tilt), round: 0.4 }];
};

const tracks = new Map<string, Track>();
const track = (key: string, build: () => (Flat & { round?: number })[]): Track => {
  let found = tracks.get(key);
  if (!found) tracks.set(key, found = new Track(build()));
  return found;
};
/** Fork to fork. */
export const tierTrack = (fork: Fork, side: Side): Track => track(`tier${fork}${side}`, () => {
  const to = FORK_AT[EXITS[fork]![side] as Fork]!;
  return [...across(fork, side), { x: to.x, y: to.y + STATION + 0.62, round: 0.6 }, { x: to.x, y: to.y + STATION }];
});
/** The last fork down to a place in a jar. */
export const dropTrack = (fork: Fork, side: Side, capacity: number, slot: number): Track => track(`drop${fork}${side}${capacity}${slot}`, () => {
  const jar = EXITS[fork]![side] as Jar, x = JAR_X[jar], place = slotAt(jar, capacity, slot);
  const low = FORK_AT[fork]!.y + LAND - OFF * Math.tan(BEAM.tilt);
  const mouth = [...across(fork, side), { x, y: low - Math.max(0.3, Math.abs(x - FORK_AT[fork]!.x - sign(side) * OFF) * 1.6), round: 0.5 }];
  return place.x === x ? [...mouth, place] : [...mouth, { x, y: Math.max(JAR.mouth + 0.02, place.y + 0.42), round: 0.3 }, { x: place.x, y: place.y + 0.06, round: 0.1 }, place];
});
/** Out of the cup, along the run and down to the first fork. */
export const feedTrack = (group: number, marble: number): Track => track(`feed${group}${marble}`, () => {
  const cup = cupAt(group), rest = heapAt(group, marble), side = Math.sign(rest.x - cup.x);
  // The first rolls round its neighbour, which still lies there, and in past the edge of the cheek.
  const throat = [{ x: cup.x + side * 0.264, y: cup.y - 0.17, round: 0.3 }, { x: cup.x + side * 0.19, y: cup.y - 0.34, round: 0.3 }, { x: cup.x, y: cup.y - 0.74, round: 0.3 }];
  return [rest, ...(marble === 2 ? [] : throat), { x: cup.x, y: gutter(cup.x), round: 0.3 }, { x: 0, y: gutter(0), round: 0.32 }, { x: 0, y: FORK_AT[0]!.y + STATION }];
});

/** Speeds in units a tick. Slowest over a beam, where marbles stand closest together. */
const DIP = 0.14;
const CRUISE = tierTrack(0, 0).length / TIMING.tier, OVER_BEAM = CRUISE * (1 - DIP);
export const feedTicks = (group: number, marble: number): number => Math.round(feedTrack(group, marble).length / 0.2);
/** From rest up to speed, and slower again onto the first beam. */
export function feedPlace(group: number, marble: number, ticks: number, into: Flat): Flat {
  const path = feedTrack(group, marble), total = feedTicks(group, marble), t = Math.max(0, Math.min(1, ticks / total));
  const first = 0.45, last = OVER_BEAM * total / path.length;
  return path.at(path.length * t * (first + t * (3 - 2 * first - last + t * (first + last - 2))), into);
}
export function tierPlace(fork: Fork, side: Side, ticks: number, into: Flat): Flat {
  const path = tierTrack(fork, side), t = ticks / TIMING.tier;
  return path.at(path.length * (t - DIP * Math.sin(t * Math.PI * 2) / (Math.PI * 2)), into);
}
/** Falls faster and faster. */
export function dropPlace(fork: Fork, side: Side, capacity: number, slot: number, ticks: number, into: Flat): Flat {
  const path = dropTrack(fork, side, capacity, slot), total = fork === 3 ? TIMING.inner : TIMING.outer, t = Math.min(1, ticks / total);
  const first = Math.min(1, OVER_BEAM * total / path.length);
  return path.at(path.length * t * (first + (1 - first) * t), into);
}
