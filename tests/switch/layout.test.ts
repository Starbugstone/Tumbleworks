import { describe, expect, it } from 'vitest';
import { SWITCH_BOARDS } from '../../src/switch/boards';
import { capacityOf, FORKS, GROUP, JARS, planRun, TIMING, type Program } from '../../src/switch/rules';
import { carvedField, contours, fieldAt } from '../../src/view/switch-field';
import { BEAM, FORK_AT, HUB, RADIUS } from '../../src/view/switch-layout';
import { beamAngle, Rolling } from '../../src/view/switch-rolling';

const field = carvedField();
/** The walls as they are drawn: the distance to the nearest one, negative inside the face. */
const walls = contours(field, 0).flatMap((loop) => loop.map((a, i) => ({ a, b: loop[(i + 1) % loop.length]! })));
const clearance = (x: number, y: number): number => {
  let best = Infinity;
  for (const { a, b } of walls) {
    const dx = b.x - a.x, dy = b.y - a.y, t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy)));
    best = Math.min(best, (a.x + dx * t - x) ** 2 + (a.y + dy * t - y) ** 2);
  }
  return fieldAt(field, x, y) < 0 ? Math.sqrt(best) : -Math.sqrt(best);
};
const SETTINGS = ['L', 'l', 'r', 'R'] as const;
/** Every answer, and a spread of wrong programs that together use every exit from every cup. */
const cases = SWITCH_BOARDS.flatMap((board) => [board.solution, board.start, ...SETTINGS.map((s): Program => [s, s, s, s]), ...SETTINGS.map((s): Program => ['l', s, s, 'r'])].map((program) => ({ board, program })));

describe('switch machine geometry', () => {
  it('keeps every marble clear of the walls and of every other marble through whole runs', () => {
    const rooms = new Map<string, number>();
    let wall = Infinity, between = Infinity, wallAt = '', betweenAt = '';
    for (const { board, program } of cases) {
      const plan = planRun(program, board.delivery), rolling = new Rolling(board, plan);
      for (let clock = 0; clock <= plan.end; clock += 0.5) {
        const all = board.delivery.flatMap((_, group) => Array.from({ length: GROUP }, (_, marble) => ({ ...rolling.at(group, marble, clock, { x: 0, y: 0 }), id: `${group}.${marble}` })));
        for (const [index, a] of all.entries()) {
          const spot = `${Math.round(a.x * 50)},${Math.round(a.y * 50)}`;
          if (!rooms.has(spot)) rooms.set(spot, clearance(a.x, a.y) - RADIUS);
          const room = rooms.get(spot)!;
          if (room < wall) { wall = room; wallAt = `${program.join('')} ${a.id} at ${clock}: ${a.x.toFixed(2)},${a.y.toFixed(2)}`; }
          for (const b of all.slice(index + 1)) {
            const gap = Math.hypot(a.x - b.x, a.y - b.y) - RADIUS * 2;
            if (gap < between) { between = gap; betweenAt = `${program.join('')} ${a.id}/${b.id} at ${clock}: ${a.x.toFixed(2)},${a.y.toFixed(2)}`; }
          }
        }
      }
    }
    expect(wall, wallAt).toBeGreaterThan(0.01);
    expect(between, betweenAt).toBeGreaterThan(-0.002);
  });

  it('keeps every marble on top of the beams, moving or not', () => {
    let least = Infinity, where = '';
    for (const { board, program } of cases) {
      const plan = planRun(program, board.delivery), rolling = new Rolling(board, plan);
      for (let clock = 0; clock <= plan.end; clock += 0.5) for (const fork of FORKS) {
        const angle = beamAngle(program[fork], plan.rocks[fork]!, clock), pivot = FORK_AT[fork]!;
        for (let group = 0; group < 8; group++) for (let marble = 0; marble < GROUP; marble++) {
          const at = rolling.at(group, marble, clock, { x: 0, y: 0 }), dx = at.x - pivot.x, dy = at.y - pivot.y;
          if (Math.hypot(dx, dy) > 2) continue;
          const along = dx * Math.cos(angle) + dy * Math.sin(angle), up = dy * Math.cos(angle) - dx * Math.sin(angle);
          const over = Math.max(0, Math.abs(along) - BEAM.half), gap = Math.hypot(over, Math.max(0, up - BEAM.top)) - RADIUS;
          if (up > BEAM.top - 0.3 && gap < least) { least = gap; where = `${program.join('')} fork ${fork} group ${group}.${marble} at ${clock}`; }
        }
      }
    }
    expect(least, where).toBeGreaterThan(0);
  });

  it('starts every marble in its cup and seats it in its own place', () => {
    for (const board of SWITCH_BOARDS) {
      const plan = planRun(board.solution, board.delivery), rolling = new Rolling(board, plan), seen = new Set<string>();
      for (let group = 0; group < 8; group++) for (let marble = 0; marble < GROUP; marble++) {
        expect(rolling.starts(group, marble)).toBeGreaterThanOrEqual(0);
        const end = rolling.at(group, marble, plan.end, { x: 0, y: 0 });
        seen.add(`${end.x.toFixed(2)},${end.y.toFixed(2)}`);
      }
      expect(seen.size).toBe(24);
      expect(JARS.map((jar) => capacityOf(board, jar)).reduce((a, b) => a + b)).toBe(24);
    }
  });

  it('moves without a jump, from the cup to the jar', () => {
    for (const { board, program } of cases) {
      const plan = planRun(program, board.delivery), rolling = new Rolling(board, plan);
      for (let group = 0; group < 8; group++) for (let marble = 0; marble < GROUP; marble++) {
        let last = rolling.at(group, marble, 0, { x: 0, y: 0 });
        for (let clock = 1; clock <= plan.end; clock++) {
          const next = rolling.at(group, marble, clock, { x: 0, y: 0 });
          expect(Math.hypot(next.x - last.x, next.y - last.y)).toBeLessThan(0.42);
          last = next;
        }
      }
    }
  });

  it('carves closed, separate outlines, with room for the hub and the turning beam', () => {
    const loops = contours(field, 0);
    expect(loops.length).toBeGreaterThan(1);
    for (const loop of loops) expect(loop.length).toBeGreaterThan(4);
    for (const { x, y } of FORK_AT) {
      for (let a = 0; a < 40; a++) expect(fieldAt(field, x + Math.cos(a * Math.PI / 20) * HUB.radius, y - HUB.drop + Math.sin(a * Math.PI / 20) * HUB.radius)).toBeLessThan(-0.04);
      for (let t = -BEAM.tilt * 1.1; t <= BEAM.tilt * 1.1; t += 0.05) for (const end of [-1, 1]) expect(fieldAt(field, x + end * BEAM.half * Math.cos(t), y + end * BEAM.half * Math.sin(t))).toBeLessThan(-0.05);
    }
  });

  it('halts a wrong group past its fork and above any jar', () => {
    for (const { board, program } of cases) {
      const plan = planRun(program, board.delivery);
      if (!plan.failure) continue;
      const rolling = new Rolling(board, plan), { group, fork, side } = plan.failure, pivot = FORK_AT[fork]!;
      const lead = rolling.at(group, 0, plan.end, { x: 0, y: 0 });
      expect((lead.x - pivot.x) * (side ? 1 : -1)).toBeGreaterThan(0.5);
      expect(lead.y).toBeGreaterThan(-3.7);
      expect(plan.end - plan.failure.tick).toBe(TIMING.halt);
    }
  });
});
