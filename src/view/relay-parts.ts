import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Glass } from '../engine/glass';
import { BOX, dishFaces, RACEWAY, type Dish } from '../machine/layout';
import { DECK, DISH, dockPlace, GLASS_RIM, GUTTER, gutterY, HEAD, LID, QUEUE, rackPoint, RADIUS, TRACK, TUBE, TUBES, tubeX, type Point } from '../relay/layout';
import { ARCADE, fuse, plate, tinted, toyBody } from './arcade';
import { beltOutline, ring } from './belt-deck';

type Flat = readonly [number, number];
/** Inside faces of the cabinet's two cheeks, their outside, and how far everything between them reaches into them. */
const CHEEK = { inner: 4.12, outer: 4.48, into: 4.16 } as const;
export const HULL = { front: 4.12, back: -7.35, floor: 0.5, top: 9.35 } as const;
const GROOVE = 0.42, SLAB = -0.62, SILL = TUBE.sill, SLOT = { from: 3.98, deep: -0.42 } as const;
export const RIM = { top: RACEWAY.floorY + RACEWAY.wallHeight, out: RACEWAY.channelHalf + RACEWAY.wallThickness } as const;
/** Two marbles' width of dark plastic behind every colour, whichever part of the machine it is in. */
const DARK = { face: 0x5f5488, wall: 0x54497c, floor: 0x3b335a, lane: 0x232135, back: 0x7a6ea6 } as const;

/** The rack's own directions: across, up along the tubes, and out toward the player. */
export const RACK = new THREE.Matrix4().makeRotationX(-Math.PI / 4).setPosition(...(Object.values(rackPoint(0, 0, 0)) as [number, number, number]));

function rounded(points: readonly Flat[], radius: number): THREE.Shape {
  const shape = new THREE.Shape(), at = (i: number) => points[(i + points.length) % points.length]!;
  points.forEach((corner, i) => {
    const [a, b] = [at(i - 1), at(i + 1)].map((to) => { const x = to[0] - corner[0], y = to[1] - corner[1], long = Math.hypot(x, y), cut = Math.min(radius, long / 2) / long; return [corner[0] + x * cut, corner[1] + y * cut] as const; }) as [Flat, Flat];
    if (i) shape.lineTo(...a); else shape.moveTo(...a);
    shape.quadraticCurveTo(...corner, ...b);
  });
  shape.closePath();
  return shape;
}
/** An outline drawn in (toward the player, up) and pushed out from one side to the other. */
function across(outline: readonly Flat[], from: number, to: number, round: number, bevel = 0): THREE.BufferGeometry {
  return new THREE.ExtrudeGeometry(rounded(outline.map(([z, y]) => [-z, y]), round), { depth: to - from - bevel * 2, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 3, curveSegments: 5 })
    .rotateY(Math.PI / 2).translate(from + bevel, 0, 0);
}
/** An outline drawn in (across, out) and pushed up along the tubes. */
const along = (outline: THREE.Shape, from: number, to: number): THREE.BufferGeometry =>
  new THREE.ExtrudeGeometry(outline, { depth: to - from, bevelEnabled: false, curveSegments: 12 }).rotateX(-Math.PI / 2).translate(0, from, 0);
const box = (x: Flat, y: Flat, z: Flat, round = 0): THREE.BufferGeometry => {
  const size = [x[1] - x[0], y[1] - y[0], z[1] - z[0]] as const;
  return (round ? new RoundedBoxGeometry(...size, 2, round) : new THREE.BoxGeometry(...size)).translate((x[0] + x[1]) / 2, (y[0] + y[1]) / 2, (z[0] + z[1]) / 2);
};
const smooth = (geometry: THREE.BufferGeometry, crease = 0.6): THREE.BufferGeometry => toCreasedNormals(geometry, crease);
/** Deeper is darker, whatever the light does. Measured outward from the rack, before it is leant back. */
function sunk(geometry: THREE.BufferGeometry, deep: number, darkest: number): THREE.BufferGeometry {
  const at = geometry.getAttribute('position'), paint = geometry.getAttribute('color');
  for (let i = 0; i < at.count; i++) {
    const tone = darkest + (1 - darkest) * Math.min(1, Math.max(0, 1 - at.getZ(i) / deep));
    paint.setXYZ(i, paint.getX(i) * tone, paint.getY(i) * tone, paint.getZ(i) * tone);
  }
  return geometry;
}

/** A skin through loops of the same number of points, closed at both ends. */
function loft(given: readonly (readonly Point[])[]): THREE.BufferGeometry {
  // Drawn either way round, the plastic is on the inside.
  const turned = THREE.ShapeUtils.area(given[0]!.map(({ y, z }) => new THREE.Vector2(z, y))) > 0, loops = turned ? given.map((loop) => [...loop].reverse()) : given;
  const at: number[] = [], put = (...points: Point[]): void => { for (const { x, y, z } of points) at.push(x, y, z); };
  for (let i = 1; i < loops.length; i++) loops[i]!.forEach((b, k) => {
    const a = loops[i - 1]!, on = loops[i]!, next = (k + 1) % on.length;
    put(a[k]!, a[next]!, b, b, a[next]!, on[next]!);
  });
  for (const [loop, first] of [[loops[0]!, true], [loops.at(-1)!, false]] as const)
    for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(loop.map(({ y, z }) => new THREE.Vector2(z, y)), []) as [number, number, number][])
      if (first) put(loop[a]!, loop[b]!, loop[c]!); else put(loop[a]!, loop[c]!, loop[b]!);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  geometry.computeVertexNormals();
  return geometry;
}

/** The face the tubes are cut into: half-round wells up to the mouths, and one recess above them for the lids to slide in. */
function rackFace(): THREE.BufferGeometry[] {
  const lanes = Array.from({ length: TUBES }, (_, tube) => tubeX(tube)), half = CHEEK.into;
  const wells = new THREE.Shape([[-half, -SLAB], [-half, 0]].map(([x, y]) => new THREE.Vector2(x, y)));
  const slots = new THREE.Shape([[-half, -SLAB], [-half, -SLOT.deep]].map(([x, y]) => new THREE.Vector2(x, y)));
  for (const x of lanes) {
    wells.lineTo(x - GROOVE, 0);
    wells.absarc(x, 0, GROOVE, Math.PI, 0, true);
  }
  wells.lineTo(half, 0); slots.lineTo(half, -SLOT.deep);
  for (const shape of [wells, slots]) shape.lineTo(half, -SLAB);
  const gaps = [-half, ...lanes.flatMap((x) => [x - 0.52, x + 0.52]), half];
  return [
    sunk(tinted(smooth(along(wells, 0, SLOT.from)), DARK.face), -GROOVE, 0.42),
    sunk(tinted(along(slots, SLOT.from, HEAD.top - 0.02), DARK.face), -GROOVE, 0.34),
    // Between the gates the face goes on down to the gutter.
    ...Array.from({ length: TUBES + 1 }, (_, i) => tinted(box([gaps[i * 2]!, gaps[i * 2 + 1]!], [SILL + 0.045, 0], [SLAB, -0.006]), DARK.face)),
    ...lanes.map((x) => tinted(new THREE.TorusGeometry(TUBE.bore + TUBE.wall + 0.03, 0.065, 8, 24, Math.PI).rotateX(Math.PI / 2).translate(x, TUBE.mouth - 0.07, 0.002), ARCADE.rim)),
    ...lanes.map((x) => tinted(box([x + SLOT_MARK.x - SLOT_MARK.half, x + SLOT_MARK.x + SLOT_MARK.half], [0.03, SLOT.from - 0.03], [-0.02, 0.024]), DARK.lane)),
    // The head: a front the lids hide behind and a roof.
    tinted(across([[0.41, HEAD.bottom], [0.55, HEAD.bottom], [0.55, HEAD.top + 0.2], [0.41, HEAD.top + 0.2]], -half, half, 0.05), ARCADE.shell),
    tinted(across([[SLAB, HEAD.top], [0.42, HEAD.top], [0.42, HEAD.top + 0.19], [SLAB, HEAD.top + 0.19]], -half, half, 0.02), ARCADE.shell),
    tinted(box([-3.9, 3.9], [HEAD.bottom + 0.1, HEAD.bottom + 0.19], [0.5, 0.59], 0.03), ARCADE.gold),
  ].map((part) => part.applyMatrix4(RACK));
}

/** The trough: it falls from both cheeks to the middle, where its front opens over the dish. */
function gutter(): THREE.BufferGeometry[] {
  const { z, half, open } = GUTTER, round = 0.37, foot = rackPoint(0, SILL, -GROOVE), deep = rackPoint(0, SILL, -1.4);
  const arc = (x: number, from: number, to: number, steps: number): Point[] => Array.from({ length: steps + 1 }, (_, i) => { const a = (from + (to - from) * i / steps) * Math.PI / 180; return { x, y: gutterY(x) + Math.sin(a) * round, z: z + Math.cos(a) * round }; });
  const under = (x: number, front: number): Point[] => [{ x, y: gutterY(x) - 0.3, z: front }, { x, y: gutterY(x) - 0.52, z: front - 0.18 }, { x, y: 3.7, z: z - 0.4 }, { ...deep, x, y: 3.6 }, { ...deep, x }];
  const closed = (x: number): Point[] => [{ ...foot, x }, ...arc(x, 206, 348, 9), { x, y: gutterY(x) + 0.12, z: z + half + 0.005 }, { x, y: gutterY(x) + 0.12, z: z + 0.435 }, ...under(x, z + 0.435)];
  const spout = (x: number): Point[] => [{ ...foot, x }, ...arc(x, 206, 270, 5), { x, y: GUTTER.y - 0.385, z: z + 0.2 }, { x, y: GUTTER.y - 0.43, z: z + 0.36 }, { x, y: GUTTER.y - 0.49, z: z + 0.4 }, { x, y: GUTTER.y - 0.58, z: z + 0.38 }, ...under(x, z + 0.33).slice(1)];
  const steps = (from: number, to: number, count: number): number[] => Array.from({ length: count + 1 }, (_, i) => from + (to - from) * i / count);
  const wings = [[-CHEEK.into, -open], [open, CHEEK.into]].map(([from, to]) => {
    // A bright line runs along the front edge, down to the middle: it is the way every marble goes.
    const lip = steps(from!, to!, 6).map((x) => { const y = gutterY(x) + 0.12, front = z + 0.445; return [[front - 0.09, y - 0.05], [front + 0.005, y - 0.05], [front + 0.005, y + 0.03], [front - 0.02, y + 0.05], [front - 0.07, y + 0.05], [front - 0.09, y + 0.03]].map(([at, up]): Point => ({ x, y: up!, z: at! })); });
    return [tinted(smooth(loft(steps(from!, to!, 6).map(closed)), 0.7), DARK.wall), tinted(smooth(loft(lip), 0.5), ARCADE.rim)];
  });
  const lip = new THREE.CylinderGeometry(0.05, 0.05, open * 2, 10).rotateZ(Math.PI / 2).translate(0, GUTTER.y - 0.465, z + 0.39);
  // Posts end the front on both sides of the opening.
  const posts = [-1, 1].map((side) => tinted(new RoundedBoxGeometry(0.13, 0.6, 0.13, 2, 0.04).translate(side * (open + 0.05), GUTTER.y - 0.12, z + 0.43), ARCADE.rim));
  return [...wings.flat(), ...posts, tinted(lip, ARCADE.rim), tinted(smooth(loft(steps(-open, open, 4).map(spout)), 0.7), DARK.wall)];
}

/** Belt, boxes and everything round them stand on one sunk floor between the cheeks. */
function table(): THREE.BufferGeometry[] {
  const { front, back, floor } = HULL, middle = (front + back) / 2, deep = (front - back) / 2;
  const raised = (shape: THREE.Shape, low: number, high: number, hex: number): THREE.BufferGeometry =>
    tinted(smooth(new THREE.ExtrudeGeometry(shape, { depth: high - low, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, low, 0), 0.4), hex);
  const bay = (x: number, z: number, wide: number, long: number): THREE.BufferGeometry[] => [
    plate(wide + 0.07, long + 0.07, floor + 0.055, 0.1, 0.2, 0.02, ARCADE.trim, z).translate(x, 0, 0), plate(wide, long, DECK - 0.015, 0.1, 0.15, 0.015, DARK.lane, z).translate(x, 0, 0)];
  const lane = { near: dockPlace(0).z + 0.62, far: dockPlace(0).z - QUEUE.spacing * 3 - 0.5 };
  return [
    plate(CHEEK.outer + 0.1, deep + 0.1, 0.2, 0.42, 0.55, 0.09, ARCADE.shell, middle),
    plate(CHEEK.outer + 0.03, deep + 0.03, 0.29, 0.14, 0.5, 0.03, ARCADE.trim, middle),
    plate(CHEEK.into, (front + 2.45) / 2, floor, 0.3, 0.2, 0.01, DARK.floor, (front - 2.75) / 2),
    ...[-1, 1].flatMap((side) => [bay(side * 1.2, dockPlace(0).z + 0.23, BOX.halfWidth + 0.02, 0.84), bay(side * QUEUE.x, (lane.near + lane.far) / 2, 0.69, (lane.near - lane.far) / 2)].flat()),
    raised(beltOutline(TRACK, RIM.out - 0.02), floor - 0.05, 0.86, ARCADE.trim),
    raised(ring(beltOutline(TRACK, RIM.out - 0.005), beltOutline(TRACK, RACEWAY.channelHalf + 0.005)), 0.84, RIM.top - 0.08, ARCADE.shell),
    raised(beltOutline(TRACK, RACEWAY.channelHalf + 0.03), 0.8, RACEWAY.floorY - 0.01, DARK.lane),
    raised(beltOutline(TRACK, -RACEWAY.channelHalf), 0.8, RIM.top - 0.02, DARK.face),
    raised(ring(beltOutline(TRACK, -RACEWAY.channelHalf - 0.1), beltOutline(TRACK, -RACEWAY.channelHalf - 0.18)), RIM.top - 0.05, RIM.top + 0.02, ARCADE.rim),
  ];
}

/** The whole fixed cabinet in one draw. */
export function relayBody(): THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> {
  const { front, back, floor } = HULL, at = (up: number, out: number): Flat => { const { y, z } = rackPoint(0, up, out); return [z, y]; };
  const cheek: Flat[] = [[front, 0.2], [front, 0.78], [2.4, 1.05], [-0.9, 1.3], [-1.72, 4.55], at(-0.1, 0.62), at(HEAD.top + 0.24, 0.62), at(HEAD.top + 0.24, -0.72), [back, 0.2]];
  const body = toyBody([
    ...table(), ...rackFace(), ...gutter(),
    ...[[-CHEEK.outer, -CHEEK.inner], [CHEEK.inner, CHEEK.outer]].map(([from, to]) => tinted(smooth(across(cheek, from!, to!, 0.55, 0.09), 0.5), ARCADE.shell)),
    tinted(smooth(across([[front - 0.3, 0.2], [front - 0.3, 0.74], [front, 0.74], [front, 0.2]], -CHEEK.inner - 0.1, CHEEK.inner + 0.1, 0.14), 0.5), ARCADE.shell),
    // Behind the glass the marbles are read against the same dark plastic.
    tinted(box([-CHEEK.into, CHEEK.into], [floor - 0.05, 3.9], [-2.5, -2.22]), DARK.back),
    tinted(box([-CHEEK.into, CHEEK.into], [0.2, 8.3], [back + 0.2, back + 0.3]), ARCADE.edge),
  ]);
  body.name = 'relay-body';
  return body;
}

/** The belt's rim is a part of its own: it warms as the belt fills. */
export const beltRim = (): THREE.BufferGeometry => {
  const shape = ring(beltOutline(TRACK, RIM.out - 0.03), beltOutline(TRACK, RACEWAY.channelHalf + 0.03));
  return tinted(smooth(new THREE.ExtrudeGeometry(shape, { depth: 0.06, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 2 }).rotateX(-Math.PI / 2).translate(0, RIM.top - 0.09, 0), 0.5), 0xffffff);
};
/** Laid on the rim of a belt that has jammed: white with a dark edge on both sides, so it shows without colour. */
export const jamRing = (): THREE.BufferGeometry => {
  const band = (outer: number, inner: number, low: number, high: number, hex: number): THREE.BufferGeometry =>
    tinted(new THREE.ExtrudeGeometry(ring(beltOutline(TRACK, outer), beltOutline(TRACK, inner)), { depth: high - low, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, low, 0), hex);
  return fuse([band(0.72, 0.5, RIM.top + 0.012, RIM.top + 0.03, 0x1c1430), band(0.665, 0.545, RIM.top + 0.02, RIM.top + 0.05, 0xffffff)]);
};

export const gateGeometry = (): THREE.BufferGeometry => tinted(box([-0.405, 0.405], [-TUBE.gateDepth, -0.006], [-0.41, 0.48], 0.03), 0xffffff);
/** How far a gate slides back into the rack to let a crate go. */
export const GATE_TRAVEL = 0.92;
export const lidGeometry = (): THREE.BufferGeometry => tinted(box([LID.left, LID.right], [LID.bottom, LID.bottom + LID.height], [LID.back, LID.front], 0.07), 0xffffff);
/** Beside every tube a dark strip shows the pattern of each marble in it. */
export const SLOT_MARK = { x: 0.695, half: 0.195, out: 0.034, size: 0.42 } as const;
/** The side that rises over that strip on a closed tube, from its gate to its lid: with them it is a crate. Measured from its foot, one unit long. */
export const RAIL = { foot: 0.02, top: 3.98 } as const;
export const railGeometry = (): THREE.BufferGeometry => tinted(box([SLOT_MARK.x - 0.205, SLOT_MARK.x + 0.205], [0, 1], [0.04, 0.36]), 0xffffff);

export function tubeGlass(glass: Glass): THREE.Mesh {
  const low = 0.03, high = TUBE.mouth - 0.09, radius = TUBE.bore + TUBE.wall;
  const panes = Array.from({ length: TUBES }, (_, tube) => new THREE.CylinderGeometry(radius, radius, high - low, 18, 1, true, -Math.PI / 2, Math.PI).translate(tubeX(tube), (low + high) / 2, 0.004));
  const mesh = new THREE.Mesh(merged(panes).applyMatrix4(RACK), glass.flat);
  mesh.renderOrder = 4;
  return mesh;
}
function merged(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const plain = parts.map((part) => { const flat = part.index ? part.toNonIndexed() : part; if (flat !== part) part.dispose(); return tinted(flat, 0xffffff); });
  const all = fuse(plain);
  all.deleteAttribute('color');
  return all;
}

/** The dish as drawn stands this far outside the walls the marbles know, which they press into a little. */
const SKIN = 0.11, NECK_SKIN = 0.17;
export const SHOWN: Dish = { ...DISH, half: DISH.half + SKIN, mouth: { back: DISH.mouth.back - SKIN, front: DISH.mouth.front + SKIN }, neck: { ...DISH.neck, halfX: DISH.neck.halfX + NECK_SKIN, halfZ: DISH.neck.halfZ + NECK_SKIN } };
/** Where the clear chute from the neck ends, over the belt. */
export const CHUTE = { radius: 0.56, top: { x: 0, y: DISH.neckY - 0.04, z: DISH.neck.z }, bottom: { x: 0, y: RACEWAY.floorY + RADIUS * 2 + 0.12, z: TRACK.backZ } } as const;
/** The lip in front dips to the middle, so the glass is seen for the funnel it is. */
const FRONT: readonly Flat[] = [[-SHOWN.half - 0.06, GLASS_RIM + 0.03], [-0.86, 3.5], [0.86, 3.5], [SHOWN.half + 0.06, GLASS_RIM + 0.03]];
export function dishGlass(glass: Glass): THREE.Mesh {
  const { half, mouth, mouthY } = SHOWN, wall = (a: Point, b: Point, low: number, high: number): Point[] => [{ ...a, y: high }, { ...b, y: high }, { ...b, y: low }, { ...a, y: low }];
  const [a, b, c, d] = dishFaces(SHOWN)[0]!.slice(0, 2).concat(dishFaces(SHOWN)[2]!.slice(0, 2)) as [Point, Point, Point, Point];
  const faces = [...dishFaces(SHOWN), wall(b, c, mouthY, GLASS_RIM), wall(d, a, mouthY, GLASS_RIM), wall(a, b, mouthY, GUTTER.y - 0.62)];
  const panes = faces.map((face) => { const geometry = new THREE.BufferGeometry(); geometry.setAttribute('position', new THREE.Float32BufferAttribute(face.flatMap(({ x, y, z }) => [x, y, z]), 3)); geometry.setIndex([0, 1, 2, 0, 2, 3]); geometry.computeVertexNormals(); return geometry; });
  const front = new THREE.Shape([[-half, mouthY], [half, mouthY], [half, GLASS_RIM], [FRONT[2]![0], FRONT[2]![1]], [FRONT[1]![0], FRONT[1]![1]], [-half, GLASS_RIM]].map(([x, y]) => new THREE.Vector2(x, y)));
  return new THREE.Mesh(merged([...panes, new THREE.ShapeGeometry(front).translate(0, 0, mouth.front)]), glass.flat);
}
export function chuteGlass(glass: Glass): THREE.Group {
  const { top, bottom, radius } = CHUTE, high = top.y - bottom.y;
  // Cut level at both ends though it leans, so its top stays under the pile.
  const pipe = glass.mesh(new THREE.CylinderGeometry(radius, radius, high, 24, 1, true).applyMatrix4(new THREE.Matrix4().makeShear(0, 0, 0, (top.z - bottom.z) / high, 0, 0)), 1);
  pipe.position.set(0, (top.y + bottom.y) / 2, (top.z + bottom.z) / 2);
  return pipe;
}
/** The dish is solid at the back and at both sides, dark behind every marble in it; only its front is clear. */
function dishShell(): THREE.BufferGeometry[] {
  const { half, mouth } = SHOWN, faces = dishFaces({ ...SHOWN, half: half + 0.02, mouth: { back: mouth.back - 0.02, front: mouth.front } });
  const up = (face: readonly Point[], top: number): Point[] => [{ ...face[0]!, y: top }, { ...face[1]!, y: top }, face[1]!, face[0]!];
  const quad = (points: readonly Point[]): THREE.BufferGeometry => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([0, 1, 2, 0, 2, 3, 0, 2, 1, 0, 3, 2].flatMap((i) => { const { x, y, z } = points[i]!; return [x, y, z]; }), 3));
    geometry.computeVertexNormals();
    return tinted(geometry, DARK.lane);
  };
  return [0, 1, 3].flatMap((i) => [quad(faces[i]!), quad(up(faces[i]!, i ? GLASS_RIM : GUTTER.y - 0.62))]);
}
/** What holds the glass: a lip round its mouth, reaching back to the gutter, a line down each of its edges, and a collar at each end of the chute. */
export function dishFrame(): THREE.BufferGeometry {
  const { half, mouth } = SHOWN, front = mouth.front, back = GUTTER.z + 0.44;
  const bar = (a: Point, b: Point, radius: number, sides = 6): THREE.BufferGeometry => {
    const from = new THREE.Vector3(a.x, a.y, a.z), way = new THREE.Vector3(b.x, b.y, b.z).sub(from), long = way.length();
    return new THREE.CylinderGeometry(radius, radius, long, sides).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.clone().normalize())).translate(...from.addScaledVector(way, 0.5).toArray());
  };
  return fuse([
    ...dishShell(),
    ...[-1, 1].map((side) => tinted(box(side < 0 ? [-half - 0.13, -half + 0.01] : [half - 0.01, half + 0.13], [GLASS_RIM - 0.03, GLASS_RIM + 0.09], [back, front + 0.12], 0.045), ARCADE.rim)),
    ...FRONT.slice(1).map(([x, y], i) => tinted(bar({ x: FRONT[i]![0], y: FRONT[i]![1], z: front + 0.055 }, { x, y, z: front + 0.055 }, 0.062, 10), ARCADE.rim)),
    ...FRONT.slice(1, 3).map(([x, y]) => tinted(new THREE.SphereGeometry(0.062, 10, 8).translate(x, y, front + 0.055), ARCADE.rim)),
    ...dishFaces(SHOWN).map((face) => tinted(bar(face[0]!, face[3]!, 0.05, 8), ARCADE.rim)),
    tinted(new THREE.CylinderGeometry(0.96, 0.9, 0.2, 28, 1, true).translate(0, CHUTE.top.y + 0.03, CHUTE.top.z), ARCADE.rim),
    tinted(new THREE.TorusGeometry(CHUTE.radius + 0.03, 0.05, 8, 28).rotateX(Math.PI / 2).translate(CHUTE.bottom.x, CHUTE.bottom.y, CHUTE.bottom.z), ARCADE.rim),
  ]);
}
