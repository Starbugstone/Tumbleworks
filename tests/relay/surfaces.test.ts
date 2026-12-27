import * as THREE from 'three';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { initPhysics } from '../../src/relay/machine';
import { openRelay } from '../fixtures/relay-stage';
import { appendMeshTriangles, coplanarOverlap, type SurfaceTriangle } from '../world/surface-overlap';
import { read } from './lines';

beforeAll(initPhysics);
afterEach(() => vi.unstubAllGlobals());
vi.setConfig({ testTimeout: 60_000 });

/** Every face that is drawn, but for the marbles, the table and the sparkle: instanced parts one by one where they stand. */
function faces(scene: THREE.Scene, leave: ReadonlySet<THREE.Object3D>): SurfaceTriangle[] {
  const found: SurfaceTriangle[] = [], matrix = new THREE.Matrix4();
  scene.updateMatrixWorld(true);
  scene.traverseVisible((object) => {
    if (!(object instanceof THREE.Mesh) || leave.has(object) || object.geometry instanceof THREE.InstancedBufferGeometry) return;
    if (!(object instanceof THREE.InstancedMesh)) { appendMeshTriangles(object, found); return; }
    for (let i = 0; i < object.count; i++) {
      object.getMatrixAt(i, matrix);
      const one = new THREE.Mesh(object.geometry, object.material as THREE.Material);
      one.name = `${object.name}#${i}`;
      one.matrixWorld.multiplyMatrices(object.matrixWorld, matrix);
      appendMeshTriangles(one, found);
    }
  });
  return found.filter(({ bounds }) => bounds.max.y > 0.05);
}
/** Nothing solid stands between a point of a face and the eye. */
function exposed(point: THREE.Vector3, normal: THREE.Vector3, eye: THREE.Vector3, triangles: readonly SurfaceTriangle[]): boolean {
  const from = point.clone().addScaledVector(normal, 0.004), ray = new THREE.Ray(from, eye.clone().sub(from).normalize()), hit = new THREE.Vector3();
  if (ray.direction.dot(normal) <= 0.02) return false;
  return !triangles.some(({ a, b, c, bounds, mesh }) => !(mesh.material as THREE.Material).transparent && ray.intersectsBox(bounds) && ray.intersectTriangle(a, b, c, false, hit) !== null);
}
/** Same-facing faces in one plane that cover the same place where the player sees them: they would flicker. */
function doubled(triangles: readonly SurfaceTriangle[], eye: THREE.Vector3): string[] {
  const planes = new Map<string, SurfaceTriangle[]>(), bad: string[] = [];
  const key = ({ normal: n }: SurfaceTriangle, far: number): string => `${Math.round(n.x * 50)},${Math.round(n.y * 50)},${Math.round(n.z * 50)},${far}`;
  for (const each of triangles) {
    const far = each.a.dot(each.normal) * 200;
    for (const near of new Set([Math.floor(far), Math.round(far) === Math.floor(far) ? Math.floor(far) - 1 : Math.floor(far) + 1])) {
      const at = key(each, near), others = planes.get(at);
      if (!others) { planes.set(at, [each]); continue; }
      for (const other of others) {
        // Clear plastic is one shape drawn from behind and from in front (src/engine/glass.ts).
        if (each.mesh.geometry === other.mesh.geometry && (each.mesh.material as THREE.Material).side !== (other.mesh.material as THREE.Material).side) continue;
        const met = coplanarOverlap(each, other);
        if (met && met.area > 1e-4 && exposed(met.point, each.normal, eye, triangles)) bad.push(`${each.mesh.name || each.mesh.geometry.type} on ${other.mesh.name || other.mesh.geometry.type}: ${met.area.toFixed(4)} at ${met.point.toArray().map((v) => v.toFixed(2)).join(',')} facing ${each.normal.toArray().map((v) => v.toFixed(2)).join(',')}`);
      }
      others.push(each);
    }
  }
  return [...new Set(bad)];
}

it('has no two faces in one plane, at rest and with crates closed', () => {
  const { runtime, view, game } = openRelay('relay-1');
  const leave = new Set<THREE.Object3D>([view.crowd.mesh, view.jam]), eye = (view as unknown as { camera: THREE.Camera }).camera.position;
  runtime.step(); runtime.render(0, 0);
  const rest = faces(view.scene, leave);
  expect(rest.length).toBeGreaterThan(10_000);
  expect(doubled(rest, eye)).toEqual([]);
  // Sorted to the end: four crates stand closed together.
  for (const order of read('14 15 14 15 21 24 25 24 21 02 01 02 35 34 31 23')) { if ('tube' in order) game.tip(order.tube); else game.move(order.from, order.to); for (let i = 0; i < 40; i++) runtime.step(); }
  for (let i = 0; i < 300; i++) runtime.step();
  runtime.render(0, 0);
  expect(view.lids.count).toBe(4);
  expect(doubled(faces(view.scene, leave), eye)).toEqual([]);
  // The check sees it when a part is drawn twice.
  const twin = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 0.4)), other = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.4, 0.2));
  twin.position.y = other.position.y = 9;
  const twice = new THREE.Scene();
  twice.add(twin, other);
  expect(doubled(faces(twice, leave), eye).length).toBeGreaterThan(0);
  runtime.dispose();
});
