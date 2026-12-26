import { BEAM, cupAt, FORK_AT, GROOVE, gutter, HUB, JAR, jarX, QUEUE, tierTrack, dropTrack, feedTrack, type Flat } from './switch-layout';

/**
 * The hollow carved in the wall, as a distance: below 0 inside a groove, above 0 in the face. One field gives the walls,
 * their gold edging and the shade in the grooves, so rails can never cross and every junction is rounded.
 */
export interface Field { readonly columns: number; readonly rows: number; readonly step: number; readonly left: number; readonly bottom: number; readonly values: Float32Array }

const STEP = 0.075, HALF = 4.95, LOW = -7.6, HIGH = 7.65;

function toSegments(points: readonly Flat[], x: number, y: number): number {
  let best = Infinity;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!, b = points[i]!, dx = b.x - a.x, dy = b.y - a.y;
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, (a.x + dx * t - x) ** 2 + (a.y + dy * t - y) ** 2);
  }
  return Math.sqrt(best);
}
function toBox(x: number, y: number, left: number, right: number, low: number, high: number, corner: number): number {
  const dx = Math.abs(x - (left + right) / 2) - (right - left) / 2 + corner, dy = Math.abs(y - (low + high) / 2) - (high - low) / 2 + corner;
  return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - corner;
}
/** The nearer of two hollows, with a small round fillet where they meet. */
const join = (a: number, b: number, round = 0.13): number => {
  const h = Math.max(0, round - Math.abs(a - b)) / round;
  return Math.min(a, b) - h * h * round / 4;
};

/** Only the left half is measured: the machine is its own mirror image. */
export function carvedField(): Field {
  // The two that come in from the right round off the points between the grooves in the middle.
  const paths = [tierTrack(0, 0), tierTrack(0, 1), tierTrack(1, 1), tierTrack(2, 0), dropTrack(1, 0, 12, 2), dropTrack(3, 0, 12, 2)].map((path) => path.outline());
  const feed = feedTrack(0, 2).outline().filter((point) => point.x > cupAt(0).x + 0.4);
  feed.unshift({ x: -QUEUE.half + GROOVE, y: gutter(QUEUE.half - GROOVE) });
  feed.push({ x: 0, y: FORK_AT[0]!.y + 0.6 });
  const forks = FORK_AT.filter((fork) => fork.x <= 0), jars = [jarX('a'), jarX('b')];
  const distance = (x: number, y: number): number => {
    // The cups hang in one long tray whose floor follows the run under them.
    let d = Math.max(toBox(x, y, -QUEUE.half, QUEUE.half, gutter(0) - 0.4, QUEUE.top, 0.3), gutter(x) - y);
    d = join(d, toSegments(feed, x, y) - GROOVE);
    for (const path of paths) d = join(d, toSegments(path, x, y) - GROOVE, 0.36);
    for (const fork of forks) {
      d = join(d, Math.hypot(x - fork.x, y - fork.y - 0.06) - BEAM.half - 0.16);
      d = join(d, Math.hypot(x - fork.x, y - fork.y + HUB.drop) - HUB.radius - 0.09, 0.3);
    }
    for (const jar of jars) d = join(d, toBox(x, y, jar - JAR.half - JAR.wall - 0.06, jar + JAR.half + JAR.wall + 0.06, JAR.foot - 0.06, JAR.mouth + 0.24, 0.16), 0.2);
    return d;
  };
  const side = Math.round(HALF / STEP), columns = side * 2 + 1, rows = Math.round((HIGH - LOW) / STEP) + 1;
  const values = new Float32Array(columns * rows);
  for (let row = 0; row < rows; row++) for (let i = 0; i <= side; i++) {
    const value = distance(-i * STEP, LOW + row * STEP);
    values[row * columns + side - i] = values[row * columns + side + i] = value;
  }
  return { columns, rows, step: STEP, left: -side * STEP, bottom: LOW, values };
}

export function fieldAt(field: Field, x: number, y: number): number {
  const u = Math.max(0, Math.min(field.columns - 1.001, (x - field.left) / field.step)), v = Math.max(0, Math.min(field.rows - 1.001, (y - field.bottom) / field.step));
  const i = Math.floor(u), j = Math.floor(v), s = u - i, t = v - j, at = (c: number, r: number): number => field.values[r * field.columns + c]!;
  return (at(i, j) * (1 - s) + at(i + 1, j) * s) * (1 - t) + (at(i, j + 1) * (1 - s) + at(i + 1, j + 1) * s) * t;
}

/** Closed outlines of everything nearer than `level`, by marching squares, thinned to `tolerance`. */
export function contours(field: Field, level: number, tolerance = 0.006): Flat[][] {
  const { columns, rows, step, left, bottom, values } = field;
  const value = (i: number, j: number): number => values[j * columns + i]! - level;
  /** A crossing on a grid edge: an even key along x, an odd one along y. */
  const points = new Map<number, Flat>(), links = new Map<number, number[]>();
  const cross = (i: number, j: number, up: boolean): number => {
    const key = (j * columns + i) * 2 + (up ? 1 : 0);
    if (!points.has(key)) {
      const a = value(i, j), b = up ? value(i, j + 1) : value(i + 1, j), t = a / (a - b);
      points.set(key, { x: left + (i + (up ? 0 : t)) * step, y: bottom + (j + (up ? t : 0)) * step });
    }
    return key;
  };
  const link = (a: number, b: number): void => { for (const [from, to] of [[a, b], [b, a]] as const) links.set(from, [...links.get(from) ?? [], to]); };
  for (let j = 0; j < rows - 1; j++) for (let i = 0; i < columns - 1; i++) {
    const sw = value(i, j) < 0, se = value(i + 1, j) < 0, ne = value(i + 1, j + 1) < 0, nw = value(i, j + 1) < 0;
    const edges: number[] = [];
    if (sw !== se) edges.push(cross(i, j, false));
    if (se !== ne) edges.push(cross(i + 1, j, true));
    if (ne !== nw) edges.push(cross(i, j + 1, false));
    if (nw !== sw) edges.push(cross(i, j, true));
    if (edges.length === 2) link(edges[0]!, edges[1]!);
    else if (edges.length === 4) {
      const inside = value(i, j) + value(i + 1, j) + value(i + 1, j + 1) + value(i, j + 1) < 0;
      if (inside === sw) { link(edges[0]!, edges[1]!); link(edges[2]!, edges[3]!); } else { link(edges[3]!, edges[0]!); link(edges[1]!, edges[2]!); }
    }
  }
  const loops: Flat[][] = [], seen = new Set<number>();
  for (const start of links.keys()) {
    if (seen.has(start)) continue;
    const loop: Flat[] = [];
    for (let at: number | undefined = start; at !== undefined && !seen.has(at); at = links.get(at)!.find((next) => !seen.has(next))) { seen.add(at); loop.push(points.get(at)!); }
    if (loop.length > 8) loops.push(thin(loop, tolerance));
  }
  return loops;
}

/** Douglas and Peucker on a closed loop, split at its two farthest points. */
function thin(loop: readonly Flat[], tolerance: number): Flat[] {
  const first = loop[0]!, far = loop.reduce((best, point, index) => Math.hypot(point.x - first.x, point.y - first.y) > Math.hypot(loop[best]!.x - first.x, loop[best]!.y - first.y) ? index : best, 0);
  const part = (points: readonly Flat[]): Flat[] => {
    const a = points[0]!, b = points.at(-1)!, length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    let worst = 0, at = 0;
    points.forEach((point, index) => { const off = Math.abs((b.x - a.x) * (a.y - point.y) - (a.x - point.x) * (b.y - a.y)) / length; if (off > worst) { worst = off; at = index; } });
    return worst <= tolerance ? [a, b] : [...part(points.slice(0, at + 1)).slice(0, -1), ...part(points.slice(at))];
  };
  return [...part(loop.slice(0, far + 1)).slice(0, -1), ...part([...loop.slice(far), first]).slice(0, -1)];
}
