import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { candy, moulded, standing } from '../engine/candy';
import type { Glass } from '../engine/glass';
import { GROUP, type Setting } from '../switch/rules';
import type { Color } from '../sim/types';
import { ARCADE, bodyPlastic, fuse, roundRect, tinted } from './arcade';
import { cargoInk, containerHex, drawSymbol } from './art';
import { contours, type Field } from './switch-field';
import { BEAM, FLOOR, FORK_AT, HUB, JAR, jarFloor, RADIUS, RING, slotAt, WALL, type Flat } from './switch-layout';

/** How far the wall leans back, so marbles rest in their open grooves. */
export const LEAN = 0.26;
export const INK = { groove: 0x7a6694, face: 0x7667a4, ivory: 0xfff0d2, slate: 0x7c7698, dark: 0x2a2140, well: 0x66558a } as const;

const path = (points: readonly Flat[]): THREE.Vector2[] => points.map(({ x, y }) => new THREE.Vector2(x, y));
const inside = (point: Flat, loop: readonly Flat[]): boolean => {
  let odd = false;
  loop.forEach((a, i) => { const b = loop[(i + 1) % loop.length]!; if (a.y > point.y !== b.y > point.y && point.x < (b.x - a.x) * (point.y - a.y) / (b.y - a.y) + a.x) odd = !odd; });
  return odd;
};
/** Outlines nested in one another, as solid shapes with holes: solid outside, hollow within, solid again within that. */
function shapes(loops: readonly (readonly Flat[])[]): THREE.Shape[] {
  const around = loops.map((loop) => loops.filter((other) => other !== loop && inside(loop[0]!, other)));
  return loops.flatMap((loop, i) => {
    if (around[i]!.length % 2) return [];
    const shape = new THREE.Shape(path(loop));
    shape.holes = loops.filter((_, j) => around[j]!.length === around[i]!.length + 1 && around[j]!.includes(loop)).map((hole) => new THREE.Path(path(hole)));
    return [shape];
  });
}
const rectangle = (half: number, low: number, high: number, corner: number): THREE.Vector2[] => {
  const shape = new THREE.Shape();
  roundRect(shape, half, (high - low) / 2, corner);
  return shape.getPoints(8).map((point) => point.add(new THREE.Vector2(0, (high + low) / 2)));
};
/** Pushes shapes out from `back` to `front`, rolled over at the front edge. */
function pushed(outline: THREE.Shape | THREE.Shape[], back: number, front: number, roll = 0, segments = 2): THREE.BufferGeometry {
  return new THREE.ExtrudeGeometry(outline, { depth: front - back - roll * 2, bevelEnabled: roll > 0, bevelThickness: roll, bevelSize: roll, bevelOffset: -roll, bevelSegments: segments, curveSegments: 10 }).translate(0, 0, back + roll);
}
/** Deeper is darker, whatever the light does. */
function sunk(geometry: THREE.BufferGeometry, back: number, front: number, darkest: number): THREE.BufferGeometry {
  const at = geometry.getAttribute('position'), paint = geometry.getAttribute('color');
  for (let i = 0; i < at.count; i++) {
    const tone = darkest + (1 - darkest) * Math.min(1, Math.max(0, (at.getZ(i) - back) / (front - back)));
    paint.setXYZ(i, paint.getX(i) * tone, paint.getY(i) * tone, paint.getZ(i) * tone);
  }
  return geometry;
}
const ring = (outer: THREE.Vector2[], inner: THREE.Vector2[]): THREE.Shape => { const shape = new THREE.Shape(outer); shape.holes = [new THREE.Path(inner)]; return shape; };

/** The wall itself, one draw: carved face, gold edging, ivory frame, foot and the brackets the forks turn on. */
export function wallBody(field: Field): THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> {
  const { half, top, bottom, panel } = WALL;
  const edge = half - panel, face = rectangle(panel + 0.03, bottom + edge - 0.03, top - edge + 0.03, 0.36);
  // Islands too small to show any face stay solid gold.
  const edging = contours(field, 0.085).filter((loop) => Math.abs(THREE.ShapeUtils.area(loop.map(({ x, y }) => new THREE.Vector2(x, y)))) > 0.3);
  const parts = [
    sunk(tinted(pushed(shapes([face, ...contours(field, 0)]), FLOOR - 0.02, 0), INK.face), FLOOR, -0.05, 0.42),
    // Set back a hair from the groove's own wall and proud of the face: gold and lacquer never share a plane.
    tinted(pushed(shapes([...contours(field, 0.016), ...edging]), -0.03, 0.05), ARCADE.gold),
    tinted(pushed(ring(rectangle(half, bottom, top, 0.62), rectangle(panel, bottom + edge, top - edge, 0.34)), FLOOR - 0.45, 0.3, 0.09, 4), ARCADE.shell),
    tinted(pushed(ring(rectangle(panel + 0.02, bottom + edge - 0.02, top - edge + 0.02, 0.35), rectangle(panel - 0.07, bottom + edge + 0.07, top - edge - 0.07, 0.29)), -0.04, 0.14), ARCADE.trim),
    tinted(new THREE.BoxGeometry(half * 2 - 0.5, top - bottom - 0.5, 0.3).translate(0, (top + bottom) / 2, FLOOR - 0.35), ARCADE.edge),
    // The foot stands level on the table while the wall leans.
    tinted(new RoundedBoxGeometry(half * 2 + 0.44, 1.02, 2.3, 4, 0.24).rotateX(LEAN).translate(0, bottom - 0.2, -0.45), ARCADE.shell),
    tinted(new RoundedBoxGeometry(half * 2 + 0.62, 0.3, 2.48, 3, 0.1).rotateX(LEAN).translate(0, bottom - 0.64, -0.45), ARCADE.trim),
  ];
  // Brass rivets where the face is widest.
  for (const side of [-1, 1]) for (const [x, y] of [[4.42, 4.5], [4.42, -3.05], [2.35, -2.9]] as const)
    parts.push(tinted(new THREE.SphereGeometry(0.15, 16, 6, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2).scale(1, 1, 0.6).translate(side * x, y, -0.01), ARCADE.gold));
  for (const { x, y } of FORK_AT) parts.push(
    tinted(new RoundedBoxGeometry(1.4, 0.13, 0.5, 2, 0.05).translate(x, y - 0.42, FLOOR + 0.24), INK.slate),
    tinted(new RoundedBoxGeometry(0.2, 0.7, 0.3, 2, 0.05).translate(x, y - 0.33, FLOOR + 0.14), INK.slate));
  const body = new THREE.Mesh(fuse(parts), standing(bodyPlastic()));
  body.name = 'switch-wall';
  body.renderOrder = 2;
  body.castShadow = body.receiveShadow = true;
  return body;
}

/** The bottom of every groove, shaded where it meets a wall. */
export function grooveFloor(field: Field): THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> {
  const { columns, rows, step, left, bottom, values } = field, data = new Uint8Array(columns * rows * 4), base = new THREE.Color(INK.groove);
  const [r, g, b] = [base.r, base.g, base.b].map((v) => new THREE.Color(v, v, v).getHex(THREE.SRGBColorSpace) & 255) as [number, number, number];
  for (let i = 0; i < values.length; i++) {
    const deep = Math.min(1, Math.max(0, -values[i]! / 0.3)), tone = 0.5 + 0.5 * deep * (2 - deep);
    data.set([r * tone, g * tone, b * tone, 255], i * 4);
  }
  const map = new THREE.DataTexture(data, columns, rows);
  map.colorSpace = THREE.SRGBColorSpace;
  map.minFilter = map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  const width = (columns - 1) * step, height = (rows - 1) * step;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height).translate(left + width / 2, bottom + height / 2, FLOOR), standing(candy(new THREE.MeshStandardMaterial({ map, roughness: 0.5 }))));
  mesh.renderOrder = 2;
  mesh.receiveShadow = true;
  return mesh;
}

export const lacquer = (color: number, roughness = 0.3): THREE.MeshStandardMaterial => standing(candy(new THREE.MeshStandardMaterial({ color, roughness, vertexColors: true })));

/** Flat on top, where the marbles roll, and full underneath like a boat. */
export function beamGeometry(): THREE.BufferGeometry {
  const { half, top } = BEAM, shape = new THREE.Shape();
  shape.moveTo(-half, top);
  shape.lineTo(half, top);
  shape.quadraticCurveTo(half + 0.02, top - 0.17, half - 0.14, top - 0.2);
  shape.quadraticCurveTo(0.3, -0.2, 0, -0.22);
  shape.quadraticCurveTo(-0.3, -0.2, -half + 0.14, top - 0.2);
  shape.quadraticCurveTo(-half - 0.02, top - 0.17, -half, top);
  return moulded(tinted(pushed(shape, FLOOR + 0.03, 0.06, 0.035, 3), 0xffffff), 0.66, 1.12);
}
/** The block that props a fixed beam's high end, cut to the round of its underside. */
export function chockGeometry(right: boolean): THREE.BufferGeometry {
  const corners = [[0.3, -0.34], [0.7, -0.34], [0.7, 0.16], [0.45, 0.02], [0.3, -0.1]].map(([x, y]) => new THREE.Vector2(right ? x : -x!, y));
  const shape = new THREE.Shape(right ? corners : corners.reverse());
  return tinted(pushed(shape, FLOOR + 0.05, 0.02, 0.03), 0xffffff);
}
export function hubGeometry(): THREE.BufferGeometry {
  return tinted(new THREE.LatheGeometry([[0, 0.7], [0.45, 0.7], [0.465, 0.74], [0.51, 0.74], [HUB.radius, 0.7], [HUB.radius, 0]].map(([r, y]) => new THREE.Vector2(r, y)).reverse(), 32).rotateX(Math.PI / 2).translate(0, 0, FLOOR + 0.02), 0xffffff);
}

/** One printed face for each setting, in one picture. Light with two arrows takes turns; dark with one never moves. */
export const FACES: readonly Setting[] = ['L', 'l', 'r', 'R'];
export function faceMaterial(): THREE.MeshBasicMaterial {
  const cell = 128, canvas = document.createElement('canvas');
  canvas.width = cell * FACES.length;
  canvas.height = cell;
  const ctx = canvas.getContext('2d')!;
  FACES.forEach((setting, index) => {
    const fixed = setting === 'L' || setting === 'R', left = setting === 'L' || setting === 'l';
    ctx.save();
    ctx.translate(cell * (index + 0.5), cell / 2);
    ctx.fillStyle = fixed ? '#241b38' : '#fff6e2';
    ctx.fillRect(-cell / 2, -cell / 2, cell, cell);
    if (!left) ctx.scale(-1, 1);
    ctx.lineJoin = 'round';
    /** An arrow with a shaft, its point to the left unless turned. */
    const arrow = (y: number, reach: number, high: number, shaft: number): void => {
      ctx.beginPath();
      for (const [x, dy] of [[-reach, 0], [-reach + high, -high], [-reach + high, -shaft], [reach, -shaft], [reach, shaft], [-reach + high, shaft], [-reach + high, high]] as const) ctx.lineTo(x, y + dy);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    };
    ctx.lineWidth = 6;
    if (fixed) {
      ctx.fillStyle = ctx.strokeStyle = '#fff6e2';
      arrow(0, 40, 33, 12);
    } else {
      // There, then back: the solid arrow is the next way out, the pale one the turn after.
      ctx.fillStyle = ctx.strokeStyle = '#241b38';
      arrow(-15, 41, 25, 8);
      ctx.fillStyle = ctx.strokeStyle = '#b3a3bd';
      ctx.lineWidth = 3;
      ctx.scale(-1, 1);
      arrow(27, 27, 13, 4);
    }
    ctx.restore();
  });
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return new THREE.MeshBasicMaterial({ map, toneMapped: false });
}
export function faceGeometry(setting: Setting): THREE.BufferGeometry {
  const geometry = new THREE.CircleGeometry(0.452, 36), uv = geometry.getAttribute('uv'), cell = FACES.indexOf(setting);
  for (let i = 0; i < uv.count; i++) uv.setX(i, (uv.getX(i) + cell) / FACES.length);
  return geometry;
}

/** A cup: two slanted cheeks below its heap, and a tag with its colour and pattern in front. */
export function cupGeometry(color: Color): THREE.BufferGeometry {
  const cheek = (side: number): THREE.BufferGeometry => {
    const shape = new THREE.Shape([[0.515, -0.35], [0.57, -0.35], [0.51, -0.86], [0.46, -0.86]].map(([x, y]) => new THREE.Vector2(x! * side, y)));
    return tinted(pushed(shape, FLOOR + 0.04, 0.2), containerHex(color));
  };
  const tag = new THREE.Shape(), rim = new THREE.Shape();
  roundRect(tag, 0.4, 0.36, 0.15);
  roundRect(rim, 0.47, 0.43, 0.2);
  return fuse([cheek(-1), cheek(1),
    tinted(pushed(rim, 0.1, 0.24, 0.03).translate(0, -0.5, 0), INK.ivory),
    tinted(pushed(tag, 0.2, 0.3, 0.03).translate(0, -0.5, 0), containerHex(color))]);
}

/** Shown behind the tag of the cup a lost group came from. */
export function cupGlow(): THREE.BufferGeometry {
  const plate = (half: number, back: number, front: number, hex: number): THREE.BufferGeometry => {
    const shape = new THREE.Shape();
    roundRect(shape, half, half - 0.04, 0.26);
    return tinted(pushed(shape, back, front).translate(0, -0.5, 0), hex);
  };
  return fuse([plate(0.55, 0.05, 0.09, 0xffffff), plate(0.61, 0, 0.05, 0x1c1430)]);
}

/** A jar in its colour: a foot with the pattern, two walls and a gold lip. Places in it are pressed into its dark back. */
export function jarGeometry(color: Color, capacity: number): THREE.BufferGeometry {
  const { half, wall, mouth, foot } = JAR, floor = jarFloor(capacity), out = half + wall, shape = new THREE.Shape();
  shape.moveTo(-out, foot + 0.12);
  shape.quadraticCurveTo(-out, foot, -out + 0.12, foot);
  shape.lineTo(out - 0.12, foot);
  shape.quadraticCurveTo(out, foot, out, foot + 0.12);
  for (const [x, y] of [[out, mouth], [half, mouth], [half, floor], [-half, floor], [-half, mouth], [-out, mouth]] as const) shape.lineTo(x, y);
  const parts = [
    sunk(tinted(pushed(shape, FLOOR + 0.03, 0.22, 0.045, 3), containerHex(color)), FLOOR, 0.05, 0.6),
    tinted(new THREE.BoxGeometry(half * 2, mouth - floor, 0.012).translate(0, (mouth + floor) / 2, FLOOR + 0.01), INK.well),
    ...[-1, 1].map((side) => tinted(new RoundedBoxGeometry(wall + 0.1, 0.12, 0.84, 2, 0.05).translate(side * (half + wall / 2 + 0.01), mouth, FLOOR + 0.47), ARCADE.gold)),
  ];
  for (let slot = 0; slot < capacity; slot++) {
    const at = slotAt('b', capacity, slot), x = at.x - slotAt('b', capacity, GROUP - 1).x;
    parts.push(tinted(new THREE.RingGeometry(RADIUS * 0.6, RADIUS * 0.8, 20).translate(x, at.y, FLOOR + 0.022), INK.slate));
  }
  return fuse(parts);
}
export const jarGlass = (glass: Glass, capacity: number): THREE.Mesh => {
  const floor = jarFloor(capacity), pane = new THREE.Mesh(new THREE.PlaneGeometry(JAR.half * 2, JAR.mouth - floor), glass.flat);
  pane.position.set(0, (JAR.mouth + floor) / 2, 0.12);
  pane.renderOrder = 4;
  return pane;
};
/** The pattern printed straight on a jar's coloured foot or a cup's tag. */
export function printMaterial(color: Color): THREE.MeshBasicMaterial {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = cargoInk(color);
  drawSymbol(ctx, color, 64, 64, 52);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false });
}

const BUTTON_RADIUS = 0.64;
export function buttonParts(): { collar: THREE.BufferGeometry; dome: THREE.BufferGeometry } {
  const lathe = (points: readonly (readonly [number, number])[]): THREE.BufferGeometry => new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), 40).rotateX(Math.PI / 2);
  const r = BUTTON_RADIUS;
  return {
    collar: fuse([tinted(lathe([[r + 0.13, 0], [r + 0.13, 0.1], [r + 0.1, 0.16], [r + 0.06, 0.16], [r + 0.03, 0.1], [r + 0.03, 0.02]]), ARCADE.gold), tinted(new THREE.CircleGeometry(r + 0.05, 40).translate(0, 0, 0.012), INK.dark)]),
    dome: tinted(lathe([[r, -0.1], [r, 0.26], [r - 0.05, 0.35], [r - 0.16, 0.4], [r * 0.4, 0.43], [0, 0.435]]), 0xffffff),
  };
}
/** Play, and stop while marbles roll. */
export function buttonFace(rolling: boolean): THREE.MeshBasicMaterial {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = ctx.strokeStyle = '#3a2350';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 14;
  ctx.beginPath();
  if (rolling) ctx.rect(38, 38, 52, 52);
  else { ctx.moveTo(46, 32); ctx.lineTo(98, 64); ctx.lineTo(46, 96); ctx.closePath(); }
  ctx.fill();
  ctx.stroke();
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false });
}
/** The head of a fork's axle, in front of its beam. */
export const pinGeometry = (): THREE.BufferGeometry =>
  tinted(new THREE.LatheGeometry([[0.13, 0], [0.13, 0.05], [0.1, 0.09], [0, 0.11]].map(([r, y]) => new THREE.Vector2(r, y)), 20).rotateX(Math.PI / 2).translate(0, -0.03, 0.05), 0xffffff);
/** Round the fork that went wrong: white with a dark edge, so it shows on every part of the wall. */
export const ringGeometry = (): THREE.BufferGeometry => fuse([
  tinted(new THREE.TorusGeometry(RING.radius, 0.085, 10, 56), 0xffffff),
  tinted(new THREE.TorusGeometry(RING.radius, 0.14, 8, 56).scale(1, 1, 0.5).translate(0, 0, -0.03), 0x1c1430)]);
/** Room for the longest way through the machine, at `TRAIL.spacing`. */
export const TRAIL = { points: 144, spacing: 0.12 } as const;
/** Across the band: a dark edge, white, a dark edge, so it shows on every groove, also without colour. */
const BAND = [[-0.17, 0x1c1430], [-0.105, 0x1c1430], [-0.105, 0xffffff], [0.105, 0xffffff], [0.105, 0x1c1430], [0.17, 0x1c1430]] as const;
export function trailGeometry(): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry(), across = BAND.length, count = TRAIL.points * across, index: number[] = [];
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(count * 4), 4));
  for (let i = 0; i < TRAIL.points - 1; i++) for (let k = 0; k < across - 1; k += k === 0 || k === 2 ? 2 : 1) {
    const a = i * across + k, b = a + across;
    index.push(a, b, a + 1, a + 1, b, b + 1);
  }
  geometry.setIndex(index);
  return geometry;
}
/** Lays the band along a way through the grooves: faint and narrow where it starts, clear where it ends. */
export function layTrail(geometry: THREE.BufferGeometry, points: readonly Flat[]): void {
  const at = geometry.getAttribute('position'), paint = geometry.getAttribute('color'), across = BAND.length, used = Math.min(points.length, TRAIL.points), color = new THREE.Color();
  for (let i = 0; i < used; i++) {
    const a = points[Math.max(0, i - 1)]!, b = points[Math.min(used - 1, i + 1)]!, length = Math.hypot(b.x - a.x, b.y - a.y) || 1, t = i / Math.max(1, used - 1), wide = 0.55 + 0.45 * t;
    BAND.forEach(([off, hex], k) => {
      at.setXYZ(i * across + k, points[i]!.x - (b.y - a.y) / length * off * wide, points[i]!.y + (b.x - a.x) / length * off * wide, FLOOR + 0.014);
      color.setHex(hex);
      paint.setXYZW(i * across + k, color.r, color.g, color.b, 0.32 + 0.63 * t * t);
    });
  }
  at.needsUpdate = paint.needsUpdate = true;
  geometry.setDrawRange(0, Math.max(0, used - 1) * 18);
}
/** A clear sky over the horizon that a standing toy shows and a lying one never does. */
export function sky(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 4;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!, fade = ctx.createLinearGradient(0, 0, 0, 80);
  fade.addColorStop(0, '#3d9bcb');
  fade.addColorStop(0.8, '#a5dfe9');
  fade.addColorStop(1, '#c9eef0');
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, 4, 256);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}
