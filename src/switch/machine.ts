import { fingerprintOf, type Replayable, type ReplayAction } from '../engine/replay';
import { FORKS, GROUP, nextSetting, planRun, sideOf, TIMING, type Failure, type Fork, type Plan, type Program, type Side, type SwitchDef } from './rules';

/** Tap targets in a replay log: forks are 0 to 3. */
export const BUTTON = 4, HINT = 5;

/** `set`: waiting for the player. `run`: marbles rolling. `stop`: a wrong group on show. `back`: the run going backwards. */
export type Phase = 'set' | 'run' | 'stop' | 'back' | 'won';
/** `button` puts a stopped or rolling run away; only from `set` does it start one. */
export type Tap = 'set' | 'started' | 'put-away' | 'refused';
export type MachineEvent =
  | { readonly type: 'fork'; readonly fork: Fork }
  | { readonly type: 'rock'; readonly fork: Fork }
  | { readonly type: 'land'; readonly group: number; readonly marble: number }
  | { readonly type: 'wrong' | 'won' };

interface Settings { readonly program: Program; readonly pins: readonly boolean[] }

/** The rules with their clock: every state follows from the taps and the ticks they landed on. */
export class SwitchMachine implements Replayable {
  steps = 0;
  readonly actions: ReplayAction[] = [];
  phase: Phase = 'set';
  /** Where the run stands, in ticks since the button. It goes backwards in `back`. */
  clock = 0;
  /** Different programs run so far. Watching the same one again is free. */
  runs = 0;
  plan: Plan;
  /** The mistake on show, from the stop until the player's next tap. */
  mark: Failure | null = null;
  private settings: Settings;
  private readonly before: Settings[] = [];
  private lastRun = '';
  private wait = 0;
  private from = 0;

  constructor(readonly board: SwitchDef) {
    this.settings = { program: board.start, pins: FORKS.map((fork) => board.pinned.includes(fork)) };
    this.plan = planRun(board.start, board.delivery);
  }

  get program(): Program { return this.settings.program; }
  get canUndo(): boolean { return this.before.length > 0; }
  pinned(fork: Fork): boolean { return this.settings.pins[fork]!; }
  /** The exit a fork is tilted to at this moment of the run. */
  side(fork: Fork): Side { return sideOf(this.program[fork], this.plan.rocks[fork]!.filter((tick) => tick <= this.clock).length); }
  /** Groups wholly in their jars. */
  get sorted(): number {
    return this.plan.routes.filter((route) => route.tick + (GROUP - 1) * TIMING.marble <= this.clock).length;
  }

  private record(action: { type: 'tap'; at: number } | { type: 'undo' }): void { this.actions.push({ step: this.steps, ...action }); }
  private change(settings: Settings): void { this.settings = settings; this.plan = planRun(settings.program, this.board.delivery); }
  private ready(): void { this.phase = 'set'; this.clock = 0; this.mark = null; }

  tap(at: number): Tap {
    if (this.phase === 'won') return 'refused';
    if (at === BUTTON) {
      const rolling = this.phase !== 'set';
      this.record({ type: 'tap', at });
      if (this.phase === 'run') { this.phase = 'back'; this.from = this.clock; this.wait = 0; return 'put-away'; }
      this.ready();
      if (rolling) return 'put-away';
      const program = this.program.join('');
      if (program !== this.lastRun) { this.runs++; this.lastRun = program; }
      this.phase = 'run';
      return 'started';
    }
    if (at === HINT) {
      const wrong = this.wrongFork;
      if (wrong === null) return 'refused';
      this.record({ type: 'tap', at });
      this.edit(wrong, this.board.solution[wrong], true);
      return 'set';
    }
    const fork = at as Fork;
    if (!FORKS.includes(fork) || this.phase === 'run' || this.pinned(fork)) return 'refused';
    this.record({ type: 'tap', at });
    this.edit(fork, nextSetting(this.program[fork]), false);
    return 'set';
  }

  private edit(fork: Fork, setting: Program[number], pin: boolean): void {
    this.before.push(this.settings);
    const program = [...this.program] as [...Program], pins = [...this.settings.pins];
    program[fork] = setting;
    if (pin) pins[fork] = true;
    this.change({ program, pins });
    this.ready();
  }

  /** The first fork that is not on its answer: what a hint sets. */
  get wrongFork(): Fork | null { return FORKS.find((fork) => this.program[fork] !== this.board.solution[fork]) ?? null; }

  /** Takes the last change of a fork back, also after runs made since. The runs made stay made. */
  undo(): boolean {
    const settings = this.before.pop();
    if (!settings) return false;
    this.record({ type: 'undo' });
    this.change(settings);
    this.ready();
    return true;
  }

  perform(action: ReplayAction): boolean {
    if (action.type === 'undo') return this.undo();
    return action.type === 'tap' && this.tap(action.at) !== 'refused';
  }

  step(): readonly MachineEvent[] {
    this.steps++;
    if (this.phase === 'stop' && --this.wait <= 0) { this.phase = 'back'; this.from = this.clock; this.wait = 0; }
    else if (this.phase === 'back') {
      const left = 1 - ++this.wait / TIMING.rewind;
      this.clock = this.from * left * left * (3 - 2 * left);
      if (left <= 0) { this.phase = 'set'; this.clock = 0; }
    }
    if (this.phase !== 'run') return [];
    this.clock++;
    const { routes, rocks, failure, end } = this.plan, now = this.clock, events: MachineEvent[] = [];
    routes.forEach((route, group) => {
      for (const pass of route.passes) if (pass.tick === now) events.push({ type: 'fork', fork: pass.fork });
      const marble = (now - route.tick) / TIMING.marble;
      if (marble >= 0 && marble < GROUP && marble % 1 === 0) events.push({ type: 'land', group, marble });
    });
    rocks.forEach((ticks, fork) => { if (ticks.includes(now)) events.push({ type: 'rock', fork: fork as Fork }); });
    if (now >= end) {
      if (failure) { this.phase = 'stop'; this.wait = TIMING.show; this.mark = failure; events.push({ type: 'wrong' }); }
      else { this.phase = 'won'; events.push({ type: 'won' }); }
    }
    return events;
  }

  snapshot() {
    return { program: this.program.join(''), pins: this.settings.pins, phase: this.phase, clock: this.clock, runs: this.runs, sorted: this.sorted, mark: this.mark };
  }
  fingerprint(): string {
    return fingerprintOf(JSON.stringify([this.snapshot(), this.wait, this.from, this.lastRun, this.before.map(({ program, pins }) => [program.join(''), pins])]));
  }
}
