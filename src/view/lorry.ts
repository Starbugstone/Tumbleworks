import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { candy } from '../engine/candy';
import { TRUCK, TUB } from '../loop/layout';
import type { Color } from '../sim/types';
import { fuse, tinted } from './arcade';
import { COLORS, decal } from './art';
import { GATE } from './lorry-motion';

const IVORY = 0xfff7e5, RUBBER = 0x20243a, CHROME = 0xbccbdc, GLASS = 0x17314c, GLINT = 0x8fc4ea, LAMP = 0xffefb0;
/** Highest point of the cab roof above the deck a lorry stands on. */
const ROOF = 1.3;
const WHEEL = { radius: 0.22, width: 0.15, x: TRUCK.bedWidth / 2 + 0.005 } as const;

/** One level owns these materials through its meshes; never reuse them after clearing the level. */
export function lorryMaterials() {
  return {
    /** Every fixed part of every lorry: its colours come from the parts, so a lorry's body is one draw. */
    body: candy(new THREE.MeshStandardMaterial({ roughness: 0.4, vertexColors: true })),
    // Ordinary and instanced geometry need separate material identities to keep shader variants stable.
    wheels: new THREE.MeshStandardMaterial({ roughness: 0.6, vertexColors: true }),
    signs: new THREE.MeshBasicMaterial({ transparent: true, vertexColors: true, depthWrite: false, toneMapped: false }),
  };
}
export type LorryMaterials = ReturnType<typeof lorryMaterials>;

/**
 * One stretch of cargo: a chamfered brick whose length is set by moving its two ends apart, so the chamfers
 * keep their size and their shading at every length. Stretching a rounded box instead skewed its edges and
 * made the colour drift as a lorry filled. Sides fall darker towards the bed; the top stays one clean colour.
 */
export function cargoBrick(width: number, height = TUB.cargo, chamfer = 0.085): { geometry: THREE.BufferGeometry; setLength: (length: number) => void } {
  const x = width / 2, shoulder = height - chamfer;
  // Corner order round the brick: near-left, near-right, far-right, far-left (near is +z).
  const ring = (halfX: number, y: number, inner: boolean) => [[-halfX, y, 1, inner], [halfX, y, 1, inner], [halfX, y, -1, inner], [-halfX, y, -1, inner]] as const;
  const top = ring(x - chamfer, height, true), rim = ring(x, shoulder, false), foot = ring(x, 0, false);
  type Corner = readonly [number, number, number, boolean];
  const corners: Corner[] = [];
  const tones: number[] = [];
  const quad = (a: Corner, b: Corner, c: Corner, d: Corner, toneTop: number, toneBottom: number): void => {
    corners.push(a, b, c, a, c, d);
    tones.push(toneTop, toneTop, toneBottom, toneTop, toneBottom, toneBottom);
  };
  corners.push(top[0], top[1], top[2], top[0], top[2], top[3]);
  tones.push(1, 1, 1, 1, 1, 1);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    quad(top[j]!, top[i]!, rim[i]!, rim[j]!, 1.2, 1.12);
    quad(rim[j]!, rim[i]!, foot[i]!, foot[j]!, 0.86, 0.5);
  }
  const position = new THREE.BufferAttribute(new Float32Array(corners.length * 3), 3);
  const color = new THREE.BufferAttribute(new Float32Array(corners.flatMap((_, index) => [tones[index]!, tones[index]!, tones[index]!])), 3);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', position);
  geometry.setAttribute('color', color);
  let current = -1;
  const setLength = (length: number): void => {
    if (Math.abs(length - current) < 0.0005) return;
    current = length;
    // A stretch shorter than two chamfers keeps a sliver of flat top between them.
    const back = Math.min(chamfer, length * 0.3);
    corners.forEach(([cx, cy, end, inner], index) => position.setXYZ(index, cx, cy, end * (length / 2 - (inner ? back : 0))));
    position.needsUpdate = true;
    geometry.computeVertexNormals();
  };
  setLength(1);
  return { geometry, setLength };
}

const box = (width: number, height: number, depth: number, x: number, y: number, z: number, radius = Math.min(0.12, height / 3, depth / 3, width / 3)): THREE.BufferGeometry =>
  // At portrait scale the mirrors, lamps and trim bevels cover a fraction of a pixel.
  new RoundedBoxGeometry(width, height, depth, radius < 0.045 ? 1 : 2, radius).translate(x, y, z);

/** The lorry's paint, darker towards the wheels; most of the rise is low down, so lit tops keep the palette colour. */
function painted(geometry: THREE.BufferGeometry, color: Color): THREE.BufferGeometry {
  const flat = tinted(geometry, COLORS[color].hex);
  const at = flat.getAttribute('position'), paint = flat.getAttribute('color');
  for (let i = 0; i < at.count; i++) {
    const below = 1 - Math.min(1, Math.max(0, at.getY(i) / 0.8)), tone = 1.03 - 0.4 * below * below;
    paint.setXYZ(i, paint.getX(i) * tone, paint.getY(i) * tone, paint.getZ(i) * tone);
  }
  return flat;
}

/** The cab's side view, extruded across it: a tall roof, a windscreen raked towards the player and a snub bonnet. */
function cabShell(width: number, back: number): THREE.BufferGeometry {
  const side = new THREE.Shape(), bevel = 0.05;
  const outline = [[0.13, 0.3], [0.13, ROOF], [0.64, ROOF], [0.76, 0.82], [0.86, 0.72], [0.87, 0.3]] as const;
  outline.forEach(([z, y], index) => { const px = -z, py = y; if (index) side.lineTo(px, py); else side.moveTo(px, py); });
  side.closePath();
  const shell = new THREE.ExtrudeGeometry(side, { depth: width - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 3 });
  return shell.translate(0, 0, -(width / 2 - bevel)).rotateY(Math.PI / 2).translate(0, 0, back);
}

function bodyParts(target: Color, length: number): THREE.BufferGeometry[] {
  const w = TRUCK.bedWidth, h = TRUCK.bedHeight, cab = length / 2;
  const parts: THREE.BufferGeometry[] = [];
  const add = (hex: number, ...geometries: THREE.BufferGeometry[]): void => { for (const geometry of geometries) parts.push(tinted(geometry, hex)); };
  const paint = (...geometries: THREE.BufferGeometry[]): void => { for (const geometry of geometries) parts.push(painted(geometry, target)); };
  add(RUBBER, box(w * 0.7, 0.08, length + 0.7, 0, 0.21, 0.35));
  const wallTop = h + TUB.wall;
  for (const side of [-1, 1]) {
    const x = side * (w / 2 - 0.045);
    paint(box(0.09, wallTop - 0.2, length + 0.02, x, (wallTop + 0.2) / 2, 0.01));
    // An ivory capping rail held by painted clamps: the tub's outline from above.
    add(IVORY, box(0.1, 0.06, length - 0.04, x, wallTop + 0.012, 0));
    for (const at of [-0.44, 0, 0.44]) paint(box(0.12, 0.1, 0.16, x, wallTop + 0.01, at * length, 0.03));
    // Mudguard, mirror, exhaust stack and headlamp.
    paint(box(0.19, 0.2, 0.46, side * (w / 2 - 0.05), 0.5, cab + 0.52));
    add(CHROME, box(0.1, 0.13, 0.07, side * w / 2, 0.98, cab + 0.6, 0.02),
      new THREE.CylinderGeometry(0.05, 0.05, 1.1, 8).translate(side * (w / 2 - 0.08), 0.85, cab + 0.07));
    add(RUBBER, new THREE.CylinderGeometry(0.03, 0.03, 0.02, 8).translate(side * (w / 2 - 0.08), 1.405, cab + 0.07));
    // The lamps look up at the player as much as forward: the lorry's eyes.
    const lamp = (radius: number, depth: number): THREE.BufferGeometry => new THREE.CylinderGeometry(radius, radius, depth, 12).rotateX(0.75).translate(side * 0.29, 0.68, cab + 0.81);
    add(CHROME, lamp(0.125, 0.1));
    add(LAMP, lamp(0.092, 0.13));
  }
  // The headboard closes the tub: a pale bulkhead, so a cab never runs into cargo of its own colour.
  add(IVORY, box(w, wallTop - 0.1, 0.09, 0, (wallTop + 0.3) / 2, cab + 0.045));
  paint(cabShell(w * 0.9, cab));
  const raked = (geometry: THREE.BufferGeometry, out: number): THREE.BufferGeometry =>
    geometry.rotateX(Math.atan2(ROOF - 0.82, 0.12)).translate(0, (ROOF + 0.82) / 2 + out * 0.3, cab + 0.7 + out);
  add(GLASS, raked(new THREE.BoxGeometry(w * 0.76, 0.03, 0.4), 0.004));
  // Two slanted reflections lift the glass off the paint without a mirror.
  for (const [x, wide] of [[-0.17, 0.1], [-0.05, 0.04]] as const) {
    const streak = new THREE.BoxGeometry(wide, 0.01, 0.36), at = streak.getAttribute('position');
    for (let i = 0; i < at.count; i++) at.setX(i, at.getX(i) + x - at.getZ(i) * 0.35);
    add(GLINT, raked(streak, 0.024));
  }
  add(IVORY, box(w * 0.84, 0.08, 0.1, 0, ROOF - 0.005, cab + 0.7, 0.035));
  add(CHROME, box(w * 0.96, 0.13, 0.1, 0, 0.27, cab + 0.88), box(w * 0.3, 0.05, 0.05, 0, 0.5, cab + 0.875, 0.02), box(w * 0.3, 0.05, 0.05, 0, 0.6, cab + 0.87, 0.02));
  return parts;
}

/** The bed is a plain slab cut into strips across its width, darkened a little where it meets each wall. */
function bedFloor(length: number): THREE.BufferGeometry {
  const w = TRUCK.bedWidth, h = TRUCK.bedHeight;
  const bed = tinted(new THREE.BoxGeometry(w - 0.1, 0.09, length, 8, 1, 1).translate(0, h - 0.045, 0), 0x4a5967);
  const at = bed.getAttribute('position'), color = bed.getAttribute('color');
  for (let i = 0; i < at.count; i++) {
    const fromWall = Math.max(0, (w / 2 - TUB.inset - Math.abs(at.getX(i))) / 0.14);
    const light = at.getY(i) > h - 0.045 ? 0.8 + 0.2 * Math.min(1, fromWall) : 0.7;
    color.setXYZ(i, color.getX(i) * light, color.getY(i) * light, color.getZ(i) * light);
  }
  return bed;
}

/** Chevrons (their brightness runs outward) and pause bars, printed on the tailgate's inner face. */
function gateSigns(): { chevrons: THREE.BufferGeometry; pause: THREE.BufferGeometry } {
  const lit = (geometry: THREE.BufferGeometry): THREE.BufferGeometry => {
    const flat = geometry.index ? geometry.toNonIndexed() : geometry;
    if (flat !== geometry) geometry.dispose();
    const ink = new THREE.Color(0xfff9d8), count = flat.getAttribute('position').count;
    flat.setAttribute('color', new THREE.BufferAttribute(new Float32Array(Array.from({ length: count }, () => [ink.r, ink.g, ink.b, 1]).flat()), 4));
    return flat;
  };
  const merge = (parts: THREE.BufferGeometry[]): THREE.BufferGeometry => {
    const merged = mergeGeometries(parts);
    for (const part of parts) part.dispose();
    if (!merged) throw new Error('Tailgate signs could not be merged');
    return merged;
  };
  const arrow = new THREE.Shape();
  arrow.moveTo(-0.24, -0.05); arrow.lineTo(0, 0.07); arrow.lineTo(0.24, -0.05); arrow.lineTo(0.24, -0.12); arrow.lineTo(0, 0); arrow.lineTo(-0.24, -0.12);
  arrow.closePath();
  return {
    chevrons: merge([0, 1].map((index) => lit(new THREE.ShapeGeometry(arrow).rotateX(-Math.PI / 2).translate(0, 0, -0.1 - index * 0.12)))),
    pause: merge([-1, 1].map((side) => lit(new THREE.PlaneGeometry(0.1, 0.2).rotateX(-Math.PI / 2).translate(side * 0.11, 0, -0.14)))),
  };
}

export interface LorryShell {
  /** The wheels stay on the deck; everything in `sprung` rides on them. */
  readonly wheels: THREE.InstancedMesh;
  readonly sprung: THREE.Group;
  readonly setWheelTravel: (distance: number) => void;
  readonly setLatched: (latched: boolean) => void;
  readonly setUnloading: (state: 'pouring' | 'waiting' | null, time: number) => void;
  /** Radians above level, hinged at the open end of the bed. */
  readonly setGate: (angle: number) => void;
}

/** A lorry standing on y = 0, its bed centred on the origin: the cab faces the player at +z, the open tail the loop at -z. */
export function lorry(target: Color, length: number, materials: LorryMaterials, latchColor: Color | null, decals: Map<Color, THREE.MeshBasicMaterial>): LorryShell {
  const w = TRUCK.bedWidth, h = TRUCK.bedHeight;
  const sprung = new THREE.Group();
  const add = (parts: THREE.BufferGeometry[], parent: THREE.Object3D = sprung): THREE.Mesh => {
    const mesh = new THREE.Mesh(fuse(parts), materials.body);
    mesh.castShadow = true;
    parent.add(mesh);
    return mesh;
  };
  add(bodyParts(target, length));
  // Of a lorry's parts only the bed takes shadows, with the cargo bricks: the rest stay cheap.
  const bed = add([bedFloor(length)]);
  bed.castShadow = false;
  bed.receiveShadow = true;
  const badge = decal(target, 0.52, decals);
  badge.rotation.x = -Math.PI / 2;
  badge.position.set(0, ROOF + 0.006, length / 2 + 0.38);
  badge.name = 'final-colour-marker';
  sprung.add(badge);

  const wheel = fuse([tinted(new THREE.CylinderGeometry(WHEEL.radius, WHEEL.radius, WHEEL.width, 14).rotateZ(Math.PI / 2), RUBBER),
    tinted(new THREE.CylinderGeometry(0.11, 0.11, WHEEL.width + 0.02, 8).rotateZ(Math.PI / 2), CHROME)]);
  const wheels = new THREE.InstancedMesh(wheel, materials.wheels, 6);
  wheels.castShadow = true;
  wheels.frustumCulled = false;
  const at = new THREE.Object3D();
  let lastTravel = NaN;
  const setWheelTravel = (distance: number): void => {
    if (distance === lastTravel) return;
    lastTravel = distance;
    let index = 0;
    for (const z of [length / 2 + 0.52, length * 0.27, -length * 0.34]) for (const side of [-1, 1]) {
      at.position.set(side * WHEEL.x, WHEEL.radius, z);
      at.rotation.x = distance / WHEEL.radius;
      at.updateMatrix();
      wheels.setMatrixAt(index++, at.matrix);
    }
    wheels.instanceMatrix.needsUpdate = true;
  };
  setWheelTravel(0);

  // The tailgate is the lip marbles cross both ways: dark inside for its signs, painted outside.
  const gate = new THREE.Group();
  gate.position.set(0, h + 0.055, -length / 2 - 0.05);
  const { length: reach, thickness } = GATE;
  add([tinted(box(w * 0.94, thickness, reach, 0, -thickness / 2, -reach / 2, 0.02), RUBBER),
    painted(box(w * 0.98, thickness, 0.07, 0, -thickness / 2 + 0.012, -reach + 0.035, 0.02).translate(0, h + 0.4, 0), target).translate(0, -h - 0.4, 0),
    tinted(new THREE.CylinderGeometry(0.05, 0.05, w * 0.8, 10).rotateZ(Math.PI / 2), CHROME)], gate);
  const signs = gateSigns();
  const chevrons = new THREE.Mesh(signs.chevrons, materials.signs), pause = new THREE.Mesh(signs.pause, materials.signs);
  chevrons.position.y = pause.position.y = 0.008;
  gate.add(chevrons, pause);
  sprung.add(gate);
  const setUnloading = (state: 'pouring' | 'waiting' | null, time: number): void => {
    pause.visible = state === 'waiting';
    chevrons.visible = state === 'pouring';
    if (!chevrons.visible) return;
    const ink = signs.chevrons.getAttribute('color'), each = ink.count / 2;
    for (let i = 0; i < ink.count; i++) ink.setW(i, 0.3 + 0.7 * Math.max(0, Math.sin(time * 12 - Math.floor(i / each) * 1.4)));
    ink.needsUpdate = true;
  };
  setUnloading(null, 0);

  const latch = new THREE.Group();
  latch.name = 'tailboard-latch';
  latch.position.set(0, h + TUB.cargo + 0.12, -length / 2 + 0.3);
  if (latchColor) {
    add([tinted(box(0.62, 0.12, 0.52, 0, 0, 0, 0.04), RUBBER),
      tinted(new THREE.TorusGeometry(0.19, 0.045, 6, 12, Math.PI).rotateX(-Math.PI / 2).translate(0, 0, -0.24), CHROME)], latch);
    const mark = decal(latchColor, 0.43, decals);
    mark.rotation.x = -Math.PI / 2;
    mark.position.y = 0.075;
    latch.add(mark);
  }
  sprung.add(latch);
  const setLatched = (latched: boolean): void => { latch.visible = latched; };
  setLatched(latchColor !== null);
  return { wheels, sprung, setWheelTravel, setLatched, setUnloading, setGate: (angle) => { gate.rotation.x = angle; } };
}

/** The bar that joins two linked tailgates, one unit long before it is stretched across the lane gap. */
export function couplingBar(materials: LorryMaterials): THREE.Mesh {
  // Dark edges show on the ivory beds and the light stripe stays continuous across the dark lane gap, in grayscale too.
  const bar = new THREE.Mesh(fuse([tinted(box(1, 0.16, 0.24, 0, 0, 0, 0.04), RUBBER), tinted(new THREE.BoxGeometry(1, 0.03, 0.07).translate(0, 0.095, 0), IVORY)]), materials.body);
  bar.castShadow = true;
  return bar;
}
