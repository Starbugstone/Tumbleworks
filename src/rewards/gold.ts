import type { ReplayAction } from '../engine/replay';
import { numbered } from '../numbered';
import { TARGETS } from './targets';

export type Gold = 1 | 2 | 3;

const targets = new Map(TARGETS.split('\n').flatMap((run) => {
  const [first = '', ...values] = run.split(' ');
  return numbered(first, values.map(Number));
}));
/** The third marble's target: a chain of finishes to reach, or in Tube Sort the most moves. Development boards outside the campaign have none. */
export const targetFor = (id: string): number | undefined => targets.get(id);

/**
 * One attempt at a level, watched from outside the game: nothing here enters the machine, its fingerprint or a replay log.
 * `best` is the longest chain of finishes, or the moves made, on the line being played. Each accepted action stores the
 * best it started from and undo takes it back, however far the earlier marbles have moved on since.
 */
export class Attempt {
  best = 0;
  /** A hint showed a move. Undo cannot make the player forget it, so only a restart clears it. */
  hinted = false;
  private read: number;
  private readonly before: number[] = [];

  /** Conveyor games reach `target`; with `moves` it is a limit to stay within. */
  constructor(private readonly actions: readonly ReplayAction[], readonly target: number | undefined, private readonly moves = false) {
    this.read = actions.length;
  }

  /** Call after every tick and every action, with the current chain or the moves so far. */
  observe(measure: number): void {
    for (; this.read < this.actions.length; this.read++) {
      if (this.actions[this.read]!.type === 'undo') this.best = this.before.pop() ?? this.best;
      else this.before.push(this.best);
    }
    if (measure > this.best) this.best = measure;
  }

  get reached(): boolean { return this.target === undefined || (this.moves ? this.best <= this.target : this.best >= this.target); }
  /** Each marble answers for itself: the win, no hint, the target. A hint never takes the target's marble too. */
  get seats(): readonly number[] { return [0, ...(this.hinted ? [] : [1]), ...(this.reached ? [2] : [])]; }
  get gold(): Gold { return this.seats.length as Gold; }
}
