import * as THREE from 'three';
import { vi } from 'vitest';
import type { GameServices } from '../../src/engine/contracts';
import type { Spring } from '../../src/engine/arrival';
import { SwitchRuntime } from '../../src/gameplays/switch';
import { SWITCH_BOARDS } from '../../src/switch/boards';
import { FORKS, type Program } from '../../src/switch/rules';
import { RADIUS } from '../../src/view/switch-layout';
import { browser } from './tube-stage';

/** What the checks read of the running view. */
export interface SwitchProbe {
  readonly wall: THREE.Group;
  readonly crowd: { readonly mesh: THREE.InstancedMesh };
  readonly forks: readonly { readonly beam: THREE.Mesh; readonly chocks: readonly THREE.Mesh[]; readonly swing: Spring; readonly pop: Spring }[];
  readonly jars: ReadonlyMap<string, { readonly hop: Spring }>;
  readonly away: number;
  readonly raised: number;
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

/** No marble and margin asks further than this, in a part's own units. */
const REACH = 0.52, CELL = 0.4;
/** Triangles sorted into the squares of the wall they come near, so that a marble only meets its neighbours. */
class Soup {
  private readonly corners: Float64Array;
  private readonly cells = new Map<number, number[]>();
  private readonly triangle = new THREE.Triangle();
  private readonly near = new THREE.Vector3();
  readonly bounds: THREE.Box3;

  constructor(points: Float64Array) {
    this.corners = points;
    this.bounds = new THREE.Box3().setFromArray(points);
    for (let i = 0; i < points.length; i += 9) {
      const [x0, x1, y0, y1] = [0, 1].flatMap((axis) => { const v = [points[i + axis]!, points[i + 3 + axis]!, points[i + 6 + axis]!]; return [Math.min(...v) - REACH, Math.max(...v) + REACH]; }) as [number, number, number, number];
      for (let x = Math.floor(x0 / CELL); x <= Math.floor(x1 / CELL); x++) for (let y = Math.floor(y0 / CELL); y <= Math.floor(y1 / CELL); y++) {
        const key = x * 4096 + y, cell = this.cells.get(key);
        if (cell) cell.push(i); else this.cells.set(key, [i]);
      }
    }
  }
  /** How far a point is from the nearest triangle, or `limit` when none is nearer. */
  distance(point: THREE.Vector3, limit: number): number {
    if (limit > REACH) throw new Error(`asked ${limit}, further than the squares reach`);
    if (this.bounds.distanceToPoint(point) >= limit) return limit;
    let best = limit;
    const c = this.corners, { x, y, z } = point;
    for (const i of this.cells.get(Math.floor(x / CELL) * 4096 + Math.floor(y / CELL)) ?? []) {
      const ax = c[i]!, bx = c[i + 3]!, dx = c[i + 6]!, ay = c[i + 1]!, by = c[i + 4]!, dy = c[i + 7]!, az = c[i + 2]!, bz = c[i + 5]!, dz = c[i + 8]!;
      if (Math.min(ax, bx, dx) - x >= best || x - Math.max(ax, bx, dx) >= best || Math.min(ay, by, dy) - y >= best || y - Math.max(ay, by, dy) >= best || Math.min(az, bz, dz) - z >= best || z - Math.max(az, bz, dz) >= best) continue;
      this.triangle.a.set(ax, ay, az); this.triangle.b.set(bx, by, bz); this.triangle.c.set(dx, dy, dz);
      best = Math.min(best, this.triangle.closestPointToPoint(point, this.near).distanceTo(point));
    }
    return best;
  }
}
function trianglesOf(geometry: THREE.BufferGeometry): Float64Array {
  const at = geometry.getAttribute('position'), index = geometry.index, count = Math.min(index?.count ?? at.count, geometry.drawRange.count), points = new Float64Array(count * 3);
  for (let i = 0; i < count; i++) { const v = index ? index.getX(i) : i; points[i * 3] = at.getX(v); points[i * 3 + 1] = at.getY(v); points[i * 3 + 2] = at.getZ(v); }
  return points;
}
const soups = new WeakMap<object, { soup: Soup; version: number }>();
/** The triangles of a mesh as it is now: the trail and the dots are laid anew for every run. */
function soupOf(mesh: THREE.Mesh): Soup {
  const many = mesh instanceof THREE.InstancedMesh, key = many ? mesh : mesh.geometry, version = many ? mesh.instanceMatrix.version : (mesh.geometry.getAttribute('position') as THREE.BufferAttribute).version, known = soups.get(key);
  if (known?.version === version) return known.soup;
  let points = trianglesOf(mesh.geometry);
  if (many) {
    const one = points, matrix = new THREE.Matrix4(), corner = new THREE.Vector3();
    points = new Float64Array(one.length * mesh.count);
    for (let i = 0; i < mesh.count; i++) { mesh.getMatrixAt(i, matrix); for (let k = 0; k < one.length; k += 3) corner.fromArray(one, k).applyMatrix4(matrix).toArray(points, i * one.length + k); }
  }
  const soup = new Soup(points);
  soups.set(key, { soup, version });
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

interface Piece { readonly mesh: THREE.Mesh; readonly part: Part; soup: Soup | null; readonly place: THREE.Matrix4; readonly inverse: THREE.Matrix4; scale: number; moved: boolean; seen: boolean }
interface Gauge { readonly into: Rooms; readonly pieces: Piece[]; readonly toWall: THREE.Matrix4; readonly marbles: { readonly at: THREE.Vector3; size: number; moved: boolean }[] }
const gauges = new WeakMap<SwitchProbe, Gauge>();
function gaugeOf(view: SwitchProbe, into: Rooms): Gauge {
  const { wall, crowd: { mesh } } = view, known = gauges.get(view);
  if (known?.into === into) return known;
  const partOf = (object: THREE.Object3D): Part => {
    for (let at: THREE.Object3D | null = object; at && at !== wall; at = at.parent) {
      if (view.forks.some(({ beam }) => beam === at)) return 'beam';
      if (view.forks.some(({ chocks }) => chocks.includes(at as THREE.Mesh))) return 'chock';
      if (view.cups.includes(at as THREE.Group)) return 'cup';
      if (at instanceof THREE.Group && at.userData['jar']) return 'jar';
      if (at === view.ring || at === view.dots || at.userData['mark']) return 'mark';
    }
    return 'wall';
  };
  const pieces: Piece[] = [];
  wall.updateMatrixWorld(true);
  wall.traverse((object) => {
    if (object instanceof THREE.Mesh && object !== mesh && !view.outline.includes(object as THREE.InstancedMesh)) pieces.push({ mesh: object, part: partOf(object), soup: null, place: new THREE.Matrix4(), inverse: new THREE.Matrix4(), scale: 0, moved: true, seen: false });
  });
  const gauge: Gauge = { into, pieces, toWall: new THREE.Matrix4().copy(wall.matrixWorld).invert(), marbles: Array.from({ length: mesh.count }, () => ({ at: new THREE.Vector3(Infinity), size: 0, moved: true })) };
  gauges.set(view, gauge);
  return gauge;
}
const shown = (object: THREE.Object3D, top: THREE.Object3D): boolean => { for (let at: THREE.Object3D | null = object; at && at !== top; at = at.parent) if (!at.visible) return false; return true; };

/**
 * The room between every marble as drawn and the triangles of every part as drawn, in this very frame, and between
 * marbles. Negative is one plastic inside another. A marble and a part that both stand as they did in the frame before
 * were measured then.
 */
export function measure(view: SwitchProbe, into: Rooms, where: () => string): void {
  const { wall, crowd: { mesh } } = view, { pieces, marbles, toWall } = gaugeOf(view, into), matrix = new THREE.Matrix4(), point = new THREE.Vector3();
  wall.updateMatrixWorld(true);
  let rolling = false;
  marbles.forEach((marble, id) => {
    mesh.getMatrixAt(id, matrix);
    point.setFromMatrixPosition(matrix);
    const size = matrix.getMaxScaleOnAxis() * RADIUS;
    marble.moved = size !== marble.size || !point.equals(marble.at);
    if (marble.moved) { rolling = true; marble.at.copy(point); marble.size = size; }
  });
  const note = (part: Part, gap: number, what: () => string): void => { if (gap < into[part].gap) into[part] = { gap, where: `${where()} ${what()}` }; };
  for (const piece of pieces) {
    if (!shown(piece.mesh, wall)) { piece.seen = false; continue; }
    const soup = soupOf(piece.mesh);
    matrix.multiplyMatrices(toWall, piece.mesh.matrixWorld);
    piece.moved = !piece.seen || soup !== piece.soup || !matrix.equals(piece.place);
    if (piece.moved) { piece.soup = soup; piece.place.copy(matrix); piece.inverse.copy(matrix).invert(); piece.scale = matrix.getMaxScaleOnAxis(); piece.seen = true; }
    if (!piece.moved && !rolling) continue;
    marbles.forEach(({ at, size, moved }, id) => {
      if (!moved && !piece.moved) return;
      // Anything further off is only noted as clear by this much.
      const limit = size + 0.12;
      note(piece.part, soup.distance(point.copy(at).applyMatrix4(piece.inverse), limit / piece.scale) * piece.scale - size, () => `marble ${Math.floor(id / 3)}.${id % 3} at ${at.toArray().map((v) => v.toFixed(3)).join(',')} r${size.toFixed(2)}`);
    });
  }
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
  if (rolling) for (let a = 0; a < marbles.length; a++) for (let b = a + 1; b < marbles.length; b++) {
    const one = marbles[a]!, two = marbles[b]!;
    if (one.moved || two.moved) note('marble', one.at.distanceTo(two.at) - one.size - two.size, () => `${a} and ${b}`);
  }
}
