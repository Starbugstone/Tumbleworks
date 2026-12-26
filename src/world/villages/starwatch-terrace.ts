/**
 * Starwatch Terrace (chapter 9): the last island is a great star finder. A low ten-sided
 * terrace rings a dark reflecting pool, and ten ivory points built one stop at a time make a
 * star in the water. The marble leaves the north gantry, travels the whole rim, is swung off
 * it by the arm of a brass pointer, follows the tongue in and comes to rest as the star's centre.
 */
import { STAR, decagon } from '../starwatch-star';
import type { VillagePort, VillageVec3 } from '../village-plan';
import type { VillageScenePlan } from '../village-plans';
import type { TerrainVec2, VillageTerrainSpec } from '../village-terrain';
import { workshopSite } from '../workshop-building';
import { DEG, connect, groundOf, heading, piece, schedule, shots, station, straight, track, turn } from './author';

const [starX, starZ] = STAR.centre;

// ---- The way in, worked back from the socket -------------------------------------------------
const SOCKET_Y = 1.2, BEND = 2.25, TONGUE_YAW = -114 * DEG;
const lastRadius = straight([starX - 2.65, SOCKET_Y + .08, starZ], [starX - 1.2, SOCKET_Y + .02, starZ], 2);
const bend = turn([starX - 3.05, SOCKET_Y + .40, starZ - BEND], BEND, TONGUE_YAW - 90 * DEG, -TONGUE_YAW, -.29, 40);
const inward = heading(TONGUE_YAW), bendStart = bend[0]!.position;
/** A point on the tongue's centre line, measured back from the start of the bend. */
const tongueAt = (distance: number, y: number): VillageVec3 => [bendStart[0] - inward[0] * distance, y, bendStart[2] - inward[2] * distance];
const tongueRun = straight(tongueAt(4.0, SOCKET_Y + .86), tongueAt(.4, SOCKET_Y + .44), 6);

// ---- The pointer: its deck rides the end of an arm that swings about a post on the inner rim --
const ARM = 2.3, POINTER_Y = SOCKET_Y + .98;
const deckEnd = tongueAt(4.6 + .8, POINTER_Y), arm = heading(TONGUE_YAW + 90 * DEG);
export const POINTER_POST: TerrainVec2 = [deckEnd[0] - arm[0] * ARM, deckEnd[2] - arm[2] * ARM];

// ---- The rim ---------------------------------------------------------------------------------
const NORTH = -10.55;
/** The long arc: down off the north terrace, round the seaward side and up the west. */
const orbit = turn([1.05, 3.5, 1.9], 10.4, 26 * DEG, -186 * DEG, -.66, 72);
const RAIL = 0x43516b, BRASS = 0xc79a4b;
const beats = schedule(.3, [[1.2,.7],[1.4,.7],[3.4,1.6],[1.2,.6],[1.2,.6],[1.5,.6],[1.4,.5],[1.4,.4],[1.0,.3],[1.4,0]]);
const stations = [
  { ...track(9, 'channel', straight([2.55, 4.9, NORTH], [4.0, 4.66, NORTH], 2), beats[0]!, [1.9, 6.4, -11.6], RAIL), releasePin: true, supportIndices: [0] },
  station({ stop: 8, anchor: [5.7, 4.54, NORTH], badge: [7.0, 5.6, -11.3], mechanism: { kind: 'translating', travel: [1.1, 0, 0] }, beat: beats[1]!, color: BRASS }),
  { ...track(7, 'arc', orbit, beats[2]!, [12.2, 4.6, 1.6], RAIL, { anchor: [11.3, 3.0, 1.9] }), supportIndices: [4, 15, 26, 37, 48, 59, 69] },
  station({ stop: 6, anchor: [-7.45, 2.46, NORTH], badge: [-9.6, 4.0, -10.8], mechanism: { kind: 'tipping', pivot: [0, -.62, 0], axis: [0, 0, 1], angle: -7 * DEG }, beat: beats[3]!, color: BRASS }),
  { ...track(5, 'arc', turn([-6.35, 2.33, NORTH + 3.6], 3.6, 90 * DEG, -20 * DEG, -.05, 20), beats[4]!, [-5.6, 4.2, -11.6], RAIL, { anchor: [-5.3, 2.3, NORTH + .1] }), supportIndices: [9] },
  station({ stop: 4, anchor: [POINTER_POST[0], POINTER_Y, POINTER_POST[1] - ARM], badge: [-1.4, 3.6, -9.6], mechanism: { kind: 'turntable', pivot: [0, -.95, ARM], axis: [0, 1, 0], angle: TONGUE_YAW }, beat: beats[5]!, color: BRASS }),
  { ...track(3, 'channel', tongueRun, beats[6]!, [-4.6, 3.0, -4.6], RAIL), supportIndices: [2, 5] },
  { ...track(2, 'arc', bend, beats[7]!, [-5.2, 2.5, .8], RAIL), supportIndices: [9, 21, 33] },
  { ...track(1, 'channel', lastRadius, beats[8]!, [-1.6, 2.4, 4.2], RAIL), supportIndices: [1] },
  station({ stop: 0, anchor: [starX, SOCKET_Y, starZ], badge: [starX + 2.1, 2.3, starZ + 1.7], mechanism: { kind: 'receiver', travel: .12 }, beat: beats[9]!, color: BRASS }),
];
const handles: Record<number, readonly [number, number]> = {
  9: [.4, .4], 8: [3.6, 3.0], 7: [6.6, 2.5], 6: [.15, .15], 5: [.6, .6], 4: [.2, .2], 3: [.13, .13], 2: [.15, .15], 1: [.13, .13],
};
const connectors = stations.slice(0, -1).map((from, i) => {
  const [out, into] = handles[from.stop]!;
  return { ...connect(from, stations[i + 1]!, out, into, [0, 0], { steps: from.stop === 7 || from.stop === 8 ? 48 : 12 }), refineFloor: true,
    // A joint shorter than a pier's own width stands on one pier.
    ...(out < .5 ? { supportIndices: [6] } : {}), ...(from.stop === 7 ? { supportIndices: [9, 20, 31, 40] } : {}) };
});

// ---- Ground ----------------------------------------------------------------------------------
// Outlines run the same way round on every island; the chart's miniature is hidden from above otherwise.
const outline: TerrainVec2[] = decagon([.6, -.2], 15.9).map(([x, z]): TerrainVec2 => [x, z]).reverse();
const plan2 = (ports: readonly VillagePort[]): TerrainVec2[] => ports.map(p => [p.position[0], p.position[2]]);
/** The tongue's centre line: it follows the marble from the terrace gate to the hub. */
export const STARWATCH_TONGUE: readonly TerrainVec2[] = [5.7, 4.6, 3.6, 2.6, 1.6, .7].map((d): TerrainVec2 => { const [x, , z] = tongueAt(d, 0); return [x, z]; })
  .concat(plan2(bend.filter((_, i) => i % 5 === 0)), [[starX - 1.7, starZ]]);
const terrain: VillageTerrainSpec = {
  size: [34, 34], cells: [64, 64], base: STAR.terrace, water: -.82, skirtDepth: 2.4, beachWidth: .9, outline,
  smoothLandNormals: true, rockContour: true,
  features: [
    { kind: 'cut', polygon: decagon(STAR.centre, STAR.pool + .34), depth: STAR.water },
    { kind: 'paint', polygon: decagon(STAR.centre, STAR.pool + .34), color: 0x2f4058 },
  ],
  palette: { grass: 0x6d8b72, grassAlt: 0x86a17c, shore: 0xcfc4a8, rock: 0x8d8f97, cliff: 0x6d717d, water: 0x3f6d86 },
};
const { at } = groundOf(terrain);


const lots: readonly (readonly [string, number, number, number, number])[] = [
  // The observatories keep to the outer edge, with their backs to the sea.
  ['observatory-dome', -1.9, -12.7, .1, .90],
  ['chart-house', 7.0, -12.15, -.10, .84],
  ['observatory-dome', 13.1, -5.4, -.95, .72],
  ['chart-house', -12.1, -2.2, 1.25, .84],
  // Instruments and their keepers stand in the open north court and round the walk.
  ['armillary', 6.6, -7.75, 0, 1.12],
  ['star-keeper', 4.15, -8.15, .5, 1.12],
  ['sundial', -7.7, -6.3, .3, .92],
  ['star-keeper', -11.9, .55, -.9, 1.08],
  ['armillary', 13.5, 1.6, 0, .86],
  // Night gardens fill the corners of the terrace, with a seat beside each.
  ...[[-7.9, -2.4, 1], [8.84, 11.36, .68], [2.8, -13.0, .8], [-7.74, 11.25, .7], [12.1, -2.0, .8]]
    .map(([x, z, size], i) => ['star-bed', x!, z!, i * .8, size!] as const),
  ['star-bench', 10.7, -5.0, 2.2, .98],
  ['star-bench', -7.6, -.3, 1.45, .98],
  ['star-bench', 12.0, 3.9, -1.75, .98],
  ...[[9.2, -11.3], [4.6, -13.2], [.4, -13.6], [-4.4, -13.0], [-5.7, -12.7], [-12.4, -5.0], [-11.1, 5.3], [.6, 13.9], [13.9, -2.8], [14.2, -.4], [13.9, 4.0], [11.25, -8.3]]
    .map(([x, z], i) => ['cypress', x!, z!, i * .7, i % 3 === 1 ? .82 : .96] as const),
  ...[[1.05, -9.05], [8.55, -7.0], [-6.6, -3.6], [-6.7, 6.4], [9.95, 7.1], [-2.6, 10.2], [5.6, 10.6]]
    .map(([x, z]) => ['star-lamp', x!, z!, 0, .92] as const),
  // A balustrade guards the seaward edge, side by side with the ten sides of the island.
  ...([[-108, -1.8], [-108, 1.8], [-72, -1.8], [-72, 1.8], [-36, -1.8], [-36, 1.8], [-144, -.4]] as const).map(([bearing, along]) => {
    const [nx, , nz] = heading(bearing * DEG), r = 13.75;
    return ['balustrade', .6 + nx * r - nz * along, -.2 + nz * r + nx * along, (bearing + 90) * DEG, .98] as const;
  }),
  // The hedges stop short of the piers that carry the road past them.
  ...([[144, .62, .7], [144, -1.9, 1]] as const).map(([bearing, along, size]) => {
    const [nx, , nz] = heading(bearing * DEG), r = 13.55;
    return ['star-hedge', .6 + nx * r - nz * along, -.2 + nz * r + nx * along, (bearing + 90) * DEG, size] as const;
  }),
];
/** Half extents of each lot. */
const yards: Record<string, readonly [number, number]> = {
  'observatory-dome': [1.46, 1.75], 'chart-house': [1.35, .82], armillary: [.72, .72], cypress: [.38, .38],
  sundial: [.88, .88], 'star-keeper': [.32, 1.15], 'star-lamp': [.26, .26], balustrade: [1.34, .2], 'star-hedge': [1.04, .3],
  'star-bed': [.92, .92], 'star-bench': [.72, .36],
};
const buildingPads = lots.map(([model, x, z, yaw, size]) => {
  const [width, depth] = yards[model]!, u0 = size * width + .5, w0 = size * depth + .5;
  const outline: TerrainVec2[] = [[-u0, -w0], [u0, -w0], [u0, w0], [-u0, w0]]
    .map(([u, w]) => [x + u! * Math.cos(yaw) + w! * Math.sin(yaw), z - u! * Math.sin(yaw) + w! * Math.cos(yaw)]);
  return { outline, height: at(x, z), apron: .5 };
});
const cinematicTerrain = { ...terrain, buildingPads };
const ground = groundOf(cinematicTerrain).at;
const scenery = lots.map(([model, x, z, yaw, size]) => piece(model, [x, ground(x, z), z], yaw, size));
const house: VillageVec3 = [-12.0, at(-12.0, 3.1), 3.1];

export const STARWATCH_TERRACE: VillageScenePlan = {
  chapter: 9, construction: 'rise', terrain, cinematicTerrain,
  scenery, workshop: workshopSite({ position: house, yaw: .5, scale: .76 }, [-12.9, 4.6, 3.9], { from: 7, to: 6 }), rewards: [],
  overview: [piece('star-finder', [starX, STAR.terrace, starZ], 0, .74), piece('observatory-dome', [-5.6, at(-5.6, -10.2), -10.2], .2, 1.55),
    piece('observatory-dome', [10.4, at(10.4, -8.6), -8.6], -.5, 1.2), piece('chart-house', [-11.0, at(-11, 2), 2], 1.1, 1.3)],
  plan: { chapter: 9, profile: 'girder', stations, connectors, camera: shots([0, 1.5, 0], [
    { at: 3.9, target: [8, 3.4, -5], radius: 31 }, { at: 8.4, target: [2, 3, 8], radius: 33 },
    { at: 12.5, target: [-7, 2.4, -8], radius: 31 }, { at: 16.2, target: [-2, 1.8, -5], radius: 27 },
    { at: 19.0, target: [0, 1.4, 0], radius: 27 },
  ]) },
};
