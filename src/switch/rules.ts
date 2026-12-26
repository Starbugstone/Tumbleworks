import type { Color } from '../sim/types';

export const JARS = ['a', 'b', 'c', 'd'] as const;
export type Jar = (typeof JARS)[number];
export type Fork = 0 | 1 | 2 | 3;
export const FORKS: readonly Fork[] = [0, 1, 2, 3];
/** 0 leaves on the left, 1 on the right. */
export type Side = 0 | 1;
/** `L` and `R` never move. `l` and `r` rock over after every group and start on the left or the right. */
export type Setting = 'L' | 'l' | 'r' | 'R';
export type Program = readonly [Setting, Setting, Setting, Setting];

/** The diamond: where each fork's left and right exits lead. */
export const EXITS: readonly (readonly [Fork | Jar, Fork | Jar])[] = [[1, 2], ['a', 3], [3, 'd'], ['b', 'c']];
/** One tap changes one property: what the fork does next, or which side it starts on. */
const NEXT: Readonly<Record<Setting, Setting>> = { L: 'l', l: 'r', r: 'R', R: 'L' };
export const nextSetting = (setting: Setting): Setting => NEXT[setting];
export const alternates = (setting: Setting): boolean => setting === 'l' || setting === 'r';
/** Which way a fork sends its nth group, counted from 0 in the order they reach it. */
export const sideOf = (setting: Setting, arrival: number): Side =>
  setting === 'L' ? 0 : setting === 'R' ? 1 : ((arrival + (setting === 'r' ? 1 : 0)) % 2) as Side;
export const programOf = (text: string): Program => {
  if (!/^[LlrR]{4}$/.test(text)) throw new Error(`Not a program: ${text}`);
  return [...text] as unknown as Program;
};

const JARS_FROM: readonly ReadonlySet<Jar>[] = [new Set(['a', 'b', 'c', 'd']), new Set(['a', 'b', 'c']), new Set(['b', 'c', 'd']), new Set(['b', 'c'])];
export const reaches = (exit: Fork | Jar, jar: Jar): boolean => typeof exit === 'number' ? JARS_FROM[exit]!.has(jar) : exit === jar;

export interface SwitchDef {
  readonly id: string;
  readonly colors: Readonly<Record<Jar, Color>>;
  /** Where each group of three has to end, in the order they leave. A jar holds exactly what this sends it. */
  readonly delivery: readonly Jar[];
  /** Forks fixed by the puzzle: they work, but cannot be set. */
  readonly pinned: readonly Fork[];
  readonly start: Program;
  readonly solution: Program;
  /** The third gold marble: most different programs run before the win. */
  readonly runs: number;
}

export const GROUP = 3;
export const capacityOf = (board: SwitchDef, jar: Jar): number => board.delivery.filter((each) => each === jar).length * GROUP;

/** Ticks, 60 a second. Both ways into fork 3 take the same time, so groups reach every fork in the order they left. */
export const TIMING = {
  /** The first marble reaches fork 0 this long after the button. */
  lead: 36,
  /** Between two groups, and between two marbles of one group. */
  group: 33, marble: 5,
  /** Fork to fork, an outer fork down to its jar, and fork 3 down to a jar. */
  tier: 27, outer: 38, inner: 26,
  /** A free fork rocks over this long after the last marble of a group landed on it. */
  rock: 12,
  /** A wrong group stops this long after its first marble met the fork: far enough to see which way it went. */
  halt: 12,
  /** The stopped run is shown, then it runs backwards. */
  show: 48, rewind: 24,
} as const;

export interface Pass { readonly fork: Fork; readonly side: Side; readonly tick: number }
export interface Route { readonly passes: readonly Pass[]; readonly jar: Jar; /** When its first marble reaches the jar. */ readonly tick: number }
export interface Failure { readonly group: number; readonly fork: Fork; readonly side: Side; readonly tick: number }
export interface Plan {
  readonly routes: readonly Route[];
  /** Ticks at which each fork rocks over. */
  readonly rocks: readonly (readonly number[])[];
  /** The first exit, in time, from which a group can no longer reach its jar. */
  readonly failure: Failure | null;
  /** The tick the run stops on: the last marble home, or the wrong group just past its fork. */
  readonly end: number;
}

/** A whole run as a pure function of the program. Nothing during a run can change it. */
export function planRun(program: Program, delivery: readonly Jar[]): Plan {
  const arrivals = [0, 0, 0, 0];
  const rocks: number[][] = [[], [], [], []];
  const tail = (GROUP - 1) * TIMING.marble;
  let failure: Failure | null = null, end = 0;
  const routes = delivery.map((wanted, group): Route => {
    const passes: Pass[] = [];
    let tick = TIMING.lead + group * TIMING.group;
    for (let fork: Fork = 0; ;) {
      const setting = program[fork], side = sideOf(setting, arrivals[fork]!++), exit: Fork | Jar = EXITS[fork]![side];
      passes.push({ fork, side, tick });
      if (alternates(setting)) rocks[fork]!.push(tick + tail + TIMING.rock);
      if (!reaches(exit, wanted) && (!failure || tick < failure.tick)) failure = { group, fork, side, tick };
      if (typeof exit !== 'number') {
        tick += fork === 3 ? TIMING.inner : TIMING.outer;
        end = Math.max(end, tick + tail);
        return { passes, jar: exit, tick };
      }
      tick += TIMING.tier;
      fork = exit;
    }
  });
  // TypeScript cannot see the assignment inside the callback.
  const failed = failure as Failure | null;
  return { routes, rocks, failure: failed, end: failed ? failed.tick + TIMING.halt : end };
}

export const delivered = (program: Program, delivery: readonly Jar[]): readonly Jar[] => planRun(program, delivery).routes.map((route) => route.jar);
