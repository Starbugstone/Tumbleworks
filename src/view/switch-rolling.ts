import { alternates, capacityOf, GROUP, sideOf, TIMING, type Fork, type Plan, type Setting, type SwitchDef } from '../switch/rules';
import { BEAM, cupAt, dropPlace, feedPlace, feedTicks, FORK_AT, JAR, RING, tierPlace, type Flat } from './switch-layout';

const SWING = 9;
const TAIL = (GROUP - 1) * TIMING.marble;
/** Without motion a beam waits this much longer, until the group on it stands at the next fork. */
const LEAVE = TIMING.tier - TAIL - TIMING.rock;
/** Settles a touch past its stop, once. */
const swing = (t: number): number => { if (t >= 1) return 1; const u = 1 - t; return 1 - u * u * (1 - 1.9 * t); };

/** A beam's tilt at a moment of a run, positive with its right end up: it leaves on the left. */
export function beamAngle(setting: Setting, rocks: readonly number[], clock: number): number {
  if (!alternates(setting)) return setting === 'L' ? BEAM.tilt : -BEAM.tilt;
  let turned = 0;
  while (turned < rocks.length && rocks[turned]! <= clock) turned++;
  const now = sideOf(setting, turned) ? -BEAM.tilt : BEAM.tilt;
  return turned ? now * (2 * swing((clock - rocks[turned - 1]!) / SWING) - 1) : now;
}

/** How often a fork has turned by a moment of a run, as it is shown: the arrow on its hub turns with the beam. */
export const turnsBy = (rocks: readonly number[], clock: number, stepped: boolean): number => rocks.filter((tick) => tick + (stepped ? LEAVE : 0) <= clock).length;
/** The same tilt without motion: from one stop to the other in a single step, with nothing left on the beam. */
export const steppedAngle = (setting: Setting, rocks: readonly number[], clock: number): number => sideOf(setting, turnsBy(rocks, clock, true)) ? -BEAM.tilt : BEAM.tilt;

/** Where every marble of a run is at any moment: the machine keeps the clock, and this only looks it up. */
export class Rolling {
  private readonly slots: readonly { readonly capacity: number; readonly first: number }[];

  constructor(readonly board: SwitchDef, private readonly plan: Plan) {
    const filled = new Map<string, number>();
    this.slots = plan.routes.map((route) => {
      const capacity = capacityOf(board, route.jar), before = filled.get(route.jar) ?? 0;
      filled.set(route.jar, before + GROUP);
      // A wrong run stops before a marble can come to a full jar; its place there only aims the fall.
      return { capacity, first: before % capacity };
    });
  }

  starts(group: number, marble: number): number { return this.plan.routes[group]!.passes[0]!.tick + marble * TIMING.marble - feedTicks(group, marble); }

  at(group: number, marble: number, clock: number, into: Flat): Flat {
    const { passes } = this.plan.routes[group]!, now = clock - marble * TIMING.marble, first = passes[0]!.tick;
    if (now < first) return feedPlace(group, marble, now - first + feedTicks(group, marble), into);
    let index = passes.length - 1;
    while (passes[index]!.tick > now) index--;
    const pass = passes[index]!;
    if (index < passes.length - 1) return tierPlace(pass.fork, pass.side, now - pass.tick, into);
    const { capacity, first: slot } = this.slots[group]!;
    return dropPlace(pass.fork, pass.side, capacity, slot + marble, now - pass.tick, into);
  }

  /**
   * Without motion a group stands at one fork, then at the next, on the same beat. On the long way down to an outer jar it
   * waits once more in the shaft, so that its fork is free to turn and to take the next group.
   */
  stepped(group: number, marble: number, clock: number, into: Flat): Flat {
    const { passes, tick } = this.plan.routes[group]!;
    if (clock >= tick) return this.at(group, marble, tick + marble * TIMING.marble, into);
    const standing = passes.filter((pass) => pass.tick <= clock).at(-1);
    if (!standing) return this.at(group, marble, 0, into);
    return this.at(group, marble, standing.tick + (clock - standing.tick >= TIMING.tier ? 31 : TIMING.marble * GROUP), into);
  }

  /** The way a group came to a fork, from under its cup to the ring round that fork. */
  trail(group: number, fork: Fork, spacing: number): Flat[] {
    const points: Flat[] = [], cup = cupAt(group), to = FORK_AT[fork]!, at = { x: 0, y: 0 };
    let last: Flat | null = null;
    for (let clock = this.starts(group, 0); clock <= this.plan.end; clock += 0.25) {
      this.at(group, 0, clock, at);
      if (at.y > cup.y - 0.6 || last && Math.hypot(at.x - last.x, at.y - last.y) < spacing) continue;
      if (Math.hypot(at.x - to.x, at.y - to.y + RING.drop) < RING.radius) break;
      points.push(last = { ...at });
    }
    return points;
  }

  /** Where the beams as they stand send the first group, down to the mouth of a jar. It shows the rule, not the answer. */
  preview(spacing: number): Flat[] {
    const { tick } = this.plan.routes[0]!, points: Flat[] = [];
    const last = this.at(0, 0, 0, { x: 0, y: 0 });
    let walked = 0;
    for (let clock = 0.25; clock < tick - 2; clock += 0.25) {
      const at = this.at(0, 0, clock, { x: 0, y: 0 });
      walked += Math.hypot(at.x - last.x, at.y - last.y);
      last.x = at.x; last.y = at.y;
      if (at.y < JAR.mouth) break;
      if (walked >= spacing) { points.push(at); walked -= spacing; }
    }
    return points;
  }
}
