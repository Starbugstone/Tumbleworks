import { FORKS, type Fork, type Program } from '../../src/switch/rules';
import { measure, openSwitch, type Rooms } from './switch-stage';

/**
 * What can cut into a run. `stop` and `play` are the button. `twice` and `takeback` are a Play and an Undo a few ticks
 * after a Stop, `setplay` is a fork and at once the button, and `mash` is the button four times in twelve ticks, then Undo.
 */
export const CUTS = ['stop', 'play', 'undo', 'hint', 'refused', 'fork0', 'fork1', 'fork2', 'fork3', 'twice', 'takeback', 'setplay', 'mash'] as const;
export type Cut = (typeof CUTS)[number];
export const ALPHAS = [0, 0.5, 0.99] as const;
/** How long after a Stop the second press comes. */
const LATER = [1, 9, 17];

export interface Sweep { readonly moments?: readonly number[]; readonly cuts?: readonly Cut[]; readonly alphas?: readonly number[] }
export interface Swept { cases: number; frames: number }

/**
 * Plays one setting again and again and cuts in at every tick, with the picture standing between two ticks as a phone
 * leaves it. Measures the picture before the cut, the one drawn at once after it, and all others until nothing swings
 * any more: from there on the run is the uncut one.
 */
export function sweep(id: string, program: Program, reduced: boolean, into: Rooms, { moments, cuts = CUTS, alphas = ALPHAS }: Sweep = {}): Swept {
  const { runtime, view, set } = openSwitch(id, reduced), { machine, board } = runtime, live = FORKS.filter((fork) => !board.pinned.includes(fork)), done: Swept = { cases: 0, frames: 0 };
  const calm = (): boolean => view.away >= 1 && view.raised === Number(machine.mark !== null) && view.forks.every(({ swing, pop }) => swing.resting && pop.resting) && [...view.jars.values()].every(({ hop }) => hop.resting);
  const rest = (): void => { for (let i = 0; machine.phase !== 'set' || !calm(); i++) { if (i > 400) throw new Error('never comes to rest'); runtime.step(); } runtime.render(0, 0); };
  let what = '';
  const look = (alpha: number, seconds: number): void => { runtime.render(alpha, seconds); done.frames++; measure(view, into, () => `${id} ${program.join('')} ${what} ${machine.phase} ${machine.clock.toFixed(1)}`); };
  const follow = (alpha: number): void => { for (let i = 0; machine.phase === 'back' || !calm(); i++) { if (i > 400) throw new Error(`${what} never comes to rest`); runtime.step(); look(alpha, 1 / 60); } };
  /** Plays up to a tick after the button, the last fork set being a different one each time. */
  const play = (moment: number): string => {
    const fork = `fork${live[moment % live.length]!}`;
    for (let i = 0; i < 4; i++) runtime.activate(fork);
    rest();
    runtime.activate('plunger');
    for (let i = 0; i < moment; i++) runtime.step();
    return fork;
  };
  set(program);
  rest();
  const { plan } = machine, length = plan.failure ? plan.end + 71 : plan.end - 1;
  for (const moment of moments ?? Array.from({ length }, (_, i) => i + 1)) for (const cut of cuts) for (const later of cut === 'twice' || cut === 'takeback' ? LATER : [0]) for (const alpha of alphas) {
    const running = moment < plan.end, fork = cut.startsWith('fork') ? Number(cut.at(-1)) as Fork : null;
    if (running ? cut === 'play' || cut === 'setplay' || fork !== null : cut === 'stop' || cut === 'refused' || later > 0) continue;
    if (fork !== null && !live.includes(fork) || cut === 'hint' && machine.wrongFork === null) continue;
    const last = play(moment);
    what = `${cut}${later || ''}@${moment}+${alpha}`;
    look(alpha, 1 / 60);
    if (cut === 'undo') runtime.undo();
    else if (cut === 'hint') runtime.hint();
    else if (cut === 'refused') for (const each of FORKS) runtime.activate(`fork${each}`);
    else runtime.activate(cut === 'setplay' ? last : fork === null ? 'plunger' : cut);
    look(0, 0);
    const wait = (ticks: number, press: boolean): void => {
      for (let i = 0; i < ticks; i++) { runtime.step(); look(alpha, 1 / 60); }
      if (press) runtime.activate('plunger'); else runtime.undo();
      look(0, 0);
    };
    if (later) wait(later, cut === 'twice');
    else if (cut === 'setplay') wait(1, true);
    else if (cut === 'mash') for (const press of [true, true, true, false]) wait(3, press);
    follow(alpha);
    done.cases++;
    // Back to the same setting, with nothing locked by a hint.
    if (!['undo', 'takeback', 'mash'].includes(cut)) runtime.undo();
    if (cut !== 'hint' && cut !== 'setplay' && fork === null) runtime.activate(last);
    if (machine.program.join('') !== program.join('')) throw new Error(`${what} left ${machine.program.join('')}`);
    rest();
  }
  // A win, taken back at any moment of its celebration.
  if (!plan.failure && cuts.includes('undo') && !moments) for (let frame = 0; frame <= 80; frame++) {
    const last = play(plan.end);
    what = `undo of a win, frame ${frame}`;
    look(0, 1 / 60);
    runtime.celebrate(1);
    for (let i = 0; i < Math.min(frame, 79); i++) { runtime.advanceCelebration(1 / 60); runtime.step(); look(0, 1 / 60); }
    if (frame === 80) { runtime.finishCelebration(); look(0, 0); }
    runtime.undo();
    look(0, 0);
    follow(0);
    done.cases++;
    runtime.activate(last);
    rest();
  }
  runtime.dispose();
  return done;
}
