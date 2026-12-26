import { alternates, capacityOf, GROUP, sideOf, TIMING, type Plan, type Setting, type SwitchDef } from '../switch/rules';
import { BEAM, dropPlace, feedPlace, feedTicks, tierPlace, type Flat } from './switch-layout';

const SWING = 9;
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

  /** Without motion a group stands at one fork, then at the next, on the same beat. */
  stepped(group: number, marble: number, clock: number, into: Flat): Flat {
    const { passes, tick } = this.plan.routes[group]!, lead = 5;
    if (clock >= tick) return this.at(group, marble, tick + marble * TIMING.marble, into);
    const standing = passes.filter((pass) => pass.tick <= clock).at(-1);
    return standing ? this.at(group, marble, standing.tick + lead + TIMING.marble, into) : this.at(group, marble, 0, into);
  }

  /** Where the beams as they stand send the first group. It shows the rule, not the answer. */
  preview(spacing: number): Flat[] {
    const { tick } = this.plan.routes[0]!, points: Flat[] = [];
    const last = this.at(0, 0, 0, { x: 0, y: 0 });
    let walked = 0;
    for (let clock = 0.25; clock < tick - 2; clock += 0.25) {
      const at = this.at(0, 0, clock, { x: 0, y: 0 });
      walked += Math.hypot(at.x - last.x, at.y - last.y);
      last.x = at.x; last.y = at.y;
      if (walked >= spacing) { points.push(at); walked -= spacing; }
    }
    return points;
  }
}
