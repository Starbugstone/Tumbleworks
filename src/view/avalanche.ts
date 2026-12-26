import * as THREE from 'three';
import { RIDGE_SLIDE } from '../world/villages/windward-ridge';

/** Seconds of the film that set the slide off, read from the compiled route. */
export interface AvalancheCues {
  /** The marble knocks the summit warning paddle: a red runner leaves down the signal wire. */
  readonly warning: number;
  /** The marble knocks the lower paddle: the runner goes on to the snow gate. */
  readonly release: number;
}
type Ground = (x: number, z: number) => number | undefined;

const SNOW = [0xffffff, 0xeaf2f8, 0xdbe7f0, 0xf6fafd], DARK = 0x35424d, SIGNAL = 0xd8402c;
/** The runner takes this long from the lower paddle to the gate, and the gate this long to fall. */
export const GATE_DELAY = .16, GATE_FALL = .34;
/** Lumps heaped in the pack, then loose crumbs that spray ahead of it over the open toe. */
const CHUNKS = 56, CRUMBS = 30, SLIDE_SECONDS = 2.7;
/** The wire hangs this far above the ground at each post, clear of everything that passes below it. */
const POST_HEIGHTS = [3.1, 3.2, 1.75] as const;
const ease = (u: number): number => { const t = Math.max(0, Math.min(1, u)); return t * t * (3 - 2 * t); };
/** Repeatable scatter for a chunk; the same film draws the same slide. */
const scatter = (index: number, salt: number): number => { const v = Math.sin(index * 127.1 + salt * 311.7) * 43758.5453; return v - Math.floor(v); };

export interface Chunk { readonly radius: number; readonly from: number; readonly to: number; readonly across: number; readonly spread: number; readonly lift: number; readonly delay: number; readonly spin: number }
/** Distance along the lane where the gate is hinged, and the clear half width between its cheeks. */
const GATE_AT = 4.05, THROAT = 1.02, LEAF = .92;
/** Past the run's trestles the lane opens and the snow may fan out. */
const TOE_AT = 8.3;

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

/** Heaped behind the gate in uneven courses; the first to go run furthest and fan out on the toe. */
export function avalancheChunks(length: number): readonly Chunk[] {
  return Array.from({ length: CHUNKS + CRUMBS }, (_, i) => {
    if (i >= CHUNKS) {
      const radius = .10 + .07 * scatter(i, 1);
      return { radius, from: 3.4 - scatter(i, 2) * 2.9, to: length - .1 - scatter(i, 3) * 3.4, across: (THROAT - radius) * (2 * scatter(i, 4) - 1),
        spread: 1.5 + 1.1 * scatter(i, 5), lift: .72 + .12 * scatter(i, 8), delay: scatter(i, 6) * .45, spin: scatter(i, 7) * 6 };
    }
    const row = Math.floor(i / 6), course = i % 6, upper = course >= 3 ? 1 : 0;
    const radius = (upper ? .23 : .27) + .14 * scatter(i, 1) ** 2, room = THROAT - radius;
    const from = 3.50 - row * .40 - upper * .2 - scatter(i, 2) * .14;
    const slot = upper ? (course - 4) * .60 : (course - 1) * .62;
    return { radius, from, to: length - .4 - row * .42 - scatter(i, 3) * 1.6,
      across: Math.max(-room, Math.min(room, slot + (row % 2 - .5) * .16 + (scatter(i, 4) - .5) * .18)), spread: 1.15 + 1.1 * scatter(i, 5),
      lift: upper * .42, delay: row * .075 + upper * .03 + scatter(i, 6) * .08, spin: scatter(i, 7) * 6 };
  });
}

/** Trajectory samples per chunk: the ground is surveyed once, so a frame costs only interpolation. */
const PATH_STEPS = 56;
/** Offsets, as fractions of a radius, at which a chunk's underside is held off the ground. */
const UNDERSIDE = [0, .4, .75].flatMap(reach => reach === 0 ? [[0, 0] as const] : Array.from({ length: 6 }, (_, i) => [reach * Math.cos(i * Math.PI / 3), reach * Math.sin(i * Math.PI / 3)] as const));

/**
 * Windward Ridge's signature: the snow pack, its falling gate and the runner on the signal wire. Every pose is a
 * pure function of film time, so seeking, replaying and reversing agree. The parts are posed one by one until the
 * machine merges its movers; from then on they are one drawn mesh whose vertices are placed on the CPU.
 */
export class Avalanche {
  readonly group = new THREE.Group();
  /** Posts, wire and gate cheeks, for the machine's static group. */
  readonly fixed: readonly { readonly geometry: THREE.BufferGeometry; readonly color: number }[];
  readonly chunks: readonly Chunk[];
  /** Everything the slide ever reaches. */
  readonly sweep = new THREE.Box3();
  private readonly lane = new Lane();
  private readonly paths: readonly Float32Array[];
  private readonly parts: THREE.Mesh[];
  private readonly wire: readonly THREE.Vector3[];
  private readonly gate = new THREE.Vector3();
  private readonly gateTurn = new THREE.Quaternion();
  private gateDrop = 0;
  private baked?: { geometry: THREE.BufferGeometry; points: Float32Array; normals: Float32Array; starts: readonly number[] };
  private readonly matrix = new THREE.Matrix4();
  private readonly point = new THREE.Vector3();
  private readonly axis = new THREE.Vector3();
  private readonly turn = new THREE.Quaternion();
  private readonly roll = new THREE.Quaternion();
  private readonly one = new THREE.Vector3(1, 1, 1);
  private posed = NaN;

  constructor(private readonly cues: AvalancheCues, private readonly ground: Ground, private readonly material: THREE.Material) {
    if (!(cues.release > cues.warning)) throw new Error('The summit warning must come before the slide is released');
    this.group.name = 'village-2-avalanche';
    this.chunks = avalancheChunks(this.lane.length);
    this.wire = RIDGE_SLIDE.wire.map(([x, z], i) => new THREE.Vector3(x, this.height(x, z) + POST_HEIGHTS[i]!, z));
    this.fixed = this.fixtures();
    this.paths = this.chunks.map(chunk => this.survey(chunk));
    const part = (geometry: THREE.BufferGeometry, name: string) => {
      const mesh = new THREE.Mesh(geometry, material); mesh.name = name; mesh.matrixAutoUpdate = false; this.group.add(mesh); return mesh;
    };
    this.parts = [...this.chunks.map((chunk, i) => part(snowball(chunk.radius, i, i >= CHUNKS), `village-snow-${i}`)), part(gateLeaf(), 'village-snow-gate'), part(runner(), 'village-signal-runner')];
    this.chunks.forEach((chunk, i) => {
      const path = this.paths[i]!;
      for (let k = 0; k < path.length; k += 3) for (const s of [-1, 1]) this.sweep.expandByPoint(this.point.set(path[k]! + s * chunk.radius, path[k + 1]! + s * (chunk.radius + .15) + (s > 0 ? chunk.lift : 0), path[k + 2]! + s * chunk.radius));
    });
    for (const post of this.wire) this.sweep.expandByPoint(this.point.copy(post).addScalar(.4)).expandByPoint(this.point.copy(post).addScalar(-1));
    this.pose(0);
  }
  /** When the gate starts to fall. */
  get opened(): number { return this.cues.release + GATE_DELAY; }
  /** Nothing moves after this. */
  get settled(): number { return this.opened + SLIDE_SECONDS + 1; }
  get geometries(): readonly THREE.BufferGeometry[] { return this.parts.map(part => part.geometry); }

  /** Centre of one chunk at a film time; returns how far it has rolled, in radians. */
  chunkAt(index: number, seconds: number, target: THREE.Vector3): number {
    const chunk = this.chunks[index]!, path = this.paths[index]!;
    const run = travel((seconds - this.opened - chunk.delay) / SLIDE_SECONDS), at = run * PATH_STEPS, k = Math.min(PATH_STEPS - 1, Math.floor(at)), t = at - k;
    const mix = (axis: number) => path[k * 3 + axis]! * (1 - t) + path[k * 3 + 3 + axis]! * t;
    const loose = Math.sin(Math.PI * run), distance = chunk.from + (chunk.to - chunk.from) * run;
    // Under the run everything keeps low; crumbs bounce once they are out on the open toe.
    const hop = Math.abs(Math.sin(run * (9 + chunk.spin))) * (index < CHUNKS ? .06 : .06 + .45 * ease((distance - TOE_AT) / 1.2)) * loose;
    target.set(mix(0), mix(1) + chunk.lift * (1 - ease(run * 2.6)) + hop, mix(2));
    return (chunk.to - chunk.from) * run / chunk.radius * .62;
  }
  pose(seconds: number): void {
    const time = Math.max(0, Math.min(this.settled, seconds));
    if (time === this.posed) return;
    this.posed = time;
    for (let i = 0; i < this.chunks.length; i++) {
      const angle = this.chunkAt(i, time, this.point);
      this.roll.setFromAxisAngle(this.axis.set(1, 0, .12 * (i % 3 - 1)).normalize(), angle);
      this.place(i, this.point, this.turn.setFromAxisAngle(this.axis.set(0, 1, 0), this.chunks[i]!.spin).premultiply(this.roll));
    }
    const fall = Math.max(0, Math.min(1, (time - this.opened) / GATE_FALL));
    this.place(this.chunks.length, this.gate, this.turn.setFromAxisAngle(this.axis.set(1, 0, 0), this.gateDrop * fall * fall).premultiply(this.gateTurn));
    this.place(this.chunks.length + 1, this.runnerAt(time, this.point), this.turn.setFromAxisAngle(this.axis.set(0, 1, 0), this.wireYaw(time > this.cues.release ? 1 : 0)));
    if (this.baked) { const { position, normal } = this.baked.geometry.attributes; position!.needsUpdate = true; normal!.needsUpdate = true; }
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
    const starts: number[] = []; let count = 0;
    for (const part of this.parts) { starts.push(count); count += part.geometry.getAttribute('position').count; }
    starts.push(count);
    const joined = (name: string) => Float32Array.from(this.parts.flatMap(part => Array.from(part.geometry.getAttribute(name).array)));
    const points = joined('position'), normals = joined('normal'), geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(points.slice(), 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute('normal', new THREE.BufferAttribute(normals.slice(), 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute('color', new THREE.BufferAttribute(joined('color'), 3));
    // The bounds cover the whole sweep once, so culling never drops a pose.
    geometry.boundingBox = this.sweep.clone(); geometry.boundingSphere = this.sweep.getBoundingSphere(new THREE.Sphere());
    for (const part of this.parts) { part.removeFromParent(); part.geometry.dispose(); }
    this.baked = { geometry, points, normals, starts };
    const mesh = new THREE.Mesh(geometry, this.material); mesh.name = 'village-avalanche'; this.group.add(mesh);
    const time = this.posed; this.posed = NaN; this.pose(time);
    return geometry;
  }
  private height(x: number, z: number): number {
    const y = this.ground(x, z); if (y === undefined) throw new Error('The snow slide needs land under its whole lane'); return y;
  }
  /** One chunk's rolling line: its underside clears the ground, and the fallen gate where it passes over it. */
  private survey(chunk: Chunk): Float32Array {
    const path = new Float32Array((PATH_STEPS + 1) * 3), p = new THREE.Vector3();
    for (let k = 0; k <= PATH_STEPS; k++) {
      const run = k / PATH_STEPS, distance = Math.max(0, chunk.from + (chunk.to - chunk.from) * run);
      this.lane.at(distance, chunk.across * (1 + (chunk.spread - 1) * ease((distance - TOE_AT) / 3.2)), p);
      let y = -Infinity;
      for (const [u, w] of UNDERSIDE) y = Math.max(y, this.height(p.x + u * chunk.radius, p.z + w * chunk.radius) + chunk.radius * Math.sqrt(1 - u * u - w * w));
      const over = Math.min(ease((distance - GATE_AT + .55) / .5), ease((GATE_AT + LEAF + .6 - distance) / .5));
      path.set([p.x, y + .03 + .17 * over, p.z], k * 3);
    }
    return path;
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
    this.gate.copy(hinge).setY(rise + .11);
    this.gateDrop = Math.PI / 2 + Math.atan2(rise - this.height(ahead.x, ahead.z), LEAF) - .04;
    for (const side of [-1, 1]) {
      const cheek = this.lane.at(GATE_AT, side * (THROAT + .14), new THREE.Vector3()), y = this.height(cheek.x, cheek.z);
      out.push({ geometry: new THREE.BoxGeometry(.16, 1.75, .20).rotateY(yaw).translate(cheek.x, y + .42, cheek.z), color: DARK });
      out.push({ geometry: new THREE.BoxGeometry(.24, .09, .28).rotateY(yaw).translate(cheek.x, y + 1.335, cheek.z), color: 0xf3f7fa });
    }
    return out;
  }
}
/** Progress down the lane: gathers speed on the steep, then ploughs to rest on the toe. */
function travel(u: number): number { return ease(Math.pow(Math.max(0, Math.min(1, u)), 1.12)); }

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
function gateLeaf(): THREE.BufferGeometry { return painted(new THREE.BoxGeometry(THROAT * 2 - .06, LEAF, .09).translate(0, LEAF / 2, 0), 0xb4472f); }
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
