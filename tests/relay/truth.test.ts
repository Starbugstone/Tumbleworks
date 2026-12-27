import * as THREE from 'three';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { tubeMoveRejection } from '../../src/puzzles/rules';
import { RELAY_BOARDS } from '../../src/relay/boards';
import { FIRST, STEP, tubeX } from '../../src/relay/layout';
import { initPhysics, PATIENCE } from '../../src/relay/machine';
import { CAPACITY, relayActions } from '../../src/relay/rules';
import type { Color } from '../../src/sim/types';
import { RACK, SLOT_MARK } from '../../src/view/relay-parts';
import { measure, newPicture, openRelay, PARTS, rooms } from '../fixtures/relay-stage';
import { read, type Order } from './lines';

beforeAll(initPhysics);
afterEach(() => vi.unstubAllGlobals());

/**
 * What a tube is comes from the accepted rack at once, however far behind the marbles are: whether it is a crate, its pattern,
 * and what a finger takes from it. Checked in every picture of random fast play: a few games, or with `TRUTH=<seed>/<games>` many.
 */
const [seed, games] = (process.env['TRUTH'] ?? '3/12').split('/').map(Number) as [number, number];
vi.setConfig({ testTimeout: process.env['TRUTH'] ? 1_800_000 : 60_000 });
const ALPHAS = [0, 0.5, 0.99], TUBES = [0, 1, 2, 3, 4, 5], inverse = RACK.clone().invert(), matrix = new THREE.Matrix4(), at = new THREE.Vector3();
type Opened = ReturnType<typeof openRelay>;

/** The pattern on a tube's lid, and those beside its places, as drawn. */
function patterns({ view }: Opened, tube: number): { lid: Color | null; beside: (Color | null)[] } {
  const mark = view.marks[tube]!, beside = new Array<Color | null>(CAPACITY).fill(null);
  for (const { color, mesh } of view.slots as unknown as { color: Color; mesh: THREE.InstancedMesh }[]) for (let i = 0; i < mesh.count; i++) {
    mesh.getMatrixAt(i, matrix);
    at.setFromMatrixPosition(matrix).applyMatrix4(inverse);
    if (Math.abs(at.x - tubeX(tube) - SLOT_MARK.x) < 0.01) beside[Math.round((at.y - FIRST) / STEP)] = color;
  }
  return { lid: mark.visible ? [...view.prints].find(([, print]) => print === mark.material)![0] as Color : null, beside };
}
const colored = ({ game }: Opened, id: number): Color => game.machine.marbleColor(id);
/** Marbles seen whole inside a tube. */
function inside({ view }: Opened, tube: number): number[] {
  return view.crowd.drawn.filter((_, i) => { view.crowd.mesh.getMatrixAt(i, matrix); at.setFromMatrixPosition(matrix).applyMatrix4(inverse); return matrix.getMaxScaleOnAxis() > 0.99 && Math.abs(at.x - tubeX(tube)) < 0.05 && Math.abs(at.z) < 0.05 && at.y > FIRST - 0.1 && at.y < 4; });
}
/** A gate's own middle is over its tube when it is shut, and well behind it when it is open. */
const gateOpen = ({ view }: Opened, tube: number): boolean => { view.gates.getMatrixAt(tube, matrix); return at.setFromMatrixPosition(matrix).applyMatrix4(inverse).z < -0.01; };
/** Ticks in which the six marbles of a crate may stand still once it was tipped: its gate opens. */
const LEAVES = 4;
interface Stands { tick: number; key: string; since: number }
const standing = new WeakMap<object, Stands[]>();
/** Reads the picture as a player would, and says what is not as the rules have it. */
function lies(opened: Opened, finger: number | null, reduced: boolean): string[] {
  const { game, view } = opened, told: string[] = [], stands = standing.get(game) ?? TUBES.map((): Stands => ({ tick: -1, key: '', since: game.clock }));
  standing.set(game, stands);
  for (const tube of TUBES) {
    const held = game.rack.tubes[tube]!, { lid, beside } = patterns(opened, tube), shown = beside.filter(Boolean) as Color[];
    if (game.closed(tube)) {
      // The lid comes down out of the head: until it is all the way down the six beside the marbles stay.
      if ((lid ? lid !== held[0] : false) || shown.some((each) => each !== held[0]) || !(reduced || game.lid(tube) === 1 && lid) && shown.length < CAPACITY) told.push(`crate ${tube} of ${held[0]} shows ${lid} and ${beside}`);
      if (reduced && inside(opened, tube).some((id) => colored(opened, id) !== held[0])) told.push(`crate ${tube} of ${held[0]} holds ${inside(opened, tube).map((id) => colored(opened, id))}`);
    } else if (held.length) {
      if (lid || beside.some((each, slot) => each !== (held[slot] ?? null))) told.push(`tube ${tube} of ${held} shows ${lid} and ${beside}`);
    } else {
      if (lid || shown.length) told.push(`empty tube ${tube} shows ${lid} and ${beside}`);
      if (reduced && inside(opened, tube).length) told.push(`empty tube ${tube} holds ${inside(opened, tube)}`);
      if (game.pouring(tube) && game.gate(tube) === 1 && !gateOpen(opened, tube) || reduced && game.pouring(tube) !== gateOpen(opened, tube)) told.push(`the gate of tube ${tube} is shut on a crate that was tipped`);
    }
    // Six marbles of one colour at rest in a tube are a crate, and nothing else may look like one.
    const stand = stands[tube]!;
    if (stand.tick === game.clock) continue;
    const six = inside(opened, tube), key = held.length || six.length < CAPACITY || new Set(six.map((id) => colored(opened, id))).size > 1 ? '' : six.map((id) => { view.crowd.mesh.getMatrixAt(view.crowd.drawn.indexOf(id), matrix); return matrix.elements[13]!.toFixed(4); }).join();
    // Undo turns the clock back.
    if (!key || key !== stand.key || game.clock < stand.tick) stand.since = game.clock;
    Object.assign(stand, { tick: game.clock, key });
    // A crate that was tipped does not stand about. Marbles moved on by an accepted order go as soon as those before them have.
    if (game.clock - stand.since > (game.pouring(tube) ? LEAVES : PATIENCE)) told.push(`empty tube ${tube} has stood full for ${game.clock - stand.since} ticks`);
  }
  const hand = view.marbles.inside.map((id) => colored(opened, id));
  if (hand.length) {
    const held = finger === null || game.closed(finger) ? [] : game.rack.tubes[finger]!;
    let count = 0;
    while (count < held.length && held.at(-1 - count) === held.at(-1)) count++;
    if (hand.length !== count || hand.some((each) => each !== held.at(-1))) told.push(`the hand has ${hand} of tube ${finger} with ${held}`);
  }
  if (reduced && finger !== null && !game.closed(finger) && game.rack.tubes[finger]!.length && !hand.length) told.push(`nothing in the hand of tube ${finger}`);
  return told;
}
const give = ({ runtime }: Opened, order: Order): void => {
  if ('tube' in order) { runtime.activate(`tube${order.tube}`); return; }
  const { selected } = runtime.inspect() as { selected: number | null };
  if (selected !== null && selected !== order.from) runtime.activate(`tube${selected}`);
  if (selected !== order.from) runtime.activate(`tube${order.from}`);
  runtime.activate(`tube${order.to}`);
};

describe.each([false, true])('with reduced motion %s', (reduced) => {
  it('every tube says what the rules have in it, and gives the hand just that, in random fast play', () => {
    let x = (seed * 7919 + 13) >>> 0, pictures = 0, drags = 0, crates = 0;
    const dice = (): number => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 2 ** 32; };
    for (let round = 0; round < games; round++) {
      const opened = openRelay(RELAY_BOARDS[round % 3]!.id, reduced), { runtime, game } = opened, haste = [2, 5, 12, 20][Math.floor(round / 3) % 4]!;
      let finger: number | null = null;
      const look = (what: string): void => { for (const alpha of ALPHAS) { runtime.render(alpha, 0); pictures++; expect(lies(opened, finger, reduced), `seed ${seed} game ${round}, ${what} at tick ${game.steps} a${alpha}`).toEqual([]); } };
      const wait = (ticks: number, what: string): void => { for (let tick = 0; tick < ticks; tick++) { runtime.step(); if (runtime.status !== 'playing') finger = null; look(what); } };
      for (let turn = 0; turn < 90 && runtime.status === 'playing'; turn++) {
        const all = relayActions(game.rackDef, game.rack), tips = all.filter(({ type }) => type === 'tip'), pool = tips.length && dice() < 0.4 ? tips : all, action = pool[Math.floor(dice() * pool.length)], pick = dice();
        if (pick < 0.06 && runtime.canUndo) runtime.undo();
        else if (action?.type === 'tip') { runtime.activate(`tube${action.tube}`); crates++; }
        else if (action && pick < 0.55) {
          // A drag from whatever tube the rules allow, at any speed, dropped, refused, cancelled or overtaken by another order.
          const target = runtime.targets(), a = target[`tube${action.from}`]!, b = target[`tube${action.to}`]!, over = 1 + Math.floor(dice() * 24), done = game.actions.length;
          runtime.press(`tube${action.from}`);
          expect(runtime.drag.start(`tube${action.from}`, a), `seed ${seed} game ${round}: a drag from ${action.from} at ${game.steps}`).toBe(true);
          finger = action.from; drags++;
          look('picked up');
          for (let step = 1; step <= over && runtime.status === 'playing'; step++) {
            runtime.drag.move({ x: a.x + (b.x - a.x) * step / over, y: a.y - 30 * Math.sin(step / over * Math.PI) }, null);
            wait(1, 'dragged');
            // A key on the keyboard plays meanwhile.
            if (pick < 0.12 && step === over >> 1) { const other = relayActions(game.rackDef, game.rack)[Math.floor(dice() * 4)]; if (other) { give(opened, other.type === 'tip' ? { tube: other.tube } : other); look('overtaken'); } }
          }
          if (runtime.status !== 'playing') break;
          const legal = tubeMoveRejection(game.rackDef, game.rack, action.from, action.to) === null, before = game.actions.length;
          finger = null;
          if (dice() < 0.15) runtime.drag.cancel(); else { runtime.drag.end(`tube${action.to}`); expect(game.actions.length - before, `seed ${seed} game ${round}: a legal drop ${action.from}>${action.to} at ${game.steps}, taken up at ${done}`).toBe(Number(legal)); }
        } else if (action) give(opened, action);
        look('ordered');
        wait(Math.ceil(dice() * haste), 'played on');
      }
      runtime.dispose();
    }
    expect(drags).toBeGreaterThan(games * 5); expect(crates).toBeGreaterThan(games / 2);
    if (process.env['TRUTH']) process.stdout.write(`truth ${seed} ${reduced}: ${pictures} pictures, ${drags} drags, ${crates} crates\n`);
  });

  it('a crate in a tube whose last crate has not left can be read before it can be tipped', () => {
    const opened = openRelay('relay-1', reduced), { runtime, view, game } = opened, room = rooms();
    let mixed = 0;
    const run = (ticks: number, look = true): void => { for (let tick = 0; tick < ticks; tick++) {
      runtime.step();
      if (look) for (const alpha of ALPHAS) {
        runtime.render(alpha, 0);
        expect(lies(opened, null, reduced), `tick ${game.steps} a${alpha}`).toEqual([]);
        if (game.closed(4) && inside(opened, 4).some((id) => colored(opened, id) !== game.rack.tubes[4]![0])) mixed++;
        if (newPicture(view)) measure(view, room, () => `tick ${game.steps} a${alpha}`);
      }
    } };
    for (const order of read('14 15 14 15 21 24 25 24 21 02 01 02 35 34')) { give(opened, order); run(40, false); }
    run(50);
    for (const order of read('!5 !4 14 34')) { give(opened, order); run(20); }
    expect(game.closed(4)).toBe(true);
    run(160);
    // The one that was there has made way, so its marbles are never taken for those of the new one.
    expect(mixed).toBe(0);
    expect(game.lid(4)).toBe(1);
    for (const part of PARTS) if (part !== 'belt' && part !== 'crates' && part !== 'cabinet') expect(room[part].gap, `${part} ${room[part].where}`).toBeGreaterThanOrEqual(0);
    runtime.dispose();
  });

  it.each([['relay-1', '04 20 12 15 21 25 12 15 10 21 35 31', 40, '!5 !1'], ['relay-2', '14 15 35 !5 05 41 04 20 25 24 02 32 30 35 13 40 43 !3 !2 45', 20, '!5 !0'], ['relay-3', '04 10 14 15 41 !1 01 04 03 05 21 24 23 24 32 31 43 41 34 23 52 35', 25, '!5 !1 !2 !4']] as const)('%s: a crate that waits for the neck has left its tube: no pattern, an open gate, no marbles at rest', (id, line, pace, tips) => {
    const opened = openRelay(id, reduced), { runtime, view, game } = opened, room = rooms();
    let waited = 0;
    const run = (ticks: number): void => { for (let tick = 0; tick < ticks; tick++) { runtime.step(); if (TUBES.some((tube) => game.pouring(tube) && !inside(opened, tube).length)) waited++; look(); } };
    const look = (): void => { for (const alpha of ALPHAS) { runtime.render(alpha, 0); expect(lies(opened, null, reduced), `tick ${game.steps} a${alpha}`).toEqual([]); if (newPicture(view)) measure(view, room, () => `tick ${game.steps} a${alpha}`); } };
    for (const order of read(line)) { give(opened, order); look(); run(pace); }
    run(20);
    for (const order of read(tips)) { give(opened, order); look(); run(18); }
    run(300);
    expect(waited, 'one of them did have to wait').toBeGreaterThan(20);
    for (const part of PARTS) if (part !== 'belt' && part !== 'crates' && part !== 'cabinet') expect(room[part].gap, `${part} ${room[part].where}`).toBeGreaterThanOrEqual(0);
    runtime.dispose();
  });

  it('a crate that Undo opens again has its patterns beside it in the very first picture', () => {
    const opened = openRelay('relay-1', reduced), { runtime, game } = opened;
    for (const order of read('14 15 14 15 21 24 25 24 21 02 01 02 35 34')) { give(opened, order); for (let tick = 0; tick < 60; tick++) runtime.step(); }
    expect(game.lid(4)).toBe(1);
    expect(runtime.undo()).toBe(true);
    for (let tick = 0; tick < 40; tick++) { for (const alpha of ALPHAS) { runtime.render(alpha, 0); expect(lies(opened, null, reduced), `tick ${tick} a${alpha}`).toEqual([]); } runtime.step(); }
    runtime.dispose();
  });

  it('a crate tipped while marbles of other tubes change places does not wait for them', () => {
    const opened = openRelay('relay-1', reduced), { runtime, game } = opened;
    for (const order of read('14 15 14 15 21 24 25 24 21 02 01 02 35')) { give(opened, order); for (let tick = 0; tick < 60; tick++) runtime.step(); }
    expect(game.lid(5)).toBe(1);
    // Put in by hand: `TRUTH=31/38` comes to it by playing, after thousands of orders.
    Object.assign((game as unknown as { upper: object }).upper, { blink: { ids: [], from: [], tubes: [0], start: game.clock } });
    give(opened, { tube: 5 });
    for (let tick = 0; tick < 40; tick++) { for (const alpha of ALPHAS) { runtime.render(alpha, 0); expect(lies(opened, null, reduced), `tick ${tick} a${alpha}`).toEqual([]); } runtime.step(); }
    runtime.dispose();
  });

  it('a second drag from the tube that has just given is taken, and dropped where the finger lifts', () => {
    const opened = openRelay('relay-1', reduced), { runtime, view, game } = opened, room = rooms(), at = runtime.targets();
    const run = (ticks: number, finger: number | null = null): void => { for (let tick = 0; tick < ticks; tick++) { runtime.step(); for (const alpha of ALPHAS) { runtime.render(alpha, 0); expect(lies(opened, finger, reduced)).toEqual([]); if (newPicture(view)) measure(view, room, () => `tick ${game.steps} a${alpha}`); } } };
    const drag = (from: number, to: number, over: number): number => {
      const a = at[`tube${from}`]!, b = at[`tube${to}`]!;
      let seen = 0;
      runtime.press(`tube${from}`);
      expect(runtime.drag.start(`tube${from}`, a)).toBe(true);
      for (let step = 1; step <= over; step++) { runtime.drag.move({ x: a.x + (b.x - a.x) * step / over, y: a.y }, null); run(1, from); if (view.marbles.inside.length) seen++; }
      runtime.drag.end(`tube${to}`);
      return seen;
    };
    drag(1, 4, 16);
    run(12);
    const before = game.rack.tubes[5]!.length;
    expect(drag(1, 5, 18), 'and it is seen in the hand').toBeGreaterThan(8);
    expect(game.rack.tubes[5]!.length).toBeGreaterThan(before);
    run(60);
    // Lifted again before it could be seen in the hand.
    drag(5, 1, 6); run(1); drag(5, 1, 2);
    run(80);
    for (const part of PARTS) if (part !== 'belt' && part !== 'crates' && part !== 'cabinet') expect(room[part].gap, `${part} ${room[part].where}`).toBeGreaterThanOrEqual(0);
    runtime.dispose();
  });

  it('a tap on the tube that has just given is answered while the first group is still on its way', () => {
    const { runtime, view, game } = openRelay('relay-1', reduced), height = (id: number): number => { view.crowd.mesh.getMatrixAt(view.crowd.drawn.indexOf(id), matrix); return at.setFromMatrixPosition(matrix).applyMatrix4(inverse).y; };
    const run = (ticks: number): void => { for (let tick = 0; tick < ticks; tick++) { runtime.step(); runtime.render(0.5, 0); } };
    runtime.activate('tube1'); runtime.activate('tube4');
    run(12);
    const top = game.held(1).at(-1)!, before = height(top);
    runtime.activate('tube1');
    run(5);
    expect(game.runs.length).toBeGreaterThan(0);
    expect(height(top) - before).toBeGreaterThan(0.4);
    runtime.dispose();
  });

  it('the hand lifts one green marble, not five, from a tube whose yellow ones have not left yet', () => {
    const opened = openRelay('relay-3', reduced), { runtime, view, game } = opened;
    for (const order of read('04 10 14 15 41 !1 21 01 42 20 23 02 30 41 31 23 34 !1')) { give(opened, order); for (let tick = 0; tick < 5; tick++) runtime.step(); }
    while (game.steps < 119) runtime.step();
    give(opened, { from: 5, to: 1 });
    while (game.steps < 125) runtime.step();
    const a = runtime.targets()['tube5']!, b = runtime.targets()['tube3']!;
    expect(runtime.drag.start('tube5', a)).toBe(true);
    let seen = 0;
    for (let step = 1; step <= 90; step++) { runtime.drag.move({ x: a.x + (b.x - a.x) * Math.min(1, step / 10), y: a.y }, null); runtime.step(); for (const alpha of ALPHAS) { runtime.render(alpha, 0); expect(lies(opened, 5, reduced), `tick ${game.steps}`).toEqual([]); } seen += view.marbles.inside.length; }
    expect(seen, 'it is seen in the hand in the end').toBeGreaterThan(0);
    runtime.drag.cancel();
    runtime.dispose();
  });
});

it.each(['drop', 'cancel', 'refuse'] as const)('a group let go beside a flight is drawn at the same moment as the flight: %s', (end) => {
  const opened = openRelay('relay-3'), { runtime, view, game } = opened, room = rooms();
  const run = (ticks: number, look = false): void => { for (let tick = 0; tick < ticks; tick++) { runtime.step(); if (look) see(); } };
  const see = (): void => { for (const alpha of [0, 0.25, 0.5, 0.75, 0.99]) { runtime.render(alpha, 0); measure(view, room, () => `tick ${game.steps} a${alpha}`); } };
  for (const order of read('04 10 14 51')) { give(opened, order); run(45); }
  give(opened, { from: 1, to: 5 });
  run(1);
  const at = runtime.targets(), a = at['tube4']!, b = at[end === 'refuse' ? 'tube2' : 'tube1']!;
  runtime.press('tube4');
  run(9, true);
  expect(runtime.drag.start('tube4', a)).toBe(true);
  for (let step = 1; step <= 5; step++) { runtime.drag.move({ x: a.x + (b.x - a.x) * step / 5, y: a.y }, null); run(1, true); }
  expect(game.steps).toBe(195);
  if (end === 'cancel') runtime.drag.cancel(); else runtime.drag.end(end === 'refuse' ? 'tube2' : 'tube1');
  see();
  run(60, true);
  expect(room.marble.gap, room.marble.where).toBeGreaterThanOrEqual(0);
  runtime.dispose();
});
