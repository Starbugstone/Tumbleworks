import * as THREE from 'three';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { GameServices } from '../../src/engine/contracts';
import { ConveyorRuntime } from '../../src/gameplays/conveyor';
import { LoopRuntime } from '../../src/gameplays/loop';
import { LOOP_BOARDS } from '../../src/loop/boards';
import { BOX, MARBLE_RADIUS } from '../../src/machine/layout';
import { initPhysics } from '../../src/machine/machine';
import { RELAY_BOARDS } from '../../src/relay/boards';
import { BOARDS } from '../../src/sim/boards';
import { BURST_AT, type LastExit } from '../../src/view/last-exit';
import { openRelay } from '../fixtures/relay-stage';
import { stillStage } from '../fixtures/still-stage';
import { FAST_WITNESSES } from '../witnesses';

beforeAll(initPhysics);
afterEach(() => vi.unstubAllGlobals());

interface Piece { retained: boolean; dock?: number; lane?: number; index: number }
interface View { stage: { renderer: { domElement: unknown } }; sparks: { live: { kind: number; age: number; life: number }[] }; scene: THREE.Scene; camera: THREE.PerspectiveCamera; exit: LastExit | null; toy?: { y: number; height: number }; machine: { readBoxes?(): Piece[]; readTrucks?(): Piece[] }; trucks?: Map<string, { group: THREE.Group }>; boxes?: Map<string, { group: THREE.Group; leap?: number }>; dispatch: THREE.Group; celebrate(): number; resize(): void }
/** What a last box fills, with its label face and the marbles in it. */
const LOAD = new THREE.Box3(new THREE.Vector3(-BOX.halfWidth, 0, -BOX.halfDepth), new THREE.Vector3(BOX.halfWidth, BOX.floorThickness + 2 * MARBLE_RADIUS + 0.04, 1));

interface Solid { readonly a: THREE.Vector3; readonly b: THREE.Vector3; readonly c: THREE.Vector3; readonly box: THREE.Box3 }
/** Every triangle of the machine as it stands once its last cargo has left. */
function machineTriangles(scene: THREE.Scene, moving: ReadonlySet<THREE.Object3D>): Solid[] {
  const all: Solid[] = [];
  scene.updateMatrixWorld(true);
  const visit = (object: THREE.Object3D): void => {
    if (!object.visible || moving.has(object) || object.name === 'completed-dispatch-bays' || object.name.startsWith('counter')) return;
    if (object instanceof THREE.Mesh && !(object instanceof THREE.InstancedMesh) && !(object.geometry instanceof THREE.InstancedBufferGeometry) && !(object.material as THREE.Material).colorWrite === false) {
      const at = object.geometry.getAttribute('position'), index = object.geometry.index, count = index?.count ?? at.count;
      for (let i = 0; i + 2 < count; i += 3) {
        const corner = (k: number): THREE.Vector3 => new THREE.Vector3().fromBufferAttribute(at, index ? index.getX(i + k) : i + k).applyMatrix4(object.matrixWorld);
        const a = corner(0), b = corner(1), c = corner(2);
        all.push({ a, b, c, box: new THREE.Box3().setFromPoints([a, b, c]) });
      }
    }
    for (const child of object.children) visit(child);
  };
  visit(scene);
  return all;
}

const STEP = 1 / 60;
/** Plays the exit in steps, exactly as the scenes draw it, and names what it runs into: the machine, its partner, or the edge of the free part of the screen. */
function faults(exit: LastExit, shapes: readonly THREE.Box3[], all: readonly Solid[], camera: THREE.PerspectiveCamera, floor = 474): string[] {
  const found: string[] = [], group = new THREE.Group(), inverse = new THREE.Matrix4(), local = new THREE.Triangle(), bounds = new THREE.Box3();
  const place = (i: number): void => {
    const { lane, index } = exit.pieces[i]!;
    expect(exit.place(lane, index, group)).toBe(true);
    group.updateMatrix(); inverse.copy(group.matrix).invert(); bounds.copy(shapes[i]!).applyMatrix4(group.matrix);
  };
  // Only what lies somewhere along the way needs a closer look at every step.
  const swept = new THREE.Box3();
  for (let age = STEP; age < BURST_AT; age += STEP) { exit.age = age; exit.pieces.forEach((_, i) => { place(i); swept.union(bounds); }); }
  const triangles = all.filter(({ box }) => swept.intersectsBox(box));
  const touching = (i: number, only?: ReadonlySet<number>): Set<number> => {
    place(i);
    const hit = new Set<number>();
    triangles.forEach((triangle, t) => {
      if (only?.has(t) || !bounds.intersectsBox(triangle.box)) return;
      local.a.copy(triangle.a).applyMatrix4(inverse); local.b.copy(triangle.b).applyMatrix4(inverse); local.c.copy(triangle.c).applyMatrix4(inverse);
      if (shapes[i]!.intersectsTriangle(local)) hit.add(t);
    });
    return hit;
  };
  exit.age = 1e-6;
  // It stands on its bay to begin with: only what it did not already stand on can be in its way.
  const under = exit.pieces.map((_, i) => touching(i));
  for (let age = STEP / 2; age < BURST_AT; age += STEP / 2) {
    exit.age = age;
    const spans: [number, number][] = [];
    exit.pieces.forEach((_, i) => {
      if (touching(i, under[i]).size) found.push(`machine at ${age.toFixed(2)}`);
      spans.push([bounds.min.x, bounds.max.x]);
      const { min, max } = shapes[i]!;
      for (const x of [min.x, max.x]) for (const y of [min.y, max.y]) for (const z of [min.z, max.z]) {
        const at = new THREE.Vector3(x, y, z).applyMatrix4(group.matrix).project(camera), left = (at.x + 1) / 2 * 375, top = (1 - at.y) / 2 * 690;
        // It starts lower down, where the result will be.
        if (left < 4 || left > 371 || top < 50 || age > 0.5 && top > floor) found.push(`screen ${left.toFixed(0)},${top.toFixed(0)} at ${age.toFixed(2)}`);
      }
    });
    spans.sort((a, b) => a[0] - b[0]);
    if (spans.some(([from], i) => i > 0 && from < spans[i - 1]![1])) found.push(`partner at ${age.toFixed(2)}`);
  }
  return found;
}

/** Every way a level can end: one piece at any place, or two at once. */
const endings = (places: number): number[][] => Array.from({ length: places }, (_, a) => [[a], ...Array.from({ length: places - a - 1 }, (_, b) => [a, a + b + 1])]).flat();

function sweep(view: View, places: number, piecesOf: () => Piece[], shapeOf: (key: string) => THREE.Box3): string[] {
  view.resize();
  const moving = new Set([...(view.trucks ?? view.boxes)!.values()].map(({ group }) => group)), triangles = machineTriangles(view.scene, moving), found: string[] = [];
  const read = view.machine.readBoxes ? 'readBoxes' : 'readTrucks', all = piecesOf();
  for (const ending of endings(places)) {
    const last = ending.map((place) => all.filter((piece) => (piece.dock ?? piece.lane) === place).at(-1)!);
    view.machine[read] = () => last.map((piece) => ({ ...piece, retained: true }));
    view.celebrate();
    found.push(...faults(view.exit!, view.exit!.pieces.map(({ lane, index }) => shapeOf(`${lane}:${index}`)), triangles, view.camera, view.toy && view.toy.y + view.toy.height + 6).map((fault) => `${ending.join('+')} ${fault}`));
  }
  return found;
}
const one = <T>(boards: readonly T[], key: (board: T) => string): T[] => [...new Map(boards.map((board) => [key(board), board])).values()];

const COMET = 4;
const PLAYS: Record<string, readonly (readonly [number, number])[]> = {
  'loop-1': [[1, 0], [12, 1]],
  // The last box fills while two others are still in the air.
  'board-2': [[1, 0], [121, 0], [301, 1], [441, 1], [541, 2]],
};
const PLAYED = ['board-40', 'board-115', 'loop-1', 'loop-41', 'loop-45', 'loop-105', 'loop-116', 'loop-127'];
/** This level, played to its end by its recorded taps, with the last piece about to leave. */
function won(id: string): { view: View; runtime: ConveyorRuntime | LoopRuntime } {
  const taps = PLAYS[id] ?? FAST_WITNESSES[id]!.taps, services = { stage: stillStage() } as unknown as GameServices;
  const loop = LOOP_BOARDS.find((board) => board.id === id), runtime = loop ? new LoopRuntime(loop, services) : new ConveyorRuntime(BOARDS.find((board) => board.id === id)!, services);
  const { view } = runtime as unknown as { view: View };
  view.resize();
  // The scene lives through every tick too, so whatever is still under way at the win is under way here.
  for (let tick = 0, next = 0; tick < 6000 && (runtime.busy || runtime.machine.rules.status !== 'won'); tick++) {
    for (; taps[next]?.[0] === tick; next++) expect(runtime.machine.perform({ step: tick, type: 'tap', at: taps[next]![1] })).toBe(true);
    runtime.step();
  }
  expect(runtime.machine.rules.status).toBe('won');
  expect(runtime.celebrate()).toBeGreaterThanOrEqual(BURST_AT);
  return { view, runtime };
}
/** The room this lorry takes, about its own origin. */
function lorry(view: View, key: string): THREE.Box3 {
  const { group } = view.trucks!.get(key)!, parent = group.parent;
  group.removeFromParent(); group.position.set(0, 0, 0); group.rotation.set(0, 0, 0); group.scale.setScalar(1); group.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(group);
  parent!.add(group);
  return box;
}

describe('the last piece of a level', () => {
  const funnels = one(BOARDS, (b) => JSON.stringify([b.docks.length, b.beltCapacity, b.supplies.length, Math.max(...b.supplies.map((s) => s.length)), b.trackShape, b.predecessors ? b.id : '']));
  it.each(Array.from({ length: 4 }, (_, part) => part))('rises clear of every Funnel Sort machine, alone or as a pair, on the free part of a phone (part %i)', (part) => {
    for (const board of funnels.filter((_, i) => i % 4 === part)) {
      const runtime = new ConveyorRuntime(board, { stage: stillStage() } as unknown as GameServices), { view } = runtime as unknown as { view: View };
      const boxes = runtime.machine.readBoxes().map((box) => ({ ...box, x: runtime.machine.readBoxes().find((other) => other.dock === box.dock)!.x, y: 0, z: BOX.z })); // where the machine keeps the winning box
      expect(sweep(view, board.docks.length, () => boxes, () => LOAD), board.id).toEqual([]);
      runtime.dispose();
    }
  }, 60_000);

  const loops = one(LOOP_BOARDS, (b) => JSON.stringify([b.lanes.length, b.loopCapacity, b.truckCapacity, b.trackShape, b.lanes.map((lane) => lane.at(-1)!.capacity ?? 0)]));
  it.each(Array.from({ length: 4 }, (_, part) => part))('rises clear of every Loop Sort machine, alone or as a pair (part %i)', (part) => {
    for (const board of loops.filter((_, i) => i % 4 === part)) {
      const runtime = new LoopRuntime(board, { stage: stillStage() } as unknown as GameServices), { view } = runtime as unknown as { view: View };
      const trucks = runtime.machine.readTrucks();
      expect(sweep(view, board.lanes.length, () => trucks, (key) => lorry(view, key)), board.id).toEqual([]);
      runtime.dispose();
    }
  }, 60_000);

  it('rises clear of the Relay machine', () => {
    for (const board of RELAY_BOARDS) {
      const { runtime, view } = openRelay(board), triangles = machineTriangles(view.scene, new Set(view.boxes.boxes.map(({ group }) => group)));
      const boxes = view.boxes as unknown as { boxes: { dock: number; index: number; shown: boolean }[]; exit: LastExit };
      for (const ending of endings(2)) {
        for (const box of boxes.boxes) box.shown = ending.includes(box.dock) && box.index === board.docks[box.dock]!.length - 1;
        runtime.celebrate();
        expect(faults(boxes.exit, boxes.exit.pieces.map(() => LOAD), triangles, view.camera as THREE.PerspectiveCamera), `${board.id} ${ending.join('+')}`).toEqual([]);
      }
      runtime.dispose();
    }
  });

  // Real endings, with the pieces the machine itself keeps: one alone, boxes on a shared pallet, short and coupled lorries, an eight.
  it.each(PLAYED)('is clear of everything after %s is really won', (id) => {
    const { view, runtime } = won(id), pieces = view.exit!.pieces;
    expect(pieces.length).toBe(id === 'board-115' || id === 'loop-116' ? 2 : 1);
    const moving = new Set([...(view.trucks ?? view.boxes)!.values()].map(({ group }) => group));
    expect(faults(view.exit!, pieces.map(({ lane, index }) => view.trucks ? lorry(view, `${lane}:${index}`) : LOAD), machineTriangles(view.scene, moving), view.camera, view.toy && view.toy.y + view.toy.height + 6)).toEqual([]);
    runtime.dispose();
  }, 30_000);

  it.each([0.016, 0.2, 0.413, 0.7, 1.21])('waits until the boxes before it are gone, also when the first frame of the ending takes %f s', (gap) => {
    const { view, runtime } = won('board-2'), flying = (): number => [...view.boxes!.values()].filter(({ group, leap }) => leap! >= 0 && group.visible).length;
    runtime.render(0, 0);
    expect(flying()).toBeGreaterThan(0);
    for (const seconds of [gap, ...Array<number>(90).fill(STEP)]) {
      // As in the game: a late frame runs eight ticks at most.
      runtime.advanceCelebration(seconds);
      for (let tick = 0; tick < Math.min(8, Math.round(seconds / STEP)); tick++) runtime.step();
      runtime.render(0, seconds);
      if (view.exit!.age > 0) expect(flying(), `at ${view.exit!.age.toFixed(2)}`).toBe(0);
    }
    expect(view.exit!.gone).toBe(true);
    runtime.dispose();
  });

  it.each(['board-40', 'loop-41'])('of %s finds its place again when the screen changes under it', (id) => {
    const { view, runtime } = won(id), group = new THREE.Group(), { lane, index } = view.exit!.pieces[0]!;
    const middle = (): number => { view.exit!.place(lane, index, group); return (1 - group.position.clone().project(view.camera).y) / 2; };
    runtime.advanceCelebration(0.6);
    const before = middle(), from = group.position.clone(), size = group.scale.x;
    const canvas = view.stage.renderer.domElement as unknown as { clientHeight: number };
    canvas.clientHeight = 560; vi.stubGlobal('innerHeight', 560);
    runtime.resize();
    runtime.advanceCelebration(0.001);
    const after = middle();
    expect(group.position.distanceTo(from) + Math.abs(group.scale.x - size)).toBeGreaterThan(0.05);
    if (view.toy) expect(after * 560).toBeLessThan(view.toy.y + view.toy.height); else expect(after).toBeCloseTo(before, 1);
    runtime.dispose();
  });

  it.each(['board-40', 'loop-41'])('of %s still bursts in full on a page that missed the moment', (id) => {
    const alive = (steps: number[]): number => {
      const { view, runtime } = won(id);
      for (const step of steps) runtime.advanceCelebration(step);
      const seen = view.sparks.live.filter(({ kind, age, life }) => kind === COMET && age < life).length;
      runtime.dispose();
      return seen;
    };
    const prompt = alive(Array<number>(114).fill(0.01));
    expect(prompt).toBeGreaterThanOrEqual(18);
    expect(alive([0.4, 0.74])).toBe(prompt);
  });

  it('is simply gone with reduced motion', () => {
    const runtime = new ConveyorRuntime(BOARDS[0]!, { stage: stillStage(true) } as unknown as GameServices), { view } = runtime as unknown as { view: View };
    const [box] = runtime.machine.readBoxes();
    view.machine.readBoxes = () => [{ ...box!, retained: true }];
    expect(runtime.celebrate()).toBe(0);
    expect(view.exit!.gone).toBe(true);
    expect(view.dispatch.visible).toBe(true);
    runtime.dispose();
  });
});
