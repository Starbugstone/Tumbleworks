import * as THREE from 'three';
import type { Color } from '../sim/types';
import type { GameServices, ScreenPoint } from './contracts';
import type { MarbleEntity } from './marbles';
import { FIXED_SECONDS, type Point3 } from './physics';
import { landingWeight, seat, SEAT_SECONDS } from './arrival';
import { frameBoard } from './framing';
import { focusOn } from './finish';
import { arcHeight, flightSeconds, rackFlightAcross, rackFlightY } from './rack-flight';
import { Shake } from './shake';

/**
 * `delay` holds a marble in place before it leaves, so a group goes one after another. `clear` is the height its
 * flight is drawn up toward, to pass over what stands between. `bounce` scales its rebound once it lands: 0 for a
 * marble that another is about to land on.
 */
interface Placement { readonly id: string; readonly color: Color; readonly radius: number; readonly at: Point3; readonly delay?: number; readonly duration?: number; readonly clear?: number; readonly arc?: number; readonly bounce?: number }
interface Actor { readonly entity: MarbleEntity; radius: number; target: Point3; dx: number; dy: number }
/** One marble's whole way as a function of time, so a later pour can see where it will be. */
export interface Flight { readonly from: Point3; readonly to: Point3; readonly delay: number; readonly duration: number; readonly clear: number; readonly arc: number }
/** `lead` is the flight a marble was still on when it was sent further: it lands from that one before it leaves again. */
interface Motion extends Flight { time: number; bounce: number; landed: boolean; readonly lead: Motion | undefined }
/** Room between the centres of two marbles in the air, each drawn a little long; in one column they stand closer. */
const BERTH = 1.09, STACKED = 1.015;
const UP = new THREE.Vector3(0, 1, 0);

/** Stable actors can be retargeted during motion. Rules never wait for presentation. */
export abstract class BoardView {
  readonly scene: THREE.Scene;
  // A long lens: every tube is seen from nearly the same angle. At 40 degrees the nearest tube was looked down into and its lower marbles hid behind the top one.
  readonly camera = new THREE.PerspectiveCamera(20, 1, 0.1, 300);
  readonly board = new THREE.Group();
  protected readonly actors = new THREE.Group();
  private readonly marbleLayer = new THREE.Group();
  private readonly marbles = new Map<string, Actor>();
  private readonly motions = new Map<string, Motion>();
  private readonly raycaster = new THREE.Raycaster();
  private readonly hitObjects: THREE.Object3D[] = [];
  private readonly anchors = new Map<string, THREE.Vector3>();
  protected framing: Point3[] = [];
  /** Where each marble in the air is this tick, for a view that draws trails behind them. */
  protected readonly flying: Point3[] = [];
  /** Kept for the exceptional moment only; a view decides when that is. */
  protected readonly shake = new Shake();
  private readonly calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  /** 1 at the player's own speed, less while fast forward is held: every landing answers that much. */
  protected weight = 1;
  private readonly seated = { lift: 0, wide: 1, tall: 1 };
  private readonly heading = new THREE.Vector3();

  constructor(protected readonly services: GameServices, private readonly elevation = 0.85) {
    this.scene = services.stage.createScene('studio');
    this.scene.add(this.board, this.actors, this.marbleLayer);
  }
  get busy(): boolean { return this.motions.size > 0; }

  protected hit(object: THREE.Object3D, target: string, at: Point3): void {
    object.userData['target'] = target;
    this.hitObjects.push(object);
    this.anchors.set(target, new THREE.Vector3(at.x, at.y, at.z));
  }

  protected clearActors(): void {
    this.actors.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      object.geometry.dispose();
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) material.dispose();
    });
    this.hitObjects.length = 0;
    this.anchors.clear();
    this.actors.clear();
  }

  protected syncMarbles(placements: readonly Placement[], animate = false): void {
    const wanted = new Set(placements.map((entry) => entry.id));
    for (const [id, actor] of this.marbles) if (!wanted.has(id)) {
      this.stop(id);
      this.services.stage.marbles.release(actor.entity);
      this.marbles.delete(id);
    }
    for (const entry of placements) {
      let actor = this.marbles.get(entry.id);
      if (!actor) {
        const entity = this.services.stage.marbles.create(entry.color, entry.radius);
        entity.mesh.position.set(entry.at.x, entry.at.y, entry.at.z);
        entity.mesh.rotation.set(0.3 + entry.at.z, entry.at.x, 0.15);
        this.marbleLayer.add(entity.mesh);
        actor = { entity, radius: entry.radius, target: entry.at, dx: 0, dy: 0 };
        this.marbles.set(entry.id, actor);
      }
      const changed = new THREE.Vector3(entry.at.x, entry.at.y, entry.at.z).distanceToSquared(
        new THREE.Vector3(actor.target.x, actor.target.y, actor.target.z)) > 0.00001;
      const from = this.leaves(entry.id);
      actor.target = entry.at;
      actor.radius = entry.radius;
      actor.entity.mesh.scale.setScalar(entry.radius);
      if (!animate) this.placeMarble(entry.id, entry.at);
      else if (changed) {
        const lead = this.underWay(entry.id);
        const distance = Math.hypot(entry.at.x - from.x, entry.at.z - from.z);
        actor.dx = actor.dy = 0;
        this.motions.set(entry.id, { from, to: entry.at, time: 0, delay: entry.delay ?? 0, lead, landed: false,
          bounce: this.calm ? 0 : (entry.bounce ?? 1) * entry.radius * 2.6,
          duration: entry.duration ?? flightSeconds(distance), arc: entry.arc ?? arcHeight(distance),
          clear: entry.clear ?? Math.max(from.y, entry.at.y) + 1.5 });
      }
    }
  }

  /** The flight a marble is on at a time, and how far along it is. */
  private leg(motion: Motion, time: number): { leg: Motion; t: number } {
    let leg = motion;
    while (leg.lead && time <= leg.delay) { leg = leg.lead; time += leg.time; }
    return { leg, t: (time - leg.delay) / leg.duration };
  }

  private along({ from, to, clear, arc }: Flight, t: number): Point3 {
    if (t <= 0) return from;
    if (t >= 1) return to;
    // Rise inside the opening, arc over the rack and drop vertically into the destination.
    const across = rackFlightAcross(t);
    return { x: from.x + across * (to.x - from.x), y: rackFlightY(from.y, to.y, clear, t, arc), z: from.z + across * (to.z - from.z) };
  }

  /** Where a marble already sent will be, its rebound included. */
  private ahead(motion: Motion, time: number): Point3 {
    const { leg, t } = this.leg(motion, time), at = this.along(leg, t);
    if (t < 1 || leg !== motion) return at;
    seat((t - 1) * leg.duration, this.weight, this.seated);
    return { ...at, y: at.y + this.seated.lift * leg.bounce };
  }

  /**
   * The least wait, in seconds, after which a new group meets no marble already under way: not in the air, over a
   * tube it leaves or in the column it joins. Earlier flights keep their paths, so the wait ends with the last of them at worst.
   */
  protected berth(ids: readonly string[], wait: number, plan: (wait: number) => readonly Flight[]): number {
    const busy = [...this.motions].filter(([id]) => !ids.includes(id)).map(([, motion]) => motion);
    const ticks = Math.ceil(Math.max(0, ...busy.map((motion) => motion.delay + motion.duration + SEAT_SECONDS - motion.time)) / FIXED_SECONDS);
    const ahead = Array.from({ length: ticks }, (_, tick) => busy.map((motion) => this.ahead(motion, motion.time + (tick + 1) * FIXED_SECONDS)));
    const meets = (flight: Flight): boolean => {
      for (let tick = Math.max(0, Math.floor(flight.delay / FIXED_SECONDS)); tick < ticks; tick++) {
        const at = this.along(flight, ((tick + 1) * FIXED_SECONDS - flight.delay) / flight.duration);
        if (ahead[tick]!.some(({ x, y, z }) => {
          const across = (x - at.x) ** 2 + (z - at.z) ** 2;
          return across + (y - at.y) ** 2 < (across < .01 ? STACKED : BERTH) ** 2;
        })) return true;
      }
      return false;
    };
    while (wait < ticks * FIXED_SECONDS && plan(wait).some(meets)) wait += FIXED_SECONDS;
    return wait;
  }

  protected marblePosition(id: string): Point3 | undefined {
    const at = this.marbles.get(id)?.entity.mesh.position;
    return at ? { x: at.x, y: at.y, z: at.z } : undefined;
  }
  protected placeMarble(id: string, at: Point3): void {
    this.stop(id);
    const placed = this.marbles.get(id);
    placed?.entity.mesh.scale.setScalar(placed.radius);
    placed?.entity.mesh.position.set(at.x, at.y, at.z);
  }
  /** A marble has touched down in its new place this tick. A view answers here, at contact, never when the move was accepted. */
  protected contact(_id: string, _at: Point3): void { /* a view's own answer */ }
  /** Held fast forward: moves land several times as often, so each landing answers quietly. */
  pace(speed: number): void { this.weight = landingWeight(speed); }
  protected restoreMarble(id: string): void {
    const actor = this.marbles.get(id);
    if (actor) this.placeMarble(id, actor.target);
  }
  /** A marble's flight until it has touched down, whether it is waiting to leave or in the air. */
  private underWay(id: string): Motion | undefined {
    const motion = this.motions.get(id);
    return motion?.landed ? undefined : motion;
  }
  /** Another group is about to land on these: the ones still in the air come to rest without a rebound. */
  protected settle(ids: readonly string[]): void {
    for (const id of ids) { const motion = this.underWay(id); if (motion) motion.bounce = 0; }
  }
  /** Where a marble starts from if it is sent on now: where it stands, never pressed below its place, or where it is about to land. */
  protected leaves(id: string): Point3 {
    const under = this.underWay(id), at = this.marblePosition(id)!;
    return under?.to ?? { ...at, y: Math.max(at.y, this.marbles.get(id)!.target.y) };
  }
  /** Seconds until a marble under way touches down. */
  protected landsIn(id: string): number {
    const motion = this.underWay(id);
    return motion ? motion.delay + motion.duration - motion.time : 0;
  }
  /** How high the centre of a marble may stand here without meeting one that is waiting above it or passing over it. */
  protected headroom(x: number, z: number, own: readonly string[], above = 0): number {
    let room = Infinity;
    for (const [id, motion] of this.motions) {
      if (motion.landed || own.includes(id)) continue;
      const { x: ax, y, z: az } = this.marbles.get(id)!.entity.mesh.position, across = (ax - x) ** 2 + (az - z) ** 2;
      if (y > above && across < BERTH ** 2) room = Math.min(room, y - (across < .01 ? STACKED : Math.sqrt(BERTH ** 2 - across)));
    }
    return room;
  }
  /** Ends a marble's motion where it is. True when it had not touched down yet. */
  protected stop(id: string): boolean {
    const motion = this.motions.get(id);
    this.motions.delete(id);
    return !!motion && !motion.landed;
  }

  step(): void {
    this.flying.length = 0;
    const waiting: [string, THREE.Vector3, number][] = [];
    for (const [id, motion] of this.motions) {
      const actor = this.marbles.get(id);
      if (!actor) { this.stop(id); continue; }
      motion.time += FIXED_SECONDS;
      const mesh = actor.entity.mesh, radius = actor.radius;
      const { to } = motion, { leg, t } = this.leg(motion, motion.time);
      // Waiting its turn: the marbles of a group leave one after another.
      if (t <= 0) { waiting.push([id, mesh.position, leg.from.y]); continue; }
      if (t < 1) {
        const { x, y, z } = this.along(leg, t);
        this.heading.set(x - mesh.position.x, y - mesh.position.y, z - mesh.position.z);
        mesh.position.set(x, y, z);
        // In the air a marble is drawn a little long along its travel, and leaves a trail.
        if (!this.calm && this.heading.lengthSq() > 1e-6) {
          mesh.quaternion.setFromUnitVectors(UP, this.heading.normalize());
          const reach = 0.11 * t;
          mesh.scale.set(radius * (1 - reach * 0.45), radius * (1 + reach), radius * (1 - reach * 0.45));
          this.flying.push(mesh.position);
        }
        continue;
      }
      if (leg !== motion) {
        mesh.scale.setScalar(radius);
        mesh.position.set(leg.to.x, leg.to.y, leg.to.z);
        continue;
      }
      if (!motion.landed) {
        motion.landed = true;
        mesh.position.set(to.x, to.y, to.z);
        this.contact(id, to);
      }
      const age = motion.time - motion.delay - motion.duration;
      if (this.calm || age >= SEAT_SECONDS) {
        mesh.scale.setScalar(radius);
        mesh.position.set(to.x, to.y, to.z);
        this.stop(id);
        continue;
      }
      // Touched down: it lands flat and a little large, springs back round and, if nothing follows it, rebounds once.
      seat(age, this.weight, this.seated);
      if (!motion.bounce) this.seated.tall = Math.min(1, this.seated.tall);
      mesh.quaternion.identity();
      mesh.scale.set(radius * this.seated.wide, radius * this.seated.tall, radius * this.seated.wide);
      mesh.position.set(to.x + actor.dx, to.y + actor.dy + this.seated.lift * motion.bounce - radius * (1 - this.seated.tall), to.z);
    }
    // One that waits rides its column back up, and ducks under a flight that passes over it.
    for (const [id, at, rest] of waiting) at.y = Math.min(at.y + (rest - at.y) * .4, this.headroom(at.x, at.z, [id], at.y));
  }

  cancelMotion(): void {
    for (const id of this.motions.keys()) this.stop(id);
  }

  pick(x: number, y: number): string | null {
    this.scene.updateMatrixWorld(true);
    const rect = this.services.stage.rect;
    this.raycaster.setFromCamera(new THREE.Vector2((x - rect.left) / rect.width * 2 - 1, -(y - rect.top) / rect.height * 2 + 1), this.camera);
    const target: unknown = this.raycaster.intersectObjects(this.hitObjects, false)[0]?.object.userData['target'];
    return typeof target === 'string' ? target : null;
  }
  targets(): Record<string, ScreenPoint> {
    const rect = this.services.stage.rect;
    return Object.fromEntries([...this.anchors].map(([key, point]) => {
      const at = point.clone().project(this.camera);
      return [key, { x: rect.left + (at.x + 1) / 2 * rect.width, y: rect.top + (1 - at.y) / 2 * rect.height }];
    }));
  }
  resize(): void {
    const { canvas, renderer } = this.services.stage;
    const width = canvas.clientWidth || window.innerWidth;
    const height = canvas.clientHeight || window.innerHeight;
    renderer.setSize(width, height, false);
    this.services.stage.fitShadows(this.scene, this.framing);
    frameBoard(this.camera, width, height, this.framing, new THREE.Vector3(0, this.elevation, 0.65));
    focusOn(this.scene, this.camera, this.framing);
  }
  /**
   * Moves a marble's foot off its place with whatever holds it, draws it `tall` times its height and answers where its top is.
   * One that has just landed keeps its own squash and rebounds no higher than `high`; one under way is left alone and answers for its place.
   */
  protected squeeze(id: string, foot: number, tall = 1, dx = 0, high = Infinity): number {
    const actor = this.marbles.get(id);
    if (!actor) return 0;
    const mesh = actor.entity.mesh, motion = this.motions.get(id), radius = actor.radius;
    if (motion && !motion.landed) return actor.target.y + foot + radius;
    if (motion) {
      mesh.position.set(mesh.position.x + dx - actor.dx, Math.min(high, mesh.position.y + foot - actor.dy), mesh.position.z);
      actor.dx = dx;
      actor.dy = foot;
    } else {
      const wide = tall === 1 ? 1 : 1 / Math.sqrt(tall);
      mesh.position.set(actor.target.x + dx, actor.target.y + foot - radius * (1 - tall), actor.target.z);
      if (tall !== 1) mesh.quaternion.identity();
      mesh.scale.set(radius * wide, radius * tall, radius * wide);
    }
    return mesh.position.y + mesh.scale.y;
  }
  render(): void {
    this.shake.apply(this.camera, FIXED_SECONDS);
    this.services.stage.draw(this.scene, this.camera);
  }
  dispose(): void {
    this.cancelMotion();
    this.clearActors();
    for (const actor of this.marbles.values()) this.services.stage.marbles.release(actor.entity);
    this.marbles.clear();
    this.services.stage.disposeScene(this.scene);
  }
}
