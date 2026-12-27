import { fingerprintOf, type Replayable, type ReplayAction } from '../engine/replay';
import { initPhysics, Machine, type MachineEvent, type Pose } from '../machine/machine';
import type { TubeDef, TubeMoveResult, TubeState } from '../puzzles/types';
import { settle } from '../sim/solver';
import type { Color } from '../sim/types';
import type { RelayDef } from './boards';
import { CHUTE_RUN, DISH, dockPlace, FIRST, LIFT, queuePlace, rackPoint, STEP, TRACK, tubeX, type Point } from './layout';
import { CAPACITY, closed, copyRules, machineBoard, moveRack, openCrate, rackBoard, relayActions, relayColors, solveRelay, startRack, type RelayAction } from './rules';
import { acrossRun, arrives, clearStart, downRun, GATE, gateShut, leads, nears, outOfTube, runEnds, runPoint, seenAt, sinking, SINKS, type Run } from './runs';

export { initPhysics };
export type RelayEvent = MachineEvent
  | { readonly type: 'arrived'; readonly tube: number; readonly count: number; readonly color: Color }
  | { readonly type: 'shut'; readonly tube: number; readonly color: Color };
export type Tip = 'tipped' | 'open' | 'finished';

/** How much of its way a lid makes in a tick. */
const LID = { shuts: 1 / 9, opens: 1 / 6 } as const;
/** The same for a gate: open before a file starts, shut again behind its last marble. */
const GATES = { opens: 1 / GATE.opens, shuts: 1 / GATE.shuts } as const;
/** An arriving marble needs the lid out of its way from here on, and the gate shut from here. */
const IN_THE_MOUTH = 5.3, AT_THE_GATE = 0.4;
/** The neck lets one marble through in this many ticks, and a file may be early by the second. */
const TURN = 8.2, SPARE = 14;
/**
 * Marbles in the dish are seen from close by, so they may not sink into one another as Funnel Sort's do. One comes off the spout
 * at more than a third of its radius a tick, often onto another that still lies against the wall: only finer steps catch that.
 * The engine also looks for contacts well ahead of time, answers them harder, and keeps a little air in between.
 */
const CONTACT = { skin: 0.05, steps: 3, solver: { normalizedPredictionDistance: 0.3, contact_natural_frequency: 90, numSolverIterations: 6 } } as const;
/** The belt runs on this long after a jam and the last marble into the dish, while the pile comes to rest. */
const RUN_DOWN = 45;

/**
 * The last file must land within this many ticks of any order. Moves may come faster than marbles; when they do, what has not
 * set off is planned again without the detours, and if that is no quicker the marbles change places all at once.
 */
export const PATIENCE = 120;
/** Ticks marbles take that change places all at once: to vanish, and to be seen again where they belong. */
export const BLINK = { gone: 5, back: 6 } as const;
interface Seat { readonly tube: number; readonly slot: number }
/**
 * Tipped, but not yet on its way to the dish. The rack has nothing of it any more, so it may not stand in its tube as if it
 * were still there: unless it can go at once it sinks out of sight, and is seen again below the gate when its turn comes.
 */
interface Crate { readonly tube: number; readonly color: Color; aside: { readonly ids: readonly number[]; readonly start: number } | null }

/**
 * The rack, and everything between the rack and the dish. A tip keeps a copy of all of it. What a tube is comes from `rack`
 * and `ids` alone, from the very order that made it so; all the rest only says where marbles are seen meanwhile.
 */
interface Upper {
  rack: TubeState;
  /** Which marble is at each place of the rack, by the numbers the machine knows them by. */
  ids: number[][];
  /** Which marble is really there, counting every file that has set off as landed. The rack may be ahead of it. */
  at: number[][];
  /** In the order they were planned. */
  runs: Run[];
  crates: Crate[];
  /** Some marbles have not even been given a run: a crate, or one another, is in their way. */
  behind: boolean;
  /** No file sets off any more until all of these marbles have changed places. */
  hurry: boolean;
  /** Marbles that were in one another's way change places at once. */
  blink: { readonly ids: readonly number[]; readonly from: readonly Seat[]; readonly tubes: readonly number[]; readonly start: number } | null;
  /** 0 up in the head of the rack, 1 plugging the mouth. */
  lids: number[];
  /** 0 shut, 1 out of the way. */
  gates: number[];
  clock: number;
  jammedFor: number;
}

const seatPoint = (tube: number, slot: number): Point => rackPoint(tubeX(tube), FIRST + slot * STEP, 0);
/** What files do to the tubes, in the order they were planned. */
function carry(at: number[][], runs: readonly Run[]): void {
  for (const { kind, from, to, ids, hidden } of runs) if (!hidden) { const left = at[from]!.splice(-ids.length); if (kind === 'across') at[to]!.push(...left.reverse()); }
}
type Before = { readonly type: 'move'; readonly rack: TubeState } | { readonly type: 'tip'; readonly upper: Upper };

/**
 * The whole toy on one clock. Sorting changes the rack at once and sends the marbles after it; a tip takes a crate out of the
 * rack at once, rolls its marbles to the dish and leaves the rest to the machine. Undo is one stack over both.
 */
export class RelayMachine implements Replayable {
  readonly rackDef: TubeDef;
  readonly machine: Machine;
  readonly colors: readonly Color[];
  readonly actions: ReplayAction[] = [];
  steps = 0;
  private upper: Upper;
  private readonly before: Before[] = [];
  private readonly here: Point = { x: 0, y: 0, z: 0 };

  constructor(readonly def: RelayDef) {
    this.rackDef = rackBoard(def);
    this.colors = relayColors(def);
    const next = this.colors.map(() => 0);
    const ids = def.tubes.map((tube) => tube.map((color) => { const column = this.colors.indexOf(color); return column * 6 + next[column]!++; }));
    this.upper = { rack: startRack(def), ids, at: structuredClone(ids), runs: [], crates: [], behind: false, hurry: false, blink: null, lids: def.tubes.map(() => 0), gates: def.tubes.map(() => 0), clock: 0, jammedFor: 0 };
    this.machine = new Machine(machineBoard(def), undefined, { dish: DISH, track: TRACK, contact: CONTACT, drag: 3.5, rise: 1, chute: CHUTE_RUN, dock: dockPlace, queued: queuePlace, feed: (id) => this.feed(id) });
  }

  // ---- Reading ----

  get rack(): Readonly<TubeState> { return this.upper.rack; }
  get clock(): number { return this.upper.clock; }
  get runs(): readonly Run[] { return this.upper.runs; }
  /** The marbles at rest in a tube or on their way to it, from the gate up. */
  held(tube: number): readonly number[] { return this.upper.ids[tube]!; }
  closed(tube: number): boolean { return closed(this.upper.rack, tube); }
  lid(tube: number): number { return this.upper.lids[tube]!; }
  gate(tube: number): number { return this.upper.gates[tube]!; }
  /** The gate of a tube that was tipped stands open until its crate has gone, unless other marbles have been ordered in. */
  pouring(tube: number): boolean {
    const { crates, runs, rack } = this.upper;
    return !rack.tubes[tube]!.length && (crates.some((crate) => crate.tube === tube) || runs.some((run) => run.kind === 'down' && run.from === tube && !this.past(run)));
  }
  /** The last marble of a crate has left its gate behind. */
  private past(run: Run): boolean { return gateShut(run) - GATE.shuts < this.clock; }
  private gateGoal(tube: number): number {
    const { runs, at } = this.upper;
    if (runs.some((run) => run.kind === 'down' && !run.hidden && run.from === tube && !this.past(run))) return 1;
    // Marbles that were ordered in and taken back again may still be there.
    return this.pouring(tube) && (this.tipped(tube) !== null || !at[tube]!.length && !runs.some((run) => run.kind === 'across' && run.to === tube)) ? 1 : 0;
  }
  get status(): 'playing' | 'won' | 'jammed' {
    if (this.machine.rules.status !== 'playing') return this.machine.rules.status;
    return this.stuck ? 'jammed' : 'playing';
  }
  /** No tube can take a marble, and there is no crate to tip: Tube Sort's own dead end. */
  get stuck(): boolean { return this.machine.rules.status === 'playing' && this.upper.rack.tubes.some((tube) => tube.length) && !relayActions(this.rackDef, this.upper.rack).length; }
  get canUndo(): boolean { return this.before.length > 0 && this.status !== 'won'; }
  /** Something is on its way to a place it has been given. Once the belt has jammed, what still waits for the neck waits for good. */
  get moving(): boolean {
    const { runs, blink, crates, behind, hurry, lids, gates } = this.upper, jammed = this.machine.rules.status === 'jammed';
    return runs.length > 0 || blink !== null || (jammed ? this.machine.landing || hurry || behind && !this.queued : crates.length > 0 || behind || this.machine.transferring) || lids.some((lid, tube) => lid !== this.lidGoal(tube)) || gates.some((gate, tube) => gate !== this.gateGoal(tube));
  }
  /** The belt has something to carry, or is about to. */
  get carrying(): boolean {
    const { rules } = this.machine;
    return rules.occupancy > 0 || rules.funnelCount > 0;
  }
  /** Everything has stopped after a jam. */
  get halted(): boolean { return this.machine.rules.status === 'jammed' && this.upper.jammedFor >= RUN_DOWN && !this.moving; }
  /** The belt has jammed, or is sure to with what has been tipped so far: only Undo helps. */
  get doomed(): boolean {
    const rules = copyRules(this.machine.rules);
    settle(rules);
    return rules.status === 'jammed';
  }

  /** Marbles are on their way into or out of this tube, or about to be. */
  busy(tube: number): boolean {
    const { runs } = this.upper;
    return this.unsettled(tube) || runs.some(({ from, to, hidden }) => !hidden && (from === tube || to === tube));
  }
  /** What the rack has here is not all in place yet, or something else is. */
  private unsettled(tube: number): boolean {
    const { blink, at, ids } = this.upper;
    return this.tipped(tube) !== null || !!blink?.tubes.includes(tube) || at[tube]!.join() !== ids[tube]!.join();
  }
  /** The marbles in this tube are at rest, and those that left it before are out of their way: the hand can lift the top ones out. */
  clear(tube: number): boolean {
    const { runs, lids, clock } = this.upper;
    return !lids[tube] && !this.unsettled(tube) && runs.every((run) => run.hidden || run.to !== tube && (run.from !== tube || outOfTube(run, clock)) || run.kind === 'down' && gateShut(run) <= clock);
  }
  private lidGoal(tube: number): number { return this.closed(tube) && !this.busy(tube) ? 1 : 0; }
  /** The first crate waits for nothing but its turn at the neck. */
  private get queued(): boolean { const crate = this.upper.crates[0]; return !!crate && this.whole(crate, this.upper.at); }
  /** All six marbles of this crate are together. */
  private whole({ tube, aside }: Crate, at: readonly (readonly number[])[]): boolean { return aside !== null || this.fits(at, tube) === CAPACITY; }
  private colorOf(id: number): Color { return this.colors[Math.floor(id / CAPACITY)]!; }
  /** The colour of the crate that was tipped here and whose marbles are still in the tube, or on their way into it. */
  tipped(tube: number): Color | null { return this.upper.crates.find((crate) => crate.tube === tube && !crate.aside)?.color ?? null; }
  /** The colour of the lid over this tube: its crate's, or while it goes up again that of the crate that was tipped last. */
  lidColor(tube: number): Color | null {
    const { crates, runs, rack } = this.upper, top = rack.tubes[tube]!.at(-1) ?? null;
    if (this.closed(tube)) return top;
    const left = runs.filter((run) => run.kind === 'down' && run.from === tube).at(-1);
    return crates.filter((crate) => crate.tube === tube).at(-1)?.color ?? (left ? this.colorOf(left.ids[0]!) : top);
  }
  /** An accepted move or tip whose marbles have not set off. */
  waits(id: number): boolean { const { at, ids, crates } = this.upper; return crates.some(({ color }) => color === this.colorOf(id)) || at.findIndex((tube) => tube.includes(id)) !== ids.findIndex((tube) => tube.includes(id)); }
  private asideWith(id: number): NonNullable<Crate['aside']> | null { return this.upper.crates.find(({ aside }) => aside?.ids.includes(id))?.aside ?? null; }
  /** Marbles changing places, or waiting for their turn at the neck, are seen this large, 0 to 1. */
  size(id: number, time: number): number {
    const { blink, runs } = this.upper, aside = this.asideWith(id), out = runs.find(({ hidden, ids }) => hidden && ids.includes(id));
    if (aside) return sinking(time - aside.start);
    if (out) return seenAt(out, out.ids.indexOf(id), time);
    if (!blink?.ids.includes(id)) return 1;
    const age = time - blink.start;
    return Math.max(0, Math.min(1, age < BLINK.gone ? 1 - age / BLINK.gone : (age - BLINK.gone) / BLINK.back));
  }

  /** The file a marble is in at this time. */
  runOf(id: number, time: number): Run | null {
    let found: Run | null = null;
    for (const run of this.upper.runs) if (run.ids.includes(id) && (!found || run.start <= time)) found = run;
    return found;
  }
  /** Where a marble above the dish is, at a time that may fall between two ticks. Null once the machine has it. */
  above(id: number, time: number, into: Point): Point | null {
    const run = this.runOf(id, time);
    if (run) return runPoint(run, run.ids.indexOf(id), time, into);
    const aside = this.asideWith(id);
    // All of it shrinks toward its gate, room between its marbles included: they meet neither one another nor the tube.
    if (aside) return Object.assign(into, rackPoint(tubeX(this.upper.crates.find((crate) => crate.aside === aside)!.tube), (FIRST + aside.ids.indexOf(id) * STEP) * sinking(time - aside.start), 0));
    const { blink, at } = this.upper, place = blink && time < blink.start + BLINK.gone ? blink.ids.indexOf(id) : -1;
    if (place >= 0) { const { tube, slot } = blink!.from[place]!; return Object.assign(into, seatPoint(tube, slot)); }
    const tube = at.findIndex((ids) => ids.includes(id));
    return tube < 0 ? null : Object.assign(into, seatPoint(tube, at[tube]!.indexOf(id)));
  }
  /** The machine has this marble: it has dropped into the dish, or gone on from there. */
  dropped(id: number): boolean {
    const run = this.upper.runs.find((each) => each.kind === 'down' && each.ids.includes(id));
    return run ? arrives(run, run.ids.indexOf(id)) <= this.clock : !this.asideWith(id) && !this.upper.at.some((ids) => ids.includes(id));
  }
  read(id: number, into: Pose): void {
    if (this.dropped(id)) this.machine.readMarble(id, into);
    else { this.above(id, this.clock, this.here); Object.assign(into, this.here, { qx: 0, qy: 0, qz: 0, qw: 1 }); }
  }

  /** What the machine asks each tick about a marble it is waiting for. */
  private feed(id: number) {
    const run = this.upper.runs.find((each) => each.kind === 'down' && each.ids.includes(id)), { clock } = this;
    if (!run || run.start > clock) return null;
    const place = run.ids.indexOf(id), at = runPoint(run, place, clock, { x: 0, y: 0, z: 0 });
    if (arrives(run, place) > clock) return { at };
    const from = runPoint(run, place, clock - 1, { x: 0, y: 0, z: 0 });
    return { at: from, velocity: { x: (at.x - from.x) * 60, y: (at.y - from.y) * 60, z: (at.z - from.z) * 60 } };
  }

  // ---- Player actions ----

  private keep(): Upper { return structuredClone(this.upper); }

  /** Marbles on their way, for a new file that has to find a way between them. */
  private traffic(own: readonly number[]) {
    const ids = new Set(this.upper.runs.flatMap((run) => [...run.ids]).filter((id) => !own.includes(id)));
    return [...ids].flatMap((id) => {
      const mine = this.upper.runs.filter((run) => run.ids.includes(id)), roll = mine.find((run) => run.kind === 'down');
      const drops = roll ? arrives(roll, roll.ids.indexOf(id)) : Infinity;
      const until = Math.max(...mine.map(runEnds)), plain = { until, at: (time: number, into: Point) => (time > drops || roll?.hidden && !this.size(id, time) ? null : this.above(id, time, into)) };
      const lifted = (time: number, into: Point): Point | null => { const run = this.runOf(id, time); return run?.kind === 'across' ? runPoint(run, run.ids.indexOf(id), time, into, LIFT) : null; };
      return mine.some((run) => leads(run).length > 1) ? [plain, { until, at: lifted }] : [plain];
    });
  }
  /** The tick from which these marbles are at rest where the rack has them. */
  private landed(ids: readonly number[]): number {
    return Math.max(this.clock, ...this.upper.runs.filter((run) => run.kind === 'across' && run.ids.some((id) => ids.includes(id))).map(runEnds));
  }

  /** What the marbles really have to make of this tube: the crate that was tipped here first, and then what the rack has. */
  private wanted(tube: number): readonly Color[] { const color = this.tipped(tube); return color ? new Array<Color>(CAPACITY).fill(color) : this.upper.rack.tubes[tube]!; }
  /** How many marbles from the gate up are where they belong. */
  private fits(at: readonly (readonly number[])[], tube: number): number {
    const wanted = this.wanted(tube);
    let count = 0;
    while (count < wanted.length && count < at[tube]!.length && this.colorOf(at[tube]![count]!) === wanted[count]) count++;
    return count;
  }
  /** The tubes once every file has landed, planned ones too. */
  private planned(runs: readonly Run[] = this.upper.runs): number[][] {
    const at = structuredClone(this.upper.at);
    carry(at, runs.filter(({ start }) => start >= this.clock));
    return at;
  }
  /** The rack has changed. A move that takes back or carries on the one before it, whose marbles have not set off, replaces it. */
  private ordered(): void {
    const { upper } = this, last = upper.runs.at(-1);
    if (last?.kind === 'across' && last.start >= this.clock) {
      const at = this.planned(upper.runs.slice(0, -1)), run = this.next(at);
      if (run) carry(at, [run]);
      if (at.every((ids, tube) => ids.length === this.wanted(tube).length && this.fits(at, tube) === ids.length)) upper.runs.pop();
    }
    upper.behind = true;
    this.dispatch();
  }
  /** Drops files that have not set off, or only those that go where the rack does not want them. What a crate needs before it leaves is settled. */
  private drop(all: boolean): void {
    const { upper, clock } = this, at = structuredClone(upper.at), ahead = upper.runs.filter(({ start }) => start >= clock), settled = ahead.map(({ kind }) => kind).lastIndexOf('down');
    const dropped = ahead.filter((run, index) => { const stands = index <= settled || !all && this.stands(at, run); if (stands) carry(at, [run]); return !stands; });
    upper.runs = upper.runs.filter((run) => !dropped.includes(run));
  }
  private stands(at: readonly (readonly number[])[], { from, to, ids, head, span, start }: Run): boolean {
    const low = at[from]!.length - ids.length, fits = this.fits(at, to), same = acrossRun(from, to, ids, at[from]!.length - 1, at[to]!.length, start);
    return low >= this.fits(at, from) && at[from]!.slice(low).reverse().join() === ids.join() && fits === at[to]!.length && same.head === head && same.span === span
      && ids.every((id, place) => this.wanted(to)[fits + place] === this.colorOf(id));
  }
  /** Gives every marble a run to where it belongs, and every crate whose turn has come one to the dish. */
  private plan(): number[][] {
    const { upper } = this, at = this.planned();
    for (;;) {
      const crate = upper.crates[0], run = (crate && this.whole(crate, at) ? this.pour(crate, at[crate.tube]!) : null) ?? (upper.hurry ? null : this.next(at));
      if (!run) return at;
      if (run.kind === 'down') upper.crates.shift();
      upper.runs.push(run);
      carry(at, [run]);
    }
  }
  private get late(): boolean { return this.upper.runs.some((run) => run.kind === 'across' && run.start >= this.clock && runEnds(run) > this.clock + PATIENCE); }
  /** Crates that are together in their tube and cannot go at once are poured out of sight, unless marbles are changing places there. True when there was one. */
  private sink(busy: readonly number[] = []): boolean {
    const { upper, clock } = this, ready = upper.crates.filter((crate, index) => !crate.aside && !busy.includes(crate.tube) && upper.crates.findIndex((other) => other.tube === crate.tube && !other.aside) === index && this.whole(crate, upper.at) && this.landed(upper.at[crate.tube]!) <= clock);
    for (const crate of ready) crate.aside = { ids: upper.at[crate.tube]!.splice(0), start: clock };
    return ready.length > 0;
  }
  private dispatch(): void {
    const { upper } = this;
    if (!upper.crates.length && !upper.behind) return;
    if (upper.blink) { this.sink(upper.blink.tubes); this.name(this.planned()); return; }
    let at = this.plan();
    if (this.sink()) at = this.plan();
    if (this.late) { this.drop(false); at = this.plan(); }
    if (this.late) { this.drop(true); upper.hurry = true; at = this.plan(); }
    this.change(at);
    this.name(at);
  }
  /** Says which marble is at each place of the rack: the one that is there or has a run there, or else one that is still to get one. */
  private name(at: readonly (readonly number[])[]): void {
    const { upper } = this;
    // Marbles of one colour are alike: any of those still on their way will do for the places not yet filled.
    const spare: number[] = [], filled = upper.rack.tubes.map((colors, tube) => { const fits = this.tipped(tube) ? 0 : this.fits(at, tube); spare.push(...at[tube]!.slice(fits)); return colors.map((_, slot) => (slot < fits ? at[tube]![slot]! : -1)); });
    upper.behind = filled.some((ids) => ids.includes(-1));
    upper.ids = filled.map((ids, tube) => ids.map((id, slot) => (id >= 0 ? id : spare.splice(spare.findIndex((each) => this.colorOf(each) === upper.rack.tubes[tube]![slot]), 1)[0]!)));
  }
  /** The next group that can go to where it belongs: on top where it is, and nothing wrong below its new place. */
  private next(at: readonly (readonly number[])[]): Run | null {
    for (let from = 0; from < at.length; from++) {
      const stack = at[from]!, low = this.fits(at, from), color = stack.length > low ? this.colorOf(stack.at(-1)!) : null;
      if (!color) continue;
      for (let to = 0; to < at.length; to++) {
        const slot = at[to]!.length, wanted = this.wanted(to);
        if (to === from || wanted[slot] !== color || this.fits(at, to) < slot) continue;
        let count = 1;
        while (stack.length - count > low && this.colorOf(stack[stack.length - count - 1]!) === color && wanted[slot + count] === color) count++;
        return this.send(from, to, stack.slice(-count).reverse(), stack.length - 1, slot);
      }
    }
    return null;
  }
  /**
   * Nobody can go, because each lies in another's way or there are too many to wait for. Once the last file has landed the
   * marbles vanish and are seen again where they belong. What only waits for a crate is left alone: that leaves by itself.
   */
  private change(at: readonly (readonly number[])[]): void {
    const { upper, clock } = this, first = upper.crates[0], fits = at.map((_, tube) => this.fits(at, tube));
    if (fits.every((count, tube) => count === this.wanted(tube).length)) { upper.hurry = false; return; }
    if (!upper.hurry && first && this.whole(first, at) || upper.runs.some((run) => run.kind === 'across')) return;
    const loose = at.flatMap((ids, tube) => ids.slice(fits[tube]).map((id, index) => ({ id, tube, slot: fits[tube]! + index }))), next = at.map((ids, tube) => ids.slice(0, fits[tube]));
    next.forEach((ids, tube) => { for (const color of this.wanted(tube).slice(ids.length)) { const index = loose.findIndex(({ id }) => this.colorOf(id) === color); ids.push(loose[index]!.id); loose.splice(index, 1); } });
    // Whoever has no place yet, because a crate still stands there, waits on top of the others.
    for (const { id, tube } of loose) (next[tube]!.length < CAPACITY ? next[tube]! : next.find((ids, other) => ids.length < CAPACITY && !upper.gates[other]) ?? next.find((ids) => ids.length < CAPACITY)!).push(id);
    const moved = at.flatMap((ids, tube) => ids.flatMap((id, slot) => (next[tube]![slot] === id ? [] : [{ id, tube, slot }]))), tubes = at.flatMap((ids, tube) => (ids.join() === next[tube]!.join() ? [] : [tube]));
    if (tubes.some((tube) => upper.lids[tube]! > 0 || upper.runs.some((run) => run.from === tube && !run.hidden && gateShut(run) > clock) || upper.crates.some((crate) => crate.tube === tube && crate.aside && crate.aside.start + SINKS > clock))) return;
    upper.hurry = false;
    upper.blink = { ids: moved.map(({ id }) => id), from: moved, tubes, start: clock };
    upper.at = next;
    at.forEach((ids, tube) => { (ids as number[]).splice(0, Infinity, ...next[tube]!); });
  }
  private send(from: number, to: number, ids: readonly number[], fromSlot: number, toSlot: number): Run {
    const { runs, lids, gates, crates } = this.upper, lifted = (tube: number): number => this.clock + Math.ceil(lids[tube]! / LID.opens);
    const make = (start: number): Run => acrossRun(from, to, ids, fromSlot, toSlot, start), probe = make(0);
    // Files that share a tube set off in the order they were planned.
    const before = runs.filter((run) => !run.hidden && [run.from, run.to].some((tube) => tube === from || tube === to)), leaving = before.filter((run) => run.kind === 'down' && run.from === to);
    // The crate that was here is out of sight, and its gate shut, by the time they come.
    const vanished = crates.flatMap(({ tube, aside }) => (tube === to && aside ? [aside.start + SINKS] : []));
    const soonest = Math.max(this.landed(ids), ...vanished.map((tick) => tick - nears(probe, IN_THE_MOUTH)), this.clock + Math.ceil(gates[to]! / GATES.shuts - 1e-6) - nears(probe, AT_THE_GATE), lifted(from), lifted(to) - nears(probe, IN_THE_MOUTH), ...before.map(({ start }) => start), ...leaving.map((run) => gateShut(run) - nears(probe, AT_THE_GATE)));
    return clearStart(make, soonest, this.traffic(ids));
  }
  /**
   * Crates go through the neck one after another, whatever the pile does: tapping fast then comes to the same end as tapping
   * slowly. A crate leaves once the ones before it are sure to be through by the time it gets there.
   */
  private pour({ tube, aside }: Crate, stack: readonly number[]): Run | null {
    const { rules } = this.machine, { pending } = rules.state, ids = [...aside?.ids ?? stack], earlier = Math.min(...ids.map((id) => pending.indexOf(id)));
    if (earlier > rules.free || earlier > 6 || aside && this.clock <= aside.start + SINKS) return null;
    const make = (start: number): Run => downRun(tube, ids, start, aside !== null), soonest = this.landed(ids) + GATE.opens;
    if (earlier && this.clock + earlier * TURN + SPARE > arrives(make(soonest), 0)) return null;
    const run = clearStart(make, soonest, this.traffic(ids));
    // It does not stand about in its tube.
    return aside || run.start === soonest ? run : null;
  }

  move(from: number, to: number): TubeMoveResult {
    if (this.status !== 'playing') return { ok: false, reason: 'finished' };
    const before = structuredClone(this.upper.rack), result = moveRack(this.rackDef, this.upper.rack, from, to);
    if (!result.ok) return result;
    this.before.push({ type: 'move', rack: before });
    this.ordered();
    this.actions.push({ step: this.steps, type: 'move', from, to });
    return result;
  }

  tip(tube: number): Tip {
    if (this.status !== 'playing') return 'finished';
    if (!this.closed(tube)) return 'open';
    this.before.push({ type: 'tip', upper: this.keep() });
    const color = openCrate(this.upper.rack, tube);
    this.machine.tap(this.colors.indexOf(color));
    this.upper.crates.push({ tube, color, aside: null });
    this.dispatch();
    this.actions.push({ step: this.steps, type: 'tap', at: tube });
    return 'tipped';
  }

  /**
   * Takes the last action back. A move sends its marbles home, unless they have not left yet, and leaves the machine running; a tip winds everything back to
   * its moment. When a jam is certain it takes back everything since the tip that made it so, and that tip: one Undo always
   * leaves a position that can be won.
   */
  undo(): Before['type'] | null {
    if (!this.canUndo) return null;
    let before = this.before.pop()!;
    // Only a tip can bring a jam about, and going back to it restores what was moved since.
    if (this.doomed) while (before.type === 'move' || this.rewind(before).doomed) before = this.before.pop()!;
    else if (before.type === 'tip') this.rewind(before);
    else { this.upper.rack = before.rack; this.ordered(); }
    this.actions.push({ step: this.steps, type: 'undo' });
    return before.type;
  }

  private rewind(before: Extract<Before, { type: 'tip' }>): this {
    this.machine.undo();
    this.upper = before.upper;
    return this;
  }

  perform(action: ReplayAction): boolean {
    if (action.type === 'undo') return this.undo() !== null;
    return action.type === 'move' ? this.move(action.from, action.to).ok : this.tip(action.at) === 'tipped';
  }

  /**
   * The first action of the win `solveRelay` finds from here. `wait` where that is a crate whose box has not come to the
   * front yet, and `undo` where no win is left.
   */
  hint(): RelayAction | 'undo' | 'wait' | null {
    if (this.status === 'won') return null;
    const { line, exhaustive, soon } = solveRelay(this.rackDef, this.upper.rack, this.machine.rules);
    return line ? soon ? 'wait' : line[0] ?? null : exhaustive && this.canUndo ? 'undo' : null;
  }

  // ---- The tick ----

  step(): readonly RelayEvent[] {
    this.steps++;
    const { upper } = this, events: RelayEvent[] = [];
    if (this.halted) return events;
    upper.clock++;
    carry(upper.at, upper.runs.filter(({ start }) => start === upper.clock - 1));
    if (upper.blink && upper.clock >= upper.blink.start + BLINK.gone + BLINK.back) upper.blink = null;
    this.dispatch();
    for (const run of upper.runs) if (run.kind === 'across' && run.start + run.ticks === upper.clock) events.push({ type: 'arrived', tube: run.to, count: run.ids.length, color: this.colorOf(run.ids[0]!) });
    if (this.machine.rules.status === 'jammed') upper.jammedFor = upper.runs.some(({ kind }) => kind === 'down') ? 0 : upper.jammedFor + 1;
    events.push(...this.machine.step());
    upper.runs = upper.runs.filter((run) => runEnds(run) > upper.clock);
    upper.lids.forEach((lid, tube) => {
      if (!this.lidGoal(tube)) upper.lids[tube] = Math.max(0, lid - LID.opens);
      else if (lid < 1) {
        upper.lids[tube] = Math.min(1, lid + LID.shuts);
        if (upper.lids[tube] === 1) events.push({ type: 'shut', tube, color: upper.rack.tubes[tube]![0]! });
      }
    });
    upper.gates = upper.gates.map((gate, tube) => (this.gateGoal(tube) ? Math.min(1, gate + GATES.opens) : gate > GATES.shuts + 1e-6 ? gate - GATES.shuts : 0));
    return events;
  }

  snapshot() {
    const { rack, clock, runs, lids } = this.upper;
    return { rack: rack.tubes, closed: rack.spent, clock, runs: runs.length, lids, belt: this.machine.rules.occupancy, funnel: this.machine.rules.funnelCount, boxes: this.machine.rules.state.dockNext, status: this.status };
  }
  fingerprint(): string { return fingerprintOf(this.machine.fingerprint(), JSON.stringify(this.upper)); }
  dispose(): void { this.machine.world.free(); }
}
