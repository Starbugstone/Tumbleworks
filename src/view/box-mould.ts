import * as THREE from 'three';
import { moulded } from '../engine/candy';
import { BOX, MARBLE_RADIUS } from '../machine/layout';
import { roundRect } from './arcade';

/** The receiving box of every toy built on Funnel Sort's machine. Its pockets fill left, right, middle. */
export const BOX_FILL_ORDER: readonly number[] = [0, 2, 1];
/** Where a seated marble's centre rests above its box's base, as the machine places it. */
export const BOX_SEAT_Y = BOX.floorThickness + MARBLE_RADIUS;
/** The label face of a docked box leans back to look straight up at the phone camera. */
export const APRON = { back: 0.34, top: 0.45, front: 0.98, foot: 0.05, lean: -0.85 } as const;

interface Pockets { readonly radius: number; readonly bevel: number; readonly segments: number }
/** All boxes have the same mould. Only their transform and paint vary between docks. Relay cuts its pockets wide enough for a whole marble. */
export function boxShell({ radius, bevel, segments }: Pockets = { radius: MARBLE_RADIUS * .89, bevel: .025, segments: 8 }): THREE.BufferGeometry {
  const face = new THREE.Shape();
  roundRect(face, BOX.halfWidth - .025, BOX.halfDepth - .025, .18);
  for (const slot of [-1, 0, 1]) {
    const hole = new THREE.Path();
    hole.absarc(slot * BOX.slotSpacing, 0, radius, 0, Math.PI * 2, true);
    face.holes.push(hole);
  }
  const shell = new THREE.ExtrudeGeometry(face, { depth: BOX.height - .05, bevelEnabled: true,
    bevelThickness: .025, bevelSize: bevel, bevelSegments: 2, curveSegments: segments });
  shell.rotateX(-Math.PI / 2).translate(0, .025, 0);
  return moulded(shell, .55, 1.12);
}
/** A docked box grows a sloping face for its label: from the front wall alone the pattern was a sliver. */
export function boxApron(back: number = APRON.back): THREE.BufferGeometry {
  const profile = new THREE.Shape([[back, .03], [APRON.front, .03], [APRON.front, APRON.foot], [BOX.halfDepth + .03, APRON.top], [back, APRON.top]].map(([z, y]) => new THREE.Vector2(-z!, y)));
  const width = BOX.halfWidth * 2 - .1;
  const apron = new THREE.ExtrudeGeometry(profile, { depth: width, bevelEnabled: true, bevelThickness: .03, bevelSize: .02, bevelSegments: 2 });
  return moulded(apron.rotateY(Math.PI / 2).translate(-width / 2, 0, 0), .55, 1.12);
}
