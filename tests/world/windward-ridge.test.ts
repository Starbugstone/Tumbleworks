import { MeshBasicMaterial, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { Avalanche, GATE_DELAY, GATE_FALL } from '../../src/view/avalanche';
import { WorldKitAssets } from '../../src/view/world-kit';
import { VillageCinematic } from '../../src/world/village-cinematic';
import { compileTerrain, terrainFieldHeight, terrainHeightAt, type VillageTerrainSpec } from '../../src/world/village-terrain';
import { RIDGE_SLIDE, WINDWARD_RIDGE } from '../../src/world/villages/windward-ridge';

const route = new VillageCinematic(WINDWARD_RIDGE.plan), terrain = compileTerrain(WINDWARD_RIDGE.cinematicTerrain!);
const ground = (x: number, z: number) => terrainHeightAt(terrain, x, z);
const knock = (stop: number) => route.contacts.find(contact => contact.stop === stop)!.contact;
const material = new MeshBasicMaterial();
const slide = () => new Avalanche({ warning: knock(8), release: knock(3) }, ground, material);
/** The film second at which the marble is nearest the middle of the snow's lane on the lower pass. */
const crossing = (() => {
  const p = new Vector3(); let best = Infinity, at = 0;
  for (let t = knock(3); t < route.duration; t += 1 / 120) { route.sample(t, p); const gap = Math.hypot(p.x - 1.27, p.z - 5); if (gap < best) { best = gap; at = t; } }
  return at;
})();

it('sends the summit warning down the wire ahead of the marble, and drops the gate only on the second knock', () => {
  const snow = slide(), runner = new Vector3(), low = RIDGE_SLIDE.wire[1]!;
  snow.runnerAt(knock(8), runner); const start = runner.clone();
  snow.runnerAt(knock(3) - .35, runner);
  expect(runner.distanceTo(start)).toBeGreaterThan(8);
  expect(Math.hypot(runner.x - low[0], runner.z - low[1])).toBeLessThan(.8);
  expect(snow.opened).toBeCloseTo(knock(3) + GATE_DELAY, 9);
  const before = new Vector3(), after = new Vector3();
  snow.chunks.forEach((_, i) => {
    snow.chunkAt(i, 0, before); snow.chunkAt(i, snow.opened, after); expect(after.toArray()).toEqual(before.toArray());
  });
  // The leaf is down before the front rolls over it: the crossing audit covers the rest of the fall.
  expect(GATE_FALL).toBeLessThan(.4);
});

it('carries the front of the slide under the run while the marble is still on the crossing', () => {
  const snow = slide(), p = new Vector3(), under = snow.chunks.map((_, i) => {
    for (let t = snow.opened; t < snow.settled; t += 1 / 60) { snow.chunkAt(i, t, p); if (p.z > 4.6) return t; }
    return Infinity;
  });
  expect(Math.max(...under)).toBeLessThan(snow.settled);
  expect(Math.abs(Math.min(...under) - crossing)).toBeLessThan(.6);
  expect(under.filter(t => Math.abs(t - crossing) < 1).length).toBeGreaterThan(20);
  // It is spent on the toe inside the film, still on land.
  expect(snow.settled).toBeLessThan(route.duration);
  snow.chunks.forEach((chunk, i) => { snow.chunkAt(i, snow.settled, p); expect(p.y - ground(p.x, p.z)!).toBeLessThan(chunk.radius + .5); });
});

it('never brings a lump of snow near the marble or into the ground', () => {
  const snow = slide(), p = new Vector3(), marble = new Vector3();
  for (let t = snow.opened; t <= route.duration; t += 1 / 60) {
    route.sample(t, marble);
    snow.chunks.forEach((chunk, i) => {
      snow.chunkAt(i, t, p);
      expect(p.distanceTo(marble), `chunk ${i} at ${t}`).toBeGreaterThan(chunk.radius + .3);
      expect(p.y - ground(p.x, p.z)!, `chunk ${i} at ${t}`).toBeGreaterThan(chunk.radius * .9);
    });
  }
});

it('poses the same slide for a film time however the film was sought, as parts and as one drawn mesh', () => {
  const played = slide(), sought = slide(), geometry = played.bake(), other = sought.bake();
  for (let t = 0; t <= 11; t += .25) played.pose(t);
  sought.pose(route.duration); sought.pose(2); sought.pose(11);
  expect(other.getAttribute('position').array).toEqual(geometry.getAttribute('position').array);
  const box = played.sweep.clone().expandByScalar(1e-6), v = new Vector3(), position = geometry.getAttribute('position');
  for (const t of [0, 5, 9.5, 10.3, 11, 12, route.duration]) {
    played.pose(t);
    for (let i = 0; i < position.count; i++) expect(box.containsPoint(v.fromBufferAttribute(position, i)), `culling bounds at ${t}`).toBe(true);
  }
  geometry.dispose(); other.dispose();
});

it('refuses a slide whose warning does not come first', () => {
  expect(() => new Avalanche({ warning: 5, release: 5 }, ground, material)).toThrow(/warning/);
});

it('keeps the slide lane and the toe clear of everything that was built', () => {
  const kit = new WorldKitAssets(true), snow = slide(), p = new Vector3(), q = new Vector3();
  const built = WINDWARD_RIDGE.scenery.map(piece => {
    const model = kit.model(piece.model, material); model.position.fromArray(piece.position); model.rotation.y = piece.yaw; model.scale.setScalar(piece.scale); model.updateMatrixWorld(true);
    const local: Vector3[] = []; model.traverse(part => {
      const position = (part as { geometry?: { getAttribute(name: string): { count: number } } }).geometry?.getAttribute('position'); if (!position) return;
      for (let i = 0; i < position.count; i++) local.push(new Vector3().fromBufferAttribute(position as never, i).applyMatrix4(part.matrixWorld));
    });
    return { name: `${piece.model} at ${piece.position}`, local };
  });
  for (let t = snow.opened; t <= snow.settled; t += .1) snow.chunks.forEach((chunk, i) => {
    snow.chunkAt(i, t, p);
    for (const { name, local } of built) for (const point of local) if (q.copy(point).sub(p).lengthSq() < chunk.radius ** 2) throw new Error(`${name} is hit by chunk ${i} at ${t}`);
  });
  kit.dispose();
}, 30000);

it('stands far taller than any other village, on one lopsided wedge', () => {
  const heights = Array.from(terrain.heights), summit = Math.max(...heights), index = heights.indexOf(summit);
  const x = terrain.originX + index % (terrain.columns + 1) * terrain.cellWidth, z = terrain.originZ + Math.floor(index / (terrain.columns + 1)) * terrain.cellDepth;
  expect(summit).toBeGreaterThan(20); expect(x).toBeLessThan(-4); expect(z).toBeLessThan(-9);
  const right = Math.max(...heights.filter((_, i) => terrain.originX + i % (terrain.columns + 1) * terrain.cellWidth > 3));
  expect(right).toBeGreaterThan(8); expect(right).toBeLessThan(summit * .7);
});

const flat: VillageTerrainSpec = {
  size: [16, 16], cells: [32, 32], base: 1, water: 0, skirtDepth: 2, outline: [[-7, -7], [7, -7], [7, 7], [-7, 7]], features: [],
  palette: { grass: 0x789773, grassAlt: 0x819f7b, rock: 0x777466, shore: 0xb1a077, water: 0x739eaa, cliff: 0x6c7061 },
};
it('raises a crest that falls away at its own grade on each side, and cuts or banks a level bench along a line', () => {
  const crest: VillageTerrainSpec = { ...flat, features: [{ kind: 'crest', line: [[-4, 0, 5], [4, 0, 5]], grades: [2, 1] }] };
  expect(terrainFieldHeight(crest, 0, 0)).toBeCloseTo(5, 6);
  const [a, b] = [terrainFieldHeight(crest, 0, 1), terrainFieldHeight(crest, 0, -1)].sort((x, y) => x - y);
  expect(a).toBeCloseTo(3, 6); expect(b).toBeCloseTo(4, 6);
  expect(terrainFieldHeight(crest, 0, 6)).toBeGreaterThanOrEqual(1);
  const bench: VillageTerrainSpec = { ...crest, features: [...crest.features, { kind: 'bench', line: [[-4, 1, 2.5], [4, 1, 2.5]], width: 1, skirt: .5 }] };
  for (const z of [.6, 1, 1.4]) expect(terrainFieldHeight(bench, 0, z)).toBeCloseTo(2.5, 6);
  expect(terrainFieldHeight(bench, 0, -1)).toBeCloseTo(terrainFieldHeight(crest, 0, -1), 6);
});

it('compiles crests and benches row by row to exactly the height of the field', () => {
  const spec = WINDWARD_RIDGE.cinematicTerrain!;
  expect(terrain.heights).toEqual(Float32Array.from(terrain.heights, (_, i) => terrainFieldHeight(spec,
    terrain.originX + i % (terrain.columns + 1) * terrain.cellWidth, terrain.originZ + Math.floor(i / (terrain.columns + 1)) * terrain.cellDepth)));
});

it('rejects a crest or bench that cannot be surveyed', () => {
  const build = (feature: VillageTerrainSpec['features'][number]) => () => compileTerrain({ ...flat, features: [feature] });
  expect(build({ kind: 'crest', line: [[0, 0, 5]], grades: [1, 1] })).toThrow();
  expect(build({ kind: 'crest', line: [[0, 0, 5], [1, 0, 5]], grades: [0, 1] })).toThrow();
  expect(build({ kind: 'bench', line: [[0, 0, 5], [1, 0, 5]], width: 0, skirt: 1 })).toThrow();
});
