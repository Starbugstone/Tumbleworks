import { Box3, Ray, Vector3 } from 'three';
import type { SurfaceTriangle } from './surface-overlap';

interface Hit { face: SurfaceTriangle; point: Vector3; distance: number }

/** Bounds are conservative. All final intersections use Three's native triangle kernel. */
export class NativeRayTree {
  readonly bounds = new Box3();
  private readonly children: NativeRayTree[] = [];

  private readonly faces: readonly SurfaceTriangle[];

  constructor(faces: readonly SurfaceTriangle[]) {
    this.faces = faces.length <= 16 ? faces : [];
    this.enclose(faces);
    if (faces.length <= 16) return;
    const size = this.bounds.getSize(new Vector3());
    const axis = size.x >= size.y && size.x >= size.z ? 'x' : size.y >= size.z ? 'y' : 'z';
    const ordered = [...faces].sort((a, b) => (a.bounds.min[axis] + a.bounds.max[axis]) - (b.bounds.min[axis] + b.bounds.max[axis]));
    const middle = ordered.length >>> 1;
    this.children.push(new NativeRayTree(ordered.slice(0, middle)), new NativeRayTree(ordered.slice(middle)));
  }

  private enclose(parts: readonly { readonly bounds: Box3 }[]): void {
    this.bounds.makeEmpty();
    for (const part of parts) this.bounds.union(part.bounds);
    if (!parts.length) return;
    const { min, max } = this.bounds, magnitude = Math.max(1, Math.abs(min.x), Math.abs(min.y), Math.abs(min.z), Math.abs(max.x), Math.abs(max.y), Math.abs(max.z));
    this.bounds.expandByScalar(64 * Number.EPSILON * magnitude);
  }

  /** The same faces after they moved: the boxes follow them, without sorting every face again. */
  refit(): void {
    for (const child of this.children) child.refit();
    this.enclose(this.children.length ? this.children : this.faces);
  }

  hits(ray: Ray, length: number, out: Hit[] = [], scratch = new Vector3()): Hit[] {
    if (!ray.intersectBox(this.bounds, scratch)) return out;
    if (this.children.length) {
      for (const child of this.children) child.hits(ray, length, out, scratch);
    } else {
      for (const face of this.faces) {
        const hit = ray.intersectTriangle(face.a, face.b, face.c, false, scratch);
        if (!hit) continue;
        const distance = hit.distanceTo(ray.origin);
        if (distance < length) out.push({ face, point: hit.clone(), distance });
      }
    }
    return out;
  }

  occludes(ray: Ray, minDistance: number, scratch: Vector3): boolean {
    if (!ray.intersectBox(this.bounds, scratch)) return false;
    if (this.children.length) return this.children.some(child => child.occludes(ray, minDistance, scratch));
    return this.faces.some(face => {
      const hit = ray.intersectTriangle(face.a, face.b, face.c, false, scratch);
      return hit !== null && hit.distanceTo(ray.origin) > minDistance;
    });
  }

  visitBounds(bounds: Box3, visit: (face: SurfaceTriangle) => void): void {
    if (!this.bounds.intersectsBox(bounds)) return;
    if (this.children.length) {
      for (const child of this.children) child.visitBounds(bounds, visit);
    } else {
      for (const face of this.faces) if (face.bounds.intersectsBox(bounds)) visit(face);
    }
  }
}
