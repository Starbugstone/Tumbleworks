/**
 * How lorries change places in a bay, drawn from the tick the full one finishes. It settles on its springs, pulls away
 * cab first over the near rim, and the next follows it in over the belt, brakes and lands. The rules and the machine
 * know nothing of this: a tap is accepted, and marbles are thrown, while either is still moving.
 * Offsets are from the docked place: `z` toward the viewer, `y` up.
 */
export interface LorryOffset { z: number; y: number }

const SETTLE = 0.12, PULL = 75, HOP = 0.55;
const FOLLOW = 0.22, ROLL_IN = 0.5, DROP_FROM = 0.6;
/** The next lorry starts at least this far off, so it never runs into the one ahead. */
export const SHORTEST_RUN = 6;
/** Seconds from the finish until the next lorry stands in its bay. */
export const DOCKED_AT = FOLLOW + ROLL_IN;
/** With reduced motion the bay simply changes hands at this moment. */
export const SWAP_AT = 0.2;

/** Leans back on its springs, then pulls away under steady power: slow to start, and off the board within half a second. */
export function departure(seconds: number, into: LorryOffset): LorryOffset {
  const run = seconds - SETTLE;
  if (run <= 0) {
    into.z = -0.07 * Math.sin(Math.max(0, seconds) / SETTLE * Math.PI);
    into.y = 0;
    return into;
  }
  into.z = PULL / 2 * run * run;
  const over = Math.min(1, into.z / 3);
  into.y = HOP * over * over * (3 - 2 * over);
  return into;
}

/** Comes from `distance` away at `lift` above the deck, high enough for the belt below it, and drops the last of the way. */
export function arrival(seconds: number, distance: number, lift: number, into: LorryOffset): LorryOffset {
  const t = Math.min(1, Math.max(0, (seconds - FOLLOW) / ROLL_IN));
  into.z = -distance * Math.pow(1 - t, 2.6);
  const fall = Math.max(0, (t - DROP_FROM) / (1 - DROP_FROM));
  into.y = lift * (1 - fall * fall);
  return into;
}
/** False until the next lorry has set off. */
export const underway = (seconds: number): boolean => seconds > FOLLOW;

/** Tailgate angles above level: shut on the road and while nothing on the loop is for this lorry, dropped to pour and to load. Short enough for a marble to rise past from the belt's near row. */
export const GATE = { shut: 1.45, open: -0.24, stop: -0.3, length: 0.3, thickness: 0.05 } as const;

/** The most a lorry tips and sinks on its springs. Its chassis stands 0.17 above the deck and nothing of it may reach through. */
export const TIP = { pitch: 0.035, roll: 0.065, squat: 0.04 } as const;
