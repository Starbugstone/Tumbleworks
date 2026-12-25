import { afterEach, expect, it, vi } from 'vitest';
import type { TubeRules } from '../../src/puzzles/rules';
import { browser, clearances, openTube, type TubeProbe } from '../fixtures/tube-stage';

/** The real runtime and view, stepped without drawing: what a pour does to the marbles, their glass and the lids on every tick. */
function open(id: string, reduced = false) {
  for (const [name, value] of Object.entries(browser(reduced))) vi.stubGlobal(name, value);
  const game = openTube(id);
  const run = (ticks: number, each?: () => void) => { for (let tick = 0; tick < ticks; tick++) { game.runtime.step(); each?.(); } };
  return { ...game, run };
}
const height = (view: TubeProbe, id: string) => { const { entity, target } = view.marbles.get(id)!; return entity.mesh.position.y - target.y; };
const displaced = (view: TubeProbe) => Math.max(...[...view.marbles.values()].map(({ entity: { mesh: { position: at } }, target }) => Math.hypot(at.x - target.x, at.y - target.y, at.z - target.z)));
const closed = (view: TubeProbe) => view.lids.filter(({ group }) => group.visible).length;

afterEach(() => vi.unstubAllGlobals());

type Worst = Record<'marbles' | 'glass' | 'lid', { gap: number; where: string }>;
const watch = (game: ReturnType<typeof open>) => {
  const worst: Worst = { marbles: { gap: 9, where: '' }, glass: { gap: 9, where: '' }, lid: { gap: 9, where: '' } };
  return { worst, check: () => clearances(game.runtime, game.view, (kind, gap, where) => { if (gap < worst[kind].gap) worst[kind] = { gap, where: where() }; }) };
};
function apart(worst: Worst): void {
  // A hair of contact is what resting on one another looks like; anything more is one plastic inside another.
  expect(worst.marbles.gap, worst.marbles.where).toBeGreaterThan(-.03);
  expect(worst.glass.gap, worst.glass.where).toBeGreaterThan(-.005);
  expect(worst.lid.gap, worst.lid.where).toBeGreaterThan(0);
}

// Four taps a second is quicker than a careful player; the wide, cupped, capped, dense and tall racks all take part.
// The rest are the boards whose marbles once met under faster taps, down to ten a second: two groups bound for one tube,
// a group sent on before it had landed, a rebound under the next group and a lift, or a marble waiting to leave, under a passing flight.
const FAST = [6, 9, 12];
for (const [id, gaps] of Object.entries({ 'tube-32': [15], 'tube-90': [15], 'tube-96': [15], 'tube-111': [15], 'tube-112': [15], 'tube-200': [15], 'tube-211': [15],
  'tube-46': FAST, 'tube-47': FAST, 'tube-58': FAST, 'tube-69': [...FAST, 15], 'tube-72': FAST, 'tube-84': FAST, 'tube-86': FAST, 'tube-55': [6], 'tube-87': [6], 'tube-104': [6, 9], 'tube-110': [6], 'tube-113': [6] })) for (const gap of gaps) {
  it(`${id}: moves tapped ${gap} ticks apart keep marbles, glass and lids apart to the last landing`, () => {
    const game = open(id), { runtime, view, tap, run } = game, { worst, check } = watch(game);
    for (const { from, to } of runtime.board.solution) { tap(from); run(gap, check); tap(to); run(gap, check); }
    expect(runtime.status).toBe('won');
    run(180, check);
    apart(worst);
    expect(displaced(view)).toBe(0);
    expect(closed(view)).toBe(new Set(runtime.board.tubes.flat()).size);
    runtime.dispose();
  });
}

it('undoes any move of a fast burst at once and plays on cleanly from there', () => {
  const game = open('tube-69'), { runtime, view, tap, run } = game, { worst, check } = watch(game);
  let busy = 0;
  for (const { from, to } of runtime.board.solution) {
    const before = JSON.stringify(runtime.rules.state.tubes);
    for (const again of [true, false]) {
      tap(from); run(6, check); tap(to); run(3, check);
      if (!again) break;
      busy = Math.max(busy, view.motions.size);
      expect(runtime.undo()).toBe(true);
      expect(JSON.stringify(runtime.rules.state.tubes)).toBe(before);
      expect([view.motions.size, displaced(view)]).toEqual([0, 0]);
    }
  }
  expect(busy).toBeGreaterThan(4);
  expect(runtime.status).toBe('won');
  run(180, check);
  apart(worst);
  expect(displaced(view)).toBe(0);
});

it('lifts a selected group on the first tick, a little too far, and holds it', () => {
  const { view, tap, run } = open('tube-1'), top = view.identities[0]!.at(-1)!, heights: number[] = [];
  run(5);
  tap(0);
  run(60, () => heights.push(height(view, top)));
  expect(heights[0]).toBeGreaterThan(.12);
  expect(Math.max(...heights)).toBeGreaterThan(.98);
  expect(heights.at(-1)).toBeCloseTo(.92, 5);
  expect(view.still).toBe(true);
  tap(0);
  run(60);
  expect(displaced(view)).toBe(0);
  expect(view.still).toBe(true);
});

it('rocks a refused tube both ways at once, alone, and leaves the rules untouched', () => {
  const { runtime, view, tap, run } = open('tube-1'), before = runtime.rules.fingerprint(), angles: number[] = [];
  run(5);
  tap(0); tap(1);
  run(60, () => { angles.push(view.cages[1]!.rotation.z); expect(view.cages[0]!.rotation.z).toBe(0); });
  expect(runtime.rules.fingerprint()).toBe(before);
  expect(Math.abs(angles[0]!)).toBeGreaterThan(.01);
  expect(Math.min(...angles)).toBeLessThan(-.005);
  expect(Math.max(...angles)).toBeGreaterThan(.005);
  expect(angles.slice(45).every((angle) => angle === 0)).toBe(true);
});

it('closes a finished tube with a lid that rests, and undo in mid-air puts every marble back at once', () => {
  const { runtime, view, tap, run } = open('tube-1'), finished = () => Number.parseInt(runtime.counter.value);
  for (const { from, to } of runtime.board.solution) {
    tap(from); run(6); tap(to);
    if (finished()) break;
    run(80);
  }
  run(12);
  expect(view.motions.size).toBeGreaterThan(0);
  runtime.undo();
  expect([view.motions.size, displaced(view), closed(view)]).toEqual([0, 0, 0]);
  run(2);
  expect([displaced(view), closed(view), view.still]).toEqual([0, 0, true]);
  const { from, to } = (runtime.game as TubeRules).hint()!;
  tap(from); run(6); tap(to); run(200);
  expect([finished(), closed(view), displaced(view), view.still]).toEqual([1, 1, 0, true]);
  runtime.undo();
  expect(closed(view)).toBe(0);
});

it('plays the same moves without springs, rocking or a falling lid under reduced motion', () => {
  const { view, tap, run } = open('tube-1', true), lifted = view.identities[0]!.at(-1)!;
  run(5);
  tap(0); run(1);
  expect(height(view, lifted)).toBeCloseTo(.92, 9);
  tap(1); run(1);
  expect(view.cages[1]!.rotation.z).toBe(0);
  const again = open('tube-1', true);
  for (const { from, to } of again.runtime.board.solution) {
    again.tap(from); again.run(3); again.tap(to);
    again.run(60, () => { for (const cage of again.view.cages) expect(cage.rotation.z).toBe(0); });
  }
  expect(again.runtime.status).toBe('won');
  expect([displaced(again.view), closed(again.view), again.view.still]).toEqual([0, 3, true]);
});

it('prints every rail pattern clear of the rail it stands on', () => {
  const { view, runtime } = open('tube-1');
  const badges = (view as unknown as { badges: { position: { z: number }; rotation: { x: number } }[][] }).badges.flat();
  expect(badges.length).toBe(runtime.board.tubes.length * runtime.board.capacity);
  // The rail's face is .05 in front of its middle; the printed plane is .44 long.
  for (const { position, rotation } of badges) expect(position.z - .22 * Math.abs(Math.sin(rotation.x))).toBeGreaterThan(.06);
});

it.each([false, true])('a finger that catches marbles on their way into a tube never costs its finish (reduced motion %s)', (reduced) => {
  const { runtime, view, tap } = open('tube-32', reduced), finishes: string[] = [];
  const run = (ticks: number) => { for (let tick = 0; tick < ticks; tick++) finishes.push(...runtime.step().filter(({ type }) => type === 'match').map(({ type }) => type)); };
  const colors = new Set(runtime.board.tubes.flat()).size;
  for (const { from, to } of runtime.board.solution) {
    tap(from); run(15); tap(to); run(6);
    // The finger lands on the tube the group is bound for, slides away and lets go over nothing.
    if (runtime.drag.start(`tube${to}`, { x: 180, y: 300 })) { runtime.drag.move({ x: 200, y: 120 }, null); run(3); runtime.drag.end(null); }
    run(60);
  }
  run(300);
  expect(runtime.status).toBe('won');
  expect(finishes).toHaveLength(colors);
  expect(closed(view)).toBe(colors);
});

// Where the finger lets go, from the centre of the destination: over it, high above it and off to each side.
const DROPS = [[0, -42], [0, 0], [0, 40], [-34, -20], [34, -20], [30, 30]] as const;
for (const id of ['tube-1', 'tube-46', 'tube-69', 'tube-111', 'tube-211']) it(`${id}: a dragged group comes down without its marbles meeting, wherever it is let go`, () => {
  for (const [dx, dy] of DROPS) {
    const game = open(id), { runtime, view, run } = game, { worst, check } = watch(game);
    for (const { from, to } of runtime.board.solution) {
      const targets = runtime.targets(), start = targets[`tube${from}`]!, end = targets[`tube${to}`]!, point = { x: end.x + dx, y: end.y + dy };
      expect(runtime.drag.start(`tube${from}`, start)).toBe(true);
      for (let step = 1; step <= 6; step++) { runtime.drag.move({ x: start.x + (point.x - start.x) * step / 6, y: start.y + (point.y - start.y) * step / 6 }, step < 6 ? null : `tube${to}`); run(1); }
      runtime.drag.end(`tube${to}`);
      run(70, check);
    }
    expect(runtime.status).toBe('won');
    expect(worst.marbles.gap, `let go at ${dx}, ${dy}: ${worst.marbles.where}`).toBeGreaterThan(-.03);
    expect(displaced(view)).toBe(0);
    runtime.dispose();
  }
});
