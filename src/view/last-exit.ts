import * as THREE from 'three';
import type { Point3 } from '../engine/physics';
import { dust, type Sparks } from '../engine/sparks';
import { BOX } from '../machine/layout';
import type { Color } from '../sim/types';
import { COLORS } from './art';
import { LEAP_SECONDS } from './funnel-feel';

/**
 * The last box or lorry of a level is the one everybody waits for: it presses down, rises clear of the machine, turns
 * once to show its load above the place where the result will come up, holds its breath and bursts. Ordinary ones leave
 * over the edge of the toy; only this one is presented.
 */
const SLAM = 0.09, RISE = 0.4, HOLD = 0.19, SQUEEZE = 0.07;
/** Seconds from the start of the exit until the piece bursts. */
export const BURST_AT = SLAM + RISE + HOLD + SQUEEZE;
const unit = (t: number): number => Math.max(0, Math.min(1, t));
const smooth = (t: number): number => { const u = unit(t); return u * u * (3 - 2 * u); };

/** `lane` is the dock or lane it stands in, `index` its place in the queue there. */
export interface ExitPiece { readonly lane: number; readonly index: number; readonly x: number; readonly y: number; readonly z: number; readonly halfWidth: number; readonly tint: number }
export interface ExitStage {
  /** Where the middle of the group is presented, and how much larger than it stood. */
  readonly at: Point3; readonly size: number;
  /** It goes straight up until its foot is this high. Only then may it turn, grow or move aside. */
  readonly clear: number;
  /** How far its open top leans toward the player. */
  readonly tilt: number;
  /** It first slips this far toward the player as it presses down, out from under what hangs over its back edge. */
  readonly slip: number;
}
export interface ExitPose { x: number; y: number; z: number; size: number; squash: number; tilt: number; turn: number }

/** The point of the board seen at this place of the screen, both 0 to 1, where `axis` has this value. */
export function pointUnder(camera: THREE.Camera, across: number, down: number, axis: 'y' | 'z', value: number): THREE.Vector3 {
  const ray = new THREE.Vector3(across * 2 - 1, 1 - down * 2, 0.5).unproject(camera).sub(camera.position);
  return ray.multiplyScalar((value - camera.position[axis]) / ray[axis]).add(camera.position);
}
/** Screen pixels to one unit of the board, across the screen at this point. */
export function pixelsPerUnit(camera: THREE.Camera, at: Point3, width: number): number {
  const a = new THREE.Vector3(at.x - 0.5, at.y, at.z).project(camera), b = new THREE.Vector3(at.x + 0.5, at.y, at.z).project(camera);
  return Math.abs(b.x - a.x) * width / 2;
}

/** The width that sizes on screen follow: a phone's, or a phone's worth of a wider window. */
export const screenWidth = (): number => Math.min(innerWidth, 480);

export class LastExit {
  /** Seconds since it began; below 0 while pieces that finished just before are still on their way out. */
  age: number;
  private readonly offsets: readonly number[];
  private readonly centre: number;
  private readonly spun: boolean;
  private readonly start: ExitPiece;

  /** `share` is how much of the show was earned; `still` leaves only its end, for reduced motion. */
  constructor(readonly pieces: readonly ExitPiece[], private readonly stage: ExitStage, readonly share: number, still: boolean, wait = 0) {
    this.age = still ? Infinity : -wait;
    // Two that end the level together rise side by side as one load, close together and without turning.
    const gap = 0.12, whole = pieces.reduce((sum, piece) => sum + piece.halfWidth * 2, (pieces.length - 1) * gap);
    let edge = -whole / 2;
    const order = [...pieces].sort((a, b) => a.x - b.x), offsets = new Map<ExitPiece, number>();
    for (const piece of order) { offsets.set(piece, edge + piece.halfWidth); edge += piece.halfWidth * 2 + gap; }
    this.offsets = pieces.map((piece) => offsets.get(piece)!);
    this.spun = pieces.length === 1;
    this.start = pieces[0]!;
    this.centre = pieces.reduce((sum, { x }) => sum + x, 0) / pieces.length;
  }

  /** Nothing more is shown of it: the result was asked for. */
  end(): void { this.age = Infinity; }
  get burstsIn(): number { return Math.max(0, BURST_AT - this.age); }
  get gone(): boolean { return this.age >= BURST_AT; }
  /** Where the load as a whole is now. */
  get middle(): Point3 { const { at } = this.stage; return { x: at.x, y: this.height, z: this.start.z + (at.z - this.start.z) * this.free }; }

  private get lift(): number { return 1 - (1 - unit((this.age - SLAM) / RISE)) ** 3; }
  private get height(): number { return this.start.y + (this.stage.at.y - this.start.y) * this.lift; }
  /** 0 until it is clear of the machine, 1 where it is presented. */
  private get free(): number { return smooth((this.height - this.stage.clear) / (this.stage.at.y - this.stage.clear)); }

  /** Everything the piece lets go of, as wide on every board. */
  burst(sparks: Sparks, camera: THREE.Camera): void {
    sparks.bloom(this.middle, this.pieces.map(({ tint }) => tint), this.share, camera, innerWidth, innerHeight, 0.42 * screenWidth());
  }

  pose(index: number, out: ExitPose): ExitPose {
    const { at, size, tilt, slip } = this.stage, { age, free } = this, piece = this.pieces[index]!, held = unit((age - SLAM - RISE) / HOLD), squeeze = smooth((age - BURST_AT + SQUEEZE) / SQUEEZE);
    out.size = (1 + (size - 1) * free) * (1 + 0.05 * held) * (1 - 0.2 * squeeze);
    out.squash = age > 0 && age < SLAM ? Math.sin(age / SLAM * Math.PI) : 0;
    // Apart from each other first, then grown: two that close up while they grow never touch.
    const aside = piece.x - this.centre;
    out.x = this.centre + (at.x - this.centre) * free + (aside + (this.offsets[index]! - aside) * free) * out.size;
    out.y = this.height + 0.06 * Math.sin(held * Math.PI);
    out.z = piece.z + slip * smooth(age / SLAM) + (at.z - slip - piece.z) * free;
    out.tilt = tilt * free;
    out.turn = this.spun ? Math.PI * 2 * free : 0;
    return out;
  }

  private readonly posed: ExitPose = { x: 0, y: 0, z: 0, size: 1, squash: 0, tilt: 0, turn: 0 };
  /** Draws this piece where the exit has it, or hides it once it has burst. False while the exit has no say in it. */
  place(lane: number, index: number, group: THREE.Object3D): boolean {
    const piece = this.pieces.findIndex((piece) => piece.lane === lane && piece.index === index);
    if (piece < 0 || this.age <= 0) return false;
    if (this.gone) { group.visible = false; return true; }
    const { x, y, z, size, squash, tilt, turn } = this.pose(piece, this.posed);
    group.position.set(x, y, z);
    group.scale.set(size * (1 + 0.12 * squash), size * (1 - 0.34 * squash), size * (1 + 0.12 * squash));
    group.rotation.set(tilt, turn, 0);
    return true;
  }

  /** Moves on, and answers true once, when it bursts. */
  step(seconds: number, sparks: Sparks): boolean {
    const before = this.age;
    this.age += seconds;
    if (before >= BURST_AT) return false;
    // A warm light gathers behind it, and it draws fine dust after it on the way up.
    const { middle } = this;
    sparks.halo(0, this.gone || this.age < 0 ? null : middle);
    if (this.age > SLAM && this.age < SLAM + RISE) for (let grain = 0; grain < 5 * this.share; grain++) {
      const turn = this.age * 977 + grain * 2.4;
      sparks.trail({ x: middle.x + (this.start.x - middle.x) * (1 - this.free) + Math.cos(turn) * 0.9, y: middle.y - 0.3, z: middle.z + Math.sin(turn) * 0.5 }, grain % 2 ? this.start.tint : dust.gold, 0.05 + 0.015 * (grain % 3), 0.5);
    }
    return this.gone;
  }
}

/** How far down the screen a last box is shown, the part of the screen's width it takes there alone or as a pair, its largest size, the height its foot reaches before it may turn or move aside, its lean, and how far it slips out from under the rail that fed it. */
const PLACE = { down: 0.36, width: 0.42, pair: 0.6, most: 2, clear: 2.3, tilt: 0.5, slip: 0.25 } as const;
/**
 * The last box goes over the clear middle of the screen, in front of the machine, and looks about twice as wide there as at its dock. `leaps` are
 * the ages of the boxes that finished before it: one still in the air goes first.
 */
export function boxExit(camera: THREE.Camera, boxes: readonly (Point3 & { dock: number; index: number; color: Color })[], leaps: readonly number[], share: number, still: boolean): LastExit {
  const { down, width, pair, most, clear, tilt, slip } = PLACE, at = pointUnder(camera, 0.5, down, 'z', boxes[0]!.z + slip);
  const pieces = boxes.map(({ dock, index, color, x, y, z }): ExitPiece => ({ lane: dock, index, x, y, z, halfWidth: BOX.halfWidth, tint: COLORS[color].hex }));
  const shown = screenWidth() * (pieces.length > 1 ? pair : width) / pixelsPerUnit(camera, at, innerWidth);
  return new LastExit(pieces, { at, size: Math.max(1, Math.min(most, shown / (pieces.length * BOX.halfWidth * 2))), clear, tilt, slip }, share, still,
    Math.max(0, ...leaps.filter((age) => age >= 0).map((age) => LEAP_SECONDS - age)));
}
