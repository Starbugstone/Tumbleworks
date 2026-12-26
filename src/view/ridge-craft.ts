import type { WorkshopFaces } from './inland-craft';

type Section = readonly (readonly [x: number, y: number])[];
type Vec = readonly [number, number, number];

const SNOW = 0xf3f7fa, DRIFT = 0xd3e0ea, TAR = 0x3f4a53, IRON = 0x4a5257, STONE = 0x7d848a, FOOTING = 0x666e75;
const LARCH = 0x96623d, PLANK = 0xb98551, GLOW = 0xffc46b, RUST = 0xb4472f, OCHRE = 0xe0a23c;

/** Extrude a counter-clockwise section along z. Edges listed in `bare` stay open where another part covers them. */
function prism(g: WorkshopFaces, section: Section, back: number, front: number, paint: number, bare: readonly number[] = []) {
  section.forEach(([ax, ay], i) => {
    if (bare.includes(i)) return;
    const [bx, by] = section[(i + 1) % section.length]!;
    g.quad([ax, ay, back], [bx, by, back], [bx, by, front], [ax, ay, front], paint);
  });
  for (let i = 1; i + 1 < section.length; i++) {
    const [a, b, c] = [section[0]!, section[i]!, section[i + 1]!];
    g.triangle([...a, front], [...b, front], [...c, front], paint);
    g.triangle([...c, back], [...b, back], [...a, back], paint);
  }
}

/**
 * A steep board roof under a season of snow. The snow stops short of the eaves, so a dark edge outlines it, and
 * it is thickest at the ridge. `eave` is the wall height the boards rest on.
 */
function snowRoof(g: WorkshopFaces, width: number, depth: number, eave: number, rise: number, boards: number, bare = .27) {
  const half = width / 2, back = -depth / 2, front = depth / 2, thick = .09, slope = rise / half;
  for (const s of [-1, 1]) {
    const lean: Section = [[0, eave + rise], [s * half, eave], [s * half, eave + thick], [0, eave + rise + thick]];
    prism(g, s < 0 ? [...lean].reverse() : lean, back, front, boards, [3]);
    const x = half - bare, y = eave + thick + slope * bare - .02;
    const snow: Section = [[0, eave + rise + thick - .02], [s * x, y], [s * (x + .03), y + .10], [s * (x - .13), y + slope * .13 + .17], [0, eave + rise + thick + .19]];
    prism(g, s < 0 ? [...snow].reverse() : snow, back + .10, front - .10, SNOW, s < 0 ? [3, 4] : [4, 0]);
  }
}

/** Close the walls up to the underside of the boards, so no light shows between wall and roof. */
function gableWall(g: WorkshopFaces, width: number, depth: number, wall: number, roof: { width: number; eave: number; rise: number }, paint: number) {
  const x = width / 2, z = depth / 2, apex = roof.eave + roof.rise, corner = apex - roof.rise * width / roof.width;
  for (const s of [-1, 1]) {
    const at = (u: number, y: number): Vec => [s * u, y, s * z];
    g.quad(at(-x, wall), at(x, wall), at(x, corner), at(-x, corner), paint);
    g.triangle(at(-x, corner), at(x, corner), at(0, apex), paint);
    g.quad([s * x, wall, s * z], [s * x, wall, -s * z], [s * x, corner, -s * z], [s * x, corner, s * z], paint);
  }
}

function litWindow(g: WorkshopFaces, x: number, y: number, z: number, w: number, h: number, shutter?: number) {
  g.block(x, y, z, w + .10, h + .08, .035, TAR);
  g.block(x, y + .04, z + .022, w, h, .02, GLOW);
  g.block(x, y + .04, z + .038, .03, h - .004, .02, TAR);
  g.block(x, y - .035, z + .03, w + .18, .05, .10, SNOW);
  if (shutter !== undefined) for (const s of [-1, 1]) g.block(x + s * (w / 2 + .15), y, z, .16, h + .08, .05, shutter);
}

/** Tall steep-roofed mountain refuge on a battered stone storey, with a lit loft and a railed landing. */
function refugeHut(g: WorkshopFaces) {
  g.block(0, -.85, 0, 2.5, .95, 1.86, FOOTING);
  g.block(0, .10, 0, 2.34, .62, 1.70, STONE);
  g.block(0, .72, 0, 2.24, .86, 1.60, LARCH);
  for (const y of [.94, 1.16, 1.38]) g.block(0, y, 0, 2.27, .035, 1.63, 0x7c4e30);
  gableWall(g, 2.24, 1.60, 1.58, { width: 2.86, eave: 1.46, rise: 1.52 }, LARCH);
  snowRoof(g, 2.86, 2.16, 1.46, 1.52, TAR, .34);
  g.block(-.52, .10, .87, .50, .56, .06, TAR);
  litWindow(g, -.60, .92, .82, .38, .38, RUST);
  litWindow(g, .58, .92, .82, .38, .38, RUST);
  litWindow(g, 0, 1.82, .815, .34, .36);
  // The landing and its rail stand on two posts clear of the drifts.
  g.block(.52, .56, 1.08, 1.12, .07, .44, PLANK);
  for (const x of [.02, 1.02]) { g.block(x, -.62, 1.24, .08, 1.18, .08, TAR); g.block(x, .63, 1.24, .06, .30, .06, TAR); }
  g.block(.52, .93, 1.24, 1.10, .06, .07, PLANK);
  g.block(.72, 2.05, -.42, .30, 1.10, .30, STONE);
  g.block(.72, 3.15, -.42, .40, .10, .40, TAR);
  g.block(.72, 3.25, -.42, .34, .10, .34, SNOW);
}

/** Small painted chalet. Each wears its own colour under the same heavy white cap. */
function chalet(paint: number, trim: number, g: WorkshopFaces) {
  g.block(0, -.60, 0, 1.62, .82, 1.44, FOOTING);
  g.block(0, .22, 0, 1.50, .84, 1.32, paint);
  gableWall(g, 1.50, 1.32, 1.06, { width: 1.94, eave: .97, rise: .98 }, paint);
  snowRoof(g, 1.94, 1.72, .97, .98, TAR);
  for (const x of [-.685, .685]) g.block(x, .22, .665, .10, .80, .05, trim);
  g.block(-.32, .22, .67, .36, .64, .05, trim);
  litWindow(g, .28, .48, .67, .32, .32);
  g.block(0, 1.26, .67, .26, .26, .045, TAR);
  g.block(-.42, 1.35, -.30, .22, .78, .22, STONE);
  g.block(-.42, 2.13, -.30, .26, .10, .26, SNOW);
}

/** Avalanche shed: a deep lean-to roof on stone buttresses throws a slide clear over whatever shelters below. */
function slideShed(g: WorkshopFaces) {
  g.block(0, -.80, -.52, 2.9, 1.78, .34, STONE);
  for (const x of [-1.24, -.41, .41, 1.24]) {
    g.block(x, -.60, .52, .17, 1.28, .17, LARCH);
    prismAcross(g, [[-.36, .98], [.60, .58], [.60, .68], [-.36, 1.12]], x - .07, x + .07, LARCH);
  }
  prismAcross(g, [[-.80, 1.26], [.86, .62], [.86, .72], [-.80, 1.37]], -1.58, 1.58, TAR);
  for (const x of [-1.42, -.71, 0, .71, 1.42]) prismAcross(g, [[-.78, 1.34], [.84, .70], [.84, .76], [-.78, 1.41]], x - .045, x + .045, LARCH);
  // Most of the last fall has already gone; what is left clings along the wall.
  prismAcross(g, [[-.76, 1.34], [-.12, 1.09], [-.08, 1.20], [-.26, 1.36], [-.72, 1.60]], -1.50, -.12, SNOW);
  prismAcross(g, [[-.76, 1.34], [.22, .955], [.26, 1.05], [.06, 1.22], [-.72, 1.57]], -.12, 1.50, DRIFT);
  for (const [x, w, h, paint] of [[-.82, .52, .34, PLANK], [.02, .50, .46, OCHRE], [.84, .44, .30, RUST]] as const) {
    g.block(x, -.36, .02, w, h + .36, .42, paint);
    g.block(x, h - .11, .235, w - .06, .05, .02, TAR);
  }
}
/** The same extrusion laid along x, its section given in z and y. */
function prismAcross(g: WorkshopFaces, section: Section, left: number, right: number, paint: number) {
  // Seen from +x the horizontal axis is -z, so the section runs back to front and winds the other way.
  const at = (x: number, [z, y]: readonly [number, number]): Vec => [x, y, z];
  section.forEach((a, i) => {
    const b = section[(i + 1) % section.length]!;
    g.quad(at(right, a), at(right, b), at(left, b), at(left, a), paint);
  });
  for (let i = 1; i + 1 < section.length; i++) {
    const [a, b, c] = [section[0]!, section[i]!, section[i + 1]!];
    g.triangle(at(left, a), at(left, b), at(left, c), paint);
    g.triangle(at(right, c), at(right, b), at(right, a), paint);
  }
}

/** Broad snow fence: a close rack of dark boards leaning into the slope, braced from downhill, capped with rime. */
function snowFence(g: WorkshopFaces) {
  for (const x of [-1.12, 0, 1.12]) {
    prismAcross(g, [[-1.29, -2.2], [-1.13, -2.2], [.20, 1.22], [.04, 1.22]], x - .06, x + .06, IRON);
    prismAcross(g, [[1.07, -2.2], [1.21, -2.2], [.14, .98], [.04, .90]], x - .045, x + .045, IRON);
  }
  for (let row = 0; row < 5; row++) {
    const y = -.32 + row * .295, z = -.462 + row * .115;
    prismAcross(g, [[z + .058, y], [z + .11, y], [z + .205, y + .245], [z + .153, y + .245]], -1.42 + row * .05, 1.42 - row * .05, row % 2 ? 0x59646c : TAR);
  }
  prismAcross(g, [[.06, 1.10], [.24, 1.10], [.22, 1.24], [.13, 1.29], [.05, 1.22]], -1.26, 1.26, SNOW);
}

/** Winter spruce: three dark skirts, each carrying its own shelf of snow. */
function snowSpruce(g: WorkshopFaces) {
  g.turn(0, 0, [[.13, -1.0, 0], [.11, .42, 0x5b4231]], 6);
  const tiers = [[.86, .30, 1.10], [.66, .86, 1.62], [.44, 1.38, 2.24]] as const;
  tiers.forEach(([radius, low, high], i) => {
    const green = [0x24483f, 0x2b5549, 0x336253][i]!;
    g.turn(0, 0, [[.05, low + .07, 0], [radius, low, green], [radius * .52, low + (high - low) * .48, green], [i === 2 ? 0 : .12, high, SNOW]], 7);
  });
}

/** Lattice weather mast: spinning-cup arms, a red storm pennant and the keeper's instrument hutch at its foot. */
function weatherMast(g: WorkshopFaces) {
  g.block(0, -.70, 0, 1.10, .86, 1.10, STONE);
  g.block(0, .16, 0, .98, .06, .98, SNOW);
  const leg = (y: number) => .36 * (1 - y / 6.2);
  const levels = [.18, 1.18, 2.12, 2.98, 3.74];
  for (let k = 1; k < levels.length; k++) {
    const low = levels[k - 1]!, high = levels[k]!, a = leg(low), b = leg(high), t = .045;
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
      const at = (r: number, y: number, [dx, dz]: readonly [number, number]): Vec => [sx * r + dx, y, sz * r + dz];
      const c = [[-t, t], [t, t], [t, -t], [-t, -t]] as const;
      c.forEach((from, i) => { const to = c[(i + 1) % 4]!; g.quad(at(a, low, from), at(a, low, to), at(b, high, to), at(b, high, from), k % 2 ? RUST : SNOW); });
    }
    g.block(0, high - .07, 0, 2 * b + .16, .07, 2 * b + .16, TAR);
  }
  g.block(0, 3.74, 0, .10, 1.30, .10, TAR);
  g.block(0, 4.86, 0, 1.24, .05, .05, TAR);
  g.block(0, 4.865, 0, .05, .04, 1.24, IRON);
  for (const [x, z] of [[-.62, 0], [.62, 0], [0, -.62], [0, .62]] as const) g.block(x, 4.80, z, .17, .17, .17, OCHRE);
  for (const z of [-.012, .012]) {
    const face: Vec[] = [[.05, 4.66, z], [.05, 4.14, z], [1.12, 4.44, z]];
    if (z > 0) g.triangle(face[0]!, face[1]!, face[2]!, 0xd8402c); else g.triangle(face[2]!, face[1]!, face[0]!, 0xb03425);
  }
}

/** Frost-split slate: broad slabs heaved over one another, snow lying on every shelf. */
function slateOutcrop(g: WorkshopFaces) {
  const slabs = [[-.55, .22, 1.15, .80, .78, .34, 0x5b6670], [.18, -.22, 1.05, .92, 1.36, .30, 0x4b5660], [.82, .30, .82, .70, .52, .20, 0x69747d], [-.95, -.34, .74, .66, .44, .16, 0x616c76]] as const;
  for (const [x, z, w, d, h, lean, paint] of slabs) {
    const ring = [[-.5, .5], [.42, .56], [.55, -.40], [-.38, -.55]] as const;
    const base = ring.map(([u, v]): Vec => [x + u * w * 1.15, -1.1, z + v * d * 1.15]);
    const top = ring.map(([u, v], i): Vec => [x + u * w * .74 + lean, h * [.80, .98, 1, .84][i]!, z + v * d * .68 - lean * .3]);
    ring.forEach((_, i) => g.quad(base[i]!, base[(i + 1) % 4]!, top[(i + 1) % 4]!, top[i]!, i % 2 ? 0x434e58 : paint));
    g.quad(top[0]!, top[1]!, top[2]!, top[3]!, SNOW);
  }
}

/** A loaded hauling sledge on upswept runners. */
function sledge(g: WorkshopFaces) {
  for (const z of [-.24, .24]) {
    prism(g, [[.47, .03], [-.62, .03], [-.62, -.05], [.50, -.05], [.78, .24], [.70, .27]], z - .035, z + .035, RUST);
    for (const x of [-.42, .28]) g.block(x, .02, z, .06, .20, .055, LARCH);
  }
  g.block(-.06, .22, 0, 1.10, .06, .62, PLANK);
  g.block(-.30, .28, 0, .44, .30, .46, OCHRE);
  g.block(.17, .28, -.02, .36, .22, .42, 0x4f7585);
  g.block(-.30, .58, 0, .46, .035, .48, TAR);
}

/** Avalanche marker: a banded pole with a stiff red pennant, tall enough to clear a winter's drift. */
function markerPole(g: WorkshopFaces) {
  g.block(0, -.9, 0, .10, 1.45, .10, TAR);
  g.block(0, .55, 0, .10, .34, .10, OCHRE);
  g.block(0, .89, 0, .10, .56, .10, TAR);
  g.crown(0, -.06, 0, .30, .20, .30, SNOW);
  g.triangle([.05, 1.42, .012], [.05, .98, .012], [.66, 1.22, .012], 0xd8402c);
  g.triangle([.66, 1.22, -.012], [.05, .98, -.012], [.05, 1.42, -.012], 0xb03425);
}

/** A walkers' cairn on the high shoulder, with a line of small flags strung from its pole to a lower stake. */
function flagCairn(g: WorkshopFaces) {
  const courses = [[-.9, .16, .62, 0x59646e], [.16, .46, .50, 0x76818a], [.46, .74, .39, 0x606b75], [.74, .98, .28, 0x838d95], [.98, 1.16, .17, 0x6b767f]] as const;
  courses.forEach(([low, high, r, paint], k) => {
    const ring = Array.from({ length: 6 }, (_, i): readonly [number, number] => { const a = i * Math.PI / 3 + k * .5, s = r * (.9 + .16 * ((i * 5 + k * 3) % 4) / 3); return [Math.cos(a) * s, -Math.sin(a) * s]; });
    ring.forEach(([ax, az], i) => { const [bx, bz] = ring[(i + 1) % 6]!; g.quad([ax, low, az], [bx, low, bz], [bx * .93, high, bz * .93], [ax * .93, high, az * .93], i % 2 ? paint : 0x515c66); });
    for (let i = 1; i < 5; i++) { const face = [ring[0]!, ring[i]!, ring[i + 1]!].map(([x, z]): Vec => [x * .93, high, z * .93]); g.triangle(face[0]!, face[1]!, face[2]!, k === 4 || k === 1 ? SNOW : paint); }
  });
  g.block(0, 1.165, 0, .07, 1.0, .07, LARCH);
  g.block(2.3, -.9, .5, .08, 2.1, .08, LARCH);
  const from: Vec = [.05, 2.08, 0], to: Vec = [2.25, 1.12, .5], count = 7;
  const at = (t: number): Vec => [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t - .5 * t * (1 - t), from[2] + (to[2] - from[2]) * t];
  for (let i = 0; i < count; i++) {
    const a = at((i + .06) / count), b = at((i + .80) / count), next = at((i + 1) / count), paint = [0x3f7fb5, 0xf3f7fa, 0xd8402c, 0x3f8f6b, 0xf0bf4a][i % 5]!;
    const drop = (p: Vec): Vec => [p[0], p[1] - .27, p[2]];
    for (const [z, flip] of [[.006, false], [-.006, true]] as const) {
      const q = [drop(a), drop(b), b, a].map(([x, y, w]): Vec => [x, y, w + z]);
      if (flip) q.reverse(); g.quad(q[0]!, q[1]!, q[2]!, q[3]!, paint);
    }
    const start = at(i / count), up = (p: Vec, y: number): Vec => [p[0], p[1] + y, p[2]];
    g.quad(up(start, .004), up(next, .004), up(next, .028), up(start, .028), TAR);
  }
}

/** Stacked slate ram at the foot of the run: its prow parts whatever slides down the mountain. */
function slideBreaker(g: WorkshopFaces) {
  const plan = (r: number): Section => [[-1.15 * r, .62 * r], [-.9 * r, -.52 * r], [.30 * r, -.86 * r], [1.2 * r, .05 * r], [.9 * r, .70 * r]];
  for (const [low, high, r, paint] of [[-.75, .26, 1, FOOTING], [.26, .66, .86, STONE], [.66, 1.0, .72, 0x8d959b]] as const) {
    const ring = plan(r);
    ring.forEach(([ax, az], i) => {
      const [bx, bz] = ring[(i + 1) % ring.length]!;
      g.quad([bx, low, bz], [ax, low, az], [ax, high, az], [bx, high, bz], i % 2 ? paint : 0x737b82);
    });
    for (let i = 1; i + 1 < ring.length; i++) { const p = [ring[0]!, ring[i]!, ring[i + 1]!].map(([x, z]): Vec => [x, high, z]); g.triangle(p[2]!, p[1]!, p[0]!, SNOW); }
  }
}

/** Windward Ridge's own mountain craft. Every footing reaches well below its lowest corner. */
export const ridgeCraft = {
  'snow-fence': snowFence, 'refuge-hut': refugeHut, 'rust-chalet': chalet.bind(null, 0xa9452f, 0xf0e2c4), 'ochre-chalet': chalet.bind(null, 0xd9a24a, 0x6d4630),
  'slate-chalet': chalet.bind(null, 0x5e7d8d, 0xf0e2c4), 'slide-shed': slideShed, 'snow-spruce': snowSpruce, 'weather-mast': weatherMast,
  'slate-outcrop': slateOutcrop, sledge, 'slide-breaker': slideBreaker, 'marker-pole': markerPole, 'flag-cairn': flagCairn,
};
