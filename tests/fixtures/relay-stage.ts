import * as THREE from 'three';
import { OBB } from 'three/examples/jsm/math/OBB.js';
import { vi } from 'vitest';
import type { GameServices } from '../../src/engine/contracts';
import type { Stage } from '../../src/engine/stage';
import { RelayRuntime } from '../../src/gameplays/relay';
import { RELAY_BOARDS, type RelayDef } from '../../src/relay/boards';
import { RADIUS } from '../../src/relay/layout';
import type { RelayMarbles } from '../../src/view/relay-marbles';
import { RelayScene } from '../../src/view/relay-scene';
import type { RelayEvent, RelayMachine } from '../../src/relay/machine';
import { browser } from './tube-stage';

interface Seen { readonly dropped: boolean; readonly flown: number; readonly flownBefore: number; readonly dock: number; readonly box: number; readonly slot: number }
/** What the checks read of the running view. */
export interface RelayProbe {
  readonly scene: THREE.Scene;
  readonly crowd: { readonly mesh: THREE.InstancedMesh; readonly drawn: readonly number[] };
  readonly body: THREE.Mesh;
  readonly belt: { readonly mesh: THREE.Mesh };
  readonly jam: THREE.Mesh;
  readonly lids: THREE.InstancedMesh; readonly rails: THREE.InstancedMesh; readonly gates: THREE.InstancedMesh;
  readonly marks: readonly THREE.Mesh[];
  readonly seen: readonly Seen[];
  readonly marbles: RelayMarbles;
  readonly boxes: { readonly shells: THREE.InstancedMesh; readonly aprons: THREE.InstancedMesh; readonly floors: THREE.InstancedMesh; readonly boxes: readonly { readonly dock: number; readonly index: number; readonly group: THREE.Group; readonly leap: number; readonly along: number; readonly alongBefore: number }[] };
  readonly resting: boolean;
  readonly slots: readonly { readonly mesh: THREE.InstancedMesh }[];
  readonly prints: ReadonlyMap<string, THREE.Material>;
  readonly rim: THREE.MeshStandardMaterial; readonly camera: THREE.Camera;
  readonly sparks: { readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry>; readonly heat: number };
  readonly travel: number; readonly travelBefore: number;
  step(events: readonly RelayEvent[]): void; aboutToStep(): void; render(alpha: number, seconds: number): void;
}

/** Everything a frame shows, part by part, in numbers that can be compared. */
export function picture(view: RelayProbe, alpha: number): Record<string, unknown> {
  const round = (all: ArrayLike<number>, count = all.length): string => Array.from({ length: count }, (_, i) => Math.round(all[i]! * 1e4) / 1e4 + 0).join(), many = (mesh: THREE.InstancedMesh, colors = true): string => `${mesh.count}: ${round(mesh.instanceMatrix.array, mesh.count * 16)}${colors && mesh.instanceColor ? ` in ${round(mesh.instanceColor.array, mesh.count * 3)}` : ''}`;
  view.render(alpha, 0);
  const at = new THREE.Matrix4(), { crowd, boxes } = view;
  return {
    marbles: crowd.drawn.map((id, i) => { crowd.mesh.getMatrixAt(i, at); return `${id}: ${round(at.elements)}`; }),
    lids: many(view.lids), rails: many(view.rails), gates: many(view.gates),
    marks: view.marks.map((mark) => { if (!mark.visible) return null; mark.updateMatrix(); return `${[...view.prints].find(([, print]) => print === mark.material)?.[0]} ${round(mark.matrix.elements)}`; }),
    slots: view.slots.map(({ mesh }) => many(mesh)),
    boxes: boxes.boxes.map(({ group, dock, index }) => { const badge = group.children[0]!; badge.updateMatrix(); return group.visible ? `${dock}:${index} ${round(group.matrix.elements)} ${round(badge.matrix.elements)}` : null; }),
    shells: many(boxes.shells), labels: many(boxes.aprons), floors: many(boxes.floors),
    ring: view.jam.visible, belt: round([view.travelBefore + (view.travel - view.travelBefore) * alpha]), rim: round(view.rim.color.toArray()), sparks: view.sparks.mesh.visible ? view.sparks.mesh.geometry.instanceCount : 0, heat: round([view.sparks.heat]), camera: round(view.camera.position.toArray()),
  };
}

/** The real runtime and view on a stage that draws nothing. Every marble drawn notes whose it is. */
export function openRelay(board: string | RelayDef, reduced = false) {
  const known = browser(reduced);
  // The physics engine reads the clock from the window it finds.
  for (const [name, value] of Object.entries({ ...known, window: { ...known.window, performance } })) vi.stubGlobal(name, value);
  const canvas = { clientWidth: 375, clientHeight: 690 };
  const renderer = new Proxy({}, { get: (_, key) => key === 'getClearColor' ? (into: THREE.Color) => into : key === 'domElement' ? canvas : () => 0 });
  const stage = { canvas, renderer, rect: { left: 0, top: 0, width: 375, height: 690 }, createScene: () => new THREE.Scene(), disposeScene: () => undefined, lightFrom: () => undefined, fitShadows: () => undefined, draw: () => undefined };
  const runtime = new RelayRuntime(typeof board === 'string' ? RELAY_BOARDS.find(({ id }) => id === board)! : board, { stage } as unknown as GameServices);
  return { runtime, view: noted((runtime as unknown as { view: RelayProbe }).view), game: runtime.machine, stage: stage as unknown as Stage };
}
/** A second view of a game in progress, which has seen nothing of what came before. */
export const freshView = (stage: Stage, game: RelayMachine): RelayProbe => noted(new RelayScene(stage, game) as unknown as RelayProbe);
function noted(view: RelayProbe): RelayProbe {
  const crowd = view.crowd as unknown as { drawn: number[]; set(id: number, ...rest: number[]): void; commit(): void }, set = crowd.set.bind(crowd), commit = crowd.commit.bind(crowd);
  crowd.drawn = [];
  let fresh = true;
  crowd.set = (marble, ...rest) => { if (fresh) { crowd.drawn.length = 0; fresh = false; } if ((rest[7] ?? 1) > 0.001) crowd.drawn.push(marble); set(marble, ...rest); };
  crowd.commit = () => { if (fresh) crowd.drawn.length = 0; fresh = true; commit(); };
  return view;
}

/** No marble and margin asks further than this. */
const REACH = 0.56, CELL = 0.3;
const key = (x: number, y: number, z: number): number => (x + 64) * 65536 + (y + 64) * 256 + z + 64;
/** Triangles sorted into the cells of space they come near, so that a marble only meets its neighbours. */
export class Soup {
  private readonly cells = new Map<number, number[]>();
  private readonly triangle = new THREE.Triangle();
  private readonly near = new THREE.Vector3();
  /** The ball round each triangle, and round them all: centre and radius. */
  private readonly balls: Float64Array;
  readonly around: THREE.Sphere;
  constructor(readonly corners: Float64Array, reach = REACH) {
    this.balls = new Float64Array(corners.length / 9 * 4);
    this.around = new THREE.Box3().setFromArray(corners).getBoundingSphere(new THREE.Sphere());
    const cell = new THREE.Box3(), triangle = new THREE.Triangle(), low = new THREE.Vector3(), high = new THREE.Vector3();
    for (let i = 0; i < corners.length; i += 9) {
      triangle.a.fromArray(corners, i); triangle.b.fromArray(corners, i + 3); triangle.c.fromArray(corners, i + 6);
      const middle = triangle.getMidpoint(this.near), j = i / 9 * 4;
      middle.toArray(this.balls, j);
      this.balls[j + 3] = Math.max(middle.distanceTo(triangle.a), middle.distanceTo(triangle.b), middle.distanceTo(triangle.c));
      low.copy(triangle.a).min(triangle.b).min(triangle.c).subScalar(reach).divideScalar(CELL).floor();
      high.copy(triangle.a).max(triangle.b).max(triangle.c).addScalar(reach).divideScalar(CELL).floor();
      for (let x = low.x; x <= high.x; x++) for (let y = low.y; y <= high.y; y++) for (let z = low.z; z <= high.z; z++) {
        cell.min.set(x, y, z).multiplyScalar(CELL).subScalar(reach); cell.max.set(x + 1, y + 1, z + 1).multiplyScalar(CELL).addScalar(reach);
        if (!cell.intersectsTriangle(triangle)) continue;
        const at = key(x, y, z), known = this.cells.get(at);
        if (known) known.push(i); else this.cells.set(at, [i]);
      }
    }
  }
  /** How far a point is from the nearest triangle, or `limit` when none is nearer. */
  distance(point: THREE.Vector3, limit: number): number {
    let best = limit;
    const { corners: c, triangle, balls } = this;
    for (const i of this.cells.get(key(Math.floor(point.x / CELL), Math.floor(point.y / CELL), Math.floor(point.z / CELL))) ?? []) {
      const j = i / 9 * 4;
      if (Math.sqrt((point.x - balls[j]!) ** 2 + (point.y - balls[j + 1]!) ** 2 + (point.z - balls[j + 2]!) ** 2) - balls[j + 3]! > best) continue;
      triangle.a.fromArray(c, i); triangle.b.fromArray(c, i + 3); triangle.c.fromArray(c, i + 6);
      best = Math.min(best, triangle.closestPointToPoint(point, this.near).distanceTo(point));
    }
    return best;
  }
  /**
   * The room between a marble and this part, both placed, turned and stretched by a matrix of their own. Measured where the
   * marble is a ball of its own size again: whether they touch is exact, also for one squashed flat.
   */
  room(marble: THREE.Matrix4, part: THREE.Matrix4, limit: number, partInverse?: THREE.Matrix4): number {
    if (partInverse) toPart.copy(partInverse); else toPart.copy(part).invert();
    const at = this.near.setFromMatrixPosition(marble).applyMatrix4(toPart), found = this.cells.get(key(Math.floor(at.x / CELL), Math.floor(at.y / CELL), Math.floor(at.z / CELL)));
    if (!found) return limit;
    toBall.copy(marble).invert().multiply(part);
    const { corners: c, triangle, balls } = this, stretch = toBall.getMaxScaleOnAxis(), { elements: m } = toBall;
    let best = Infinity;
    for (const i of found) {
      // Too far to be the nearest: its ball, as stretched as anything can be, lies wholly further off.
      const j = i / 9 * 4, x = balls[j]!, y = balls[j + 1]!, z = balls[j + 2]!;
      if (Math.hypot(m[0]! * x + m[4]! * y + m[8]! * z + m[12]!, m[1]! * x + m[5]! * y + m[9]! * z + m[13]!, m[2]! * x + m[6]! * y + m[10]! * z + m[14]!) - balls[j + 3]! * stretch > best) continue;
      triangle.a.fromArray(c, i).applyMatrix4(toBall); triangle.b.fromArray(c, i + 3).applyMatrix4(toBall); triangle.c.fromArray(c, i + 6).applyMatrix4(toBall);
      best = Math.min(best, triangle.closestPointToPoint(ZERO, this.near).length());
    }
    return Math.min(limit, (best - RADIUS) * marble.getMaxScaleOnAxis());
  }
}
const WORLD = new THREE.Matrix4(), toPart = new THREE.Matrix4(), toBall = new THREE.Matrix4(), ZERO = new THREE.Vector3();
/** A mesh's triangles in the world. */
export function trianglesOf(mesh: THREE.Mesh): Float64Array {
  mesh.updateWorldMatrix(true, false);
  const at = mesh.geometry.getAttribute('position'), index = mesh.geometry.index, count = index?.count ?? at.count, points = new Float64Array(count * 3), corner = new THREE.Vector3();
  for (let i = 0; i < count; i++) corner.fromBufferAttribute(at, index ? index.getX(i) : i).applyMatrix4(mesh.matrixWorld).toArray(points, i * 3);
  return points;
}

export type Part = 'body' | 'glass' | 'frame' | 'belt' | 'gate' | 'lid' | 'rail' | 'box' | 'pocket' | 'marble' | 'pile' | 'crates' | 'cabinet';
export const PARTS: readonly Part[] = ['body', 'glass', 'frame', 'belt', 'gate', 'lid', 'rail', 'box', 'pocket', 'marble', 'pile', 'crates', 'cabinet'];
export type Rooms = Record<Part, { gap: number; where: string }>;
export const rooms = (): Rooms => Object.fromEntries(PARTS.map((part) => [part, { gap: Infinity, where: '' }])) as Rooms;

/** The parts that never move are the same on every board: sorted once for all checks. */
let fixed: readonly { readonly part: Part; readonly soup: Soup }[] | null = null;
export function fixedParts(view: RelayProbe): NonNullable<typeof fixed> {
  if (fixed) return fixed;
  const moving = new Set<THREE.Object3D>([view.crowd.mesh, view.lids, view.rails, view.gates, view.jam, ...view.marks]), found: { part: Part; soup: Soup }[] = [];
  view.scene.traverse((object) => {
    if (!(object instanceof THREE.Mesh) || object instanceof THREE.InstancedMesh || moving.has(object) || object.parent?.userData['box'] || object.geometry instanceof THREE.InstancedBufferGeometry) return;
    for (let at: THREE.Object3D | null = object; at; at = at.parent) if (view.boxes.boxes.some(({ group }) => group === at)) return;
    const { material } = object as THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
    const part: Part = object === view.body ? 'body' : object === view.belt.mesh ? 'belt' : material.name === 'clear-plastic' ? 'glass' : 'frame';
    // The table and the sea lie below everything.
    const points = trianglesOf(object), box = new THREE.Box3().setFromArray(points);
    if (box.max.y > 0.3) found.push({ part, soup: new Soup(points) });
  });
  return fixed = found;
}

const LOCAL = new WeakMap<THREE.BufferGeometry, THREE.Box3[]>();
/** The boxes a small moving part is made of, in its own space. Rails are two, everything else is one. */
function shapes(mesh: THREE.InstancedMesh, split: boolean): THREE.Box3[] {
  let known = LOCAL.get(mesh.geometry);
  if (!known) {
    const at = mesh.geometry.getAttribute('position'), sides = split ? [-1, 1] : [0], point = new THREE.Vector3();
    known = sides.map((side) => { const box = new THREE.Box3(); for (let i = 0; i < at.count; i++) if (point.fromBufferAttribute(at, i).x * side >= 0) box.expandByPoint(point); return box; });
    LOCAL.set(mesh.geometry, known);
  }
  return known;
}
const corner = new THREE.Vector3(), size = new THREE.Vector3(), inverse = new THREE.Matrix4(), local = new THREE.Vector3();
/** The room between a ball and a box that is turned and stretched along its own axes. */
function room(point: THREE.Vector3, radius: number, box: THREE.Box3, matrix: THREE.Matrix4, inverse: THREE.Matrix4): number {
  local.copy(point).applyMatrix4(inverse);
  box.clampPoint(local, corner);
  if (corner.equals(local)) return -radius;
  return corner.applyMatrix4(matrix).distanceTo(point) - radius;
}

const matrix = new THREE.Matrix4(), centre = new THREE.Vector3(), other = new THREE.Vector3();
/** What a receiving box is made of: shell, label face and the floors of its pockets, each with its triangles as they are moulded. */
const moulds = new WeakMap<THREE.BufferGeometry, Soup>();
const mould = (mesh: THREE.InstancedMesh): Soup => { let known = moulds.get(mesh.geometry); if (!known) moulds.set(mesh.geometry, known = new Soup(trianglesOf(new THREE.Mesh(mesh.geometry)), 0.75)); return known; };
/** The physics engine has it: it may be pressed a little into whatever it leans on, as in Funnel Sort. */
const loose = ({ at, seen }: { at: THREE.Vector3; seen: Seen }): boolean => seen.dropped && seen.flown === 0 && at.y > 2.6;
const measured = new Map<string, { gaps: { part: Part; gap: number }[] }>();
const boxed = new Map<string, number>();
/**
 * The room between every marble as drawn and every part as drawn, in this very frame, and between marbles. Negative is one
 * plastic inside another. Real triangles for all that is fixed; the box round it for each lid, rail, gate and receiving box.
 */
export function measure(view: RelayProbe, into: Rooms, where: () => string): void {
  const { crowd: { mesh, drawn } } = view, note = (part: Part, gap: number, what: () => string): void => { if (gap < into[part].gap) into[part] = { gap, where: `${where()} ${what()}` }; };
  const balls = drawn.map((id, i) => { mesh.getMatrixAt(i, matrix); return { id, matrix: matrix.clone(), at: new THREE.Vector3().setFromMatrixPosition(matrix), radius: matrix.getMaxScaleOnAxis() * RADIUS, seen: view.seen[id]! }; });
  if (mesh.count !== drawn.length) throw new Error(`${mesh.count} drawn, ${drawn.length} noted`);
  const moving: { part: Part; box: THREE.Box3; matrix: THREE.Matrix4; inverse: THREE.Matrix4; middle: THREE.Vector3; ball: number }[] = [];
  for (const [part, many, split] of [['gate', view.gates, false], ['lid', view.lids, false], ['rail', view.rails, false]] as const) for (let i = 0; i < many.count; i++) {
    const at = new THREE.Matrix4();
    many.getMatrixAt(i, at);
    const inverse = at.clone().invert(), stretch = at.getMaxScaleOnAxis();
    for (const box of shapes(many, split)) moving.push({ part, box, matrix: at, inverse, middle: box.getCenter(new THREE.Vector3()).applyMatrix4(at), ball: box.getSize(size).length() / 2 * stretch });
  }
  // Which box each piece of a box belongs to: they are drawn in the order of the boxes on show.
  const shown = view.boxes.boxes.filter(({ group }) => group.visible), docked = shown.slice(), pieces: { box: (typeof shown)[number]; soup: Soup; matrix: THREE.Matrix4; name: string }[] = [], pieceKeys = new Map<object, { inverse: THREE.Matrix4; key: string; middle: THREE.Vector3; ball: number }>();
  const { shells, aprons, floors } = view.boxes, take = (mesh: THREE.InstancedMesh, i: number, box: (typeof shown)[number], name: string): void => { const at = new THREE.Matrix4(); mesh.getMatrixAt(i, at); pieces.push({ box, soup: mould(mesh), matrix: at, name }); };
  if (shells.count !== shown.length) throw new Error(`${shells.count} boxes drawn, ${shown.length} shown`);
  shown.forEach((box, i) => {
    take(shells, i, box, 'shell');
    // The pattern lies on top until the box sets off for its dock.
    const pattern = box.group.children[0] as THREE.Mesh;
    pattern.updateMatrix();
    let soup = moulds.get(pattern.geometry);
    if (!soup) moulds.set(pattern.geometry, soup = new Soup(trianglesOf(new THREE.Mesh(pattern.geometry)), 1.2));
    pieces.push({ box, soup, matrix: new THREE.Matrix4().multiplyMatrices(box.group.matrix, pattern.matrix), name: 'pattern' });
  });
  const owner = (mesh: THREE.InstancedMesh, i: number): (typeof shown)[number] => { mesh.getMatrixAt(i, matrix); centre.setFromMatrixPosition(matrix); return docked.reduce((best, box) => (box.group.position.distanceTo(centre) < best.group.position.distanceTo(centre) ? box : best)); };
  for (let i = 0; i < aprons.count; i++) take(aprons, i, owner(aprons, i), 'label');
  for (let i = 0; i < floors.count; i++) take(floors, i, owner(floors, i), 'floor');
  for (const { id, at, radius, seen, matrix: placed } of balls) {
    const say = (): string => `marble ${id} at ${at.toArray().map((v) => v.toFixed(3)).join(',')} r${radius.toFixed(2)}`, flying = seen.dropped && seen.flown > 0;
    // Most marbles are at rest or on a way another took: what was measured there stands.
    const { elements: e } = placed, tall = Math.hypot(e[4]!, e[5]!, e[6]!) * RADIUS, flat = tall < radius - 1e-6, place = `${at.x} ${at.y} ${at.z} ${radius} ${tall}`;
    let known = measured.get(place);
    if (measured.size > 300_000) measured.clear();
    if (!known) measured.set(place, known = { gaps: fixedParts(view).map(({ part, soup }) => ({ part, gap: flat ? soup.room(placed, WORLD, 0.1) : soup.distance(at, Math.min(REACH, radius + 0.1)) - radius })) });
    for (const { part, gap } of known.gaps) note(part, gap, say);
    if (!flying) for (const piece of moving) if (piece.middle.distanceTo(at) - piece.ball - radius < into[piece.part].gap) note(piece.part, room(at, radius, piece.box, piece.matrix, piece.inverse), say);
    let own = '';
    for (const piece of pieces) {
      const { box, soup, matrix: part, name } = piece;
      if (box.group.position.distanceTo(at) > 2.4) continue;
      let about = pieceKeys.get(piece);
      if (!about) pieceKeys.set(piece, about = { inverse: part.clone().invert(), key: `|${name}${part.elements.join()}`, middle: soup.around.center.clone().applyMatrix4(part), ball: soup.around.radius * part.getMaxScaleOnAxis() });
      // Further off than the smallest room so far: it cannot be the smallest.
      if (about.middle.distanceTo(at) - about.ball - radius >= Math.min(0.6, into[flying && seen.dock === box.dock && seen.box === box.index ? 'pocket' : 'box'].gap)) continue;
      const pair = (own ||= placed.elements.join()) + about.key;
      let gap = boxed.get(pair);
      if (boxed.size > 100_000) boxed.clear();
      if (gap === undefined) boxed.set(pair, gap = soup.room(placed, part, 0.6, about.inverse));
      note(flying && seen.dock === box.dock && seen.box === box.index ? 'pocket' : 'box', gap, () => `${say()} ${name} of ${box.dock}:${box.index}${box.leap >= 0 ? ' leaping' : ''} its own ${flying ? `${seen.dock}:${seen.box}:${seen.slot} at ${seen.flown.toFixed(2)}` : 'none'}`);
    }
  }
  for (let a = 0; a < balls.length; a++) for (let b = a + 1; b < balls.length; b++) {
    const one = balls[a]!, two = balls[b]!;
    if (other.copy(one.at).distanceTo(two.at) > 1) continue;
    // Only two marbles that physics holds may lean on one another.
    note(loose(one) && loose(two) ? 'pile' : 'marble', one.at.distanceTo(two.at) - one.radius - two.radius, () => `${one.id} at ${one.at.toArray().map((v) => v.toFixed(2)).join(',')} and ${two.id} at ${two.at.toArray().map((v) => v.toFixed(2)).join(',')}`);
  }
}

const triangle = new THREE.Triangle(), around = new THREE.Box3();
let near: Float64Array | null = null, bounds = new Float64Array();
const clear = new Set<string>();
/** Receiving boxes against one another and against the cabinet, the belt's rim and the gates' side of it: 0 is a cut, 1 is none. */
export function measureBoxes(view: RelayProbe, into: Rooms, where: () => string): void {
  const shown = view.boxes.boxes.filter(({ group }) => group.visible), note = (part: Part, gap: number, what: () => string): void => { if (gap < into[part].gap) into[part] = { gap, where: `${where()} ${what()}` }; };
  if (!near) {
    // The belt, the front and the cheeks: what a box could meet.
    const keep: number[] = [];
    for (const { soup: { corners: c } } of fixedParts(view)) for (let i = 0; i < c.length; i += 9) if (Math.max(c[i + 1]!, c[i + 4]!, c[i + 7]!) > 0.62 && Math.max(c[i + 2]!, c[i + 5]!, c[i + 8]!) > -2.2 && Math.min(c[i + 1]!, c[i + 4]!, c[i + 7]!) < 5) keep.push(...c.subarray(i, i + 9));
    near = Float64Array.from(keep);
    bounds = new Float64Array(near.length / 9 * 6);
    for (let i = 0, j = 0; i < near.length; i += 9, j += 6) for (let axis = 0; axis < 3; axis++) { bounds[j + axis] = Math.min(near[i + axis]!, near[i + axis + 3]!, near[i + axis + 6]!); bounds[j + axis + 3] = Math.max(near[i + axis]!, near[i + axis + 3]!, near[i + axis + 6]!); }
  }
  // The shell and, once it grows at the dock, the label face in front of it: each as the box around its moulded shape.
  const { shells, aprons } = view.boxes, whole = (mesh: THREE.InstancedMesh, i: number) => { const at = new THREE.Matrix4(); mesh.getMatrixAt(i, at); mesh.geometry.boundingBox ?? mesh.geometry.computeBoundingBox(); const box = mesh.geometry.boundingBox!; return { box, matrix: at, obb: new OBB(box.getCenter(new THREE.Vector3()), box.getSize(size).multiplyScalar(0.5).clone()).applyMatrix4(at) }; };
  let labels = 0;
  const solids = shown.flatMap(({ dock, index, group, leap, along, alongBefore }, i) => {
    const about = { of: i, name: `${dock}:${index}${leap >= 0 ? ' leaping' : ''}`, group, still: leap < 0 && along === alongBefore }, parts = [{ ...about, ...whole(shells, i) }];
    // Label faces are drawn in the same order, for the boxes that have one.
    if (labels < aprons.count) { aprons.getMatrixAt(labels, matrix); if (centre.setFromMatrixPosition(matrix).distanceTo(group.position) < 0.65) parts.push({ ...about, name: `label of ${about.name}`, ...whole(aprons, labels++) }); }
    return parts;
  });
  if (labels !== aprons.count) throw new Error(`${aprons.count} label faces drawn, ${labels} found their box`);
  for (let a = 0; a < solids.length; a++) for (let b = a + 1; b < solids.length; b++) if (solids[a]!.of !== solids[b]!.of && (into.crates.gap > 1 || into.crates.gap === 1 && solids[a]!.obb.center.distanceTo(solids[b]!.obb.center) <= solids[a]!.obb.halfSize.length() + solids[b]!.obb.halfSize.length())) note('crates', solids[a]!.obb.intersectsOBB(solids[b]!.obb) ? 0 : 1, () => `${solids[a]!.name} and ${solids[b]!.name}`);
  for (const { name, group, still, box, matrix: placed } of solids) {
    if (still && !fresh || into.cabinet.gap === 0) continue;
    // Found clear in this very pose before, in whichever game: it still is.
    const pose = `${box.max.toArray().join()}|${placed.elements.join()}`;
    if (into.cabinet.gap === 1 && clear.has(pose)) continue;
    around.copy(box).applyMatrix4(placed); inverse.copy(placed).invert();
    let hit = 1, at = '';
    const { min, max } = around;
    for (let i = 0, j = 0; i < near.length && hit; i += 9, j += 6) {
      const n = near, e = bounds;
      if (e[j + 4]! < min.y || e[j + 1]! > max.y || e[j + 5]! < min.z || e[j + 2]! > max.z || e[j + 3]! < min.x || e[j]! > max.x) continue;
      triangle.a.fromArray(n, i).applyMatrix4(inverse); triangle.b.fromArray(n, i + 3).applyMatrix4(inverse); triangle.c.fromArray(n, i + 6).applyMatrix4(inverse);
      if (box.intersectsTriangle(triangle)) { hit = 0; at = [...n.subarray(i, i + 9)].map((v) => v.toFixed(2)).join(','); }
    }
    if (hit) clear.add(pose);
    note('cabinet', hit, () => `${name} at ${group.position.toArray().map((v) => v.toFixed(2)).join(',')} x${group.scale.x.toFixed(2)} in ${at}`);
  }
}
/** A box at rest is measured against the cabinet too when set: once is enough. */
let fresh = true;
export const restingBoxesToo = (on: boolean): void => { fresh = on; };

const pictures = new Set<string>(), bits = new Float32Array(1), word = new Uint32Array(bits.buffer);
/** True for a picture not yet seen: every marble, lid, rail, gate and box, wherever and whenever it was drawn. */
export function newPicture(view: RelayProbe): boolean {
  let a = 0x811c9dc5, b = 0x1b873593;
  const mix = (value: number): void => { bits[0] = value; a = Math.imul(a ^ word[0]!, 0x01000193); b = Math.imul(b ^ word[0]!, 0x85ebca6b) ^ (b >>> 13); };
  for (const mesh of [view.crowd.mesh, view.lids, view.rails, view.gates]) { mix(mesh.count); const { array } = mesh.instanceMatrix; for (let i = 0; i < mesh.count * 16; i++) if (i % 4 !== 3) mix(array[i]!); }
  for (const { group, leap } of view.boxes.boxes) { mix(group.visible ? leap : -9); if (group.visible) for (const value of group.matrix.elements) mix(value); }
  for (const { flown, dock, box } of view.seen) { mix(flown); mix(dock * 8 + box); }
  const key = `${a} ${b}`;
  if (pictures.has(key)) return false;
  pictures.add(key);
  return true;
}
