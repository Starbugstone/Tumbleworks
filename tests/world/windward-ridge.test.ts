import { Box3, type BufferAttribute, type BufferGeometry, type InstancedMesh, type Material, Mesh, MeshBasicMaterial, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { Avalanche, GATE_DELAY, GATE_FALL } from '../../src/view/avalanche';
import { WorldKitAssets } from '../../src/view/world-kit';
import { VillageCinematic } from '../../src/world/village-cinematic';
import { compileTerrain, terrainFieldHeight, terrainHeightAt, type VillageTerrainSpec } from '../../src/world/village-terrain';
import { cinematicWorld } from './cinematic-world-fixture';
import { appendMeshTriangles, surfaceTriangles, type SurfaceTriangle } from './surface-overlap';
import { triangleCrossing } from './village-geometry';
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

const massOf = (snow: Avalanche) => (snow.group.getObjectByName('village-snow-mass') as Mesh).geometry.getAttribute('position');

it('runs one unbroken mass under the last pass while the marble is on it, and leaves the chute bare behind a heap', () => {
  const snow = slide(), mass = massOf(snow), columns = 15, rows = mass.count / columns, v = new Vector3(), before = new Vector3();
  let under = Infinity, high = 0;
  for (let t = snow.opened; t <= snow.settled + 1 / 60; t += 1 / 60) {
    snow.pose(t);
    if (under === Infinity && snow.frontAt(t) > 6.7) under = t;
    // Rows never overtake one another, so the surface cannot fold through itself.
    for (let i = 1; i < rows; i++) {
      v.fromBufferAttribute(mass, i * columns + 7); before.fromBufferAttribute(mass, (i - 1) * columns + 7);
      expect(v.z, `row ${i} at ${t}`).toBeGreaterThan(before.z - .002);
    }
  }
  expect(Math.abs(under - crossing)).toBeLessThan(.5);
  expect(snow.settled).toBeLessThan(route.duration - 1);
  for (let i = 0; i < mass.count; i++) {
    v.fromBufferAttribute(mass, i); expect(v.z, 'snow left in the chute').toBeGreaterThan(5.6);
    high = Math.max(high, v.y - ground(v.x, v.z)!);
  }
  expect(high).toBeGreaterThan(1);
});

it('gathers speed on the steep and stops without a jolt', () => {
  const snow = slide(), speed = (t: number) => (snow.frontAt(t + .02) - snow.frontAt(t - .02)) / .04;
  expect(speed(snow.opened + .1)).toBeLessThan(speed(snow.opened + .5)); expect(speed(snow.opened + .5)).toBeLessThan(speed(snow.opened + 1.1));
  expect(speed(snow.settled - .6)).toBeLessThan(.6); expect(speed(snow.settled)).toBe(0);
});

it('never brings the snow near the marble or into the ground', () => {
  const snow = slide(), mass = massOf(snow), p = new Vector3(), marble = new Vector3();
  for (let t = snow.opened; t <= route.duration; t += 1 / 60) {
    snow.pose(t); route.sample(t, marble);
    for (let i = 0; i < mass.count; i++) {
      p.fromBufferAttribute(mass, i);
      if (p.distanceTo(marble) < .3 + .3) throw new Error(`the mass meets the marble at ${t}`);
      if (p.y - ground(p.x, p.z)! < .03) throw new Error(`the mass sinks into the ground at ${t}`);
    }
    snow.chunks.forEach((chunk, i) => {
      snow.chunkAt(i, t, p);
      if (p.distanceTo(marble) < chunk.radius + .3) throw new Error(`block ${i} meets the marble at ${t}`);
      if (p.y - ground(p.x, p.z)! < chunk.radius * .9) throw new Error(`block ${i} sinks into the ground at ${t}`);
    });
  }
}, 20000);

// The whole effect is one mover, so the hardware audit never compares its parts with each other.
it('keeps the gate leaf and the signal runner clear of the mass and of every single block, from rest to the end of the film', () => {
  const snow = slide(), part = (name: string) => snow.group.getObjectByName(name) as Mesh, hits = new Map<string, string>();
  const solids = [part('village-snow-gate'), part('village-signal-runner')], bodies = [part('village-snow-mass'), ...snow.chunks.map((_, i) => part(`village-snow-${i}`))];
  const times = new Set([0, knock(8), knock(3), snow.opened, snow.opened + GATE_FALL, snow.settled, route.duration]), reach = new Box3(), bounds = new Box3();
  for (let t = knock(3) - .1; t <= snow.settled + .1; t += 1 / 120) times.add(t);
  let compared = 0;
  for (const t of times) {
    snow.pose(t); snow.group.updateMatrixWorld(true);
    for (const solid of solids) {
      const faces = surfaceTriangles(solid); reach.makeEmpty(); for (const face of faces) reach.union(face.bounds);
      for (const body of bodies) {
        if (body !== bodies[0] && !bounds.copy(body.geometry.boundingBox ?? (body.geometry.computeBoundingBox(), body.geometry.boundingBox!)).applyMatrix4(body.matrixWorld).intersectsBox(reach)) continue;
        const others: SurfaceTriangle[] = []; appendMeshTriangles(body, others); compared++;
        for (const other of others) if (other.bounds.intersectsBox(reach)) for (const face of faces) if (triangleCrossing(face, other)) {
          const key = `${solid.name} through ${body.name}`; if (!hits.has(key)) hits.set(key, `${key} at ${t.toFixed(4)}`);
        }
      }
    }
  }
  expect(compared).toBeGreaterThan(times.size * 2);
  expect([...hits.values()]).toEqual([]);
}, 60000);

it.each([false, true])('releases every geometry, material and instance buffer of the slide with its scene (separate parts: %s)', separate => {
  const world = cinematicWorld(8, separate), left = new Set<string>();
  const watch = (name: string, owner: BufferGeometry | Material | InstancedMesh) => { left.add(name); (owner as BufferGeometry).addEventListener('dispose', () => left.delete(name)); };
  world.world.scene.getObjectByName('village-2-avalanche')!.traverse(part => {
    if (!(part instanceof Mesh)) return;
    watch(`${part.name} geometry`, part.geometry); watch(`${part.name} material`, part.material as Material);
    if ('isInstancedMesh' in part) watch(`${part.name} instances`, part as InstancedMesh);
  });
  expect(left.has('village-powder instances')).toBe(true);
  world.dispose(); expect([...left]).toEqual([]);
});

it('raises powder that swells and thins away, clear of the run and never between the camera and the marble', () => {
  const world = cinematicWorld(8), snow = slide(), { powder } = snow, puff = new Vector3(), marble = new Vector3(), sight = new Vector3(), away = new Vector3();
  const run = WINDWARD_RIDGE.plan.stations.flatMap(s => 'points' in s.mechanism ? s.mechanism.points : [s.entry, s.exit]).concat(WINDWARD_RIDGE.plan.connectors.flatMap(c => c.points)).map(p => new Vector3(...p.position));
  const largest = Array.from({ length: powder.count }, () => 0); let last = 0;
  try {
    for (const [width, height] of [[375, 690], [1280, 800]] as const) {
      world.resize(width, height);
      for (let t = snow.opened; t <= route.duration; t += 1 / 30) {
        world.world.film(t); route.sample(t, marble);
        const eye = world.world.camera.position, reach = sight.copy(marble).sub(eye).length(); sight.normalize();
        for (let i = 0; i < powder.count; i++) {
          const radius = powder.puffAt(i, t, puff); if (!radius) continue;
          largest[i] = Math.max(largest[i]!, radius); last = Math.max(last, t);
          for (const port of run) if (puff.distanceTo(port) < radius + .45) throw new Error(`puff ${i} touches the run at ${t.toFixed(2)}: ${puff.toArray().map(n => n.toFixed(2))} r ${radius.toFixed(2)}`);
          const along = away.copy(puff).sub(eye).dot(sight), miss = away.addScaledVector(sight, -along).length();
          if (along < reach && miss < radius + .3) throw new Error(`puff ${i} veils the marble at ${t.toFixed(2)}`);
        }
      }
    }
  } finally { world.dispose(); }
  expect(Math.min(...largest)).toBeGreaterThan(.3); expect(last).toBeLessThan(route.duration - .5);
}, 30000);

it('draws no powder on the map, before the release, after it has settled or with reduced motion', () => {
  const snow = slide(), { mesh } = snow.powder;
  for (const t of [0, snow.opened, route.duration]) { snow.pose(t); expect(mesh.visible).toBe(false); }
  snow.pose(snow.opened + 1); expect(mesh.visible).toBe(true); expect(mesh.count).toBeGreaterThan(3);
  snow.pose(snow.opened + 1, true); expect(mesh.visible).toBe(false);
});

it('sends nothing to the graphics card while it rests, and only the runner before the release', () => {
  const snow = slide(), position = snow.bake().getAttribute('position') as BufferAttribute;
  position.clearUpdateRanges(); let { version } = position;
  snow.pose(0); snow.pose(.5); expect(position.version).toBe(version);
  snow.pose(knock(8) + 1); expect(position.version).toBeGreaterThan(version);
  expect(position.updateRanges.reduce((sum, range) => sum + range.count, 0)).toBeLessThan(600);
  snow.pose(snow.settled); ({ version } = position); snow.pose(route.duration); expect(position.version).toBe(version);
});

it('poses the same slide for a film time however the film was sought, as parts and as one drawn mesh', () => {
  const played = slide(), sought = slide(), parts = slide(), geometry = played.bake(), other = sought.bake();
  for (let t = 0; t <= 10.6; t += .25) played.pose(t);
  played.pose(10.6); sought.pose(route.duration); sought.pose(2); sought.pose(10.6); parts.pose(10.6);
  expect(other.getAttribute('position').array).toEqual(geometry.getAttribute('position').array);
  expect(sought.powder.mesh.instanceMatrix.array).toEqual(played.powder.mesh.instanceMatrix.array);
  const mass = massOf(parts); expect(geometry.getAttribute('position').array.slice(0, mass.array.length)).toEqual(mass.array);
  const box = played.sweep.clone().expandByScalar(1e-6), v = new Vector3(), position = geometry.getAttribute('position');
  for (const t of [0, 5, 9.5, 10.3, 11, 12, route.duration]) {
    played.pose(t);
    for (let i = 0; i < position.count; i++) if (!box.containsPoint(v.fromBufferAttribute(position, i))) throw new Error(`outside the culling bounds at ${t}`);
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
