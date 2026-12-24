import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { ARCADE, tinted } from './arcade';
import type { rackLine } from './funnel-feel';

/**
 * What the crates are racked against: a dark sloping bed with a roller lane under each column, between two
 * moulded cheeks that also carry the hopper. Cargo is read against the dark bed, before and after it leaves.
 */
export function crateRack(half: number, columns: readonly number[], { foot, top }: ReturnType<typeof rackLine>): THREE.BufferGeometry[] {
  const parts: THREE.BufferGeometry[] = [];
  const run = Math.hypot(top.y - foot.y, top.z - foot.z), lean = Math.atan2(top.z - foot.z, top.y - foot.y);
  // Local to the bed: y climbs it, z stands out of it.
  const onBed = (geometry: THREE.BufferGeometry, x: number, along: number, out: number, hex: number): void => {
    parts.push(tinted(geometry.translate(x, along, out).rotateX(lean).translate(0, foot.y, foot.z), hex));
  };
  onBed(new THREE.BoxGeometry(half * 2 + 0.5, run + 0.1, 0.2), 0, run / 2, -0.22, ARCADE.track);
  for (const x of columns) {
    onBed(new THREE.BoxGeometry(1.9, run - 0.2, 0.05), x, run / 2 - 0.05, -0.1, ARCADE.lane);
    for (let along = 0.35; along < run - 0.25; along += 0.42) onBed(new THREE.CylinderGeometry(0.075, 0.075, 1.62, 8).rotateZ(Math.PI / 2), x, along, -0.075, ARCADE.deck);
  }
  parts.push(tinted(new THREE.BoxGeometry(half * 2 + 0.5, foot.y + 0.2, 0.24).translate(0, foot.y / 2, foot.z - 0.2), ARCADE.track));
  // Side view of a cheek, as z and y: a foot, an arm out to the hopper's front, and the slope of the bed.
  const side = new THREE.Shape(([
    [foot.z - 0.8, -0.3], [foot.z + 0.35, -0.3], [foot.z + 0.35, 3.7], [-1.3, 4.95], [-0.75, 5.3], [-0.75, 5.7],
    [foot.z + 1.1, 5.86], [top.z + 0.75, top.y + 0.02], [top.z + 0.45, top.y + 0.14], [top.z - 0.3, top.y + 0.14], [foot.z - 0.8, 5.1],
  ] as const).map(([z, y]) => new THREE.Vector2(z, y)));
  for (const x of [-1, 1]) {
    const cheek = new THREE.ExtrudeGeometry(side, { depth: 0.16, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.06, bevelSegments: 3 });
    parts.push(tinted(cheek.rotateY(-Math.PI / 2).translate(x * (half + 0.32) + 0.08, 0, 0), ARCADE.shell));
  }
  parts.push(tinted(new RoundedBoxGeometry(half * 2 + 0.5, 0.2, 0.42, 3, 0.09).translate(0, top.y + 0.06, top.z - 0.02), ARCADE.shell));
  return parts;
}
