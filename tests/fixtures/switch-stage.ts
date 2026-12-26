import * as THREE from 'three';
import { vi } from 'vitest';
import type { GameServices } from '../../src/engine/contracts';
import { SwitchRuntime } from '../../src/gameplays/switch';
import { SWITCH_BOARDS } from '../../src/switch/boards';
import { FORKS, type Program } from '../../src/switch/rules';
import { RADIUS } from '../../src/view/switch-layout';
import { browser } from './tube-stage';

/** What the checks read of the running view. */
export interface SwitchProbe {
  readonly wall: THREE.Group;
  readonly crowd: { readonly mesh: THREE.InstancedMesh };
  readonly forks: readonly { readonly beam: THREE.Mesh; readonly chocks: readonly THREE.Mesh[] }[];
  readonly cups: readonly THREE.Group[];
  readonly outline: readonly THREE.InstancedMesh[];
  readonly dots: THREE.InstancedMesh;
  readonly ring: THREE.Mesh;
  readonly trail: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
}

/** The real runtime and view on a stage that draws nothing. */
export function openSwitch(id: string, reduced = false) {
  for (const [name, value] of Object.entries(browser(reduced))) vi.stubGlobal(name, value);
  const canvas = { clientWidth: 375, clientHeight: 690 };
  const renderer = new Proxy({}, { get: (_, key) => key === 'getClearColor' ? (into: THREE.Color) => into : key === 'domElement' ? canvas : () => 0 });
  const stage = { canvas, renderer, rect: { left: 0, top: 0, width: 375, height: 690 }, createScene: () => new THREE.Scene(), disposeScene: () => undefined, lightFrom: () => undefined, fitShadows: () => undefined, draw: () => undefined };
  const runtime = new SwitchRuntime(SWITCH_BOARDS.find((board) => board.id === id)!, { stage } as unknown as GameServices);
  const run = (ticks: number) => Array.from({ length: ticks }, () => { const events = runtime.step(); runtime.render(0, 1 / 60); return events; }).flat();
  const set = (program: Program) => { for (const fork of FORKS) for (let tries = 0; runtime.machine.program[fork] !== program[fork] && tries < 4; tries++) runtime.activate(`fork${fork}`); };
  return { runtime, run, set, solve: () => set(runtime.board.solution), view: (runtime as unknown as { view: SwitchProbe }).view };
}

/** A mesh as its own triangles, with a box round each so that most are passed over. */
class Soup {
  private readonly corners: Float64Array;
  private readonly known = new Map<string, number>();
  private readonly triangle = new THREE.Triangle();
  private readonly near = new THREE.Vector3();
  readonly bounds: THREE.Box3;

  constructor(geometry: THREE.BufferGeometry) {
    const at = geometry.getAttribute('position'), index = geometry.index, count = Math.min(index?.count ?? at.count, geometry.drawRange.count);
    this.corners = new Float64Array(count * 3);
    for (let i = 0; i < count; i++) { const v = index ? index.getX(i) : i; this.corners.set([at.getX(v), at.getY(v), at.getZ(v)], i * 3); }
    this.bounds = new THREE.Box3().setFromArray(this.corners);
  }
  /** How far a point is from the nearest triangle, or `limit` when none is nearer. */
  distance(point: THREE.Vector3, limit: number): number {
    if (this.bounds.distanceToPoint(point) >= limit) return limit;
    const key = `${point.x.toFixed(5)},${point.y.toFixed(5)},${point.z.toFixed(5)}`, before = this.known.get(key);
    if (before !== undefined) return before;
    let best = limit;
    const c = this.corners, p = [point.x, point.y, point.z];
    next: for (let i = 0; i < c.length; i += 9) {
      for (let axis = 0; axis < 3; axis++) {
        const a = c[i + axis]!, b = c[i + 3 + axis]!, d = c[i + 6 + axis]!, v = p[axis]!;
        if (Math.min(a, b, d) - v >= best || v - Math.max(a, b, d) >= best) continue next;
      }
      this.triangle.a.fromArray(c, i); this.triangle.b.fromArray(c, i + 3); this.triangle.c.fromArray(c, i + 6);
      best = Math.min(best, this.triangle.closestPointToPoint(point, this.near).distanceTo(point));
    }
    if (best < limit) this.known.set(key, best);
    return best;
  }
}
const soups = new WeakMap<THREE.BufferGeometry, { soup: Soup; version: number }>();
function soupOf(geometry: THREE.BufferGeometry): Soup {
  const { version } = geometry.getAttribute('position') as THREE.BufferAttribute, known = soups.get(geometry);
  if (known?.version === version) return known.soup;
  const soup = new Soup(geometry);
  soups.set(geometry, { soup, version });
  return soup;
}

type Edge = readonly [readonly [number, number], readonly [number, number]];
const outlines = new WeakMap<THREE.BufferGeometry, readonly Edge[]>();
/** Every triangle edge of a part seen from the front, each once. */
function edges(geometry: THREE.BufferGeometry): readonly Edge[] {
  let found = outlines.get(geometry);
  if (!found) {
    const at = geometry.getAttribute('position'), index = geometry.index, once = new Map<string, Edge>(), corner = (i: number) => { const v = index ? index.getX(i) : i; return [at.getX(v), at.getY(v)] as const; };
    for (let i = 0; i < (index?.count ?? at.count); i += 3) for (const [j, k] of [[0, 1], [1, 2], [2, 0]] as const) { const edge = [corner(i + j), corner(i + k)] as const; once.set(edge.flat().map((v) => v.toFixed(4)).join(), edge); }
    outlines.set(geometry, found = [...once.values()]);
  }
  return found;
}

/** Tilts whose block was measured before: they are all alike. */
const propped = new Set<string>();

export type Part = 'beam' | 'chock' | 'prop' | 'cup' | 'jar' | 'mark' | 'wall' | 'marble';
export interface Room { gap: number; where: string }
export type Rooms = Record<Part, Room>;
export const rooms = (): Rooms => Object.fromEntries((['beam', 'chock', 'prop', 'cup', 'jar', 'mark', 'wall', 'marble'] as const).map((part) => [part, { gap: Infinity, where: '' }])) as Rooms;

/**
 * The room between every marble as drawn and the triangles of every part as drawn, in this very frame, and between
 * marbles. Negative is one plastic inside another.
 */
export function measure(view: SwitchProbe, into: Rooms, where: () => string): void {
  const { wall, crowd: { mesh } } = view, matrix = new THREE.Matrix4(), marbles: { id: number; at: THREE.Vector3; size: number }[] = [];
  wall.updateMatrixWorld(true);
  for (let id = 0; id < mesh.count; id++) {
    mesh.getMatrixAt(id, matrix);
    marbles.push({ id, at: new THREE.Vector3().setFromMatrixPosition(matrix), size: matrix.getMaxScaleOnAxis() * RADIUS });
  }
  const note = (part: Part, gap: number, what: () => string): void => { if (gap < into[part].gap) into[part] = { gap, where: `${where()} ${what()}` }; };
  const partOf = (object: THREE.Object3D): Part => {
    for (let at: THREE.Object3D | null = object; at && at !== wall; at = at.parent) {
      if (view.forks.some(({ beam }) => beam === at)) return 'beam';
      if (view.forks.some(({ chocks }) => chocks.includes(at as THREE.Mesh))) return 'chock';
      if (view.cups.includes(at as THREE.Group)) return 'cup';
      if (at instanceof THREE.Group && at.userData['jar']) return 'jar';
      if (at === view.ring || at.userData['mark']) return 'mark';
    }
    return 'wall';
  };
  const toWall = new THREE.Matrix4().copy(wall.matrixWorld).invert(), local = new THREE.Matrix4(), point = new THREE.Vector3();
  const check = (geometry: THREE.BufferGeometry, place: THREE.Matrix4, part: Part): void => {
    const soup = soupOf(geometry), scale = place.getMaxScaleOnAxis();
    local.copy(place).invert();
    for (const { id, at, size } of marbles) {
      // Anything further off is only noted as clear by this much.
      const limit = size + 0.12;
      note(part, soup.distance(point.copy(at).applyMatrix4(local), limit / scale) * scale - size, () => `marble ${Math.floor(id / 3)}.${id % 3} at ${at.toArray().map((v) => v.toFixed(3)).join(',')} r${size.toFixed(2)}`);
    }
  };
  wall.traverseVisible((object) => {
    if (!(object instanceof THREE.Mesh) || object === mesh || view.outline.includes(object as THREE.InstancedMesh)) return;
    const part = partOf(object), place = new THREE.Matrix4().multiplyMatrices(toWall, object.matrixWorld);
    if (object instanceof THREE.InstancedMesh) for (let i = 0; i < object.count; i++) { object.getMatrixAt(i, matrix); check(object.geometry, matrix.premultiply(place), 'mark'); }
    else check(object.geometry, place, part);
  });
  for (const { beam, chocks } of view.forks) for (const chock of chocks) if (chock.visible) {
    // How far the block stays under the beam it holds, both as drawn: the beam's lowest edge above each of its corners.
    const corners = edges(beam.geometry), turn = beam.rotation.z, pose = `${chocks.indexOf(chock)} ${turn.toFixed(4)}`;
    if (propped.has(pose)) continue;
    propped.add(pose);
    for (const [x, y] of edges(chock.geometry).flat()) {
      const along = x * Math.cos(turn) + y * Math.sin(turn), up = y * Math.cos(turn) - x * Math.sin(turn);
      const over = corners.flatMap(([a, b]) => (a[0] - along) * (b[0] - along) < 0 ? [a[1] + (b[1] - a[1]) * (along - a[0]) / (b[0] - a[0])] : []);
      if (over.length) note('prop', Math.min(...over) - up, () => `${x.toFixed(2)},${y.toFixed(2)} under a beam turned ${turn.toFixed(3)}`);
    }
  }
  for (const [index, a] of marbles.entries()) for (const b of marbles.slice(index + 1)) note('marble', a.at.distanceTo(b.at) - a.size - b.size, () => `${a.id} and ${b.id}`);
}
