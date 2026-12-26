import type { WorkshopFaces } from './inland-craft';

type Point = readonly [number, number, number];
const FOOT = 0x7d8790, WALL = 0xe6dcc2, TRIM = 0xb9b19c, IVORY = 0xf4ecd6, SHADOW = 0xd4cbb2;
const NIGHT = 0x27303f, BLUE = 0x55659a, DEEP = 0x44527f, BRASS = 0xd3a045, OAK = 0x7a5a40;

/** A ribbed half dome whose open slit runs from the eave over the crown. */
function dome(g: WorkshopFaces, x: number, z: number, y: number, radius: number, rise: number, facing: number, slit = true): void {
  const segments = 14, bands = 4;
  const at = (i: number, j: number, r = radius): Point => {
    const lon = facing + (i - .5) / segments * Math.PI * 2, lat = j / bands * Math.PI / 2;
    return [x + r * Math.cos(lat) * Math.sin(lon), y + rise * r / radius * Math.sin(lat), z + r * Math.cos(lat) * Math.cos(lon)];
  };
  for (let i = 0; i < segments; i++) for (let j = 0; j < bands; j++) {
    const open = slit && i === 0 && j < 3, paint = open ? NIGHT : i % 2 ? IVORY : 0xe9e0c8, r = open ? radius * .955 : radius;
    if (j === bands - 1) g.triangle(at(i, j, r), at(i + 1, j, r), at(i, bands, r), paint);
    else g.quad(at(i, j, r), at(i + 1, j, r), at(i + 1, j + 1, r), at(i, j + 1, r), paint);
    if (open) for (const edge of [i, i + 1]) {
      const [a, b, c, d] = [at(edge, j, r), at(edge, j), at(edge, j + 1), at(edge, j + 1, r)];
      if (edge === i) g.quad(a, d, c, b, TRIM); else g.quad(a, b, c, d, TRIM);
    }
  }
}

/** The great observatory: a banded drum, a round-headed door and a telescope looking out of the slit. */
function observatoryDome(g: WorkshopFaces) {
  g.turn(0, 0, [[1.44, -.5, 0], [1.44, .16, FOOT], [1.30, .22, TRIM], [1.30, 1.02, WALL], [1.42, 1.08, BLUE], [1.42, 1.22, BLUE], [1.30, 1.27, TRIM]], 14);
  dome(g, 0, 0, 1.26, 1.28, 1.12, .32);
  const c = Math.cos(.32), s = Math.sin(.32);
  // The tube is square in section, clear of both edges of the slit.
  const tube = (along: number, across: number, up: number): Point => {
    const out = .55 + along * .80, y = 1.86 + along * .60 + up * .80, h = out - up * .60;
    return [h * s + across * c, y, h * c - across * s];
  };
  for (const [from, to, w, paint] of [[.1, .98, .10, BRASS], [.98, 1.12, .135, 0xe9c778]] as const) {
    const ring = (t: number): readonly Point[] => [tube(t, -w, -w), tube(t, w, -w), tube(t, w, w), tube(t, -w, w)];
    const a = ring(from), b = ring(to);
    for (let k = 0; k < 4; k++) g.quad(a[k]!, a[(k + 1) % 4]!, b[(k + 1) % 4]!, b[k]!, paint);
    g.quad(b[0]!, b[1]!, b[2]!, b[3]!, to > 1.1 ? 0x53739a : paint);
    if (from > .9) g.quad(a[3]!, a[2]!, a[1]!, a[0]!, paint);
  }
  g.block(0, .16, 1.24, .46, .66, .16, OAK);
  g.block(0, .82, 1.25, .60, .09, .20, TRIM);
  g.block(0, -.45, 1.52, .74, .55, .42, FOOT);
}

/** A flat-roofed reading room with a small blue dome, tall windows and a parapet. */
function chartHouse(g: WorkshopFaces) {
  g.block(0, -.5, 0, 2.62, .66, 1.54, FOOT);
  g.block(0, .16, 0, 2.46, .96, 1.40, WALL);
  g.block(0, 1.12, 0, 2.66, .12, 1.60, TRIM);
  g.block(0, 1.24, 0, 2.46, .10, 1.40, SHADOW);
  for (const x of [-.86, -.40, .86]) { g.block(x, .42, .705, .28, .56, .04, NIGHT); g.block(x, .36, .725, .36, .06, .08, TRIM); }
  g.block(.28, .16, .71, .42, .72, .05, OAK);
  g.turn(-.62, -.02, [[.56, 1.34, 0], [.56, 1.56, WALL], [.60, 1.60, TRIM], [.50, 1.86, BLUE], [.30, 2.06, BLUE], [.05, 2.14, DEEP], [.05, 2.36, BRASS], [0, 2.42, BRASS]], 10);
  g.block(.72, 1.34, -.34, .24, .40, .24, SHADOW);
  g.block(.72, 1.74, -.34, .32, .06, .32, TRIM);
}

/** Narrow clipped trees, two shades each so the row keeps its shape in grey. */
function cypress(g: WorkshopFaces) {
  g.turn(0, 0, [[.10, -.4, OAK], [.09, .26, OAK]], 6);
  g.turn(0, 0, [[.10, .16, 0], [.33, .42, 0x35543f], [.36, .80, 0x3f6349], [.27, 1.42, 0x4a7152], [.13, 1.98, 0x56805c], [0, 2.32, 0x648e66]], 8);
}

/** Interlocking brass rings about a small globe, on a stepped stone foot. */
function armillary(g: WorkshopFaces) {
  g.turn(0, 0, [[.66, -.5, 0], [.66, .12, FOOT], [.46, .16, TRIM], [.46, .32, WALL], [.18, .38, TRIM], [.14, .62, WALL], [.22, .68, BRASS], [0, .68, BRASS]], 10);
  const y = 1.34, segments = 18;
  const ring = (radius: number, wide: number, thin: number, tilt: number, turn: number, paint: number): void => {
    const place = (angle: number, r: number, side: number): Point => {
      const u = r * Math.cos(angle), v = r * Math.sin(angle), a = u, b = v * Math.cos(tilt) - side * Math.sin(tilt), d = v * Math.sin(tilt) + side * Math.cos(tilt);
      return [a * Math.cos(turn) + d * Math.sin(turn), y + b, -a * Math.sin(turn) + d * Math.cos(turn)];
    };
    for (let i = 0; i < segments; i++) {
      const a = i / segments * Math.PI * 2, b = (i + 1) / segments * Math.PI * 2, lo = radius - thin, hi = radius + thin;
      g.quad(place(a, hi, -wide), place(b, hi, -wide), place(b, hi, wide), place(a, hi, wide), paint);
      g.quad(place(a, lo, wide), place(b, lo, wide), place(b, lo, -wide), place(a, lo, -wide), paint);
      g.quad(place(a, lo, wide), place(a, hi, wide), place(b, hi, wide), place(b, lo, wide), paint);
      g.quad(place(b, lo, -wide), place(b, hi, -wide), place(a, hi, -wide), place(a, lo, -wide), paint);
    }
  };
  ring(.66, .035, .035, 0, .5, 0xc08f3c);
  ring(.565, .05, .03, 1.18, .5, BRASS);
  ring(.475, .03, .025, .35, 1.9, 0xe2b458);
  g.crown(0, y, 0, .17, .17, .17, BLUE);
}

/** A stone balustrade: squat posts under one rail, with a ball on each end pier. */
function balustrade(g: WorkshopFaces) {
  for (const x of [-1.12, 1.12]) {
    g.block(x, -.5, 0, .30, 1.06, .30, TRIM);
    g.block(x, .56, 0, .36, .06, .36, WALL);
    g.crown(x, .72, 0, .13, .13, .13, IVORY);
  }
  g.block(0, -.5, 0, 1.94, .62, .22, SHADOW);
  for (const x of [-.72, -.36, 0, .36, .72]) g.block(x, .12, 0, .12, .28, .12, IVORY);
  g.block(0, .40, 0, 1.94, .10, .24, WALL);
}

/** A slim night lamp under a small blue hood. */
function starLamp(g: WorkshopFaces) {
  g.turn(0, 0, [[.20, -.4, 0], [.20, .10, FOOT], [.075, .16, NIGHT], [.055, 1.12, NIGHT], [.15, 1.16, BRASS], [.17, 1.42, 0xffe7ac], [.24, 1.45, BLUE], [.05, 1.62, DEEP], [0, 1.66, BRASS]], 8);
}

/** A sundial court: a tiled step, a plinth and the wedge that throws the hour. */
function sundial(g: WorkshopFaces) {
  g.turn(0, 0, [[.86, -.5, 0], [.86, .10, FOOT], [.80, .14, TRIM], [.62, .14, TRIM], [.62, .30, WALL], [.56, .34, WALL], [0, .34, SHADOW]], 12);
  for (const side of [-1, 1]) {
    const a: Point = [side * .04, .33, .42], b: Point = [side * .04, .33, -.40], c: Point = [side * .04, .98, -.40];
    if (side > 0) g.triangle(a, b, c, BRASS); else g.triangle(b, a, c, BRASS);
  }
  g.quad([-.04, .33, .42], [.04, .33, .42], [.04, .98, -.40], [-.04, .98, -.40], 0xe2b458);
  g.quad([.04, .33, -.40], [-.04, .33, -.40], [-.04, .98, -.40], [.04, .98, -.40], 0xa9772f);
}

/** The keeper bends to a brass telescope on three legs. */
function starKeeper(g: WorkshopFaces) {
  for (const x of [-.085, .085]) g.block(x, -.04, 0, .12, .35, .17, 0x3d4252);
  g.block(0, .31, 0, .33, .36, .22, DEEP);
  g.block(0, .67, .03, .20, .17, .17, 0xb98059);
  g.turn(0, .03, [[.15, .84, 0], [.15, .88, BLUE], [0, 1.12, BLUE]], 8);
  for (const x of [-.2, .2]) g.block(x, .42, .11, .08, .10, .30, DEEP);
  for (const [x, z] of [[-.22, .42], [.22, .42], [0, .80]] as const) g.block(x, -.2, z, .05, .86, .05, OAK);
  g.block(0, .64, .55, .52, .06, .42, OAK);
  const eye = (t: number, w: number, y: number): Point => [w, .82 + t * .42 + y, .34 + t * .74];
  for (const [w0, w1, from, to, paint] of [[.055, .085, 0, .9, BRASS], [.115, .115, .9, 1.05, IVORY]] as const) {
    const a = [eye(from, -w0, -w0), eye(from, w0, -w0), eye(from, w0, w0), eye(from, -w0, w0)];
    const b = [eye(to, -w1, -w1), eye(to, w1, -w1), eye(to, w1, w1), eye(to, -w1, w1)];
    for (let k = 0; k < 4; k++) g.quad(a[k]!, a[(k + 1) % 4]!, b[(k + 1) % 4]!, b[k]!, paint);
    g.quad(b[0]!, b[1]!, b[2]!, b[3]!, to > 1 ? NIGHT : paint);
    g.quad(a[3]!, a[2]!, a[1]!, a[0]!, paint);
  }
}

/** A low clipped hedge in a stone trough, edging the garden behind the track. */
function starHedge(g: WorkshopFaces) {
  g.block(0, -.5, 0, 2.0, .70, .56, TRIM);
  g.block(0, .20, 0, 1.86, .30, .44, 0x44694c);
  for (const x of [-.62, 0, .62]) g.crown(x, .54, 0, .30, .22, .25, 0x567f59);
}

/** A round stone bed of night flowers: lavender about a golden middle. */
function starBed(g: WorkshopFaces) {
  g.turn(0, 0, [[.92, -.5, 0], [.92, .20, TRIM], [.80, .24, IVORY], [.76, .18, SHADOW], [0, .20, 0x4a5a49]], 10);
  g.crown(0, .34, 0, .34, .30, .34, 0xf0c25e);
  for (let i = 0; i < 5; i++) {
    const a = i / 5 * Math.PI * 2 + .3, x = .53 * Math.cos(a), z = .53 * Math.sin(a);
    g.crown(x, .27, z, .23, .24, .23, i % 2 ? 0xa593d6 : 0x8674bf);
  }
}

/** A stone bench where a stargazer sits with a chart across the knees. */
function starBench(g: WorkshopFaces) {
  for (const x of [-.52, .52]) g.block(x, -.4, 0, .18, .68, .38, SHADOW);
  g.block(0, .28, 0, 1.44, .10, .48, IVORY);
  g.block(-.22, .38, -.02, .30, .36, .22, 0xc66c4b);
  g.block(-.22, .74, 0, .19, .17, .17, 0xb98059);
  g.turn(-.22, 0, [[.13, .90, 0], [.13, .95, 0x3d4252], [0, 1.02, 0x3d4252]], 8);
  g.block(-.22, .38, .20, .30, .12, .22, 0x3d4252);
  g.block(-.22, -.04, .29, .26, .42, .11, 0x3d4252);
  g.block(-.22, .53, .22, .44, .03, .24, 0xfff3d2);
}

/** The whole dial in little, for the island chart: a kerbed dark pool, its ten-point star and the north needle. */
function starFinder(g: WorkshopFaces) {
  const at = (bearing: number, r: number, y: number): Point => [r * Math.cos(bearing), y, -r * Math.sin(bearing)];
  const tenth = Math.PI / 5;
  // It stands on a middle foot, so the chart seats it by its centre and not by the corners of a square.
  g.turn(0, 0, [[1, -.34, 0x8d8b84], [1, .1, 0x8d8b84]], 10);
  for (let i = 0; i < 10; i++) {
    const a = Math.PI / 2 + i * tenth, b = a + tenth;
    g.quad(at(a, 8.0, 0), at(b, 8.0, 0), at(b, 8.0, .62), at(a, 8.0, .62), 0xb9b3a4);
    g.quad(at(a, 8.0, .62), at(b, 8.0, .62), at(b, 6.7, .62), at(a, 6.7, .62), IVORY);
    g.quad(at(b, 6.7, .2), at(a, 6.7, .2), at(a, 6.7, .62), at(b, 6.7, .62), 0x8d8b84);
    g.triangle([0, .2, 0], at(a, 6.7, .2), at(b, 6.7, .2), 0x16263f);
    // Each ray is two leaning faces, one lit and one in shade, as on a compass rose.
    const long = i % 2 === 0, tip = at(a, long ? 6.5 : 4.4, .32), crest = at(a, 1.6, 1.1), hub: Point = [0, 1.1, 0];
    const left = at(a + tenth / 2, long ? 2.35 : 2.1, .24), right = at(a - tenth / 2, long ? 2.1 : 2.35, .24);
    g.triangle(hub, crest, left, 0xfff6de); g.triangle(crest, tip, left, 0xfff6de);
    g.triangle(crest, hub, right, 0xd3c4a0); g.triangle(tip, crest, right, 0xd3c4a0);
  }
  g.turn(0, 0, [[.95, .9, 0], [.95, 1.28, BRASS], [0, 1.5, 0xf0c25e]], 10);
}

/** Starwatch Terrace's own buildings and terrace pieces. */
export const observatoryCraft = {
  'observatory-dome': observatoryDome, 'chart-house': chartHouse, cypress, armillary, balustrade,
  'star-lamp': starLamp, sundial, 'star-keeper': starKeeper, 'star-hedge': starHedge, 'star-finder': starFinder,
  'star-bed': starBed, 'star-bench': starBench,
};
