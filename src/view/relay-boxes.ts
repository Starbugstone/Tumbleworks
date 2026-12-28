import * as THREE from 'three';
import { Spring } from '../engine/arrival';
import { FIXED_SECONDS, type Point3 } from '../engine/physics';
import type { Sparks } from '../engine/sparks';
import { BOX, MARBLE_RADIUS } from '../machine/layout';
import type { Machine } from '../machine/machine';
import { dockPlace, QUEUE, queuePlace } from '../relay/layout';
import type { Color } from '../sim/types';
import { COLORS, containerHex, decal } from './art';
import { APRON, BOX_FILL_ORDER, boxApron, boxShell } from './box-mould';
import { boxExit, type LastExit } from './last-exit';
import { boxLeap, LEAP_SECONDS, type Leap } from './funnel-feel';

/** Funnel Sort's pockets are a little narrower than a marble, which sinks into their rims. Here one goes in without touching, down to the floor. */
const POCKET = { radius: 0.342, bevel: 0.012, segments: 16 } as const, FLOOR = BOX.floorThickness - 0.005, APRON_BACK = 0.38;
/** The next box waits this part of its way while the finished one jumps clear. */
const HOLD = 0.5;
/** Before it sets off, its pattern has slid from its top to its label face: the first marble may land while it is on its way. */
const LABELLED = 0.4;
/** The label face grows out of the front wall. */
const WALL = 0.47;
/** Ticks a waiting box takes to step up to the place in front of it. */
const STEP_UP = 11;
/** The box in front has cleared the queue at this part of its way. */
const CLEAR = 0.6;
const SHAKE = 0.24;
/** A finished box jumps out over the front, not over its queue: the next box and its first marbles come from there while it is still in the air. */
const FORWARD = 1.75, ASIDE = [0.5, 1] as const;
/** It first slips outward, so that both docks' boxes can turn in the air side by side. */
const OUTWARD = 0.4, OUT_IN = 0.25;
/** When the next box of the same dock is finished as well, the one still in the air is gone before that one takes off. */
const MAKE_WAY = 0.1;
const ease = (t: number): number => { const u = Math.max(0, Math.min(1, t)); return u * u * (3 - 2 * u); };

/** The place in the queue of the one behind a box that is this far on its way to the dock: a step nearer for every tick since that box was clear. */
const following = (along: number): number => {
  let rank = 1;
  for (let ticks = 1; ease(ticks * FIXED_SECONDS / BOX.moveSeconds) < along + 1e-6 && rank > 0; ticks++) if (ease(ticks * FIXED_SECONDS / BOX.moveSeconds) >= CLEAR) rank -= 1 / STEP_UP;
  return Math.max(0, rank);
};

interface Box { readonly dock: number; readonly index: number; readonly color: Color; readonly group: THREE.Group; readonly badge: THREE.Mesh; readonly press: Spring;
  /** From the queue, 0, to its dock, 1; and its place in the queue. Each with the tick before. */
  along: number; alongBefore: number; rank: number; rankBefore: number; leap: number; gain: number; shaken: number; shown: boolean }

/** The receiving boxes: one file up each side of the belt, the first of each beside its dock. */
export class RelayBoxes {
  private readonly boxes: Box[];
  private readonly shells: THREE.InstancedMesh;
  private readonly aprons: THREE.InstancedMesh;
  private readonly floors: THREE.InstancedMesh;
  private readonly matrix = new THREE.Matrix4();
  private readonly pocket = new THREE.Matrix4();
  private readonly tints = new Map<Color, THREE.Color>();
  private readonly leaping: Leap = { x: 0, y: 0, z: 0, spin: 0, tilt: 0, size: 1, squash: 0 };

  constructor(parent: THREE.Object3D, private readonly machine: Machine, plastic: THREE.Material, dark: THREE.Material, prints: Map<Color, THREE.MeshBasicMaterial>, private readonly still: boolean) {
    const boxes = machine.readBoxes(), count = boxes.length;
    const instanced = (geometry: THREE.BufferGeometry, material: THREE.Material, many: number, painted: boolean): THREE.InstancedMesh => {
      const mesh = new THREE.InstancedMesh(geometry, material, many);
      mesh.frustumCulled = false;
      mesh.castShadow = painted;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      if (painted) mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(many * 3), 3).setUsage(THREE.DynamicDrawUsage);
      parent.add(mesh);
      return mesh;
    };
    this.shells = instanced(boxShell(POCKET), plastic, count, true);
    this.aprons = instanced(boxApron(APRON_BACK), plastic, count, true);
    this.floors = instanced(new THREE.CylinderGeometry(POCKET.radius - 0.005, POCKET.radius - 0.005, 0.05, 24).translate(0, FLOOR - 0.025, 0), dark, count * 3, false);
    this.boxes = boxes.map(({ dock, index, color }): Box => {
      const group = new THREE.Group(), badge = decal(color, 0.44, prints);
      this.tints.set(color, new THREE.Color(containerHex(color)));
      group.add(badge);
      parent.add(group);
      return { dock, index, color, group, badge, press: new Spring(5, 0.34), along: 0, alongBefore: 0, rank: 0, rankBefore: 0, leap: -1, gain: 0, shaken: SHAKE, shown: true };
    });
    this.sync();
  }

  private find(dock: number, index: number): Box { return this.boxes.find((box) => box.dock === dock && box.index === index)!; }

  /** Reads the machine after a tick. `jump` puts every box where it belongs at once, whatever it was in the middle of. */
  step(jump = false): void {
    const read = this.machine.readBoxes();
    if (jump) this.boxes.forEach((box, i) => { const { departure } = read[i]!; box.leap = this.still || departure === null ? -1 : departure * BOX.leaveSeconds; box.gain = 0; box.press.reset(); box.shaken = SHAKE; });
    // The machine is done with a finished box while it is still in the air: it keeps its label face to the end.
    read.forEach((state, i) => {
      const box = this.boxes[i]!, along = state.retained || box.leap >= 0 || state.docked && state.scale === 1 || state.departure !== null ? 1 : (state.scale - QUEUE.scale) / (1 - QUEUE.scale);
      box.alongBefore = jump ? along : box.along; box.along = along;
    });
    read.forEach((state, i) => {
      const box = this.boxes[i]!, coming = this.boxes.find((other, k) => other.dock === box.dock && read[k]!.docked && other.along < 1);
      const ahead = read.filter((other) => other.dock === state.dock && other.index < state.index && !other.docked && other.departure === null && other.visible && this.waits(other.scale)).length;
      // Nobody steps up before the box in front is well on its way to the dock.
      const held = coming && coming.along < CLEAR;
      box.rankBefore = box.rank;
      if (jump) box.rankBefore = box.rank = ahead + (coming === box ? 0 : held ? 1 : coming && !this.still ? following(coming.along) : 0);
      else if (!held) box.rank = this.still ? ahead : Math.max(ahead, box.rank - 1 / STEP_UP);
      if (!jump && state.departure !== null && box.leap < 0 && !this.still) box.leap = 0;
      else if (!jump && box.leap >= 0) box.leap += FIXED_SECONDS;
      box.shown = box.leap >= 0 ? box.leap < LEAP_SECONDS : state.visible && (state.departure === null || !this.still);
      if (jump) return;
      box.press.step(FIXED_SECONDS);
      box.shaken = Math.min(SHAKE, box.shaken + FIXED_SECONDS);
    });
  }
  private waits(scale: number): boolean { return scale < QUEUE.scale + 1e-6; }
  sync(): void { this.step(true); }
  /** Nothing is in the air and every spring is still: the board may stop being drawn. */
  settle(): void { for (const box of this.boxes) { if (box.leap >= 0) box.leap = LEAP_SECONDS; box.shown &&= box.leap < 0; box.press.reset(); box.shaken = SHAKE; } }
  get resting(): boolean { return this.boxes.every((box) => (box.leap < 0 || box.leap >= LEAP_SECONDS) && box.press.resting && box.shaken >= SHAKE && box.rank === box.rankBefore && box.along === box.alongBefore); }

  /** A marble has landed: the box is pressed flat for a moment. The third one finishes it. */
  landed(dock: number, index: number, fill: number, sparks: Sparks, weight: number): number {
    const box = this.find(dock, index), hex = COLORS[box.color].hex, { x, y, z } = this.top(dock);
    if (fill < 3) {
      if (!this.still) box.press.kick(-(2.2 + 1.4 * fill) * weight);
      if (weight === 1) sparks.land({ x: x + (BOX_FILL_ORDER[fill - 1]! - 1) * BOX.slotSpacing, y, z }, hex);
      return 0;
    }
    const streak = sparks.payoff({ x, y, z }, hex);
    box.gain = weight < 1 ? 0 : Math.min(2, streak);
    if (!this.still) { box.shaken = 0; for (const other of this.boxes) if (other !== box) other.press.kick(-1.6 * weight); }
    return streak;
  }
  top(dock: number): Point3 { const { x, y, z } = dockPlace(dock); return { x, y: y + BOX.height + 0.28, z }; }
  /** The boxes that jammed the belt knock once. */
  refuse(): void { if (!this.still) for (const box of this.boxes) if (box.along === 1 && box.leap < 0) box.shaken = 0; }
  /** The last box on its way out: it is presented as in Funnel Sort. */
  exit: LastExit | null = null;
  present(camera: THREE.Camera, share: number): number {
    const last = this.boxes.filter(({ shown, leap }) => shown && leap < 0).map((box) => ({ ...dockPlace(box.dock), ...box }));
    return (this.exit = boxExit(camera, last, this.boxes.map(({ leap }) => leap), share, this.still)).burstsIn;
  }

  /** Where the marble in this pocket sits, in the box as it was last drawn. */
  cargo(dock: number, index: number, slot: number, into: THREE.Vector3): { size: number; tall: number } | null {
    const box = this.find(dock, index);
    if (!box.group.visible) return null;
    // A box pressed flat keeps a round marble, on its floor. In a leap it takes its cargo along as if they were one piece.
    const { x: size, y: high } = box.group.scale, tall = box.leap >= 0 ? high : size;
    into.set((BOX_FILL_ORDER[slot]! - 1) * BOX.slotSpacing, BOX.floorThickness + MARBLE_RADIUS * tall / high, 0).applyMatrix4(box.group.matrix);
    return { size, tall };
  }

  private age(box: Box, alpha: number): number { return Math.max(0, box.leap - FIXED_SECONDS + alpha * FIXED_SECONDS); }

  render(alpha: number): void {
    const { shells, aprons, floors, matrix, pocket } = this;
    shells.count = aprons.count = floors.count = 0;
    for (const box of this.boxes) {
      const { group, badge } = box;
      group.visible = box.shown;
      if (!box.shown) continue;
      const raw = box.alongBefore + (box.along - box.alongBefore) * alpha, t = this.still ? Math.round(raw) : ease((raw - HOLD) / (1 - HOLD)), label = this.still ? Number(raw >= LABELLED) : ease(raw / LABELLED);
      const rank = box.rankBefore + (box.rank - box.rankBefore) * alpha, low = Math.floor(rank), from = queuePlace(box.dock, low), next = queuePlace(box.dock, low + 1), dock = dockPlace(box.dock);
      const waiting = from.z + (next.z - from.z) * ease(rank - low);
      const size = QUEUE.scale + (1 - QUEUE.scale) * t, press = Math.max(-0.2, Math.min(0.12, box.press.value));
      const shake = box.shaken < SHAKE ? 0.1 * Math.sin(box.shaken * Math.PI * 22) * Math.exp(-box.shaken * 13) : 0;
      group.position.set(from.x + (dock.x - from.x) * t + shake, dock.y + (this.still ? 0 : 0.14 * Math.sin(Math.PI * t)), waiting + (dock.z - waiting) * t);
      group.rotation.set(0, 0, 0);
      group.scale.set(size * (1 - press * 0.35), size * (1 + press), size * (1 - press * 0.35));
      if (box.leap >= 0) {
        const age = this.age(box, alpha), side = Math.sign(dock.x), leap = boxLeap(age, box.gain, side, false, this.leaping);
        group.position.set(dock.x + leap.x * ASIDE[box.index % 2]! + side * OUTWARD * ease(age / OUT_IN), dock.y + leap.y, dock.z + leap.z * FORWARD);
        group.scale.set(leap.size * (1 + 0.1 * leap.squash), leap.size * (1 - 0.3 * leap.squash), leap.size * (1 + 0.1 * leap.squash));
        group.rotation.set(leap.tilt, leap.spin, 0);
        const next = this.boxes.find((other) => other.dock === box.dock && other.index === box.index + 1);
        const left = next && next.leap >= 0 ? 1 - this.age(next, alpha) / MAKE_WAY : 1;
        if (left <= 0) { group.visible = false; continue; }
        group.scale.multiplyScalar(left);
      }
      if (this.exit?.place(box.dock, box.index, group) && !group.visible) continue;
      // Waiting, a box shows its pattern large on top; at its dock it slides down onto the label facing the player.
      badge.position.set(0, (BOX.height + 0.02) * (1 - label) + 0.276 * label + 0.3 * Math.sin(Math.PI * label), 0.778 * label);
      badge.rotation.x = -Math.PI / 2 + (Math.PI / 2 + APRON.lean) * label;
      badge.scale.setScalar(2.1 * (1 - label) + 1.55 * label);
      group.updateMatrix();
      const tint = this.tints.get(box.color)!;
      shells.setColorAt(shells.count, tint);
      shells.setMatrixAt(shells.count++, group.matrix);
      if (label <= 0) continue;
      aprons.setColorAt(aprons.count, tint);
      aprons.setMatrixAt(aprons.count++, matrix.makeScale(1, 1, label).setPosition(0, 0, WALL * (1 - label)).premultiply(group.matrix));
      for (const slot of [-1, 0, 1]) floors.setMatrixAt(floors.count++, pocket.makeTranslation(slot * BOX.slotSpacing, 0, 0).premultiply(group.matrix));
    }
    for (const mesh of [shells, aprons]) mesh.instanceColor!.needsUpdate = true;
    for (const mesh of [shells, aprons, floors]) mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void { for (const mesh of [this.shells, this.aprons, this.floors]) mesh.dispose(); }
}
