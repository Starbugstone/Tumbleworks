import * as THREE from 'three';
import { landingWeight } from '../engine/arrival';
import { bakeOcclusion, candy } from '../engine/candy';
import type { ScreenPoint } from '../engine/contracts';
import { MarbleCrowd } from '../engine/crowd';
import { focusOn } from '../engine/finish';
import { frameBoard } from '../engine/framing';
import { workshopGlass } from '../engine/glass';
import { FIXED_SECONDS, type Point3 } from '../engine/physics';
import { Shake } from '../engine/shake';
import { Sparks } from '../engine/sparks';
import type { Stage } from '../engine/stage';
import { RACEWAY } from '../machine/layout';
import type { MarbleDelivery, Pose } from '../machine/machine';
import { CHAIN_SECONDS } from '../rewards/combo';
import { FIRST, HEAD, LID, RADIUS, rackPoint, STEP, TRACK, TUBE, TUBES, tubeX, type Point } from '../relay/layout';
import type { RelayEvent, RelayMachine } from '../relay/machine';
import { CAPACITY } from '../relay/rules';
import type { Color } from '../sim/types';
import { ARCADE, ArcadeYard } from './arcade';
import { COLORS, containerHex, containerSymbolTexture, decal } from './art';
import { BeltSurface } from './belt-surface';
import { beltWarmth } from './funnel-feel';
import { RelayBoxes } from './relay-boxes';
import { HAND, RelayMarbles } from './relay-marbles';
import { beltRim, chuteGlass, dishFrame, dishGlass, GATE_TRAVEL, gateGeometry, HULL, jamRing, lidGeometry, RACK, RAIL, railGeometry, relayBody, SLOT_MARK, tubeGlass } from './relay-parts';

/** The camera looks almost straight at the rack, and down at the belt and the boxes. */
const VIEW = new THREE.Vector3(0, Math.sin(0.83), Math.cos(0.83));
/** From the left and well in front, so the cheeks lay no shadow on the boxes beside them. */
const LIGHT = new THREE.Vector3(-0.3, 1, 0.62);
const GOLD = new THREE.Color(ARCADE.gold), COOL = new THREE.Color(ARCADE.rim), WARM = new THREE.Color(0xd2452a);
/** Distance in one tick above which a marble leaves a trail: quicker than the belt. */
const TRAIL = 0.14;
const shiny = (color: number, painted = false): THREE.MeshStandardMaterial => candy(new THREE.MeshStandardMaterial({ color, roughness: 0.14, metalness: 0, envMapIntensity: 1.5, vertexColors: painted }));
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

interface Seen { readonly before: Pose; readonly now: Pose; readonly release: Point; dock: number; box: number; slot: number; flown: number; flownBefore: number; dropped: boolean; age: number }

/** From this part of a flight on, a marble comes straight down. */
const OVER_POCKET = 0.94;
/**
 * Over the belt's wall in one clean hop and straight down into the pocket, which is hardly wider than the marble. It leaves
 * still moving with the belt, clear of the marble behind it.
 */
export function hop(from: Point3, to: Point3, t: number, into: THREE.Vector3): THREE.Vector3 {
  const u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t, v = Math.max(0, 1 - t / OVER_POCKET), start = v * v * v, on = 3 * v * v * (1 - v);
  return into.set(
    to.x + (start + on) * (from.x - to.x) - on * 0.24,
    a * from.y + b * (from.y + 1.25) + c * (from.y + 1.5) + d * to.y,
    to.z + (start + on) * (from.z - to.z) + on * 0.02);
}

/**
 * Relay's one toy. The machine says where every marble, lid and gate is; this draws them and keeps the springs that only
 * the eye needs. A frame shows the moment between the last two ticks, for marbles, lids and gates alike.
 */
export class RelayScene {
  readonly camera = new THREE.PerspectiveCamera(20, 1, 1, 300);
  readonly scene: THREE.Scene;
  restingWin = false;
  readonly marbles: RelayMarbles;
  readonly boxes: RelayBoxes;
  private readonly body: THREE.Mesh;
  private readonly yard: ArcadeYard;
  private readonly sparks: Sparks;
  private readonly crowd: MarbleCrowd;
  private readonly belt: BeltSurface;
  private readonly rim: THREE.MeshStandardMaterial;
  private readonly jam: THREE.Mesh;
  private readonly lids: THREE.InstancedMesh;
  private readonly rails: THREE.InstancedMesh;
  private readonly gates: THREE.InstancedMesh;
  private readonly marks: THREE.Mesh[];
  /** One pattern for every marble in the rack, beside its place. */
  private readonly slots: { readonly color: Color; readonly mesh: THREE.InstancedMesh }[];
  private readonly prints = new Map<Color, THREE.MeshBasicMaterial>();
  private readonly spare: { dispose(): void }[] = [];
  private readonly shake = new Shake();
  private readonly seen: Seen[];
  private readonly lidBefore: number[];
  private readonly reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  private readonly framing: Point3[];
  private travel = 0;
  private travelBefore = 0;
  private pace = 0;
  private warmth = 0;
  private weight = 1;
  private pictured = false;
  private bow = -1;
  private readonly delivery: MarbleDelivery = { dock: -1, box: -1, slot: 0, fraction: 0, landed: false, release: { x: 0, y: 0, z: 0 } };
  private readonly matrix = new THREE.Matrix4();
  private readonly at = new THREE.Vector3();
  private readonly to = new THREE.Vector3();
  private readonly ray = new THREE.Raycaster();
  private readonly tint = new THREE.Color();

  constructor(private readonly stage: Stage, private readonly game: RelayMachine) {
    this.scene = stage.createScene('arcade');
    this.sparks = new Sparks(this.scene, 1.8, CHAIN_SECONDS.funnel);
    this.body = relayBody();
    this.yard = new ArcadeYard(this.scene, 5.1, HULL.back - 0.2, HULL.front + 0.2, -0.24);
    this.belt = new BeltSurface(TRACK, RACEWAY.channelHalf - 0.03, RACEWAY.floorY, TRACK.length / Math.round(game.machine.board.beltCapacity / 3));
    this.rim = shiny(0xffffff, true);
    this.rim.color.copy(COOL);
    this.jam = new THREE.Mesh(jamRing(), new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }));
    this.jam.visible = false;
    const rim = new THREE.Mesh(beltRim(), this.rim), glass = workshopGlass(new THREE.MeshStandardMaterial({ color: 0xe4f5ff, transparent: true, opacity: 0.2, roughness: 0.08, depthWrite: false }));
    const frame = new THREE.Mesh(dishFrame(), shiny(0xffffff, true));
    rim.castShadow = frame.castShadow = rim.receiveShadow = true;
    this.scene.add(this.body, this.belt.mesh, rim, this.jam, frame, tubeGlass(glass), dishGlass(glass), chuteGlass(glass));
    this.spare.push(glass.front, glass.back, glass.flat);

    const { marbleIds } = game.machine, counts = new Map<Color, number>();
    for (const id of marbleIds) counts.set(game.machine.marbleColor(id), (counts.get(game.machine.marbleColor(id)) ?? 0) + 1);
    this.crowd = new MarbleCrowd(this.scene, counts, RADIUS);
    this.seen = marbleIds.map((id) => {
      this.crowd.add(id, game.machine.marbleColor(id));
      const pose = (): Pose => ({ x: 0, y: 0, z: 0, qx: 0, qy: 0, qz: 0, qw: 1 });
      return { before: pose(), now: pose(), release: { x: 0, y: 0, z: 0 }, dock: -1, box: -1, slot: 0, flown: 0, flownBefore: 0, dropped: false, age: 9 };
    });
    this.marbles = new RelayMarbles(game, this.reducedMotion);
    const plastic = shiny(0xffffff, true), dark = candy(new THREE.MeshStandardMaterial({ color: 0x202636, roughness: 0.54 }));
    this.spare.push(plastic, dark);
    const instanced = (geometry: THREE.BufferGeometry, material: THREE.Material): THREE.InstancedMesh => {
      const mesh = new THREE.InstancedMesh(geometry, material, TUBES);
      mesh.frustumCulled = false;
      mesh.castShadow = true;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(TUBES * 3).fill(1), 3).setUsage(THREE.DynamicDrawUsage);
      this.scene.add(mesh);
      return mesh;
    };
    this.lids = instanced(lidGeometry(), plastic);
    this.rails = instanced(railGeometry(), plastic);
    this.gates = instanced(gateGeometry(), plastic);
    this.lidBefore = game.def.tubes.map(() => 0);
    // Every pattern is built and compiled before the first frame, though no tube is closed yet.
    for (const color of game.colors) decal(color, 1, this.prints);
    this.marks = game.def.tubes.map((_, tube) => {
      const mark = decal(game.colors[tube % game.colors.length]!, 0.6, this.prints);
      mark.rotation.x = -Math.PI / 4;
      mark.visible = false;
      this.scene.add(mark);
      return mark;
    });
    const plane = new THREE.PlaneGeometry(SLOT_MARK.size, SLOT_MARK.size);
    this.slots = game.colors.map((color) => {
      const mesh = new THREE.InstancedMesh(plane, new THREE.MeshBasicMaterial({ map: containerSymbolTexture(color, true), transparent: true, depthWrite: false, toneMapped: false }), TUBES * CAPACITY);
      mesh.frustumCulled = false;
      mesh.renderOrder = 2;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.scene.add(mesh);
      return { color, mesh };
    });
    this.boxes = new RelayBoxes(this.scene, game.machine, plastic, dark, this.prints, this.reducedMotion);

    bakeOcclusion(stage.renderer, [this.body], { minX: -5.2, maxX: 5.2, minZ: HULL.back - 0.6, maxZ: HULL.front + 0.6 });
    this.framing = [-4.6, 4.6].flatMap((x) => [{ x, y: 0, z: HULL.front + 0.1 }, { x, y: 1, z: HULL.front }, { x, ...((p) => ({ y: p.y, z: p.z }))(rackPoint(0, HEAD.top + 0.24, 0.62)) }, { x, ...((p) => ({ y: p.y, z: p.z }))(rackPoint(0, HEAD.top + 0.24, -0.7)) }]);
    stage.lightFrom(this.scene, LIGHT);
    stage.fitShadows(this.scene, [...this.framing, ...[-4.6, 4.6].map((x) => ({ x, y: 0, z: HULL.back }))], 1.4);
    this.jumped();
    this.resize();
  }

  // ---- What the runtime tells it ----

  choose(tube: number): void { this.marbles.chosen = tube; this.pictured = false; }
  /** A crate's tap is seen on its own frame: its lid is on its way up and flecks fly off it. */
  tipped(tube: number): void { this.pictured = false; this.sparks.tap(rackPoint(tubeX(tube), LID.bottom + 0.35, 0.7)); }
  refuse(tube: number): void { this.pictured = false; this.marbles.hop(tube, 3.4); }
  /** The clock went back. Everything the eye was following is gone: the picture comes from the machine as it now is, and from nothing else. */
  jumped(): void {
    const { game } = this;
    this.pictured = this.restingWin = false;
    this.marbles.clear();
    this.boxes.sync();
    this.boxes.bow(this.bow = -1);
    this.shake.clear(this.camera);
    this.sparks.clear();
    this.read();
    for (const seen of this.seen) { Object.assign(seen.before, seen.now); seen.flownBefore = seen.flown; seen.age = 9; }
    game.def.tubes.forEach((_, tube) => { this.lidBefore[tube] = game.lid(tube); });
    this.travelBefore = this.travel = game.machine.beltDistance;
    this.pace = this.turning;
    this.warmth = beltWarmth(game.machine.rules.occupancy / game.machine.board.beltCapacity);
  }
  setPace(speed: number): void { this.weight = landingWeight(speed); }

  private read(): void {
    const { game, delivery } = this;
    this.seen.forEach((seen, id) => {
      Object.assign(seen.before, seen.now);
      seen.flownBefore = seen.flown;
      seen.dropped = game.dropped(id);
      game.read(id, seen.now);
      seen.flown = 0;
      if (!seen.dropped) return;
      game.machine.readMarble(id, seen.now, delivery);
      seen.flown = delivery.fraction;
      if (delivery.fraction > 0) { seen.dock = delivery.dock; seen.box = delivery.box; seen.slot = delivery.slot; }
      if (delivery.fraction > 0 && !delivery.landed) Object.assign(seen.release, delivery.release);
    });
  }

  step(events: readonly RelayEvent[]): void {
    const { game } = this;
    if (!this.resting) this.pictured = false;
    this.marbles.step();
    this.read();
    this.boxes.step();
    for (const event of events) {
      if (event.type === 'arrived') {
        this.marbles.hop(event.tube, 1.6);
        const top = game.held(event.tube).length;
        if (this.weight === 1) this.sparks.land(rackPoint(tubeX(event.tube), top * STEP, 0.55), COLORS[event.color].hex);
      } else if (event.type === 'shut') this.sparks.burst(rackPoint(tubeX(event.tube), LID.bottom + 0.1, 0.6), COLORS[event.color].hex, 16);
      else if (event.type === 'captured') {
        const streak = this.boxes.landed(event.dock, event.box, event.fill, this.sparks, this.weight);
        const seen = this.seen[event.marbleId]!;
        seen.age = 0;
        // The top of a streak is the one moment the camera jolts.
        if (streak === 2 && this.weight === 1) this.shake.kick();
      } else if (event.type === 'jammed') this.boxes.refuse();
    }
    for (const seen of this.seen) seen.age += FIXED_SECONDS;
    for (const box of game.machine.readBoxes()) if (box.docked) this.sparks.halo(box.dock, !this.reducedMotion && box.fill === 2 && box.departure === null ? { ...this.boxes.top(box.dock), y: 0.8 } : null);
    if (this.weight === 1) this.trail();
    if (game.status !== 'won') this.sparks.step(FIXED_SECONDS);
    // The belt starts with the tap and rolls to a stop when it has nothing left to carry.
    this.pace = this.turning ? Math.min(1, this.pace + 0.125) : Math.max(0, this.pace - 0.05);
    this.travelBefore = this.travel;
    this.travel += RACEWAY.speed * FIXED_SECONDS * this.pace;
    const warm = beltWarmth(game.machine.rules.occupancy / game.machine.board.beltCapacity);
    this.warmth = Math.abs(warm - this.warmth) < 0.004 ? warm : this.warmth + (warm - this.warmth) * 0.12;
  }
  private get turning(): number { return this.game.carrying && !this.game.halted ? 1 : 0; }
  private trail(): void {
    this.seen.forEach(({ before, now, dropped, flown }, id) => {
      const x = now.x - before.x, y = now.y - before.y, z = now.z - before.z, far = x * x + y * y + z * z;
      if (far <= TRAIL * TRAIL || far > 4 || flown >= 1 || !dropped && this.marbles.holding) return;
      this.sparks.trail(before, Number.parseInt(COLORS[this.game.machine.marbleColor(id)].light.slice(1), 16), flown > 0 ? 0.075 : 0.1, 0.13);
    });
  }

  /** True when the next frame would be the picture already drawn. */
  get still(): boolean { return this.pictured && this.resting; }
  private get resting(): boolean {
    const { game } = this;
    if (game.status === 'won') return this.restingWin;
    return !game.moving && !(game.carrying && !game.halted) && this.pace === 0 && this.marbles.resting && this.boxes.resting && !this.sparks.active && !this.shake.active
      && this.warmth === beltWarmth(game.machine.rules.occupancy / game.machine.board.beltCapacity) && this.lidBefore.every((lid, tube) => lid === game.lid(tube));
  }

  // ---- Drawing ----

  render(alpha: number, seconds: number): void {
    const { game } = this, time = game.clock - 1 + alpha;
    this.pictured = true;
    this.yard.step(Math.max(0, seconds));
    this.boxes.render(alpha);
    this.drawCrates(time, alpha);
    this.drawSlots(alpha);
    this.seen.forEach((seen, id) => { this.drawMarble(seen, id, time, alpha); });
    this.crowd.commit();
    this.belt.setTravel(mix(this.travelBefore, this.travel, alpha));
    this.belt.setEnergy(this.sparks.heat * 0.6);
    this.rim.color.lerpColors(COOL, WARM, this.warmth);
    this.jam.visible = game.machine.rules.status === 'jammed';
    this.shake.apply(this.camera, seconds);
    this.stage.draw(this.scene, this.camera);
  }

  private drawMarble(seen: Seen, id: number, time: number, alpha: number): void {
    const { crowd, at, to } = this, { before: a, now: b } = seen;
    if (!seen.dropped) { this.marbles.draw(crowd, id, time, alpha); return; }
    const flown = mix(seen.flownBefore, seen.flown, alpha);
    if (seen.flown > 0) {
      const box = this.boxes.cargo(seen.dock, seen.box, seen.slot, to);
      if (!box) return;
      if (flown < 1 && seen.flownBefore < 1) {
        // A box still on its way to the dock is smaller, and so is a marble by the time it is in there.
        hop(seen.release, to, flown, at);
        crowd.set(id, at.x, at.y, at.z, 0, 0, 0, 1, mix(1, box.size, Math.max(0, flown * 2 - 1)));
        return;
      }
      // It lands flat in its pocket and is round again at once.
      const flat = this.reducedMotion || seen.age > 0.14 ? 0 : 0.2 * (1 - seen.age / 0.14);
      crowd.set(id, to.x, to.y - flat * RADIUS * 0.6, to.z, 0, 0, 0, 1, box.size * (1 + flat * 0.1), box.tall * (1 - flat));
      return;
    }
    crowd.set(id, mix(a.x, b.x, alpha), mix(a.y, b.y, alpha), mix(a.z, b.z, alpha), b.qx, b.qy, b.qz, b.qw);
  }

  private drawCrates(time: number, alpha: number): void {
    const { game, lids, rails, gates, matrix, tint } = this;
    lids.count = rails.count = 0;
    for (let tube = 0; tube < TUBES; tube++) {
      const x = tubeX(tube), shut = this.shut(tube, alpha), open = this.reducedMotion ? 0 : game.gate(tube, time);
      gates.setMatrixAt(tube, matrix.makeTranslation(x, 0, -GATE_TRAVEL * open).premultiply(RACK));
      const mark = this.marks[tube]!, color = shut ? game.lidColor(tube) : null;
      gates.setColorAt(tube, shut && color ? tint.setHex(containerHex(color)).lerp(GOLD, 1 - shut) : GOLD);
      // The lid carries its crate's pattern. Going up from a tube that has marbles again it has none: theirs are beside them.
      mark.visible = shut > 0 && (game.closed(tube) || !game.rack.tubes[tube]!.length);
      if (!shut || !color) continue;
      const lift = LID.travel * (1 - shut) ** 2;
      tint.setHex(containerHex(color));
      lids.setColorAt(lids.count, tint);
      lids.setMatrixAt(lids.count++, matrix.makeTranslation(x, lift, 0).premultiply(RACK));
      rails.setColorAt(rails.count, tint);
      rails.setMatrixAt(rails.count++, matrix.makeScale(1, (RAIL.top - RAIL.foot) * shut, 1).setPosition(x, RAIL.foot, 0).premultiply(RACK));
      mark.material = this.prints.get(color)!;
      const face = rackPoint(x + (LID.left + LID.right) / 2, LID.bottom + LID.height / 2 + lift, LID.front + 0.006);
      mark.position.set(face.x, face.y, face.z);
    }
    gates.instanceMatrix.needsUpdate = lids.instanceMatrix.needsUpdate = rails.instanceMatrix.needsUpdate = true;
    gates.instanceColor!.needsUpdate = lids.instanceColor!.needsUpdate = rails.instanceColor!.needsUpdate = true;
  }
  /** How far the lid of a tube is seen to have come down, 0 to 1. */
  private shut(tube: number, alpha: number): number { return this.reducedMotion ? Number(this.game.closed(tube)) : mix(this.lidBefore[tube]!, this.game.lid(tube), alpha); }
  /** The patterns beside a tube are those of the marbles the rack has there, whichever are seen in it. A crate has six until its lid shows one. */
  private drawSlots(alpha: number): void {
    const { game, matrix } = this;
    for (const { color, mesh } of this.slots) {
      mesh.count = 0;
      game.rack.tubes.forEach((held, tube) => {
        if (game.closed(tube) && this.shut(tube, alpha) > 0) return;
        // A crate that waits for its turn keeps its patterns, as long as it is seen there and the tube has no other marbles.
        const tipped = held.length || this.reducedMotion ? null : game.tipped(tube);
        (tipped ? new Array<Color>(CAPACITY).fill(tipped) : held).forEach((each, slot) => { if (each === color) mesh.setMatrixAt(mesh.count++, matrix.makeTranslation(tubeX(tube) + SLOT_MARK.x, FIRST + slot * STEP, SLOT_MARK.out).premultiply(RACK)); });
      });
      mesh.instanceMatrix.needsUpdate = true;
    }
  }
  /** Call before the machine's next tick: lids are drawn between the last two. */
  aboutToStep(): void { this.game.def.tubes.forEach((_, tube) => { this.lidBefore[tube] = this.game.lid(tube); }); }

  // ---- Touch ----

  private rack(x: number, y: number, out: number): { x: number; along: number } {
    const rect = this.stage.rect, foot = rackPoint(0, 0, 0), normal = new THREE.Vector3(0, Math.SQRT1_2, Math.SQRT1_2);
    this.ray.setFromCamera(new THREE.Vector2((x - rect.left) / rect.width * 2 - 1, 1 - (y - rect.top) / rect.height * 2), this.camera);
    const { origin, direction } = this.ray.ray, far = (out + normal.dot(new THREE.Vector3(foot.x, foot.y, foot.z)) - normal.dot(origin)) / normal.dot(direction), at = origin.clone().addScaledVector(direction, far);
    return { x: at.x, along: (at.y - foot.y - at.z + foot.z) * Math.SQRT1_2 };
  }
  /** The whole column of a tube is one target, from its lid to below its gate. */
  pick(x: number, y: number): number | null {
    const at = this.rack(x, y, 0.3), tube = Math.round(at.x / TUBE.pitch + (TUBES - 1) / 2);
    return at.along > -1.1 && at.along < HEAD.top + 0.6 && tube >= 0 && tube < TUBES ? tube : null;
  }
  /** Where the hand holds marbles for a finger here. */
  hand(point: ScreenPoint): Point {
    const at = this.rack(point.x, point.y, HAND.out);
    return rackPoint(Math.max(tubeX(0) - 0.25, Math.min(tubeX(TUBES - 1) + 0.25, at.x)), Math.max(2.4, Math.min(4.2, at.along + HAND.above)), HAND.out);
  }
  screen(point: Point3): ScreenPoint {
    const rect = this.stage.rect, at = new THREE.Vector3(point.x, point.y, point.z).project(this.camera);
    return { x: rect.left + (at.x + 1) / 2 * rect.width, y: rect.top + (1 - at.y) / 2 * rect.height };
  }
  targets(): ScreenPoint[] { return this.game.def.tubes.map((_, tube) => this.screen(rackPoint(tubeX(tube) + TUBE.aside / 2, 2.05, 0.2))); }

  // ---- The end ----

  celebrate(share = 1): void {
    this.bow = 0;
    this.sparks.finish([[-1, 1.1, HULL.front], [1, 1.1, HULL.front], [-1, HULL.top, -6.2], [1, HULL.top, -6.2]].map(([side, y, z]) => ({ x: side! * 4.1, y: y!, z: z! })), share, this.camera, innerWidth, innerHeight);
  }
  advanceCelebration(seconds: number): void {
    if (!this.reducedMotion && this.bow >= 0) this.boxes.bow(this.bow += seconds);
    this.sparks.step(seconds);
  }
  finishCelebration(): void {
    this.restingWin = true;
    this.boxes.bow(this.bow = -1);
    this.boxes.settle();
    this.marbles.clear();
    this.sparks.clear();
    this.shake.clear(this.camera);
    for (const seen of this.seen) seen.age = 9;
  }

  resize(): void {
    const { domElement } = this.stage.renderer, width = domElement.clientWidth || innerWidth, height = domElement.clientHeight || innerHeight;
    this.stage.renderer.setSize(width, height, false);
    this.shake.clear(this.camera);
    frameBoard(this.camera, width, height, this.framing, VIEW);
    focusOn(this.scene, this.camera, this.framing);
    this.pictured = false;
  }

  dispose(): void {
    this.crowd.dispose();
    this.sparks.dispose();
    this.yard.dispose();
    this.boxes.dispose();
    for (const mesh of [this.lids, this.rails, this.gates]) mesh.dispose();
    for (const { mesh } of this.slots) { const { map } = mesh.material as THREE.MeshBasicMaterial; map?.dispose(); mesh.dispose(); }
    this.stage.disposeScene(this.scene);
    for (const material of this.prints.values()) { material.map?.dispose(); material.dispose(); }
    for (const each of this.spare) each.dispose();
  }
}
