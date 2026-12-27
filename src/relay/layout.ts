import { cos, sin } from '../engine/exact-math';
import { BOX, dockX, entryDistanceFor, MARBLE_RADIUS, RACEWAY, RIDE_Y, SLOT_PITCH, Track, type Dish } from '../machine/layout';
import { BELT, CAPACITY } from './rules';

/**
 * Relay's own shape, in the machine's world units. The rack leans back at 45 degrees and looks at the phone's camera; its
 * tubes let go into a gutter, the gutter runs to the middle and over the back of the dish, and from the dish down
 * everything is the Funnel Sort machine on a shorter, wider track. The rules' paths and the drawing both read this file.
 */
export interface Point { x: number; y: number; z: number }
export const RADIUS = MARBLE_RADIUS, TUBES = 6;
const LEAN = Math.SQRT1_2;

/** Heights along a tube, from its gate at 0. Two marbles in a tube stand this far apart. */
export const STEP = 0.65, FIRST = RADIUS + 0.01;
/** A chosen group stands this much further up its tube: out of the mouth from a full one, and clear of the head. A file may be drawn setting off from there. */
export const LIFT = 0.7;
export const TUBE = { pitch: 1.36, aside: 0.225, bore: 0.4, wall: 0.06, mouth: 4.0, gateDepth: 0.12, sill: -0.16 } as const;
/** The lid slides down out of the head of the rack and plugs the mouth. It is as wide as the tube and its patterns. Marbles come and go below the head. */
export const LID = { bottom: 4.03, height: 0.7, left: -0.45, right: 0.87, back: -0.36, front: 0.38, travel: 0.78 } as const;
export const HEAD = { bottom: 4.8, top: 5.62, front: 0.46 } as const;
/** Where the rack's centre line would pass its gate: every tube stands on this line. */
const FOOT = { y: 4.85, z: -2.695 } as const;
/** A tube stands left of the middle of its column: the pattern of each of its marbles is beside it on the right. */
export const tubeX = (tube: number): number => (tube - (TUBES - 1) / 2) * TUBE.pitch - TUBE.aside;
/** A point of the rack: up along the tubes, and out of it toward the player. */
export const rackPoint = (x: number, along: number, out: number): Point => ({ x, y: FOOT.y + (along + out) * LEAN, z: FOOT.z + (out - along) * LEAN });

/** One trough falls from each side to the middle and turns over the dish's back wall there. */
export const GUTTER = { z: -2.4, half: 0.36, end: 0.42, y: 4.27, slope: 0.09, open: 1.02 } as const;
export const gutterY = (x: number): number => GUTTER.y + Math.max(0, Math.abs(x) - GUTTER.end) * GUTTER.slope;
/** Rolling marbles are let go here, over the dish. */
export const SPOUT = { y: 3.72, z: -1.46 } as const;

const TURN = 0.8;
export const TRACK = new Track((BELT * SLOT_PITCH - 2 * Math.PI * TURN) / 4, TURN, 0.5);
export const DISH: Dish = { half: 1.7, mouthY: 3.4, rimY: 5.2, mouth: { back: -1.9, front: 0.72 }, neckY: 2.45, neck: { halfX: 0.5, halfZ: 0.45, z: -0.5 } };

/**
 * From the neck the marbles go down to the belt and round onto it as the belt itself would carry them: one file a slot
 * apart, so none meets the next in the bend. `along` is how far a slot is past the landing.
 */
const BEND = 0.52, STRAIGHT = BEND - BEND * Math.PI / 2, ENTRY = entryDistanceFor(TRACK);
export const DROP = { bend: BEND, top: DISH.neckY + RADIUS, foot: RIDE_Y + BEND } as const;
export function chuteAt(along: number, lateral: number): Point {
  const turn = Math.max(0, (along - STRAIGHT) / BEND), y = turn ? RIDE_Y + BEND * (1 - sin(turn)) : DROP.foot + STRAIGHT - along;
  const z = TRACK.point(ENTRY, lateral).z, back = Math.max(0, Math.min(1, (y - DROP.foot) / (DROP.top - DROP.foot)));
  return { x: BEND * (1 - cos(turn)), y, z: z + (DISH.neck.z - z) * back };
}
export const CHUTE_RUN = { steps: 13, end: BEND, at: chuteAt } as const;

/** The glass is drawn up to here. The wall the marbles know goes on above it, for the rare one that jumps. */
export const GLASS_RIM = 4.3;

/** The deck the boxes stand on, close under the belt. */
export const DECK = 0.6;
const DOCK_Z = TRACK.frontZ + RACEWAY.channelHalf + RACEWAY.wallThickness + BOX.halfDepth + 0.12;
export const dockPlace = (dock: number): Point => ({ x: dockX(dock, 2), y: DECK, z: DOCK_Z });
/** Waiting boxes stand in a file up the outer side of the belt. The first is beside the dock and slides across. */
export const QUEUE = { x: 3.38, scale: 0.6, spacing: 1.16 } as const;
export const queuePlace = (dock: number, ahead: number): Point & { scale: number } =>
  ({ x: dock ? -QUEUE.x : QUEUE.x, y: DECK, z: DOCK_Z + 0.06 - ahead * QUEUE.spacing, scale: QUEUE.scale });

export const TOP_SLOT = CAPACITY - 1;
