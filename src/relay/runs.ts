import { hypot } from '../engine/exact-math';
import { FIRST, LIFT, RADIUS, STEP, TOP_SLOT, type Point } from './layout';
import { acrossWay, downWay, PASS } from './paths';

/**
 * A file of marbles on its way: between two tubes, or down through a gate to the dish. It moves as one rigid file, so where
 * every marble is at any moment, between two ticks too, follows from this record alone. Times are ticks of the game's clock.
 */
export interface Run {
  readonly kind: 'across' | 'down';
  readonly from: number;
  /** The tube it goes to; for `down` the tube it leaves. */
  readonly to: number;
  /** Leader first. */
  readonly ids: readonly number[];
  /** Where the leader starts on the way, and how far the file goes. */
  readonly head: number;
  readonly span: number;
  readonly start: number;
  readonly ticks: number;
  /** A crate that made way for the marbles that came after it: out of sight from this tick on, until it is below the gate. */
  readonly hidden?: number;
}

/** Two marbles on their way keep this far apart, centre to centre; in one file they stand `STEP` apart. */
const APART = RADIUS * 2 + 0.006;
/** A rolling file speeds up to this, in units a tick, over this many ticks. */
const ROLL = { speed: 5.8 / 60, over: 16 } as const;
/** Ticks a gate takes to drop out of the way before a file starts, and to come back behind its last marble. */
export const GATE = { opens: 3, shuts: 5 } as const;
/** Where on the way down the last marble has left the gate behind. */
const PAST_GATE = TOP_SLOT * STEP + 0.98;

/** Where on its way between two tubes a marble no longer stands in the way of the next one up the same tube. */
const OUT_OF_MOUTH = PASS.along - FIRST + 0.3;

const wayOf = (run: Run) => (run.kind === 'across' ? acrossWay(run.from, run.to) : downWay(run.from));

/** Quick off the mark, a soft landing. */
const stride = (t: number): number => { const u = 1 - t; return 1 - u * u * (1 + 2 * t) * (0.55 + 0.45 * u); };
function gone(run: Run, time: number): number {
  const t = time - run.start;
  if (t <= 0) return 0;
  if (run.kind === 'across') return t >= run.ticks ? run.span : run.span * stride(t / run.ticks);
  return t < ROLL.over ? ROLL.speed * t * t / (2 * ROLL.over) : ROLL.speed * (t - ROLL.over / 2);
}

export function acrossRun(from: number, to: number, ids: readonly number[], fromSlot: number, toSlot: number, start: number): Run {
  const head = fromSlot * STEP, span = acrossWay(from, to).length - head - toSlot * STEP;
  return { kind: 'across', from, to, ids, head, span, start, ticks: Math.round(12 + span * 1.35) };
}
export function downRun(tube: number, ids: readonly number[], start: number, hidden?: number): Run {
  const head = TOP_SLOT * STEP, span = downWay(tube).length - head;
  const last = span + (ids.length - 1) * STEP;
  return { kind: 'down', from: tube, to: tube, ids, head, span, start, ticks: Math.ceil(last / ROLL.speed + ROLL.over / 2), ...(hidden === undefined ? {} : { hidden }) };
}
/** How large the marble at this place in the file is seen: one that made way comes out of nothing in the gutter, over this much of its way. */
const COMES_OUT = 0.5;
export const seenAt = (run: Run, place: number, time: number): number => (run.hidden === undefined ? 1 : Math.max(0, Math.min(1, (run.head - place * STEP + gone(run, time) - PAST_GATE) / COMES_OUT)));
/** The whole file has come out of its tube, and is on its way over the rack. */
export const outOfTube = (run: Run, time: number): boolean => run.kind === 'across' && run.head - (run.ids.length - 1) * STEP + gone(run, time) > OUT_OF_MOUTH;

/** A marble drawn standing further on than its place gives that lead up over this much of its way, and never turns back. */
const giveUp = (lead: number): number => Math.max(1.6, lead * 1.8);
/** Where the marble at this place in the file is, at a time that may fall between two ticks. `lead` is only for drawing. */
export function runPoint(run: Run, place: number, time: number, into: Point, lead = 0): Point {
  const far = gone(run, time);
  return wayOf(run).point(run.head - place * STEP + far + (lead ? lead * Math.max(0, 1 - far / giveUp(lead)) : 0), into);
}
/** File length the leader still has to go to the end of the way itself, not of its own run. */
export const leftToGo = (run: Run, time: number): number => wayOf(run).length - run.head - gone(run, time);
/** The first tick at which this marble has come to the end of its way. */
export function arrives(run: Run, place: number): number {
  if (run.kind === 'across') return run.start + run.ticks;
  let tick = run.start;
  while (gone(run, tick) < run.span + place * STEP) tick++;
  return tick;
}
/** Every marble has arrived, and on the way down the gate is shut again. */
export const runEnds = (run: Run): number => (run.kind === 'across' ? run.start + run.ticks : Math.max(run.start + run.ticks, gateShut(run)));

/** The tick a gate is shut again behind the file that left through it. */
export function gateShut(run: Run): number {
  let tick = run.start;
  while (gone(run, tick) - (run.ids.length - 1) * STEP + run.head < PAST_GATE) tick++;
  return tick + GATE.shuts;
}
/** How far a gate has sunk at this time: 0 shut, 1 out of the way. */
export function gateOpen(run: Run, time: number): number {
  const shut = gateShut(run);
  return Math.max(0, Math.min(1, (time - run.start) / GATE.opens + 1, (shut - time) / GATE.shuts));
}
/** The first tick at which the leader is within this distance of the end of its way. */
export function nears(run: Run, distance: number): number {
  let tick = run.start;
  while (tick < run.start + run.ticks && gone(run, tick) < run.span - distance) tick++;
  return tick;
}

/** A file between two tubes may be seen setting off from where the player lifted it: both ways of seeing it need room. */
export const leads = (run: Run): readonly number[] => (run.kind === 'across' ? [0, LIFT] : [0]);

const QUARTERS = 4;
/**
 * The first start, no sooner than this one, from which a new file meets no marble already on its way. Those keep their
 * times, so a wait ends with the last of them. Both files are swept four times a tick and in a straight line between; one
 * that comes to rest in a tube must also be in nobody's way there, for a marble may yet pass through its place.
 */
export function clearStart(make: (start: number) => Run, soonest: number, others: readonly { at(time: number, into: Point): Point | null; until: number }[]): Run {
  const last = Math.max(soonest, ...others.map(({ until }) => until)), here: Point = { x: 0, y: 0, z: 0 };
  const swept = new Map<number, Float64Array>();
  const traffic = (quarter: number): Float64Array => {
    let row = swept.get(quarter);
    if (!row) {
      row = new Float64Array(others.length * 3);
      others.forEach((other, index) => { const at = other.at(quarter / QUARTERS, here); row!.set(at ? [at.x, at.y, at.z] : [NaN, 0, 0], index * 3); });
      swept.set(quarter, row);
    }
    return row;
  };
  const probe = make(0), own: Float64Array[] = [];
  const file = (quarter: number): Float64Array => own[quarter] ??= Float64Array.from(leads(probe).flatMap((lead) => probe.ids.flatMap((_, place) => { runPoint(probe, place, quarter / QUARTERS, here, lead); return [seenAt(probe, place, quarter / QUARTERS) ? here.x : NaN, here.y, here.z]; })));
  const flight = probe.ticks * QUARTERS, until = probe.kind === 'across' ? Infinity : flight;
  /** Somebody passes too close between this quarter tick of the flight and the next. */
  const met = (start: number, quarter: number): boolean => {
    const time = start * QUARTERS + quarter, a = file(Math.min(quarter, flight)), b = file(Math.min(quarter + 1, flight)), p = traffic(time), q = traffic(time + 1);
    for (let i = 0; i < a.length; i += 3) for (let j = 0; j < p.length; j += 3) {
      if (Number.isNaN(p[j]!) || Number.isNaN(q[j]!) || Number.isNaN(a[i]!)) continue;
      const x = a[i]! - p[j]!, y = a[i + 1]! - p[j + 1]!, z = a[i + 2]! - p[j + 2]!;
      if (Math.abs(x) > 2 || Math.abs(y) > 2) continue;
      const dx = b[i]! - q[j]! - x, dy = b[i + 1]! - q[j + 1]! - y, dz = b[i + 2]! - q[j + 2]! - z, long = dx * dx + dy * dy + dz * dz;
      const t = long > 0 ? Math.max(0, Math.min(1, -(x * dx + y * dy + z * dz) / long)) : 0;
      if (hypot(x + dx * t, y + dy * t, z + dz * t) < APART) return true;
    }
    return false;
  };
  // A start one tick later mostly fails at the same place, so that is looked at first.
  let failed = 0;
  const meets = (start: number): boolean => {
    const end = Math.min(until, (last - start) * QUARTERS);
    if (failed < end && met(start, failed)) return true;
    for (let quarter = 0; quarter < end; quarter++) if (met(start, quarter)) { failed = quarter; return true; }
    return false;
  };
  let start = soonest;
  while (start < last && meets(start)) start++;
  return make(start);
}
