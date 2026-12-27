import { fingerprintOf, type Replayable, type ReplayAction } from '../engine/replay';
import { initPhysics, Machine, type MachineEvent, type Pose } from '../machine/machine';
import type { TubeDef, TubeMoveResult, TubeState } from '../puzzles/types';
import { settle } from '../sim/solver';
import type { Color } from '../sim/types';
import type { RelayDef } from './boards';
import { CHUTE_RUN, DISH, dockPlace, FIRST, LIFT, queuePlace, rackPoint, STEP, TRACK, tubeX, type Point } from './layout';
import { closed, copyRules, machineBoard, moveRack, openCrate, rackBoard, relayActions, relayColors, solveRelay, startRack, type RelayAction } from './rules';
import { acrossRun, arrives, clearStart, downRun, GATE, gateOpen, gateShut, leads, nears, runEnds, runPoint, type Run } from './runs';

export { initPhysics };
export type RelayEvent = MachineEvent
  | { readonly type: 'arrived'; readonly tube: number; readonly count: number }
  | { readonly type: 'shut'; readonly tube: number; readonly color: Color };
export type Tip = 'tipped' | 'open' | 'finished';

/** How much of its way a lid makes in a tick. */
const LID = { shuts: 1 / 9, opens: 1 / 6 } as const;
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
 * Accepted by the rules, not yet on its way. A crate waits for its turn at the neck, and a file for a tube whose crate still
 * waits, so that nobody has to know when that turn comes. Orders for the same tubes or marbles leave in the order they were given.
 */
type Order = { readonly type: 'send'; readonly from: number; readonly to: number; readonly ids: readonly number[]; readonly fromSlot: number; readonly toSlot: number }
  | { readonly type: 'tip'; readonly from: number; readonly to: number; readonly ids: readonly number[] };

/** The rack, and everything between the rack and the dish. A tip keeps a copy of all of it. */
interface Upper {
  rack: TubeState;
  /** Which marble is at each place of the rack, by the numbers the machine knows them by. */
  ids: number[][];
  runs: Run[];
  waiting: Order[];
  /** 0 up in the head of the rack, 1 plugging the mouth. */
  lids: number[];
  clock: number;
  jammedFor: number;
}
type Before = { readonly type: 'move'; readonly rack: TubeState; readonly ids: number[][] } | { readonly type: 'tip'; readonly upper: Upper };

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
    this.upper = { rack: startRack(def), ids, runs: [], waiting: [], lids: def.tubes.map(() => 0), clock: 0, jammedFor: 0 };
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
  gate(tube: number, time = this.clock): number {
    return Math.max(0, ...this.upper.runs.map((run) => (run.kind === 'down' && run.from === tube ? gateOpen(run, time) : 0)));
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
    const { runs, waiting, lids } = this.upper, jammed = this.machine.rules.status === 'jammed';
    return runs.length > 0 || (jammed ? this.machine.landing : waiting.length > 0 || this.machine.transferring)
      || lids.some((lid, tube) => lid !== (this.closed(tube) ? 1 : 0) && !(jammed && waiting.some(({ to }) => to === tube)));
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
  busy(tube: number): boolean { return this.upper.runs.some(({ from, to }) => from === tube || to === tube) || this.upper.waiting.some(({ from, to }) => from === tube || to === tube); }
  /** The crate that was tipped here and still stands in its tube, waiting for its turn at the neck. */
  tipped(tube: number): readonly number[] | null { return this.upper.waiting.find(({ type, from }) => type === 'tip' && from === tube)?.ids ?? null; }
  /** An accepted move or tip whose marbles have not set off. */
  waits(id: number): 'send' | 'tip' | null { return this.upper.waiting.find(({ ids }) => ids.includes(id))?.type ?? null; }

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
    const order = this.upper.waiting.find(({ ids }) => ids.includes(id));
    if (order) return Object.assign(into, rackPoint(tubeX(order.from), FIRST + (order.type === 'tip' ? order.ids.indexOf(id) : order.fromSlot - order.ids.indexOf(id)) * STEP, 0));
    const tube = this.upper.ids.findIndex((ids) => ids.includes(id));
    return tube < 0 ? null : Object.assign(into, rackPoint(tubeX(tube), FIRST + this.upper.ids[tube]!.indexOf(id) * STEP, 0));
  }
  /** The machine has this marble: it has dropped into the dish, or gone on from there. */
  dropped(id: number): boolean {
    const run = this.upper.runs.find((each) => each.kind === 'down' && each.ids.includes(id));
    return run ? arrives(run, run.ids.indexOf(id)) <= this.clock : !this.upper.ids.some((ids) => ids.includes(id)) && !this.upper.waiting.some(({ ids }) => ids.includes(id));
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
      const until = Math.max(...mine.map(runEnds)), plain = { until, at: (time: number, into: Point) => (time > drops ? null : this.above(id, time, into)) };
      const lifted = (time: number, into: Point): Point | null => { const run = this.runOf(id, time); return run?.kind === 'across' ? runPoint(run, run.ids.indexOf(id), time, into, LIFT) : null; };
      return mine.some((run) => leads(run).length > 1) ? [plain, { until, at: lifted }] : [plain];
    });
  }
  /** The tick from which these marbles are at rest where the rack has them. */
  private landed(ids: readonly number[]): number {
    return Math.max(this.clock, ...this.upper.runs.filter((run) => run.kind === 'across' && run.ids.some((id) => ids.includes(id))).map(runEnds));
  }
  /** Sends off every order whose turn has come. */
  private dispatch(): void {
    const { upper } = this, tubes = new Set<number>(), left: Order[] = [];
    for (const order of upper.waiting) {
      if (!tubes.has(order.from) && !tubes.has(order.to)) {
        const run = order.type === 'send' ? this.send(order) : this.pour(order);
        if (run) { upper.runs.push(run); continue; }
      }
      tubes.add(order.from).add(order.to);
      left.push(order);
    }
    upper.waiting = left;
  }
  private send({ from, to, ids, fromSlot, toSlot }: Extract<Order, { type: 'send' }>): Run {
    const lifted = (tube: number): number => this.clock + Math.ceil(this.upper.lids[tube]! / LID.opens);
    const leaving = this.upper.runs.filter((run) => run.kind === 'down' && run.from === to);
    const make = (start: number): Run => acrossRun(from, to, ids, fromSlot, toSlot, start), probe = make(0);
    const soonest = Math.max(this.landed(ids), lifted(from), lifted(to) - nears(probe, IN_THE_MOUTH), ...leaving.map((run) => gateShut(run) - nears(probe, AT_THE_GATE)));
    return clearStart(make, soonest, this.traffic(ids));
  }
  /**
   * Crates go through the neck one after another, whatever the pile does: tapping fast then comes to the same end as tapping
   * slowly. A crate leaves once the ones before it are sure to be through by the time it gets there.
   */
  private pour({ from, ids }: Extract<Order, { type: 'tip' }>): Run | null {
    const { rules } = this.machine, { pending } = rules.state, earlier = Math.min(...ids.map((id) => pending.indexOf(id)));
    if (earlier > rules.free || earlier > 6) return null;
    const make = (start: number): Run => downRun(from, ids, start), soonest = this.landed(ids) + GATE.opens;
    if (earlier && this.clock + earlier * TURN + SPARE > arrives(make(soonest), 0)) return null;
    return clearStart(make, soonest, this.traffic(ids));
  }

  move(from: number, to: number): TubeMoveResult {
    if (this.status !== 'playing') return { ok: false, reason: 'finished' };
    const before = { rack: structuredClone(this.upper.rack), ids: this.upper.ids.map((ids) => [...ids]) };
    const result = moveRack(this.rackDef, this.upper.rack, from, to);
    if (!result.ok) return result;
    this.before.push({ type: 'move', ...before });
    const ids = this.upper.ids[from]!.splice(result.fromSlot).reverse();
    this.upper.ids[to]!.push(...ids);
    this.upper.waiting.push({ type: 'send', from, to, ids, fromSlot: result.fromSlot + ids.length - 1, toSlot: result.toSlot });
    this.dispatch();
    this.actions.push({ step: this.steps, type: 'move', from, to });
    return result;
  }

  tip(tube: number): Tip {
    if (this.status !== 'playing') return 'finished';
    if (!this.closed(tube)) return 'open';
    this.before.push({ type: 'tip', upper: this.keep() });
    this.machine.tap(this.colors.indexOf(openCrate(this.upper.rack, tube)));
    const ids = this.upper.ids[tube]!.splice(0);
    this.upper.waiting.push({ type: 'tip', from: tube, to: tube, ids });
    this.dispatch();
    this.actions.push({ step: this.steps, type: 'tap', at: tube });
    return 'tipped';
  }

  /**
   * Takes the last action back. A move sends its marbles home and leaves the machine running; a tip winds everything back to
   * its moment. When a jam is certain it takes back everything since the tip that made it so, and that tip: one Undo always
   * leaves a position that can be won.
   */
  undo(): Before['type'] | null {
    if (!this.canUndo) return null;
    let before = this.before.pop()!;
    // Only a tip can bring a jam about, and going back to it restores what was moved since.
    if (this.doomed) while (before.type === 'move' || this.rewind(before).doomed) before = this.before.pop()!;
    else if (before.type === 'tip') this.rewind(before);
    else this.sendHome(before);
    this.actions.push({ step: this.steps, type: 'undo' });
    return before.type;
  }

  private rewind(before: Extract<Before, { type: 'tip' }>): this {
    this.machine.undo();
    this.upper = before.upper;
    return this;
  }
  private sendHome({ rack, ids: home }: Extract<Before, { type: 'move' }>): void {
    const from = this.upper.ids.findIndex((ids, tube) => ids.length > home[tube]!.length), to = this.upper.ids.findIndex((ids, tube) => ids.length < home[tube]!.length);
    const slot = this.upper.ids[to]!.length, ids = this.upper.ids[from]!.slice(home[from]!.length).reverse();
    // The last to arrive leaves first, so every marble comes home to its own place.
    this.upper.rack = rack;
    this.upper.ids = home;
    // Still waiting to leave, it never left.
    if (!this.recall(ids)) this.upper.waiting.push({ type: 'send', from, to, ids, fromSlot: home[from]!.length + ids.length - 1, toSlot: slot });
    this.dispatch();
  }
  private recall(ids: readonly number[]): boolean {
    const last = this.upper.waiting.at(-1);
    if (last?.type !== 'send' || last.ids.length !== ids.length || !last.ids.every((id) => ids.includes(id))) return false;
    this.upper.waiting.pop();
    return true;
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
    this.dispatch();
    for (const run of upper.runs) if (run.kind === 'across' && run.start + run.ticks === upper.clock) events.push({ type: 'arrived', tube: run.to, count: run.ids.length });
    if (this.machine.rules.status === 'jammed') upper.jammedFor = upper.runs.some(({ kind }) => kind === 'down') ? 0 : upper.jammedFor + 1;
    events.push(...this.machine.step());
    upper.runs = upper.runs.filter((run) => runEnds(run) > upper.clock);
    upper.lids.forEach((lid, tube) => {
      if (!this.closed(tube)) upper.lids[tube] = Math.max(0, lid - LID.opens);
      else if (lid < 1 && !upper.runs.some((run) => run.to === tube) && !upper.waiting.some((order) => order.to === tube)) {
        upper.lids[tube] = Math.min(1, lid + LID.shuts);
        if (upper.lids[tube] === 1) events.push({ type: 'shut', tube, color: upper.rack.tubes[tube]![0]! });
      }
    });
    return events;
  }

  snapshot() {
    const { rack, clock, runs, lids } = this.upper;
    return { rack: rack.tubes, closed: rack.spent, clock, runs: runs.length, lids, belt: this.machine.rules.occupancy, funnel: this.machine.rules.funnelCount, boxes: this.machine.rules.state.dockNext, status: this.status };
  }
  fingerprint(): string { return fingerprintOf(this.machine.fingerprint(), JSON.stringify(this.upper)); }
  dispose(): void { this.machine.world.free(); }
}
