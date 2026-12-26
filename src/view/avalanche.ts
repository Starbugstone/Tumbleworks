import * as THREE from 'three';
import { Powder } from './powder';
import { RIDGE_SLIDE } from '../world/villages/windward-ridge';

/** Seconds of the film that set the slide off, read from the compiled route. */
export interface AvalancheCues {
  /** The marble knocks the summit warning paddle: a red runner leaves down the signal wire. */
  readonly warning: number;
  /** The marble knocks the lower paddle: the runner goes on to the snow gate. */
  readonly release: number;
}
type Ground = (x: number, z: number) => number | undefined;

const SNOW = [0xf2f8ff, 0xe6f0fa, 0xdce9f5, 0xf6fbff], DARK = 0x35424d, SIGNAL = 0xd8402c;
/** The runner takes this long from the lower paddle to the gate, and the gate this long to fall. */
export const GATE_DELAY = .16, GATE_FALL = .34;
/** The mass takes this long from breaking loose to rest; its tail lets go last. */
const SLIDE_SECONDS = 2.45, TAIL_LAG = .55;
/** Grid of the one continuous snow surface: rows from its tail to its front, columns from bank to bank. */
const ROWS = 46, COLUMNS = 15;
/** Blocks carried half sunk in the mass, then loose crumbs thrown ahead of it. */
const LUMPS = 38, CRUMBS = 26;
/** The wire hangs this far above the ground at each post, clear of everything that passes below it. */
const POST_HEIGHTS = [3.1, 3.2, 1.75] as const;
const clamp = (u: number): number => Math.max(0, Math.min(1, u));
const ease = (u: number): number => { const t = clamp(u); return t * t * (3 - 2 * t); };
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
/** Repeatable scatter; the same film draws the same slide. */
const scatter = (index: number, salt: number): number => { const v = Math.sin(index * 127.1 + salt * 311.7) * 43758.5453; return v - Math.floor(v); };

/** A block of snow at home in the mass: `along` runs from its tail (0) to its front (1), `across` from bank to bank. */
export interface Chunk { readonly radius: number; readonly along: number; readonly across: number; readonly ahead: number; readonly spin: number }
/** Distance along the lane where the gate is hinged, and the clear half width between its cheeks. */
const GATE_AT = 4.05, THROAT = 1.02, LEAF = .92, LEAF_THICK = .09;
/** Air kept between the leaf's face and the snow, and how far past its ends that is held before it eases away. */
const LEAF_GAP = .035, LEAF_PAD = .32;
/** Past the run's trestles the lane opens and the snow may fan out. */
const TOE_AT = 8.3;
/** Under the run the mass is pressed low between these distances, so it passes well below the chute. */
const UNDER = [5.5, 8.0] as const;

/** The lane as evenly measured samples of one smooth curve through its surveyed points. */
class Lane {
  readonly length: number;
  private readonly points: readonly THREE.Vector3[];
  constructor() {
    const curve = new THREE.CatmullRomCurve3(RIDGE_SLIDE.lane.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal');
    this.length = curve.getLength(); this.points = curve.getSpacedPoints(96);
  }
  /** Ground plan of a place `distance` along the lane and `across` to its right. */
  at(distance: number, across: number, target: THREE.Vector3): THREE.Vector3 {
    const steps = this.points.length - 1, u = Math.max(0, Math.min(steps, distance / this.length * steps)), i = Math.min(steps - 1, Math.floor(u));
    const a = this.points[i]!, b = this.points[i + 1]!, before = this.points[Math.max(0, i - 1)]!, after = this.points[Math.min(steps, i + 2)]!, t = u - i;
    const dx = (b.x - before.x) * (1 - t) + (after.x - a.x) * t, dz = (b.z - before.z) * (1 - t) + (after.z - a.z) * t, size = Math.hypot(dx, dz);
    return target.set(a.x + (b.x - a.x) * t - dz / size * across, 0, a.z + (b.z - a.z) * t + dx / size * across);
  }
}

/** Blocks crowd toward the front; crumbs belong to its very edge. */
function avalancheChunks(): readonly Chunk[] {
  return Array.from({ length: LUMPS + CRUMBS }, (_, i) => {
    const crumb = i >= LUMPS, across = 2 * scatter(i, 4) - 1;
    return crumb
      ? { radius: .07 + .08 * scatter(i, 1), along: 1 - .16 * scatter(i, 2), across: across * .9, ahead: .15 + 1.15 * scatter(i, 3), spin: scatter(i, 7) * 6 }
      : { radius: .15 + .24 * scatter(i, 1) ** 1.6, along: .97 - .78 * (i + scatter(i, 2)) / LUMPS, across: across * .68, ahead: 0, spin: scatter(i, 7) * 6 };
  });
}
/** Rounded billows fixed in the snow, 0 in a hollow and 1 on a crown. */
function billows(along: number, across: number): number {
  const u = along * 11, w = across * 2.6; let best = 0;
  for (let i = Math.floor(u) - 1; i <= Math.floor(u) + 1; i++) for (let j = Math.floor(w) - 1; j <= Math.floor(w) + 1; j++) {
    const seed = i * 17 + j * 131, dx = u - i - scatter(seed, 11), dy = w - j - scatter(seed, 12), reach = .75 + .45 * scatter(seed, 13);
    best = Math.max(best, 1 - (dx * dx + dy * dy) / (reach * reach));
  }
  return Math.sqrt(best);
}

/** Where one row of the mass lies at a moment. */
interface Row { distance: number; run: number; rush: number; half: number; height: number; loose: number; pressed: number; x: number; z: number; alongX: number; alongZ: number }

/**
 * Windward Ridge's signature: a loaded snowfield held by a gate, which breaks loose as one mass, and the runner on
 * the signal wire that sets it off. The mass is a single surface carrying half-sunk blocks. Every pose is a pure
 * function of film time, so seeking, replaying and reversing agree. The parts are posed one by one until the machine
 * merges its movers; from then on they are one drawn mesh whose vertices are placed on the CPU.
 */
export class Avalanche {
  readonly group = new THREE.Group();
  /** Posts, wire and gate cheeks, for the machine's static group. */
  readonly fixed: readonly { readonly geometry: THREE.BufferGeometry; readonly color: number }[];
  readonly chunks: readonly Chunk[] = avalancheChunks();
  /** Everything the slide ever reaches. */
  readonly sweep = new THREE.Box3();
  readonly powder: Powder;
  private readonly lane = new Lane();
  private readonly crowns = new Float32Array(ROWS * COLUMNS);
  private readonly rows: readonly Row[] = Array.from({ length: ROWS }, () => ({ distance: 0, run: 0, rush: 0, half: 0, height: 0, loose: 0, pressed: 0, x: 0, z: 0, alongX: 0, alongZ: 0 }));
  /** Row order is finer toward the front, where the mass is steepest. */
  private readonly alongs = Array.from({ length: ROWS }, (_, i) => 1 - (1 - i / (ROWS - 1)) ** 1.55);
  private readonly paths: readonly Float32Array[];
  private readonly parts: THREE.Mesh[];
  private readonly scratch: Row = { distance: 0, run: 0, rush: 0, half: 0, height: 0, loose: 0, pressed: 0, x: 0, z: 0, alongX: 0, alongZ: 0 };
  private readonly wire: readonly THREE.Vector3[];
  private readonly gate = new THREE.Vector3();
  private readonly gateTurn = new THREE.Quaternion();
  private readonly downhill = new THREE.Vector3();
  private gateDrop = 0;
  private surface: { position: THREE.BufferAttribute; normal: THREE.BufferAttribute };
  private baked?: { geometry: THREE.BufferGeometry; points: Float32Array; normals: Float32Array; starts: readonly number[] };
  private readonly matrix = new THREE.Matrix4();
  private readonly point = new THREE.Vector3();
  private readonly axis = new THREE.Vector3();
  private readonly turn = new THREE.Quaternion();
  private readonly roll = new THREE.Quaternion();
  private readonly one = new THREE.Vector3(1, 1, 1);
  private signalled = NaN;
  private slid = NaN;

  constructor(private readonly cues: AvalancheCues, private readonly ground: Ground, private readonly material: THREE.Material) {
    if (!(cues.release > cues.warning)) throw new Error('The summit warning must come before the slide is released');
    this.group.name = 'village-2-avalanche';
    this.wire = RIDGE_SLIDE.wire.map(([x, z], i) => new THREE.Vector3(x, this.height(x, z) + POST_HEIGHTS[i]!, z));
    this.fixed = this.fixtures(); this.paths = this.chunks.map(chunk => this.survey(chunk));
    const part = (geometry: THREE.BufferGeometry, name: string) => {
      const mesh = new THREE.Mesh(geometry, material); mesh.name = name; mesh.matrixAutoUpdate = false; this.group.add(mesh); return mesh;
    };
    const mass = this.mass(), { position, normal } = mass.attributes;
    this.surface = { position: position as THREE.BufferAttribute, normal: normal as THREE.BufferAttribute };
    this.parts = [part(mass, 'village-snow-mass'), ...this.chunks.map((chunk, i) => part(snowball(chunk.radius, i, i >= LUMPS), `village-snow-${i}`)), part(gateLeaf(), 'village-snow-gate'), part(runner(), 'village-signal-runner')];
    // Its vertices move, not its matrix: anything that caches triangles has to read them again.
    this.parts[0]!.userData.deforms = true;
    for (let t = this.opened; t <= this.settled; t += .1) {
      this.settleRows(t);
      for (let i = 0; i < ROWS; i += 3) for (const v of [-1, 0, 1]) { this.surfaceAt(this.rows[i]!, this.alongs[i]!, v, 1, this.point); this.sweep.expandByPoint(this.point); }
    }
    this.sweep.expandByScalar(1.3);
    for (const post of this.wire) this.sweep.expandByPoint(this.point.copy(post).addScalar(.4)).expandByPoint(this.point.copy(post).addScalar(-1));
    this.powder = new Powder(this.opened, seconds => this.frontAt(seconds), (distance, across, target) => {
      this.lane.at(distance, across, target); target.y = this.height(target.x, target.z); return target;
    });
    this.group.add(this.powder.mesh);
    this.pose(0);
  }
  /** When the gate starts to fall. */
  get opened(): number { return this.cues.release + GATE_DELAY; }
  /** Nothing moves after this. */
  get settled(): number { return this.opened + SLIDE_SECONDS + TAIL_LAG; }
  get geometries(): readonly THREE.BufferGeometry[] { return this.parts.map(part => part.geometry); }
  /** How far down the lane the front has come. */
  frontAt(seconds: number): number { this.rowAt(seconds, 1, this.scratch); return this.scratch.distance; }

  /** The mass conserves its snow: it thins as it stretches, rears up at its front and heaps where it stops. */
  private rowAt(seconds: number, along: number, row: Row): void {
    const run = travel((seconds - this.opened - TAIL_LAG * (1 - along)) / SLIDE_SECONDS), end = this.lane.length;
    const rush = 4 * run * (1 - run), loose = ease(run * 5);
    const distance = mix(mix(.12, GATE_AT - .09, along), mix(end - 5.0, end - .55, along), run);
    const field = .92 * ease(along / .30) * (1 + .12 * Math.sin(along * 9)), heap = 1.34 * Math.sin(Math.PI * clamp(.04 + .92 * along)) ** .75;
    const front = ease((along - .55) / .3), nose = mix(.012, .13, loose), tip = Math.sqrt(clamp(1 - (Math.max(0, along - 1 + nose) / nose) ** 2));
    const thin = mix(1, .62, rush * (1 - front)), pressed = ease((distance - UNDER[0] + .9) / .9) * ease((UNDER[1] + .9 - distance) / .9);
    const free = (mix(field, heap, ease((run - .35) / .65)) * thin + .55 * rush * front);
    row.distance = distance; row.run = run; row.rush = rush; row.loose = loose; row.pressed = pressed;
    row.height = mix(free, Math.min(free, .56), pressed) * tip;
    // A drift rounds off uphill; its banks are ragged rather than ruled.
    const crest = Math.sqrt(clamp(1 - (1 - clamp(along / .34)) ** 2)), ragged = 1 + .07 * Math.sin(along * 23 + 1) + .05 * Math.sin(along * 41);
    row.half = Math.min(1, ragged) * laneHalf(distance) * mix(1, .52 + .48 * tip, loose) * (.12 + .88 * crest);
  }
  private settleRows(seconds: number): void { for (let i = 0; i < ROWS; i++) { this.rowAt(seconds, this.alongs[i]!, this.rows[i]!); this.locate(this.rows[i]!); } }
  /** Fix a row to the lane once, so its vertices only step sideways from it. */
  private locate(row: Row): void {
    const { point } = this; this.lane.at(row.distance, 0, point); row.x = point.x; row.z = point.z;
    this.lane.at(row.distance, 1, point); row.alongX = point.z - row.z; row.alongZ = row.x - point.x;
  }
  /** A place on top of the snow. `crown` is the billow under it. */
  private surfaceAt(row: Row, along: number, across: number, crown: number, target: THREE.Vector3): void {
    const square = across * across, bow = .62 * row.loose * square * ease((along - .5) * 2), distance = row.distance - bow;
    // The bank on the settlement's side (across < 0) stands closer to the toe.
    const aside = across * row.half * (across < 0 ? 1 - .24 * ease((distance - TOE_AT) / 1.2) : 1), rough = mix(.20, .52, row.loose);
    const x = row.x - row.alongX * bow - row.alongZ * aside, z = row.z - row.alongZ * bow + row.alongX * aside;
    target.set(x, this.height(x, z) + this.lift(distance) + row.height * (1 - square * square) * (1 - rough + rough * 1.25 * crown), z);
  }
  /** Clear of the ground between its vertices, most on the uneven toe. */
  private lift(distance: number): number { return .045 + .055 * ease((distance - TOE_AT) / .8); }
  /** How far the leaf has dropped from upright: it hangs on its hinge and gathers speed. */
  private leafAngle(seconds: number): number { return this.gateDrop * clamp((seconds - this.opened) / GATE_FALL) ** 2; }
  /**
   * Hold snow of a given radius on the uphill face of the leaf as it stands at `angle`, whether that is behind the
   * upright gate or on top of the fallen one. The leaf only ever falls away from the snow. Tells whether it moved.
   */
  private clearLeaf(p: THREE.Vector3, radius: number, angle: number): boolean {
    const { x: sideX, z: sideZ } = this.downhill, forward = (p.x - this.gate.x) * sideX + (p.z - this.gate.z) * sideZ;
    if (Math.abs(forward) > LEAF + LEAF_PAD + radius + .4) return false;
    const sin = Math.sin(angle), cos = Math.cos(angle), up = p.y - this.gate.y, reach = forward * sin + up * cos;
    const past = Math.max(0, -reach - LEAF_PAD - radius, reach - LEAF - LEAF_PAD - radius);
    const short = LEAF_THICK / 2 + LEAF_GAP + radius - past - (up * sin - forward * cos);
    if (short <= 0) return false;
    p.x -= sideX * cos * short; p.z -= sideZ * cos * short; p.y += sin * short; return true;
  }

  /** Centre of one block at a film time; returns how far it has rolled, in radians. */
  chunkAt(index: number, seconds: number, target: THREE.Vector3): number {
    const chunk = this.chunks[index]!, path = this.paths[index]!, u = clamp((seconds - this.opened - TAIL_LAG * (1 - chunk.along)) / SLIDE_SECONDS);
    const at = u * PATH_STEPS, k = Math.min(PATH_STEPS - 1, Math.floor(at)), t = at - k, a = k * 4, run = travel(u);
    const distance = mix(path[a + 3]!, path[a + 7]!, t);
    const hop = Math.abs(Math.sin(run * (11 + chunk.spin))) * 4 * run * (1 - run) * (index < LUMPS ? .05 : .05 + .5 * ease((distance - TOE_AT) / 1.2));
    target.set(mix(path[a]!, path[a + 4]!, t), mix(path[a + 1]!, path[a + 5]!, t) + hop, mix(path[a + 2]!, path[a + 6]!, t));
    return (distance - path[3]!) / chunk.radius * .45;
  }
  /** One block's whole journey, surveyed once: place and distance at even steps of its own time. */
  private survey(chunk: Chunk): Float32Array {
    const path = new Float32Array((PATH_STEPS + 1) * 4), row = this.scratch, { radius } = chunk, p = new THREE.Vector3();
    for (let k = 0; k <= PATH_STEPS; k++) {
      this.rowAt(this.opened + TAIL_LAG * (1 - chunk.along) + SLIDE_SECONDS * k / PATH_STEPS, chunk.along, row);
      const thrown = chunk.ahead * ease(row.run * 2.4) * (1 - .35 * ease((row.run - .8) / .2));
      row.distance += thrown; if (thrown > .3) row.height = 0;
      this.locate(row); this.surfaceAt(row, chunk.along, chunk.across, .8, p);
      // Sunk out of sight in the waiting field, thrown up as it breaks, half buried again in the heap.
      const sink = mix(mix(-.92, mix(.30, -.05, ease((row.run - .7) / .3)), row.loose), -.6, row.pressed);
      p.y += sink * radius; this.settleOn(p, radius, row.distance);
      // Against the leaf as it stood one step earlier: the straight line between two steps then stays clear as well.
      this.clearLeaf(p, radius, this.leafAngle(this.opened + TAIL_LAG * (1 - chunk.along) + SLIDE_SECONDS * (k - 1) / PATH_STEPS));
      this.settleOn(p, radius, row.distance); path.set([p.x, p.y, p.z, row.distance], k * 4);
    }
    return path;
  }

  /** Raise a block until its underside clears the ground. */
  private settleOn(p: THREE.Vector3, radius: number, distance: number): void {
    let floor = -Infinity;
    for (const [u, w] of UNDERSIDE) floor = Math.max(floor, this.height(p.x + u * radius, p.z + w * radius) + radius * Math.sqrt(1 - u * u - w * w));
    p.y = Math.max(p.y, floor + this.lift(distance));
  }

  pose(seconds: number, reduced = false): void {
    this.powder.pose(seconds, reduced);
    const signal = Math.max(this.cues.warning, Math.min(this.opened, seconds)), slide = Math.max(this.opened, Math.min(this.settled, seconds));
    const leaf = this.chunks.length + 1;
    if (signal !== this.signalled) {
      this.signalled = signal;
      this.place(leaf + 1, this.runnerAt(signal, this.point), this.turn.setFromAxisAngle(this.axis.set(0, 1, 0), this.wireYaw(signal > this.cues.release ? 1 : 0)));
      this.changed(leaf + 1, leaf + 2);
    }
    if (slide === this.slid) return;
    this.slid = slide; this.poseMass(slide);
    for (let i = 0; i < this.chunks.length; i++) {
      const angle = this.chunkAt(i, slide, this.point);
      this.roll.setFromAxisAngle(this.axis.set(1, 0, .12 * (i % 3 - 1)).normalize(), angle);
      this.place(i + 1, this.point, this.turn.setFromAxisAngle(this.axis.set(0, 1, 0), this.chunks[i]!.spin).premultiply(this.roll));
    }
    this.place(leaf, this.gate, this.turn.setFromAxisAngle(this.axis.set(1, 0, 0), this.leafAngle(slide)).premultiply(this.gateTurn));
    this.changed(0, leaf + 1);
  }
  private poseMass(seconds: number): void {
    this.settleRows(seconds);
    const angle = this.leafAngle(seconds), points = this.surface.position.array as Float32Array, normals = this.surface.normal.array as Float32Array, p = this.point;
    for (let i = 0, k = 0; i < ROWS; i++) for (let j = 0; j < COLUMNS; j++, k++) {
      this.surfaceAt(this.rows[i]!, this.alongs[i]!, 2 * j / (COLUMNS - 1) - 1, this.crowns[k]!, p);
      if (Math.abs(this.rows[i]!.distance - GATE_AT) < 2.2 && this.clearLeaf(p, 0, angle)) p.y = Math.max(p.y, this.height(p.x, p.z) + .045);
      points[k * 3] = p.x; points[k * 3 + 1] = p.y; points[k * 3 + 2] = p.z;
    }
    if (seconds < this.opened + GATE_FALL) this.keepOrder(points);
    for (let i = 0, k = 0; i < ROWS; i++) for (let j = 0; j < COLUMNS; j++, k++) {
      const a = (i > 0 ? k - COLUMNS : k) * 3, b = (i < ROWS - 1 ? k + COLUMNS : k) * 3, c = (j > 0 ? k - 1 : k) * 3, d = (j < COLUMNS - 1 ? k + 1 : k) * 3;
      const ux = points[b]! - points[a]!, uy = points[b + 1]! - points[a + 1]!, uz = points[b + 2]! - points[a + 2]!;
      const wx = points[d]! - points[c]!, wy = points[d + 1]! - points[c + 1]!, wz = points[d + 2]! - points[c + 2]!;
      const nx = wy * uz - wz * uy, ny = wz * ux - wx * uz, nz = wx * uy - wy * ux, size = (ny < 0 ? -1 : 1) / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
      normals[k * 3] = nx * size; normals[k * 3 + 1] = ny * size; normals[k * 3 + 2] = nz * size;
    }
    if (!this.baked) { this.surface.position.needsUpdate = true; this.surface.normal.needsUpdate = true; }
  }
  /** Tall snow leaning on the falling leaf never tips over the low snow in front of it: it stays uphill, off the leaf. */
  private keepOrder(points: Float32Array): void {
    const { x, z } = this.downhill;
    for (let k = (ROWS - 1) * COLUMNS - 1; k >= 0; k--) {
      const a = k * 3, b = (k + COLUMNS) * 3, over = (points[a]! - points[b]!) * x + (points[a + 2]! - points[b + 2]!) * z + .002;
      if (over > 0) { points[a] = points[a]! - x * over; points[a + 2] = points[a + 2]! - z * over; }
    }
  }
  /** The snow surface at rest order: rows from tail to front, columns from bank to bank. */
  private mass(): THREE.BufferGeometry {
    const count = ROWS * COLUMNS, colors = new Float32Array(count * 3), index: number[] = [], hollow = new THREE.Color(0xb3cbe0), crown = new THREE.Color(0xeef6ff), tint = new THREE.Color();
    for (let i = 0, k = 0; i < ROWS; i++) for (let j = 0; j < COLUMNS; j++, k++) {
      this.crowns[k] = billows(this.alongs[i]!, 2 * j / (COLUMNS - 1) - 1);
      tint.lerpColors(hollow, crown, ease(this.crowns[k]! * 1.25)).toArray(colors, k * 3);
      if (i < ROWS - 1 && j < COLUMNS - 1) index.push(k, k + 1, k + COLUMNS, k + 1, k + COLUMNS + 1, k + COLUMNS);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3)); geometry.setIndex(index);
    return geometry;
  }
  /** The runner reaches the lower post well before the marble does, then follows its knock on to the gate. */
  runnerAt(seconds: number, target: THREE.Vector3): THREE.Vector3 {
    const [top, low, gate] = this.wire as [THREE.Vector3, THREE.Vector3, THREE.Vector3];
    const down = Math.min(3.4, this.cues.release - this.cues.warning - .4);
    const first = Math.max(0, Math.min(1, (seconds - this.cues.warning) / down)), second = Math.max(0, Math.min(1, (seconds - this.cues.release) / GATE_DELAY));
    return second > 0 ? target.lerpVectors(low, gate, .12 + .76 * second) : target.lerpVectors(top, low, .035 + .925 * first * first * (1.6 - .6 * first));
  }
  private wireYaw(span: 0 | 1): number { const a = this.wire[span]!, b = this.wire[span + 1]!; return Math.atan2(b.x - a.x, b.z - a.z); }
  /** Join the posed parts into the one mesh the renderer draws. The separate parts are released. */
  bake(): THREE.BufferGeometry {
    const starts: number[] = [], index: number[] = Array.from(this.parts[0]!.geometry.getIndex()!.array); let count = 0;
    for (const part of this.parts) { starts.push(count); count += part.geometry.getAttribute('position').count; }
    for (let i = starts[1]!; i < count; i++) index.push(i);
    starts.push(count);
    const joined = (name: string) => Float32Array.from(this.parts.flatMap(part => Array.from(part.geometry.getAttribute(name).array)));
    const points = joined('position'), normals = joined('normal'), geometry = new THREE.BufferGeometry();
    const position = new THREE.BufferAttribute(points.slice(), 3).setUsage(THREE.DynamicDrawUsage), normal = new THREE.BufferAttribute(normals.slice(), 3).setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('position', position); geometry.setAttribute('normal', normal);
    geometry.setAttribute('color', new THREE.BufferAttribute(joined('color'), 3)); geometry.setIndex(index);
    // The bounds cover the whole sweep once, so culling never drops a pose.
    geometry.boundingBox = this.sweep.clone(); geometry.boundingSphere = this.sweep.getBoundingSphere(new THREE.Sphere());
    for (const part of this.parts) { part.removeFromParent(); part.geometry.dispose(); }
    this.baked = { geometry, points, normals, starts }; this.surface = { position, normal };
    const mesh = new THREE.Mesh(geometry, this.material); mesh.name = 'village-avalanche'; mesh.userData.deforms = true; this.group.add(mesh);
    const { signalled, slid } = this; this.signalled = this.slid = NaN; this.pose(slid > this.opened ? slid : signalled);
    return geometry;
  }
  /** Only the parts that moved are sent to the graphics card. */
  private changed(from: number, to: number): void {
    if (!this.baked) return;
    const { geometry, starts } = this.baked, start = starts[from]! * 3, count = starts[to]! * 3 - start;
    for (const name of ['position', 'normal']) {
      const attribute = geometry.getAttribute(name) as THREE.BufferAttribute;
      if (!attribute.updateRanges.some(range => range.start === start)) attribute.addUpdateRange(start, count);
      attribute.needsUpdate = true;
    }
  }
  /** The parts' geometries belong to the machine; the powder is this effect's own. */
  dispose(): void { this.powder.dispose(); }
  private height(x: number, z: number): number {
    const y = this.ground(x, z); if (y === undefined) throw new Error('The snow slide needs land under its whole lane'); return y;
  }
  private place(index: number, position: THREE.Vector3, turn: THREE.Quaternion): void {
    this.matrix.compose(position, turn, this.one);
    if (!this.baked) { const part = this.parts[index]!; part.matrix.copy(this.matrix); part.matrixWorldNeedsUpdate = true; return; }
    const { geometry, points: from, normals: turned, starts } = this.baked, m = this.matrix.elements;
    const points = geometry.getAttribute('position').array as Float32Array, normals = geometry.getAttribute('normal').array as Float32Array;
    for (let i = starts[index]! * 3; i < starts[index + 1]! * 3; i += 3) {
      const x = from[i]!, y = from[i + 1]!, z = from[i + 2]!, nx = turned[i]!, ny = turned[i + 1]!, nz = turned[i + 2]!;
      for (let k = 0; k < 3; k++) {
        points[i + k] = m[k]! * x + m[k + 4]! * y + m[k + 8]! * z + m[k + 12]!;
        normals[i + k] = m[k]! * nx + m[k + 4]! * ny + m[k + 8]! * nz;
      }
    }
  }
  private fixtures(): { geometry: THREE.BufferGeometry; color: number }[] {
    const out: { geometry: THREE.BufferGeometry; color: number }[] = [];
    const box = (x: number, y: number, z: number, w: number, h: number, d: number, color: number) => out.push({ geometry: new THREE.BoxGeometry(w, h, d).translate(x, y, z), color });
    this.wire.forEach((top, i) => {
      const height = POST_HEIGHTS[i]! + .45;
      box(top.x, top.y - height / 2 + .02, top.z - .10, .11, height, .11, DARK);
      box(top.x, top.y + .055, top.z - .03, .20, .06, .22, 0xb5925a);
    });
    for (let i = 1; i < this.wire.length; i++) {
      const a = this.wire[i - 1]!, b = this.wire[i]!, along = b.clone().sub(a), length = along.length();
      out.push({ geometry: new THREE.BoxGeometry(.028, .028, length).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), along.normalize())).translate((a.x + b.x) / 2, (a.y + b.y) / 2 + .005, (a.z + b.z) / 2), color: 0x55636d });
    }
    // Gate cheeks stand on both banks of the lane, square to its fall.
    const hinge = this.lane.at(GATE_AT, 0, new THREE.Vector3()), ahead = this.lane.at(GATE_AT + LEAF, 0, new THREE.Vector3());
    const yaw = Math.atan2(ahead.x - hinge.x, ahead.z - hinge.z), rise = this.height(hinge.x, hinge.z);
    this.gateTurn.setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    this.gate.copy(hinge).setY(rise + .11); this.downhill.set(Math.sin(yaw), 0, Math.cos(yaw));
    this.gateDrop = Math.PI / 2 + Math.atan2(rise - this.height(ahead.x, ahead.z), LEAF) - .04;
    for (const side of [-1, 1]) {
      const cheek = this.lane.at(GATE_AT, side * (THROAT + .14), new THREE.Vector3()), y = this.height(cheek.x, cheek.z);
      out.push({ geometry: new THREE.BoxGeometry(.16, 1.75, .20).rotateY(yaw).translate(cheek.x, y + .42, cheek.z), color: DARK });
      out.push({ geometry: new THREE.BoxGeometry(.24, .09, .28).rotateY(yaw).translate(cheek.x, y + 1.335, cheek.z), color: 0xf3f7fa });
    }
    return out;
  }
}
/** Progress down the lane: breaks away hard, runs, then ploughs to rest on the toe. */
function travel(u: number): number { return ease(clamp(u) ** 1.12); }
/** Half the width of the snow: a broad field above, the throat at the gate, and the open toe. */
function laneHalf(distance: number): number { return mix(1.5, .97, ease((distance - .8) / 2.4)) + 1.35 * ease((distance - TOE_AT) / 2.8); }
/** Survey steps for each block's journey, so a frame costs only interpolation. */
const PATH_STEPS = 48;
/** Offsets, as fractions of a radius, at which a block's underside is held off the ground. */
const UNDERSIDE: readonly (readonly [number, number])[] = [[0, 0], ...Array.from({ length: 5 }, (_, i): [number, number] => [.6 * Math.cos(i * 1.2566), .6 * Math.sin(i * 1.2566)])];

function painted(geometry: THREE.BufferGeometry, color: number): THREE.BufferGeometry {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry; if (flat !== geometry) geometry.dispose();
  flat.deleteAttribute('uv'); flat.computeVertexNormals();
  const tint = new THREE.Color(color), values = new Float32Array(flat.getAttribute('position').count * 3);
  for (let i = 0; i < values.length; i += 3) tint.toArray(values, i);
  flat.setAttribute('color', new THREE.BufferAttribute(values, 3)); return flat;
}
/** A chipped lump of packed snow: twenty faces pushed in and out about its radius. */
function snowball(radius: number, index: number, crumb: boolean): THREE.BufferGeometry {
  const geometry = crumb ? new THREE.OctahedronGeometry(1, 0) : new THREE.IcosahedronGeometry(1, 0), position = geometry.getAttribute('position'), v = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    v.fromBufferAttribute(position, i);
    const corner = Math.round(v.x * 7) * 5 + Math.round(v.y * 7) * 11 + Math.round(v.z * 7) * 17;
    v.multiplyScalar(radius * (.84 + .16 * scatter(corner + index * 3, 9))); position.setXYZ(i, v.x, v.y * .9, v.z);
  }
  return painted(geometry, SNOW[index % SNOW.length]!);
}
/** Boarded leaf, hinged at its foot. It stands across the lane and falls flat downhill. */
function gateLeaf(): THREE.BufferGeometry { return painted(new THREE.BoxGeometry(THROAT * 2 - .06, LEAF, LEAF_THICK).translate(0, LEAF / 2, 0), 0xb4472f); }
/** Red signal weight hung from a saddle that straddles the wire. The wire runs along the saddle's z axis. */
function runner(): THREE.BufferGeometry {
  const parts = [new THREE.OctahedronGeometry(.30, 0).scale(.85, 1.2, .85).translate(0, -.46, 0).toNonIndexed(),
    new THREE.BoxGeometry(.12, .024, .10).translate(0, .078, 0).toNonIndexed(),
    ...[-1, 1].map(side => new THREE.BoxGeometry(.024, .24, .10).translate(side * .048, -.054, 0).toNonIndexed())];
  const joined = new THREE.BufferGeometry();
  joined.setAttribute('position', new THREE.Float32BufferAttribute(parts.flatMap(part => Array.from(part.getAttribute('position').array)), 3));
  for (const part of parts) part.dispose();
  return painted(joined, SIGNAL);
}
