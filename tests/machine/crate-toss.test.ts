import { beforeAll, expect, it } from 'vitest';
import { initPhysics, Machine } from '../../src/machine/machine';
import { CRATE, MARBLE_RADIUS } from '../../src/machine/layout';
import { BOARDS } from '../../src/sim/boards';
import { PLAY_ORDER } from '../../src/campaign';
import { crateToss } from '../../src/view/funnel-feel';
import { FUNNEL_WITNESSES } from '../witnesses';

beforeAll(initPhysics);

const FLOOR = CRATE.floorThickness, HALF = CRATE.halfWidth, INNER = CRATE.halfWidth - CRATE.wallThickness, TOP = CRATE.floorThickness + CRATE.wallHeight;
/** Left, right, back and front walls in the crate's own frame, as [x, y, z] low and high corners. */
const WALLS = [
  [[-HALF, FLOOR, -HALF], [-INNER, TOP, HALF]], [[INNER, FLOOR, -HALF], [HALF, TOP, HALF]],
  [[-HALF, FLOOR, -HALF], [HALF, TOP, -INNER]], [[-HALF, FLOOR, INNER], [HALF, TOP, HALF]],
] as const;

/** The smallest gap between a thrown crate's drawn walls and any marble, over one pour. */
function gap(machine: Machine, column: number): { gap: number; open: number } {
  const pose = { x: 0, y: 0, z: 0, qx: 0, qy: 0, qz: 0, qw: 1 }, toss = { y: 0, z: 0, tilt: 0, size: 1 };
  const least = { gap: Infinity, open: 0 };
  if (!machine.tap(column).ok) return least;
  let before = new Map<number, { x: number; y: number; z: number }>(), openBefore = 0;
  for (let tick = 0; tick < 60 * CRATE.openSeconds + 12; tick++) {
    machine.step();
    const crate = machine.readCrates().find((entry) => entry.open > 0 && entry.visible);
    const now = new Map<number, { x: number; y: number; z: number }>();
    // A load still in its own crate rides that crate, wherever it is drawn.
    for (const marble of machine.rules.state.marbles) if (marble.status !== 'in-supply') { machine.readMarble(marble.id, pose); now.set(marble.id, { x: pose.x, y: pose.y, z: pose.z }); }
    // Drawn frames fall between ticks, so look at the way there as well.
    if (crate) for (const blend of [0.25, 0.5, 0.75, 1]) {
      const open = openBefore + (crate.open - openBefore) * blend;
      crateToss(open, toss);
      if (toss.size < 0.05) continue;
      const cos = Math.cos(toss.tilt), sin = Math.sin(toss.tilt);
      for (const [id, to] of now) {
        const from = before.get(id) ?? to;
        const at = (axis: 'x' | 'y' | 'z'): number => from[axis] + (to[axis] - from[axis]) * blend;
        const dx = at('x') - crate.x, dy = at('y') - crate.y - toss.y, dz = at('z') - crate.z - toss.z;
        const local = [dx / toss.size, (dy * cos + dz * sin) / toss.size, (dz * cos - dy * sin) / toss.size];
        for (const [low, high] of WALLS) {
          const away = Math.hypot(...local.map((value, axis) => Math.max(low[axis]! - value, 0, value - high[axis]!)));
          const clear = away * toss.size - MARBLE_RADIUS;
          if (clear < least.gap) { least.gap = clear; least.open = open; }
        }
      }
    }
    openBefore = crate?.open ?? 0; before = now;
  }
  return least;
}

it('throws an emptied crate clear of every marble it lets go', () => {
  const boards = PLAY_ORDER.conveyor.slice(0, 60).filter((_, index) => index % 6 === 0).map((id) => BOARDS.find((board) => board.id === id)!);
  const worst = boards.map((board) => {
    const machine = new Machine(board);
    let least = { gap: Infinity, open: 0 };
    for (const letter of FUNNEL_WITNESSES[board.id]!.slice(0, 5)) {
      const found = gap(machine, letter.charCodeAt(0) - 65);
      if (found.gap < least.gap) least = found;
    }
    return { id: board.id, ...least };
  });
  for (const { id, gap: least, open } of worst) expect(least, `${id} at ${open.toFixed(2)}`).toBeGreaterThan(-0.001);
});
