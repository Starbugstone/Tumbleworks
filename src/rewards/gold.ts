import type { ReplayAction } from '../engine/replay';
import { numbered } from '../numbered';
import { PARS } from './pars';

export type Gold = 1 | 2 | 3;

/**
 * How hard a belt or a loop is being pushed: what rides on it, and once it is full, also what waits for room.
 * Many boards are cut so tight that every win fills them; counting on past full still tells a tidy win from a pile-up.
 */
export const loadOf = (riding: number, capacity: number, waiting: number): number => riding < capacity ? riding : capacity + waiting;

const pars = new Map(PARS.split('\n').flatMap((run) => {
  const [first = '', ...values] = run.split(' ');
  return numbered(first, values.map(Number));
}));
/** The third marble's target. Development boards outside the campaign have none, and nothing to beat. */
export const parFor = (id: string): number | undefined => pars.get(id);

/**
 * One attempt at a level, watched from outside the game: nothing here enters the machine, its fingerprint or a replay log.
 * The peak belongs to the line being played. Each accepted action stores the peak it started from and undo takes it back,
 * however far the earlier marbles have moved on since.
 */
export class Attempt {
  peak: number;
  /** A hint showed a move. Undo cannot make the player forget it, so only a restart clears it. */
  hinted = false;
  private read: number;
  private readonly before: number[] = [];

  constructor(private readonly actions: readonly ReplayAction[], measure: number) {
    this.peak = measure;
    this.read = actions.length;
  }

  /** Call after every tick and every action. */
  observe(measure: number): void {
    for (; this.read < this.actions.length; this.read++) {
      if (this.actions[this.read]!.type === 'undo') this.peak = this.before.pop() ?? this.peak;
      else this.before.push(this.peak);
    }
    if (measure > this.peak) this.peak = measure;
  }

  gold(par: number | undefined): Gold {
    if (this.hinted) return 1;
    return par === undefined || this.peak <= par ? 3 : 2;
  }
}
