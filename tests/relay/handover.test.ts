import * as THREE from 'three';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { RELAY_BOARDS, type RelayId } from '../../src/relay/boards';
import { RADIUS } from '../../src/relay/layout';
import { initPhysics } from '../../src/relay/machine';
import { moveRack, openCrate, rackBoard, relayActions, startRack } from '../../src/relay/rules';
import type { TubeState } from '../../src/puzzles/types';
import { tubeMoveRejection } from '../../src/puzzles/rules';
import { measure, newPicture, openRelay, PARTS, rooms, type RelayProbe } from '../fixtures/relay-stage';
import { read } from './lines';

beforeAll(initPhysics);
afterEach(() => vi.unstubAllGlobals());

/**
 * From the tube to the hand, from the hand to the way into the next tube, and home again: let go at every tick round the moment
 * the last marble comes out, from every tube to every other, for groups of one to five. One pair in so many, or with
 * `HANDS=1/4` to `4/4` all of them, against every part of the machine and not only against one another.
 */
const [share, shares] = (process.env['HANDS'] ?? '0/1').split('/').map(Number) as [number, number];
vi.setConfig({ testTimeout: share ? 1_800_000 : 60_000 });
const ALPHAS = [0, 0.25, 0.5, 0.75, 0.99];
/** No marble goes further than this from one picture to the next, a quarter of a tick later. A tap draws its tick again from the start. */
const FAR = 1.3;
const matrix = new THREE.Matrix4();
/** The least room between two marbles as drawn, and the furthest one has gone since the picture before, those of one colour being alike. */
function apart(view: RelayProbe, last: Map<number, THREE.Vector3>): { gap: number; where: string; far: number; who: number } {
  const { mesh, drawn } = view.crowd, all = drawn.map((id, i) => { mesh.getMatrixAt(i, matrix); return { id, at: new THREE.Vector3().setFromMatrixPosition(matrix), radius: matrix.getMaxScaleOnAxis() * RADIUS }; });
  let gap = Infinity, where = '', far = 0, who = -1;
  const before = [...last];
  last.clear();
  for (const { id, at, radius } of all) if (radius > RADIUS * 0.99) { const same = before.filter(([other]) => Math.floor(other / 6) === Math.floor(id / 6)), gone = same.some(([other]) => other === id) ? Math.min(...same.map(([, was]) => was.distanceTo(at))) : 0; if (gone > far) { far = gone; who = id; } last.set(id, at); }
  for (let a = 0; a < all.length; a++) for (let b = a + 1; b < all.length; b++) { const one = all[a]!, two = all[b]!, room = one.at.distanceTo(two.at) - one.radius - two.radius; if (room < gap) { gap = room; where = `${one.id} and ${two.id}`; } }
  return { gap, where, far, who };
}
/** Positions with groups of one to five on top. */
const POSITIONS: readonly (readonly [RelayId, string])[] = [
  ['relay-1', ''], ['relay-1', '14 15 14 15 21 24 25 24 21'], ['relay-2', ''], ['relay-2', '14 15 35'], ['relay-3', ''], ['relay-3', '04 10 14 15 41'], ['relay-3', '04 10 14 15 41 !1 01 04 03 05 21 24 23 24 32 31'],
];
type End = 'drop' | 'cancel' | 'undo at once' | 'undo' | 'hint' | 'tap' | 'again';
const ENDS: readonly End[] = ['drop', 'cancel', 'undo at once', 'undo', 'hint', 'tap', 'again'];

interface Drag { readonly id: RelayId; readonly line: string; readonly from: number; readonly to: number; readonly over: number; readonly release: number; readonly end: End; readonly reduced?: boolean; readonly height?: number }
type Opened = ReturnType<typeof openRelay>;
const undone = ({ game }: Opened): number => (game as unknown as { before: readonly unknown[] }).before.length;
const rest = ({ runtime, view, game }: Opened): void => { for (let tick = 0; tick < 400 && (game.moving || !view.marbles.resting); tick++) runtime.step(); };
function ready(id: RelayId, line: string, reduced: boolean): Opened {
  const opened = openRelay(id, reduced), { runtime } = opened;
  for (const order of line ? read(line) : []) { if ('tube' in order) runtime.activate(`tube${order.tube}`); else { runtime.activate(`tube${order.from}`); runtime.activate(`tube${order.to}`); } for (let tick = 0; tick < 12; tick++) runtime.step(); }
  rest(opened);
  return opened;
}
/** The rack after a line, by the rules alone. */
function racked(id: RelayId, line: string): TubeState {
  const def = RELAY_BOARDS.find((each) => each.id === id)!, rack = startRack(def);
  for (const order of line ? read(line) : []) if ('tube' in order) openCrate(rack, order.tube); else moveRack(rackBoard(def), rack, order.from, order.to);
  return rack;
}
/** Drags a group over so many ticks, lets go at this tick, watches until everything is at rest, and takes back what was moved. */
function drag(opened: Opened, { id, line, from, to, over, release, end, reduced = false, height = 0 }: Drag, whole: boolean): { frames: number; count: number } {
  const { runtime, view, game } = opened, told = `${id} "${line}"${reduced ? ' reduced' : ''} ${from}>${to} over ${over} let go at ${release}, ${end}`, room = rooms(), start = undone(opened), last = new Map<number, THREE.Vector3>();
  let frames = 0, drawn = -1, first = new Map<number, THREE.Vector3>();
  const look = (): void => { if (drawn === game.steps) { last.clear(); for (const [id, was] of first) last.set(id, was); } for (const alpha of ALPHAS) {
    runtime.render(alpha, 0); frames++;
    const { gap, where, far, who } = apart(view, last);
    if (!alpha && drawn !== game.steps) { drawn = game.steps; first = new Map(last); }
    if (far > FAR && !reduced) throw new Error(`${told}: marble ${who} is seen ${far.toFixed(2)} further on at once, at tick ${game.steps} and ${alpha}`);
    if (!newPicture(view)) continue;
    // Up to the tick it is let go a drag is the same whenever that is. Marbles in the dish and on the belt have their own check.
    if (gap < 0) throw new Error(`${told}: marbles ${where} overlap by ${(-gap).toFixed(3)} at tick ${game.steps} and ${alpha}`);
    if (whole) measure(view, room, () => `${told} tick ${game.steps} a${alpha}`);
  } };
  const tick = (): void => { runtime.step(); look(); };
  const at = runtime.targets(), a = at[`tube${from}`]!, b = at[`tube${to}`]!, count = view.marbles.group(from).length;
  runtime.press(`tube${from}`);
  expect(runtime.drag.start(`tube${from}`, a), told).toBe(true);
  for (let step = 1; step <= release; step++) { const t = Math.min(1, step / over); runtime.drag.move({ x: a.x + (b.x - a.x) * t, y: a.y + height * t }, t < 0.5 ? `tube${from}` : `tube${to}`); tick(); }
  const legal = tubeMoveRejection(game.rackDef, game.rack, from, to) === null;
  if (end === 'cancel') runtime.drag.cancel(); else runtime.drag.end(`tube${to}`);
  look();
  if (end === 'undo at once' && legal) runtime.undo();
  if (end === 'hint') runtime.hint();
  // Somebody in a hurry: the same tube, or its neighbour, gives its next group away at once, past the mouth of this one.
  if (end === 'tap' || end === 'again') {
    const next = [0, 1, 2, 3, 4, 5].flatMap((source) => [0, 1, 2, 3, 4, 5].map((target) => ({ source, target }))).filter(({ source, target }) => source !== target && (end === 'again' ? source === from || source === to : source !== from && source !== to) && tubeMoveRejection(game.rackDef, game.rack, source, target) === null);
    const pick = next[(release + to) % Math.max(1, next.length)];
    if (pick) { const { selected } = runtime.inspect() as { selected: number | null }; if (selected !== null) runtime.activate(`tube${selected}`); runtime.activate(`tube${pick.source}`); runtime.activate(`tube${pick.target}`); }
  }
  look();
  for (let after = 0; after < 110; after++) {
    tick();
    if (end === 'undo' && legal && after === (release * 5 + to) % 23) { runtime.undo(); look(); }
    if (after > 12 && !game.moving && view.marbles.resting) break;
  }
  if (whole) for (const part of PARTS) if (part !== 'belt' && part !== 'crates' && part !== 'cabinet' && room[part].gap < 0) throw new Error(`${part} ${room[part].gap.toFixed(3)} ${room[part].where}`);
  expect(game.held(from).length + game.held(to).length).toBe(game.rack.tubes[from]!.length + game.rack.tubes[to]!.length);
  while (undone(opened) > start) runtime.undo();
  rest(opened);
  return { frames, count };
}

it('keeps its distance when it is let go in the tick the group has come out of its tube', () => {
  const opened = ready('relay-1', '', false);
  for (let release = 6; release <= 16; release++) drag(opened, { id: 'relay-1', line: '', from: 0, to: 5, over: 10, release, end: 'drop' }, true);
  opened.runtime.dispose();
});

it('stays clear when something else happens under the finger that still holds the group', () => {
  // At every tick from the first touch to well after the last marble is out; one in so many, or all of them.
  const line = '14 15 14 15 21 24 25 24 21 02 01 02 35 34', acts = ['undo a move', 'undo a tip', 'hint', 'tip', 'move onto its tube', 'move past it', 'resize'] as const;
  let done = 0;
  acts.forEach((act, which) => { for (let when = 0; when < 26; when++) {
    if (share ? (which * 26 + when) % shares !== share - 1 : (when + which * 3) % 13 && !(act === 'move past it' && when === 3)) continue;
    const { runtime, view, game } = openRelay('relay-1', when % 13 === 12), room = rooms(), told = `${act} at ${when}`, orders = read(line), step = (count: number): void => { for (let tick = 0; tick < count; tick++) runtime.step(); };
    const move = (from: number, to: number): void => { const { selected } = runtime.inspect() as { selected: number | null }; if (selected !== null) runtime.activate(`tube${selected}`); runtime.activate(`tube${from}`); runtime.activate(`tube${to}`); };
    for (const order of orders) { if ('from' in order) move(order.from, order.to); step(30); }
    if (act === 'undo a tip') { runtime.activate('tube5'); step(120); }
    step(60);
    const from = [0, 1, 2, 3, 4, 5].find((tube) => game.rack.tubes[tube]!.length && !game.closed(tube) && !game.busy(tube))!, at = runtime.targets()[`tube${from}`]!;
    runtime.press(`tube${from}`);
    expect(runtime.drag.start(`tube${from}`, at), told).toBe(true);
    const look = (): void => { for (const alpha of ALPHAS) { runtime.render(alpha, 0); measure(view, room, () => `${told} tick ${game.steps} a${alpha}`); } };
    for (let tick = 0; tick < 60; tick++) {
      if (tick < 40) runtime.drag.move({ x: at.x + 6 * Math.min(tick, 16) * (from < 3 ? 1 : -1), y: at.y - 2 * tick }, null);
      if (tick === when) {
        const legal = relayActions(game.rackDef, game.rack), other = legal.find((each) => each.type === 'move' && (act === 'move onto its tube' ? each.to === from : each.from !== from && each.to !== from && (each.from - from) * (each.to - from) < 0)), crate = legal.find(({ type }) => type === 'tip');
        if (act === 'undo a move' || act === 'undo a tip') expect(runtime.undo()).toBe(true);
        else if (act === 'hint') runtime.hint();
        else if (act === 'resize') runtime.resize();
        else if (act === 'tip') { if (crate?.type === 'tip') runtime.activate(`tube${crate.tube}`); } else if (other?.type === 'move') move(other.from, other.to);
        look(); done++;
      }
      if (tick === 40) { runtime.drag.end(null); look(); }
      runtime.step(); look();
    }
    for (const part of PARTS) if (part !== 'belt' && part !== 'crates' && part !== 'cabinet') expect(room[part].gap, `${part} ${room[part].where}`).toBeGreaterThanOrEqual(0);
    runtime.dispose();
  } });
  expect(done).toBeGreaterThan(share ? 0 : 12);
});

it('tips a crate that a group from the hand has just filled, at any tick of its way', () => {
  for (let after = share ? share - 1 : 0; after < 44; after += share ? shares : 11) {
    const { runtime, view, game } = openRelay('relay-1'), room = rooms(), look = (): void => { for (const alpha of ALPHAS) { runtime.render(alpha, 0); measure(view, room, () => `tipped ${after} after the drop, tick ${game.steps} a${alpha}`); } };
    for (const order of read('14 15 14 15 21 24 25 24 21 02 01 02 35')) { if ('from' in order) { runtime.activate(`tube${order.from}`); runtime.activate(`tube${order.to}`); } for (let tick = 0; tick < 40; tick++) runtime.step(); }
    const at = runtime.targets(), a = at['tube3']!, b = at['tube4']!;
    expect(runtime.drag.start('tube3', a)).toBe(true);
    for (let tick = 1; tick <= 12; tick++) { runtime.drag.move({ x: a.x + (b.x - a.x) * tick / 12, y: a.y - tick * 3 }, null); runtime.step(); look(); }
    runtime.drag.end('tube4');
    expect(game.closed(4)).toBe(true);
    for (let tick = 0; tick < 160; tick++) { if (tick === after) { runtime.activate('tube4'); expect(game.closed(4)).toBe(false); look(); } runtime.step(); look(); }
    for (const part of PARTS) if (part !== 'belt' && part !== 'crates' && part !== 'cabinet') expect(room[part].gap, `${part} ${room[part].where}`).toBeGreaterThanOrEqual(0);
    runtime.dispose();
  }
});

describe.each(ENDS)('let go at any tick, then: %s', (end) => {
  it('no marble meets another, from any tube to any other', () => {
    const sizes = new Set<number>();
    let index = 0, frames = 0;
    for (const [id, line] of POSITIONS) {
      const both: (Opened | undefined)[] = [], rack = racked(id, line);
      const open = rack.tubes.flatMap((held, tube) => (held.length && !rack.spent[tube] ? [tube] : []));
      for (const from of open) for (let to = 0; to < 6; to++) for (const [over, height] of [[1, 0], [5, -60], [10, 0], [16, 70]] as const) for (let release = 5; release <= 26; release++) {
        if (from === to) continue;
        index++;
        // Every speed for the plain drop; the other ends take the four in turn.
        if (share ? index % shares !== share - 1 || end !== 'drop' && Math.floor(index / 22 + release + to) % 4 : (index * 7 + ENDS.indexOf(end) * 31) % 1499) continue;
        const reduced = index % 13 === 0, one = drag(both[Number(reduced)] ??= ready(id, line, reduced), { id, line, from, to, over, release, end, height, reduced }, share > 0);
        sizes.add(one.count); frames += one.frames;
      }
      for (const opened of both) opened?.runtime.dispose();
    }
    expect(sizes.size).toBeGreaterThanOrEqual(share ? 4 : 2);
    if (share) process.stdout.write(`${end}: ${frames} frames, groups of ${[...sizes].sort().join()}\n`);
  });
});
