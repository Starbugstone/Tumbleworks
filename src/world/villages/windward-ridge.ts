import type { VillagePort, VillageVec3 } from '../village-plan';
import type { VillageScenePlan } from '../village-plans';
import type { TerrainVec2, TerrainVec3, VillageTerrainSpec } from '../village-terrain';
import { workshopSite } from '../workshop-building';
import { connect, groundOf, piece, schedule, shots, station, straight, track, turn } from './author';

/** The chute is painted snow-white; every working part and post is dark so it reads against it. */
const CHUTE = 0xe9eef0;
const beats = schedule(.3, [[1.2,.6],[1.3,.5],[1.3,.5],[1.5,.5],[2.6,.5],[1.8,.6],[1.3,.4],[1.3,.5],[1.5,.6],[1.4,0]]);

// ---- The run -------------------------------------------------------------------------------
// Two passes to the right carry the paddles and tipping decks. The long pass to the left between
// the hairpins is one uninterrupted chute, where the marble gathers all its speed.
const UPPER = { centre: [2.9, 11.22, -6.6] as VillageVec3, radius: 1.75, drop: .75 };
/** The lower bend plunges: it loses more than twice the height of the upper one as it winds round the spur. */
const LOWER = { centre: [-7.4, 6.5, 1.75] as VillageVec3, radius: 2.5, drop: 1.8 };
/** The diagonal's heading, measured as `heading` does: down the slope and to the left. */
const DIAGONAL = Math.PI + 22 * Math.PI / 180;
const upperHairpin = turn(UPPER.centre, UPPER.radius, Math.PI / 2, -Math.PI, -UPPER.drop, 40);
const lowerHairpin = turn(LOWER.centre, LOWER.radius, DIAGONAL - Math.PI / 2, 2 * Math.PI - DIAGONAL, -LOWER.drop, 64);
const foot = lowerHairpin[0]!.position;
const reach = 9.1, run = [Math.cos(DIAGONAL), -Math.sin(DIAGONAL)] as const;
const back = (distance: number, height: number): VillageVec3 => [foot[0] - run[0] * distance, height, foot[2] - run[1] * distance];

const authored = [
  { ...track(9, 'channel', straight([-9.3,13.55,-9.55],[-7.5,13.15,-9.3],4), beats[0]!, [-9.7,15,-10.6], CHUTE), releasePin: true },
  station({ stop: 8, anchor: [-4.7,12.35,-8.95], badge: [-4.6,14.2,-9.6], mechanism: { kind: 'striker', travel: .45 }, beat: beats[1]!, color: CHUTE }),
  station({ stop: 7, anchor: [-.8,11.65,-8.55], badge: [-.4,13.5,-9.3], beat: beats[2]!, color: CHUTE,
    mechanism: { kind: 'tipping', pivot: [0,-.6,0], axis: [0,0,1], angle: -.22 } }),
  track(6, 'arc', upperHairpin, beats[3]!, [5.6,12.2,-7], CHUTE, { anchor: [4.65,10.55,-6.6] }),
  track(5, 'channel', straight(back(reach,9.9), back(1.1,6.85), 16), beats[4]!, [-2.6,9.9,-3.6], CHUTE, { anchor: back(5,8.1) }),
  track(4, 'helix', lowerHairpin, beats[5]!, [-11.2,6.8,1.6], CHUTE, { anchor: [-9.5,4.9,3.1] }),
  station({ stop: 3, anchor: [-4.5,4.1,4.4], badge: [-4.7,5.9,3.5], mechanism: { kind: 'striker', travel: .45 }, beat: beats[6]!, color: CHUTE }),
  station({ stop: 2, anchor: [-.9,3.55,4.85], badge: [-1.2,5.3,6.1], beat: beats[7]!, color: CHUTE,
    mechanism: { kind: 'tipping', pivot: [0,-.6,0], axis: [0,0,1], angle: -.26 } }),
  { ...track(1, 'channel', straight([2.5,3.0,5.3],[6.3,2.15,5.9],8), beats[8]!, [4.4,3.8,6.8], CHUTE, { anchor: [4.4,2.3,5.6] }), supportIndices: [3,7] },
  station({ stop: 0, anchor: [9.2,1.55,6.15], badge: [9.7,3.4,7.0], mechanism: { kind: 'receiver', travel: .12 }, beat: beats[9]!, color: CHUTE }),
];
/** Both decks are counterweighted: each dips as the marble crosses it and rights itself behind it. */
const RIGHTING = { kind: 'contact-gravity' as const, marbleMass: .02, bodyMass: .012, bodyInertia: .0012, bodyCentre: [0,-.5,0] as const,
  tripX: -.55, bearingTorque: .0002, restitution: 0, traction: .8 };
const stations = authored.map(s => s.mechanism.kind === 'tipping' ? { ...s, rollingDrive: RIGHTING } : s);
const joins: Record<number, readonly [number, number]> = { 9: [.7,.7], 8: [1,1], 7: [1,1], 6: [.55,.55], 5: [.36,.36], 4: [.7,.7], 3: [.9,.9], 2: [.9,.9], 1: [.8,.8] };
const connectors = stations.slice(0, -1).map((from, index) => {
  const [out, into] = joins[from.stop]!;
  const link = { ...connect(from, stations[index + 1]!, out, into, [0, 0], { steps: from.stop === 5 ? 16 : 32 }), refineFloor: true };
  // The snow slides under this join: it springs from the deck's own post to the trestle on the lane's far bank.
  return from.stop === 2 ? { ...link, supports: [] } : link;
});

// ---- The mountain --------------------------------------------------------------------------
/** The shelves follow the finished run: rock is cut or banked to stand `CLEAR` below the marble's centre. */
const CLEAR = 1.02;
const shelf = (ports: readonly VillagePort[], every: number): TerrainVec3[] =>
  ports.filter((_, i) => i % every === 0 || i === ports.length - 1).map(({ position: [x, y, z] }) => [x, z, y - CLEAR]);
const pass = (from: number, to: number): TerrainVec3[] => stations.filter(s => s.stop <= from && s.stop >= to).flatMap(s => {
  const link = connectors.find(c => c.from === s.stop && s.stop > to);
  const own = 'points' in s.mechanism ? shelf(s.mechanism.points, 8) : shelf([s.entry, s.exit], 1);
  return [...own, ...(link ? shelf(link.points, 12).slice(1, -1) : [])];
});
/**
 * The snow slide. Its pack waits above the lower paddle; once released it runs down this cleared lane, under
 * the run between the tipping apron and the runout, and spends itself on the open toe.
 */
export const RIDGE_SLIDE = {
  lane: [[.5,-1.6,5.95],[.75,1.2,4.35],[1.15,3.5,2.62],[1.3,5.1,1.36],[2,7.6,1.0],[2.9,10.8,.72]] as readonly TerrainVec3[],
  width: 2.1,
  /** Upper paddle, lower paddle and snow gate: the signal wire is strung over these posts. */
  wire: [[-3.3,-10.5],[-3.75,3.05],[-.75,2.75]] as readonly TerrainVec2[],
} as const;
const outline: TerrainVec2[] = [
  [-13.8,-5.8],[-13.6,-12.4],[-9.2,-15.4],[-3.4,-15.8],[2.2,-14.5],[7.4,-14.8],[12.4,-11.9],[14.5,-6.4],[13.6,-.8],[14.9,4.6],
  [13.1,10.1],[8.3,13.5],[2.6,14.8],[-3,13.4],[-8.4,14.3],[-12.7,11.1],[-14.7,5.4],[-13.3,.2],
];
const terrain: VillageTerrainSpec = {
  size: [34,34], cells: [68,68], base: .3, water: -.82, skirtDepth: 1.75, beachWidth: 1.65, outline,
  smoothLandNormals: false, rockContour: true, snowline: 13.2,
  features: [
    // The broad wedge the run is cut into, falling toward the player.
    { kind: 'crest', line: [[-9.5,-9.6,12.3],[3.2,-8.2,10.6]], grades: [.58,.9], gullies: { spacing: 3.1, depth: .5 } },
    // The summit tooth at the back left, a second lower tooth, then the sharp spur down the right.
    { kind: 'crest', line: [[-12.6,-7.6,6.4],[-10.1,-11,14.8],[-6.6,-12,21],[-3.7,-11.8,15.4],[-1,-12.1,17.6],[2.2,-11.6,12.4]], grades: [1.5,2.1], gullies: { spacing: 2.3, depth: 2.1 } },
    { kind: 'crest', line: [[-8.6,-11.6,19.6],[-6.7,-12,27],[-5,-12,20.4]], grades: [2.5,2.7], gullies: { spacing: 1.5, depth: 1.3 } },
    { kind: 'crest', line: [[2.2,-11.6,12.4],[5,-11.4,12.8],[8.4,-9.4,9],[10.3,-5.8,7.8],[11.4,-2,3.8],[11.8,.6,1.2]], grades: [1.35,1.7], gullies: { spacing: 2.1, depth: 1.2 } },
    // Rock ribs stand out of the face between the passes and shelter the houses from the slide.
    { kind: 'crest', line: [[-6.9,-8,12.5],[-6.2,-5.6,10.8],[-6.4,-3.4,8.4]], grades: [1.5,1], gullies: { spacing: .9, depth: .5 } },
    { kind: 'crest', line: [[-1.6,-7.6,12],[-2.2,-5.2,10.7]], grades: [1.3,1.1], gullies: { spacing: .8, depth: .5 } },
    { kind: 'crest', line: [[-3.6,-2.4,8.2],[-3.4,-.2,6.9],[-2.5,1.9,5.3]], grades: [1.4,.9], gullies: { spacing: .9, depth: .45 } },
    { kind: 'crest', line: [[3.6,-3.6,9.4],[3.9,-.6,7.5],[3.5,2.9,4.7]], grades: [1,1.6], gullies: { spacing: .95, depth: .5 } },
    { kind: 'bench', line: pass(9,6), width: 1.7, skirt: 1.05 },
    { kind: 'bench', line: pass(5,5), width: 1.7, skirt: 1.05 },
    { kind: 'bench', line: pass(4,0), width: 1.8, skirt: 1.15 },
    { kind: 'bench', line: RIDGE_SLIDE.lane, width: RIDGE_SLIDE.width, skirt: .8 },
  ],
  palette: { grass: 0x71836f, grassAlt: 0x8d9a7c, shore: 0xb9b7a4, rock: 0x66788a, cliff: 0x51606f, water: 0x52798a },
};
const { at } = groundOf(terrain);

// ---- Settlement ----------------------------------------------------------------------------
type Lot = readonly [model: string, x: number, z: number, yaw: number, scale: number];
const lots: readonly Lot[] = [
  // The refuge and its mast hold the right-hand face; the open slope beside them is the slide's.
  ['refuge-hut', 6.9, -1.0, -.28, 1.06],
  ['weather-mast', 7.1, -7.3, .2, .92],
  ['ochre-chalet', 9.2, 1.9, -.34, .92],
  ['rust-chalet', 5.4, 2.4, -.12, .92],
  // Low sheds and homes on cut pads at the foot, left of the toe the snow keeps clear.
  ['slide-shed', -4.1, 9.3, .16, .92],
  ['rust-chalet', -5.5, 12.0, .10, .84],
  ['ochre-chalet', -11.4, 7.0, .52, .86],
  ['slate-chalet', 8.4, 10.5, -.22, .92],
  ['rust-chalet', 11.0, 8.7, -.42, .86],
  ['slide-breaker', 5.9, 9.0, .18, .82],
  ['timber-yard', -1.5, 11.9, .10, .74],
  ['sledge', -1.3, 8.3, .3, .92],
  ['sledge', 8.9, 4.2, -.5, .84],
  // Fences lean into the outside of both bends and above the lower pass.
  ['snow-fence', 5.9, -4.6, Math.PI + .1, .70],
  ['snow-fence', -4.4, .9, Math.PI + .25, .84],
  ['snow-fence', -4.2, -6.2, Math.PI + .12, .92],
  ['slate-outcrop', -7.5, 1.7, .3, .86],
  ['slate-outcrop', 2.6, -6.6, -.2, .72],
  // Red-flagged poles mark the run for whoever digs it out; two wardens keep watch over the slide.
  ['marker-pole', -9.0, -6.9, .2, 1], ['marker-pole', -6.6, -6.7, -.1, .9], ['marker-pole', .3, -6.3, .1, .9], ['marker-pole', -7.4, -3.6, .2, 1],
  ['marker-pole', -2.3, 2.7, .1, .9], ['marker-pole', -6.9, 6.3, .15, .95], ['marker-pole', 8.1, 7.6, -.1, .95], ['marker-pole', 7.3, 4.0, -.2, .9],
  ['ridge-warden', 4.1, 7.0, -.7, 1.1], ['ridge-warden', -3.4, 6.6, .3, 1.1],
  // Walkers have built a cairn on the bare high shoulder and strung flags from it.
  ['flag-cairn', -10.6, -4.0, -.12, 1.15],
  // Spruce hold the lee edge only.
  ['snow-spruce', 11.9, 5.0, 0, .92], ['snow-spruce', 11.3, 3.2, .4, .84], ['snow-spruce', 9.8, -.9, .2, 1.05],
  ['snow-spruce', 10.0, -3.7, .7, .84], ['snow-spruce', 12.2, 6.8, .3, .74],
  ['snow-spruce', 5.6, 12.0, .1, .82],
];
/** Half extents of each levelled lot, including overhanging roofs. Fences, rocks and trees have footings deep enough for the bare slope. */
const yards: Readonly<Partial<Record<string, readonly [number, number]>>> = {
  'refuge-hut': [1.45,1.30], 'weather-mast': [.6,.6], 'ochre-chalet': [1,.9], 'rust-chalet': [1,.9], 'slate-chalet': [1,.9], 'slide-shed': [1.6,.9],
  'slide-breaker': [1.2,.9], 'timber-yard': [1.05,.65], 'ridge-warden': [.6,.9], sledge: [.8,.35],
};
const yardOf = (x: number, z: number, yaw: number, halfX: number, halfZ: number) => ({
  outline: ([[-halfX,-halfZ],[halfX,-halfZ],[halfX,halfZ],[-halfX,halfZ]] as const)
    .map(([u, w]): TerrainVec2 => [x + u * Math.cos(yaw) + w * Math.sin(yaw), z - u * Math.sin(yaw) + w * Math.cos(yaw)]),
  height: at(x, z), apron: .55,
});
const flatYards = lots.flatMap(([model, x, z, yaw, size]) => {
  const yard = yards[model]; if (!yard) return [];
  return [yardOf(x, z, yaw, size * yard[0] + .5, size * yard[1] + .5)];
});
const HOUSE: VillageVec3 = [-8.3, at(-8.3, 9.4), 9.4];
const cinematicTerrain: VillageTerrainSpec = { ...terrain, buildingPads: [...flatYards, yardOf(HOUSE[0], HOUSE[2], .25, 1.5, 1.4)] };
const ground = groundOf(cinematicTerrain).at;
const scenery = lots.map(([model, x, z, yaw, size]) => piece(model, [x, ground(x, z), z], yaw, size));

/** The pale scar the avalanches keep clear, surveyed along the run for the ground's own paint. */
export const RIDGE_SCAR: readonly TerrainVec2[] = [...pass(9,6).filter((_, i) => i % 3 === 0), ...pass(5,5).filter((_, i, all) => i === 0 || i === all.length - 1), ...pass(4,0).filter((_, i) => i % 4 === 0)]
  .map(([x, z]) => [x, z]);

export const WINDWARD_RIDGE: VillageScenePlan = {
  chapter: 8, construction: 'rise', terrain, cinematicTerrain,
  scenery, workshop: workshopSite({ position: HOUSE, yaw: .25, scale: .8 }, [-9.5,HOUSE[1] + 3.2,8.6], { from: 4, to: 3 }), rewards: [],
  overviewRun: true,
  overview: [piece('refuge-hut', [6.5,at(6.5,-1.6),-1.6], -.28, 1.06), piece('weather-mast', [7.1,at(7.1,-7.3),-7.3], .2, .8), piece('rust-chalet', [-5.6,at(-5.6,9.8),9.8], .1, 1.2)],
  plan: { chapter: 8, profile: 'steel', stations, connectors, camera: shots([0,5,0],[
    { at: 3.9, target: [-4,11,-8], radius: 31 }, { at: 7.9, target: [2,9,-6], radius: 29 },
    { at: 12.7, target: [-4,7,-2], radius: 34 }, { at: 16.5, target: [-5,5,3], radius: 36 },
    { at: 20.5, target: [4,3,5.5], radius: 33 },
  ]) },
};
