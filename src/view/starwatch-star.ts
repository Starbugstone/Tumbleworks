import type { BufferGeometry } from 'three';
import { decagon, STAR, starPoint } from '../world/starwatch-star';
import { STARWATCH_TONGUE } from '../world/villages/starwatch-terrace';
import { WorkshopFaces } from './inland-craft';

type Point = readonly [number, number, number];
const IVORY = 0xf6ecd2, SHADED = 0xc6b795, SKIRT = 0xa99a7e, BRASS = 0xd8a441, OLD_BRASS = 0xa9772f;
const COPING = 0xe2dac4, COPING_SIDE = 0xa7a498, SLATE = 0x4a566e, CAUSEWAY = 0x7d8798;
/** The dark instrument rail, and the stone it stands on. */
export const RAIL = 0x43516b, PIER = 0xb9b3a4, PIER_CAP = 0xd2cbba;
/** One inlay for each island the player built, in the order they were built. */
const ISLANDS = [0xc66c4b, 0x528b86, 0xd59a52, 0x68769e, 0x587980, 0x8fc3c4, 0xb8a8a0, 0x47677b, 0x688594, BRASS];

type Flat = readonly [number, number];
/** The causeway's joints: each point of its centre line and the direction across it. */
const JOINTS = STARWATCH_TONGUE.map(([x, z], i, path) => {
  const [ax, az] = path[i - 1] ?? [x, z], [bx, bz] = path[i + 1] ?? [x, z], l = Math.hypot(bx - ax, bz - az);
  const across: Flat = [(bz - az) / l, (ax - bx) / l];
  return { at: (d: number): Flat => [x + across[0] * d, z + across[1] * d] };
});
const KERB = 1.02;
/** The ground each length of the causeway stands on, a hair wide of its kerbs. Ends first, then the two long sides. */
const FOOTPRINT = JOINTS.slice(1).map((end, i) => {
  const start = JOINTS[i]!, w = KERB + .03, last = i === JOINTS.length - 2 ? .12 : 0;
  const [a, b, c, d] = [start.at(-w), end.at(-w), end.at(w), start.at(w)] as const;
  const on = ([x, z]: Flat): Flat => [x + last, z];
  return { middle: [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2] as Flat, edges: [[d, a], [on(b), on(c)], [a, on(b)], [on(c), d]] as const };
});
/**
 * What is left of a face once the causeway has its ground, each piece a convex polygon. `cut` receives
 * the edges newly opened along a kerb, so that the solid can be closed there.
 */
function besideCauseway(face: readonly Point[], cut?: (a: Point, b: Point, towards: Flat) => void): readonly (readonly Point[])[] {
  let pieces = [face];
  for (const { middle, edges } of FOOTPRINT) pieces = pieces.flatMap(piece => {
    const kept: Point[][] = [], opened: [Point, Point][] = [];
    let rest: readonly Point[] = piece;
    for (const [n, [a, b]] of edges.entries()) {
      const nx = b[1] - a[1], nz = a[0] - b[0], l = Math.hypot(nx, nz) * Math.sign(nx * (a[0] - middle[0]) + nz * (a[1] - middle[1]));
      const out = rest.map(p => ((p[0] - a[0]) * nx + (p[2] - a[1]) * nz) / l);
      const inside: Point[] = [], outside: Point[] = [], seam: Point[] = [];
      rest.forEach((p, i) => {
        const q = rest[(i + 1) % rest.length]!, u = out[i]!, v = out[(i + 1) % rest.length]!;
        if (u <= 1e-7) inside.push(p);
        if (u >= -1e-7) outside.push(p);
        if (Math.abs(u) <= 1e-7) seam.push(p);
        else if (Math.abs(v) > 1e-7 && u * v < 0) {
          const t = u / (u - v), m: Point = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t];
          inside.push(m); outside.push(m); seam.push(m);
        }
      });
      if (out.some(d => d > 1e-7)) { kept.push(outside); if (n > 1 && seam.length === 2) opened.push([seam[0]!, seam[1]!]); }
      if (!out.some(d => d < -1e-7)) return [piece]; // This length of the causeway misses the face.
      rest = inside;
    }
    for (const [a, b] of opened) cut?.(a, b, middle);
    return kept;
  });
  return pieces;
}

/** Faces of a convex solid may be given in either order; `inside` is any point within it. */
class Solids extends WorkshopFaces {
  outward(inside: Point, paint: number, a: Point, b: Point, c: Point, d?: Point): void {
    const u = [b[0]-a[0], b[1]-a[1], b[2]-a[2]], v = [c[0]-a[0], c[1]-a[1], c[2]-a[2]];
    const facing = (u[1]!*v[2]!-u[2]!*v[1]!)*(a[0]-inside[0]) + (u[2]!*v[0]!-u[0]!*v[2]!)*(a[1]-inside[1]) + (u[0]!*v[1]!-u[1]!*v[0]!)*(a[2]-inside[2]);
    if (d) { if (facing > 0) this.quad(a, b, c, d, paint); else this.quad(d, c, b, a, paint); }
    else if (facing > 0) this.triangle(a, b, c, paint); else this.triangle(c, b, a, paint);
  }
  /** A flat plate with a convex or star-shaped outline about `hub`, standing between two heights. */
  plate(hub: readonly [number, number], outline: readonly (readonly [number, number])[], low: number, high: number, top: number, side: number): void {
    const inside: Point = [hub[0], (low + high) / 2, hub[1]];
    outline.forEach((p, i) => {
      const q = outline[(i + 1) % outline.length]!;
      this.outward(inside, side, [p[0], low, p[1]], [q[0], low, q[1]], [q[0], high, q[1]], [p[0], high, p[1]]);
      this.outward(inside, top, [hub[0], high, hub[1]], [p[0], high, p[1]], [q[0], high, q[1]]);
      this.outward(inside, side, [hub[0], low, hub[1]], [p[0], low, p[1]], [q[0], low, q[1]]);
    });
  }
}

/** One ridged ivory ray of the star. It stands on the pool floor and carries its island's inlay. */
export function starPointGeometry(stop: number): BufferGeometry {
  const g = new Solids(), point = starPoint(stop), { bearing, inner, shoulder, tip, halfWidth } = point;
  const angle = bearing * Math.PI / 180, c = Math.cos(angle), s = Math.sin(angle);
  const at = (along: number, left: number, y: number): Point =>
    [STAR.centre[0] + along * c - left * s, y, STAR.centre[1] - along * s - left * c];
  const inside = at((inner + tip) / 2, 0, .3), low = -.06, edge = .34;
  // The root is cut square so that ten neighbours leave the hub free.
  const root = Math.min(halfWidth, .46), crossed = stop === 1 || stop === 2;
  const lay = (paint: number, face: readonly Point[], top = false, core = inside) => {
    if (!crossed) { g.outward(core, paint, face[0]!, face[1]!, face[2]!, face[3]); return; }
    // The two points beside the causeway end against its kerbs, closed by a wall of their own.
    const wall = top ? (p: Point, q: Point, [x, z]: Flat) => g.outward([2 * p[0] - x, 0, 2 * p[2] - z], SKIRT, p, q, [q[0], low, q[2]], [p[0], low, p[2]]) : undefined;
    for (const triangle of face[3] ? [[face[0]!, face[1]!, face[2]!], [face[0]!, face[2]!, face[3]]] : [face])
      for (const piece of besideCauseway(triangle, wall))
        for (let i = 2; i < piece.length; i++) g.outward(core, paint, piece[0]!, piece[i - 1]!, piece[i]!);
  };
  const ridge: readonly Point[] = [at(inner, 0, .58), at(shoulder, 0, .70), at(tip, 0, .40)];
  for (const side of [-1, 1]) {
    const rim: readonly Point[] = [at(inner, side * root, edge), at(shoulder, side * halfWidth, edge), at(tip, side * .035, edge)];
    const paint = side > 0 ? IVORY : SHADED;
    for (let i = 0; i < 2; i++) {
      lay(paint, [rim[i]!, rim[i + 1]!, ridge[i + 1]!, ridge[i]!], true);
      const [a, b] = [rim[i]!, rim[i + 1]!];
      lay(SKIRT, [a, b, [b[0], low, b[2]], [a[0], low, a[2]]]);
    }
  }
  for (const [along, half] of [[inner, root], [tip, .035]] as const)
    lay(SKIRT, [at(along, -half, low), at(along, half, low), at(along, half, edge), at(along, -half, edge)]);
  lay(SHADED, [at(inner, -root, edge), at(inner, root, edge), ridge[0]!]);
  lay(SHADED, [at(tip, -.035, edge), at(tip, .035, edge), ridge[2]!]);
  // The inlay is a raised stud: its girdle is buried in the faces and only its own four show.
  const [along, left, size] = point.stud;
  const surface = (a: number, l: number) => {
    const t = a < shoulder ? (a - inner) / (shoulder - inner) : (a - shoulder) / (tip - shoulder);
    const [crest, width] = a < shoulder ? [.58 + .12 * t, root + (halfWidth - root) * t] : [.70 - .30 * t, halfWidth + (.035 - halfWidth) * t];
    return crest + (edge - crest) * Math.abs(l) / width;
  };
  const crown = at(along, left, surface(along, left) + .16 * size);
  const corners = ([[-.34, 0], [0, .27], [.42, 0], [0, -.27]] as const).map(([u, v]) => { const a = along + u * size, l = left + v * size; return at(a, l, surface(a, l) - .045); });
  corners.forEach((a, i) => g.outward([crown[0], crown[1] - .4, crown[2]], ISLANDS[stop]!, a, corners[(i + 1) % 4]!, crown));
  return g.finish();
}

/** The permanent dial: a mitred coping round the pool, its brass degree marks and the empty hub. */
export function starwatchDial(): BufferGeometry {
  const g = new Solids(), inner = decagon(STAR.centre, STAR.pool - .30), outer = decagon(STAR.centre, STAR.pool + .94);
  const top = STAR.terrace + .17, water = STAR.water - .1, foot = STAR.terrace - .3;
  const mix = (a: readonly [number, number], b: readonly [number, number], t: number, y: number): Point => [a[0] + (b[0] - a[0]) * t, y, a[1] + (b[1] - a[1]) * t];
  for (let side = 0; side < 10; side++) {
    const a = inner[side]!, b = inner[(side + 1) % 10]!, c = outer[(side + 1) % 10]!, d = outer[side]!;
    // The tongue leaves the terrace through one gate beside the second corner. Its reveals follow the kerbs.
    const pieces: readonly (readonly [number, number, number, number])[] = side === 0 ? [[0, .47, 0, .30], [1, 1, .83, 1]] : [[side === 1 ? .28 : 0, 1, 0, 1]];
    for (const [from, to, far, end] of pieces) {
      // The west reveal runs past the corner, so its short first piece closes on the next side's end.
      const p = (t: number, y: number) => from === to ? mix(b, inner[2]!, .28, y) : mix(a, b, t, y), q = (t: number, y: number) => mix(d, c, t, y);
      const middle = (from + to) / 2, away = (far + end) / 2, inside: Point = [(p(middle, 0)[0] + q(away, 0)[0]) / 2, .5, (p(middle, 0)[2] + q(away, 0)[2]) / 2];
      if (to > from) {
        g.outward(inside, COPING, p(from, top), p(to, top), q(end, top), q(far, top));
        g.outward(inside, COPING_SIDE, p(from, water), p(to, water), p(to, top), p(from, top));
      } else g.outward(inside, COPING, p(from, top), q(end, top), q(far, top));
      g.outward(inside, COPING_SIDE, q(far, foot), q(end, foot), q(end, top), q(far, top));
      if (side === 0 && to < 1) g.outward(inside, COPING_SIDE, p(to, water), q(end, water), q(end, top), p(to, top));
      if (side === 0 && to === 1) g.outward(inside, COPING_SIDE, p(from, water), q(far, water), q(far, top), p(from, top));
      for (const t of [.17, .33, .5, .67, .83]) if (t > Math.max(from, far) + .05 && t < Math.min(to, end)) {
        const long = t === .5, x0 = long ? .10 : .34;
        const u = [(b[0] - a[0]), (b[1] - a[1])], l = Math.hypot(u[0]!, u[1]!), w = .035 / l;
        const lay = (along: number, across: number): Point => { const m = p(along, top), n = q(along, top); return [m[0] + (n[0] - m[0]) * across, top + .025, m[2] + (n[2] - m[2]) * across]; };
        const corners = [lay(t - w, x0), lay(t + w, x0), lay(t + w, .56), lay(t - w, .56)] as const, centre: Point = [lay(t, .5)[0], top, lay(t, .5)[2]];
        g.outward(centre, OLD_BRASS, ...corners);
        corners.forEach((e, i) => { const f = corners[(i + 1) % 4]!; g.outward(centre, OLD_BRASS, e, f, [f[0], top - .02, f[2]], [e[0], top - .02, e[2]]); });
      }
    }
  }
  // The tongue: one solid causeway from the gate to the hub, kerbed in pale stone.
  JOINTS.slice(1).forEach((end, i) => {
    const start = JOINTS[i]!, last = STARWATCH_TONGUE.length - 1, level = (k: number) => Math.max(STAR.tongue + .06, STAR.terrace + .03 - Math.max(0, k - 1) * .10);
    const y0 = level(i), y1 = level(i + 1);
    const between = (d: number, y: number): Point => { const [a, b] = [start.at(d), end.at(d)]; return [(a[0] + b[0]) / 2, y, (a[1] + b[1]) / 2]; };
    const p = (across: number, y: number): Point => { const [x, z] = start.at(across); return [x, y, z]; }, q = (across: number, y: number): Point => { const [x, z] = end.at(across); return [x, y, z]; };
    g.outward(between(0, 0), CAUSEWAY, p(-.80, y0), q(-.80, y1), q(.80, y1), p(.80, y0));
    for (const side of [-1, 1]) {
      const a = side * .80, b = side * KERB, core = between(side * .91, .2);
      g.outward(core, COPING, p(a, y0 + .10), q(a, y1 + .10), q(b, y1 + .10), p(b, y0 + .10));
      g.outward(core, COPING_SIDE, p(a, y0 - .04), q(a, y1 - .04), q(a, y1 + .10), p(a, y0 + .10));
      g.outward(core, COPING_SIDE, p(b, water), q(b, water), q(b, y1 + .10), p(b, y0 + .10));
      if (i === 0) g.outward(core, COPING_SIDE, p(a, water), p(b, water), p(b, y0 + .10), p(a, y0 + .10));
      if (i + 1 === last) g.outward(core, COPING_SIDE, q(a, water), q(b, water), q(b, y1 + .10), q(a, y1 + .10));
    }
  });
  const [x, z] = STAR.centre;
  g.turn(x, z, [[1.86, water, 0], [1.86, .50, COPING_SIDE], [1.80, .56, COPING], [1.52, .56, COPING], [1.50, .575, OLD_BRASS], [1.42, .575, BRASS], [1.40, .56, OLD_BRASS], [0, .56, SLATE]], 30);
  return g.finish();
}

/** A tall ivory spear on the far side of the release: the star's north, standing over the gantry. */
export function northGantry(z: number, ground: number): BufferGeometry {
  const g = new Solids(), x = STAR.centre[0], back = z - 1.25, crest = 7.6;
  g.block(x, ground - .3, back, 1.30, .62, .86, COPING_SIDE);
  g.block(x, ground + .32, back, 1.06, .20, .66, COPING);
  // A four-sided blade: broad at the height of the track, drawn out to a point.
  const blade: readonly (readonly [number, number, number])[] = [[ground + .52, .30, .20], [3.5, .50, .27], [crest, .02, .02]];
  for (let i = 1; i < blade.length; i++) {
    const [y0, w0, d0] = blade[i - 1]!, [y1, w1, d1] = blade[i]!, inside: Point = [x, (y0 + y1) / 2, back];
    for (const side of [-1, 1]) for (const front of [1, -1])
      g.outward(inside, side < 0 ? IVORY : SHADED, [x + side * w0, y0, back], [x, y0, back + front * d0], [x, y1, back + front * d1], [x + side * w1, y1, back]);
  }
  const star = 5.75, ring = 16;
  for (let i = 0; i < ring; i++) {
    // An open brass ring round the blade makes the spear a compass needle.
    const a = i / ring * Math.PI * 2, b = (i + 1) / ring * Math.PI * 2;
    const p = (r: number, t: number, d: number): Point => [x + r * Math.cos(t), star + r * Math.sin(t), back + .24 + d];
    const core: Point = [x + .82 * Math.cos((a + b) / 2), star + .82 * Math.sin((a + b) / 2), back + .24];
    for (const [r0, r1, d0, d1] of [[.74, .90, .07, .07], [.90, .90, .07, -.07], [.90, .74, -.07, -.07], [.74, .74, -.07, .07]] as const)
      g.outward(core, BRASS, p(r0, a, d0), p(r0, b, d0), p(r1, b, d1), p(r1, a, d1));
  }
  for (const side of [-1, 1]) g.block(x + side * .46, star - .05, back + .24, .60, .10, .10, BRASS);
  return g.finish();
}

/** The peg that holds the marble back slides up a brass mast behind the rail instead of leaving on its own. */
export function releaseCatch(): BufferGeometry {
  const g = new Solids();
  g.block(.34, .29, -.26, .06, .08, .44, BRASS);
  for (const side of [-1, 1]) g.block(.34 + side * .19, .29, -.57, .05, .08, .22, OLD_BRASS);
  g.block(.34, .295, -.475, .34, .06, .05, OLD_BRASS);
  return g.finish();
}
export function releaseMast([x, y, z]: Point, ground: number): BufferGeometry {
  const g = new Solids(), at = x + .44;
  g.block(at, ground - .2, z - .60, .40, .36, .40, COPING);
  g.block(at, ground + .16, z - .60, .10, y + 1.15 - ground - .16, .12, OLD_BRASS);
  g.turn(at, z - .60, [[0, y + 1.12, 0], [.13, y + 1.20, BRASS], [.13, y + 1.28, BRASS], [0, y + 1.42, BRASS]], 8);
  return g.finish();
}

/** The turning hand. One end carries the marble's deck, the other a crescent moon that balances it. */
export function pointerHand(pivot: readonly [number, number, number]): BufferGeometry {
  const g = new Solids(), [x, , z] = pivot, high = -.58, low = -.70;
  const arm = (points: readonly (readonly [number, number])[], centre: readonly [number, number], inset = 0) =>
    g.plate(centre, points.map(([u, w]) => [x + u, z + w] as const), low + inset, high - inset, BRASS, OLD_BRASS);
  const reach = z;
  arm([[-.17, -.30], [.17, -.30], [.40, -(reach - .62)], [.24, -(reach - .18)], [-.24, -(reach - .18)], [-.40, -(reach - .62)]], [x, z - reach * .55]);
  arm([[-.17, .30], [-.08, 1.12], [.08, 1.12], [.17, .30]], [x, z + .7], .02);
  // The crescent is a strip between two arcs, so its horns stay open.
  const moon = 1.64, steps = 14;
  const limb = (t: number, outer: boolean): readonly [number, number] => {
    const angle = -.5 * Math.PI + (t - .5) * 1.56 * Math.PI, r = outer ? .62 : .47;
    return [x + r * Math.cos(angle), z + moon + r * Math.sin(angle) + (outer ? 0 : .16 * (1 - Math.abs(2 * t - 1) ** 3))];
  };
  for (let i = 0; i < steps; i++) {
    const [a, b, c, d] = [limb(i / steps, true), limb((i + 1) / steps, true), limb((i + 1) / steps, false), limb(i / steps, false)];
    const inside: Point = [(a[0] + c[0]) / 2, (low + high) / 2, (a[1] + c[1]) / 2];
    const up = (p: readonly [number, number], y: number): Point => [p[0], y, p[1]];
    g.outward(inside, BRASS, up(a, high), up(b, high), up(c, high), up(d, high));
    g.outward(inside, OLD_BRASS, up(a, low), up(b, low), up(c, low), up(d, low));
    g.outward(inside, OLD_BRASS, up(a, low), up(b, low), up(b, high), up(a, high));
    g.outward(inside, OLD_BRASS, up(c, low), up(d, low), up(d, high), up(c, high));
    if (i === 0) g.outward(inside, OLD_BRASS, up(a, low), up(d, low), up(d, high), up(a, high));
    if (i === steps - 1) g.outward(inside, OLD_BRASS, up(b, low), up(c, low), up(c, high), up(b, high));
  }
  // A domed cap turns with the hand over the fixed spindle and never touches it.
  g.turn(x, z, [[.12, -.78, 0], [.38, -.78, OLD_BRASS], [.42, -.72, BRASS], [.42, -.52, BRASS], [.34, -.38, BRASS], [.17, -.28, IVORY], [0, -.24, IVORY]], 16);
  return g.finish();
}

/** The star's empty setting: a brass collar and four claws that hold the last marble, open to its road. */
export function starSocket(): BufferGeometry {
  const g = new Solids();
  for (const degrees of [46, 134, 226, 314]) {
    const a = degrees * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
    const at = (r: number, side: number, y: number): Point => [r * c - side * s, y, r * s + side * c];
    const rings = [[.98, -.57, .20, .20], [1.02, -.18, .17, .16], [.86, .20, .11, .11], [.68, .42, .02, .03]] as const;
    for (let i = 1; i < rings.length; i++) {
      const [r0, y0, w0, d0] = rings[i - 1]!, [r1, y1, w1, d1] = rings[i]!;
      const lower = [at(r0 - d0, -w0, y0), at(r0 - d0, w0, y0), at(r0 + d0, w0, y0), at(r0 + d0, -w0, y0)];
      const upper = [at(r1 - d1, -w1, y1), at(r1 - d1, w1, y1), at(r1 + d1, w1, y1), at(r1 + d1, -w1, y1)];
      const inside = at((r0 + r1) / 2, 0, (y0 + y1) / 2);
      for (let k = 0; k < 4; k++) g.outward(inside, k === 0 ? BRASS : i === 3 ? IVORY : OLD_BRASS, lower[k]!, lower[(k + 1) % 4]!, upper[(k + 1) % 4]!, upper[k]!);
    }
  }
  g.turn(0, 0, [[1.06, -.60, 0], [1.30, -.56, OLD_BRASS], [1.30, -.50, BRASS], [.60, -.50, BRASS]], 20);
  return g.finish();
}

/** Two brass shoes under the sliding carriage, and the bed they run along. */
export function slideShoes(): BufferGeometry {
  const g = new Solids();
  for (const x of [-.52, .52]) g.block(x, -.71, 0, .34, .245, .46, OLD_BRASS);
  return g.finish();
}
export function slideBed([x, y, z]: readonly [number, number, number], [travel]: readonly [number, number, number]): BufferGeometry {
  const g = new Solids(), length = travel + 1.7, middle = x + travel / 2;
  g.block(middle, y - .87, z, length, .14, .66, RAIL);
  for (const side of [-1, 1]) g.block(middle, y - .80, z + side * .37, length - .04, .17, .08, BRASS);
  for (const end of [-1, 1]) g.block(middle + end * length / 2, y - .89, z, .08, .28, .88, OLD_BRASS);
  return g.finish();
}
