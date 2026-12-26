import { afterAll, beforeAll, expect, it } from 'vitest';
import { Box3, Matrix4, Mesh, MeshBasicMaterial, Ray, Vector3, type Object3D } from 'three';
import { miniatureLand } from '../../src/view/island-miniature';
import { starwatchDial } from '../../src/view/starwatch-star';
import { WorldKitAssets } from '../../src/view/world-kit';
import { STAR, starPoint } from '../../src/world/starwatch-star';
import type { VillageCinematic } from '../../src/world/village-cinematic';
import { VILLAGE_SCENE_PLANS, villageScenePlan } from '../../src/world/village-plans';
import { builtChapter } from './built-chapter';
import { cinematicWorld } from './cinematic-world-fixture';
import { surfaceTriangles, type SurfaceTriangle } from './surface-overlap';
import { trackCrossings, visible } from './village-geometry';

const STOPS = Array.from({ length: 10 }, (_, stop) => stop);
let f: ReturnType<typeof cinematicWorld>, route: VillageCinematic;
beforeAll(() => { f = cinematicWorld(9, true); route = f.machine.route as VillageCinematic; });
afterAll(() => f.dispose());
const named = (name: string): Object3D => {
  const found = f.world.scene.getObjectByName(name);
  if (!found) throw new Error(`Starwatch Terrace has no ${name}`);
  return found;
};

it('names only moving parts it really has', () => {
  for (const { moverIds } of route.contacts) for (const id of moverIds) expect(() => named(id)).not.toThrow();
});

it('adds exactly one star point for each stop built, and none before the first', () => {
  try {
    for (const built of [0, 1, 2, 5, 9, 10]) {
      f.world.update(builtChapter(9, built), false);
      expect(STOPS.filter(stop => visible(named(`star-point-${stop}`))), `${built} stops built`).toEqual(STOPS.slice(0, built));
    }
  } finally { f.world.update(builtChapter(9), false); }
});

// Solids of the terrace by name. The dial is the coping, the causeway with its kerbs, and the hub.
type Solid = readonly [name: string, faces: readonly SurfaceTriangle[]];
const solid = (name: string, root: Object3D): Solid => [name, surfaceTriangles(root)];
let dial: Solid, stars: Solid[], timbers: Solid[];
beforeAll(() => {
  f.machine.apply(0);
  dial = solid('dial', new Mesh(starwatchDial()));
  stars = STOPS.map(stop => solid(`star-point-${stop}`, named(`star-point-${stop}`)));
  timbers = STOPS.map(stop => solid(`village-foundation-${stop}`, named(`village-foundation-${stop}`)));
});
const touching = new Map<string, number>();
/** Pairs of solids whose faces pass through each other. Nothing here moves, so each pair is measured once. */
function crossings(first: readonly Solid[], second: readonly Solid[]): string[] {
  const found: string[] = [];
  for (const [a, surface] of first) for (const [b, other] of second) {
    if (a === b) continue;
    const key = [a, b].sort().join(' through ');
    if (!touching.has(key)) touching.set(key, trackCrossings(surface, other).length);
    if (touching.get(key)) found.push(`${key}: ${touching.get(key)}`);
  }
  return [...new Set(found)];
}
/** Crossing faces miss a part that is swallowed whole, such as a stud inside a kerb. */
function swallowed([name, faces]: Solid): string[] {
  const down = new Vector3(0, -1, 0), hit = new Vector3(), roof = dial[1].filter(face => face.normal.y > .5);
  return faces.flatMap(({ a, b, c }) => [a, b, c]).filter(p => {
    const ray = new Ray(new Vector3(p.x, 9, p.z), down);
    return roof.some(face => p.x >= face.bounds.min.x && p.x <= face.bounds.max.x && p.z >= face.bounds.min.z && p.z <= face.bounds.max.z
      && ray.intersectTriangle(face.a, face.b, face.c, false, hit) && hit.y > p.y + .002);
  }).map(p => `${name} at ${p.toArray().map(v => v.toFixed(2)).join()}`);
}

it.each([...STOPS, 10])('keeps star points, studs, dial and waiting timbers out of each other with %i stops built', built => {
  try {
    f.world.update(builtChapter(9, built), false);
    const standing = stars.filter(([name]) => visible(named(name))), waiting = timbers.filter(([name]) => visible(named(name)));
    expect(standing).toHaveLength(built);
    expect(waiting).toHaveLength(10 - built);
    expect([...crossings([...standing, ...waiting], [dial, ...standing, ...waiting]), ...standing.flatMap(swallowed)]).toEqual([]);
  } finally { f.world.update(builtChapter(9), false); }
});

it('keeps the star, the dial, the scenery and the machine from passing through one another', () => {
  const plan = villageScenePlan(9), kit = new WorldKitAssets(true), material = new MeshBasicMaterial();
  const scenery = [{ ...plan.workshop.house, model: 'house-a' }, ...plan.scenery].map((piece, i): Solid => {
    const model = kit.model(piece.model, material);
    model.position.fromArray(piece.position); model.rotation.y = piece.yaw; model.scale.setScalar(piece.scale);
    return solid(`${piece.model} ${i}`, model);
  });
  const machine: Solid[] = [];
  f.machine.root.traverse(part => {
    if (part instanceof Mesh && !part.name.startsWith('star-point')) machine.push([`${part.name} ${machine.length}`, surfaceTriangles(part).filter(face => face.mesh === part)]);
  });
  expect(scenery.length).toBeGreaterThan(40);
  expect(machine.length).toBeGreaterThan(60);
  expect(crossings(stars, [...scenery, ...machine])).toEqual([]);
  expect(crossings(scenery, [dial, ...scenery, ...machine, ...timbers])).toEqual([]);
  // The piers of the road inward are footed in the causeway and the hub, as the receiver's post is.
  expect(crossings([dial], machine.filter(([name]) => !/^village-support-[1-4]-|^village-stop-0-static-Cylinder/.test(name)))).toEqual([]);
  material.dispose();
});

it('spreads ten separate points evenly round the socket and closes on the longest, due north', () => {
  const bearings = STOPS.map(stop => ((starPoint(stop).bearing % 360) + 360) % 360).sort((a, b) => a - b);
  bearings.forEach((bearing, i) => expect(bearing).toBeCloseTo(18 + 36 * i, 9));
  expect(starPoint(9).bearing % 360).toBe(90);
  for (const stop of STOPS.slice(0, 9)) expect(starPoint(9).tip).toBeGreaterThan(starPoint(stop).tip);
  for (const stop of STOPS) {
    const box = new Box3().setFromObject(named(`star-point-${stop}`)), reach = starPoint(stop).tip;
    // Each point stands on the pool floor and stays inside the water.
    expect(box.min.y).toBeLessThan(STAR.water);
    for (const [x, z] of [[box.min.x, box.min.z], [box.max.x, box.max.z]] as const)
      expect(Math.max(Math.abs(x - STAR.centre[0]), Math.abs(z - STAR.centre[1]))).toBeLessThanOrEqual(reach + .1);
    expect(reach).toBeLessThan(STAR.pool - .3);
  }
});

it('carries the marble on the pointer itself, at one steady pace, from the rim to the tongue', () => {
  const pointer = f.machine.plan.stations.find(station => station.stop === 4)!;
  const middle = (time: number) => {
    const local = new Vector3(), pose = new Matrix4();
    route.sample(time, local); route.carrierPose(4, time, pose);
    return local.applyMatrix4(pose.invert());
  };
  const swing = route.phases.find(phase => phase.kind === 'deck' && Math.abs(middle((phase.start + phase.end) / 2).z) < .01 && Math.abs(middle((phase.start + phase.end) / 2).x) < 1)!;
  expect(pointer.mechanism.kind).toBe('turntable');
  expect(swing.end - swing.start).toBeGreaterThan(1);
  const here = new Vector3(), next = new Vector3(), dt = 1 / 240;
  for (let t = swing.start + dt; t < swing.end - 2 * dt; t += 1 / 120) {
    const local = middle(t);
    expect(Math.abs(local.z), `across the deck at ${t}`).toBeLessThan(.002);
    expect(Math.abs(local.y), `off the deck at ${t}`).toBeLessThan(.002);
    expect(Math.abs(local.x), `along the deck at ${t}`).toBeLessThan(.8);
    route.sample(t, here); route.sample(t + dt, next);
    expect(here.distanceTo(next) / dt, `pace at ${t}`).toBeGreaterThan(3);
    expect(here.distanceTo(next) / dt, `pace at ${t}`).toBeLessThan(3.4);
  }
  const before = new Matrix4(), after = new Matrix4();
  route.carrierPose(4, swing.start, before); route.carrierPose(4, swing.end, after);
  const facing = (pose: Matrix4) => new Vector3(1, 0, 0).transformDirection(pose);
  expect(facing(before).angleTo(facing(after)) * 180 / Math.PI).toBeCloseTo(114, 0);
});

it('leaves the socket empty until the marble comes to rest as the centre of the star', () => {
  const end = new Vector3(), at = new Vector3();
  route.sample(route.duration, end);
  expect(Math.hypot(end.x - STAR.centre[0], end.z - STAR.centre[1])).toBeLessThan(.001);
  const socket = new Box3().setFromObject(named('star-socket'));
  expect(Math.hypot((socket.min.x + socket.max.x) / 2 - end.x, (socket.min.z + socket.max.z) / 2 - end.z)).toBeLessThan(.15);
  // The claws rise beside the marble and stay below its crown, so it is seen from above.
  expect(socket.max.y).toBeGreaterThan(end.y);
  expect(socket.max.y).toBeLessThan(end.y + .6);
  for (let t = 0; t < route.phases.at(-1)!.start - 2; t += .1) {
    route.sample(t, at);
    expect(Math.hypot(at.x - end.x, at.z - end.z), `socket occupied at ${t}`).toBeGreaterThan(1.6);
  }
});

it('keeps every map pin a full touch target apart at the upright phone', () => {
  const pins = f.world.targets();
  expect(pins).toHaveLength(10);
  pins.forEach((a, i) => pins.slice(i + 1).forEach((b, j) => expect(Math.hypot(a.x - b.x, a.y - b.y), `pins ${i} and ${i + 1 + j}`).toBeGreaterThanOrEqual(44)));
});

// An outline drawn the other way round left this island's miniature culled: buildings floated on open sea.
it.each(VILLAGE_SCENE_PLANS)('turns the chart miniature of chapter $chapter towards the viewer', scene => {
  const land = miniatureLand(scene.cinematicTerrain ?? scene.terrain), p = land.getAttribute('position');
  const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
  let up = 0, down = 0;
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1).sub(a); c.fromBufferAttribute(p, i + 2).sub(a);
    const area = b.cross(c).y;
    if (area > 0) up += area; else down -= area;
  }
  land.dispose();
  expect(up).toBeGreaterThan(down * 20);
});
