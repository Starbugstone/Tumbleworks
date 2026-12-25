import { BOX, CRATE, FUNNEL } from '../machine/layout';

/** The view's own timing for Funnel Sort. The machine decides what happens and when; these only shape how it looks. */
const unit = (t: number): number => Math.max(0, Math.min(1, t));
const smooth = (t: number): number => { const u = unit(t); return u * u * (3 - 2 * u); };

/** Waiting boxes stand closer together than the machine's row, which gives every board a larger toy. */
export const QUEUE = { z: BOX.z + 1.54, spacing: 0.98 } as const;
/** How far a box has come from the head of its queue to its dock, 0 to 1. */
export const docking = (z: number): number => unit((BOX.queueZ - z) / (BOX.queueZ - BOX.z));
/** How far its drawn move has come: it holds for the first quarter while the finished box jumps clear. */
const snapUp = (z: number): number => Math.max(0, (docking(z) - 0.25) / 0.75);
/** It hops while it snaps up, never during the hold, when the finished box is still just above it. */
export const dockHop = (z: number): number => 0.16 * Math.sin(Math.PI * snapUp(z));
/** Where a box at the machine's `z` is drawn. It waits for the finished box to jump clear, then snaps up, a little past its dock and back. */
export function boxZ(z: number): number {
  if (z >= BOX.queueZ) return QUEUE.z + (z - BOX.queueZ) / BOX.queueSpacing * QUEUE.spacing;
  const back = snapUp(z) - 1;
  return QUEUE.z + (BOX.z - QUEUE.z) * (1 + 2.3 * back * back * back + 1.3 * back * back);
}

export interface Leap { x: number; y: number; z: number; spin: number; tilt: number; size: number; squash: number }
export const LEAP_SLAM = 0.045;
export const LEAP_SECONDS = 0.66;
/**
 * A finished box slams, jumps toward the player and spins away over its own side of the machine with its cargo.
 * It turns only once it has cleared its neighbours and the chute. `gain` is how far into a streak it finished.
 */
export function boxLeap(age: number, gain: number, away: number, shared: boolean, out: Leap): Leap {
  out.squash = age < LEAP_SLAM ? Math.sin(age / LEAP_SLAM * Math.PI) : 0;
  const u = unit((age - LEAP_SLAM) / (LEAP_SECONDS - LEAP_SLAM));
  const rise = 2 * u - 1;
  out.y = (2.1 + 0.35 * gain) * (1 - rise * rise * (u < 0.5 ? 1 : 0.55));
  out.z = 1.35 * smooth(u / 0.45);
  out.x = away * 2.9 * u ** 1.6;
  const turn = smooth((u - 0.13) / 0.75);
  out.spin = shared ? 0 : (away || 1) * Math.PI * (2 + gain) * turn;
  out.tilt = shared ? 0 : 0.5 * Math.sin(Math.PI * turn);
  out.size = (1 + (0.2 + 0.08 * gain) * Math.sin(Math.PI * unit(u / 0.8))) * (1 - smooth((u - 0.7) / 0.3));
  return out;
}

/** A crate behind holds for a beat while the emptied one is thrown clear, then falls the rest of the way and lands with the machine. */
export const crateFall = (progress: number): number => unit((progress - 0.6) / 0.4) ** 2;

export interface Toss { y: number; z: number; tilt: number; size: number }
/**
 * An emptied crate has let its floor go: the walls lift off the load, as high as the crate above allows, and wait for
 * the marbles to drop from between them. Only then do they fly forward over the funnel. `open` runs 0 to 1.
 */
export function crateToss(open: number, out: Toss): Toss {
  const lift = 1 - (1 - unit(open / 0.22)) ** 2, fly = unit((open - 0.36) / 0.38);
  out.y = 0.43 * lift + 1.5 * Math.max(0, fly - 0.4);
  out.z = 0.45 * open + 4 * fly; // the load drifts forward as it drops, and the walls go with it
  out.tilt = -1.6 * Math.max(0, fly - 0.3);
  out.size = 1 - smooth((open - 0.4) / 0.36);
  return out;
}

/** How far the rim has warmed: cold until the belt is over half full, whole when nothing more fits. */
export const beltWarmth = (load: number): number => smooth((load - 0.55) / 0.45);

interface At { readonly y: number; readonly z: number }
/** The sloping back the crates are racked on: it leans just behind the back edge of every crate on the board. */
export function rackLine(crates: readonly At[]): { foot: At; top: At } {
  const last = crates.reduce((a, b) => (b.y > a.y ? b : a));
  const foot = { y: 5.6, z: FUNNEL.mouth.back - 0.25 };
  return { foot, top: { y: last.y + 0.74, z: Math.min(foot.z - 0.1, last.z - CRATE.halfDepth - 0.6) } };
}
