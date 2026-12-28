import { WinWave } from './win-wave';
import { screenWidth } from './last-exit';
import * as THREE from 'three';
import { jamShutter } from './dispatch-plate';
import { arcHeight, chainSeconds, flightSeconds, RIM_CLEARANCE } from '../engine/rack-flight';
import { bakeOcclusion } from '../engine/candy';
import { Sparks } from '../engine/sparks';
import { Spring } from '../engine/arrival';
import { workshopGlass } from '../engine/glass';
import { COLORS, containerSymbolTexture, decal } from './art';
import { ARCADE, ArcadeYard, toyBody, fuse, hull, plate, tinted } from './arcade';
import type { Color } from '../sim/types';
import { FIXED_SECONDS } from '../engine/physics';
import { BoardView } from '../engine/board-view';
import type { GameServices, ScreenPoint } from '../engine/contracts';
import type { Point3 } from '../engine/physics';
import { toyMaterial } from '../engine/toy';
import { completedTube, tubeContainer } from '../puzzles/rules';
import { RACK_DECK, rimHeight, TUBE_SEAT, TUBE_STEP as STEP, tubeRack, tubeTop } from '../puzzles/tube-rack';
import { homePlaques } from '../puzzles/home-plaques';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { TubeDef, TubeMoveResult, TubeState } from '../puzzles/types';

const RADIUS = 0.49, FIRST_SLOT = 1.25;
/** Dark behind every colour, yet light enough behind the glass for a black marble to stand out. */
const DECK = 0x4a3057, WELL = 0x32203f, CRADLE = 0x4b3862;
/** A selected group stands this far out of its column; its marbles follow one another by `LIFT_STAGGER` seconds. */
const LIFT = 0.92, LIFT_STAGGER = 0.028;
/** A landing presses the whole column together by about a tenth of each marble's height; it springs back taller once and rests. */
const PRESS_KICK = 8;
const HOP_SECONDS = 0.3;
/** A finished tube's lid waits out the hop, falls and squashes on the rim once. */
const LID_WAIT = 0.24, LID_FALL = 0.13, LID_SETTLE = 0.3;
/** How far a refused tube's rim rocks, in board units. */
const ROCK = 0.17;
/** What a tube shows when marbles reach it: `seat` for the first to touch down, `complete` when the last one finishes the tube. */
export type TubeLanding = 'seat' | 'complete';

export class TubeView extends BoardView {
  private readonly jamStops: THREE.Mesh[] = [];
  /** Everything that rocks with a tube, pivoting where it stands on its seat. */
  private readonly cages: THREE.Group[] = [];
  private readonly rims: THREE.Mesh<THREE.TorusGeometry, THREE.MeshStandardMaterial>[] = [];
  /** A lid in the tube's own colour closes a finished one. `age` runs from the last contact; it rests at Infinity. */
  private readonly lids: { group: THREE.Group; disc: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>; mark: THREE.Mesh; age: number }[] = [];
  private readonly badges: THREE.Mesh[][] = [];
  private readonly badgeMaterials = new Map<Color, THREE.MeshBasicMaterial>();
  /** The same patterns for the dark rails: solid ivory, where the dark star and cross left only an outline. */
  private readonly railMaterials = new Map<Color, THREE.MeshBasicMaterial>();
  private readonly caps = new Map<number, { mesh: THREE.Group; y: number; progress: number; open: boolean }>();
  private readonly cups = new Map<number, { walls: THREE.Group; lid: THREE.Mesh; height: number; progress: number; spent: boolean }>();
  private readonly reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  private readonly pulses: number[] = [];
  private celebrating = false;
  private clock = 0;
  /** When each tube's mouth is free of the groups last sent out of it or into it. */
  private readonly clearAt: number[] = [];
  private readonly wave = new WinWave();
  /** Finished tubes whose whole column is hopping once, together, so no marble meets its neighbour. */
  private hops: { tube: number; age: number }[] = [];
  /** Each tube's column of marbles is one spring: a landing presses it together. */
  private readonly presses: Spring[] = [];
  private readonly leans: Spring[] = [];
  /** Each slot's own spring toward or away from the lifted height, so a group rises and drops as a chain. */
  private readonly lifts: { up: boolean; spring: Spring }[][] = [];
  private readonly lifted: { on: boolean; since: number }[] = [];
  private readonly posed: boolean[] = [];
  /** Groups still in the air: how many of each have yet to touch down, and what the last one sets off. */
  private readonly arrivals = new Map<number, { left: number; first: boolean; readonly push: number; readonly completed: boolean; readonly color: Color }>();
  /** How each marble of the group now moving flies: when it leaves, what it has to clear and whether it rebounds. */
  private readonly flights = new Map<string, { delay: number; duration?: number; clear: number; arc: number; bounce: number }>();
  private landings: TubeLanding[] = [];
  /** Home plaques name the colour a taller or shorter home is for; each pulses when that colour fills the wrong tube. */
  private readonly plaques: { group: THREE.Group; color: Color; pulse: number }[] = [];
  private readonly sparks: Sparks;
  private readonly yard: ArcadeYard;
  private readonly rack: ReturnType<typeof tubeRack>;
  private selected = -1;
  private readonly groupStart: number[] = [];
  private identities: string[][] = [];
  private nextIdentity = 0;
  private dragging: string[] = [];
  private dragOrigin = new THREE.Vector3();
  private dragStart: THREE.Vector3[] = [];
  /** A finished tube whose last marbles were caught in the air: it pays off once they are back and at rest. */
  private owed: { readonly tube: number; readonly color: Color } | null = null;
  private dragClearance = 0;
  private dragSource = -1;
  private readonly dragPlane = new THREE.Plane();
  private readonly dragRay = new THREE.Raycaster();

  constructor(services: GameServices, readonly definition: TubeDef, state: TubeState) {
    // Low enough that each marble in a stack shows about two thirds of itself above the one in front.
    super(services, 1.15);
    this.sparks = new Sparks(this.scene, 1.7);
    for (const [materials, dark] of [[this.badgeMaterials, false], [this.railMaterials, true]] as const) for (const color of Object.keys(COLORS) as Color[]) materials.set(color,
      new THREE.MeshBasicMaterial({ map: containerSymbolTexture(color, dark), transparent: true, depthWrite: false, toneMapped: false }));
    this.rack = tubeRack(definition);
    const { halfWidth, back, front } = this.rack;
    const [shell, trim, deck, rail] = hull(halfWidth, (front - back) / 2, (front + back) / 2, 0.7);
    const parts = [shell!, trim!, tinted(deck!, DECK), rail!].map((part) => part.translate(0, RACK_DECK, 0));
    for (const z of new Set(this.rack.places.map((place) => place.z))) {
      const xs = this.rack.places.filter((place) => place.z === z).map((place) => place.x);
      const left = Math.min(...xs), right = Math.max(...xs);
      parts.push(plate((right - left) / 2 + 1.1, 1.1, RACK_DECK + 0.03, 0.2, 1.1, 0.02, WELL, z).translate((left + right) / 2, 0, 0));
    }
    this.rack.places.forEach((at, index) => {
      const foot = tubeContainer(definition, index).role === 'cup' ? 1.02 : 0.84;
      parts.push(tinted(new THREE.CylinderGeometry(foot, foot + 0.05, 0.34, 32).translate(at.x, 0.58, at.z), WELL),
        tinted(new THREE.TorusGeometry(foot + 0.05, 0.055, 6, 32).rotateX(Math.PI / 2).translate(at.x, RACK_DECK + 0.07, at.z), ARCADE.rim));
    });
    const machine = toyBody(parts), plastic = machine.material;
    machine.name = 'tube-rack';
    this.board.add(machine);
    bakeOcclusion(services.stage.renderer, [machine], { minX: -halfWidth - .5, maxX: halfWidth + .5, minZ: back - .4, maxZ: front + .4 });
    // The scene owns the worktop and the landscape beyond it.
    this.yard = new ArcadeYard(this.scene, halfWidth, back, front, RACK_DECK - .61);
    const glass = workshopGlass(new THREE.MeshStandardMaterial({ color: 0xe4f5ff, transparent: true,
      opacity: 0.2, roughness: 0.08, depthWrite: false }));
    const lidShape = new THREE.LatheGeometry([[.61, -.05], [.61, .05], [.54, .11], [.34, .14], [0, .15]].map(([r, y]) => new THREE.Vector2(r, y)), 32);
    const plaques = homePlaques(definition);
    const plaqueFrame = toyMaterial(0xfff7e5), plaquePlate = toyMaterial(0x3b4069);
    definition.tubes.forEach((_, index) => {
      const at = this.position(index, 0);
      const container = tubeContainer(definition, index);
      const height = rimHeight(definition, index) - TUBE_SEAT;
      const isCup = container.role === 'cup';
      const railX = isCup ? 1.19 : 0.94, inner = isCup ? 1 : 0.73;
      const cage = new THREE.Group();
      cage.position.set(at.x, TUBE_SEAT, at.z);
      this.board.add(cage);
      this.cages.push(cage);
      // A dark half shell hugs the back of the glass and carries the pattern rail, so cargo is never seen against the table.
      const half = new THREE.Shape();
      half.absarc(0, 0, inner + 0.09, 0, Math.PI, false);
      half.absarc(0, 0, inner, Math.PI, 0, true);
      const cradle = new THREE.Mesh(fuse([
        tinted(new THREE.ExtrudeGeometry(half, { depth: height - 0.12, bevelEnabled: false, curveSegments: 14 }).rotateX(-Math.PI / 2), CRADLE),
        tinted(new RoundedBoxGeometry(0.46, height - 0.12, 0.1, 2, 0.04).translate(railX, (height - 0.12) / 2, 0), WELL),
        ...(isCup ? [1, 2, 3].map((rib) => tinted(new THREE.TorusGeometry(0.9, 0.045, 6, 32).rotateX(Math.PI / 2).translate(0, rib / 4 * height, 0), 0xe1d9bd)) : []),
      ]), plastic);
      cradle.castShadow = true;
      const tube = glass.mesh((isCup
        ? new THREE.LatheGeometry(Array.from({ length: 9 }, (_, i) => new THREE.Vector2(i % 2 ? 0.74 : 0.9, i / 8 * height)), 32)
        : new THREE.CylinderGeometry(0.67, 0.67, height, 32, 1, true).translate(0, height / 2, 0)));
      const walls = new THREE.Group();
      walls.add(cradle, tube);
      cage.add(walls);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(isCup ? 0.9 : 0.67, 0.07, 10, 32), toyMaterial(0xe7f4f2));
      rim.rotation.x = Math.PI / 2;
      rim.position.y = height;
      cage.add(rim);
      this.rims.push(rim);
      this.pulses.push(0);
      this.presses.push(new Spring(6, 0.34));
      this.leans.push(new Spring(8, 0.2));
      this.lifts.push(Array.from({ length: container.capacity }, () => ({ up: false, spring: new Spring(5.5, 0.42) })));
      this.lifted.push({ on: false, since: 0 });
      this.posed.push(true);
      this.clearAt.push(0);
      const lid = new THREE.Group();
      const disc = new THREE.Mesh(lidShape, toyMaterial(0xffffff));
      const mark = decal('red', 0.86, this.badgeMaterials);
      mark.rotation.x = -Math.PI / 2;
      mark.position.y = 0.16;
      lid.add(disc, mark);
      lid.visible = false;
      cage.add(lid);
      this.lids.push({ group: lid, disc, mark, age: -1 });
      const stop = jamShutter(at.x,.51,at.z+.82,1.24);
      this.jamStops.push(stop); this.board.add(stop);
      const badges = Array.from({ length: container.capacity }, (_, slot) => {
        const badge = new THREE.Mesh(new THREE.PlaneGeometry(0.44, 0.44), this.railMaterials.get('red')!);
        // Tilted toward the camera, and far enough forward that its upper edge stays clear of the rail's face.
        badge.position.set(railX, this.position(index, slot).y - TUBE_SEAT, 0.28);
        badge.rotation.x = -Math.atan2(1.35, 0.65);
        cage.add(badge);
        return badge;
      });
      this.badges.push(badges);
      // A home sized for one colour carries that colour's pattern above its rail, so four reds in a short tube are not mistaken for done.
      plaques[index]!.forEach((color, stack) => {
        const group = new THREE.Group();
        const frame = new THREE.Mesh(new RoundedBoxGeometry(0.74, 0.74, 0.08, 3, 0.08), plaqueFrame);
        frame.position.z = -0.03;
        const plate = new THREE.Mesh(new RoundedBoxGeometry(0.62, 0.62, 0.12, 3, 0.06), plaquePlate);
        const mark = new THREE.Mesh(new THREE.PlaneGeometry(0.54, 0.54), this.railMaterials.get(color)!);
        // The mark lies on the plate's face and the whole plaque leans toward the camera; a tilted mark alone sank into the plate.
        mark.position.z = 0.07;
        group.add(frame, plate, mark);
        group.rotation.x = -Math.atan2(1.35, 0.65);
        group.position.set(railX, height + 0.45 + stack * 0.7, 0);
        cage.add(group);
        this.plaques.push({ group, color, pulse: 0 });
      });
      if (isCup) {
        const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.88, 0.88, 0.08, 32), toyMaterial(0xe1d9bd));
        lid.visible = false;
        cage.add(lid);
        this.cups.set(index, { walls, lid, height, progress: 0, spent: false });
      }
      if (container.role === 'capped') {
        const color = container.opensOn;
        const badge = new THREE.Mesh(new THREE.PlaneGeometry(0.94, 0.94), this.railMaterials.get(color)!);
        badge.rotation.x = -Math.PI / 2;
        const cap = new THREE.Group();
        const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.79, 0.79, 0.2, 32), toyMaterial(0x3b4069));
        cap.add(lid);
        badge.position.y = 0.12;
        cap.add(badge);
        cap.position.y = height + 0.22;
        cage.add(cap);
        this.caps.set(index, { mesh: cap, y: cap.position.y, progress: 0, open: false });
      }
    });
    // Fit the deck's edge and every tube with the group it can hold up; the hull's rolled lip may reach into the margin.
    this.framing = [-halfWidth, halfWidth].flatMap((x) => [{ x, y: RACK_DECK, z: back }, { x, y: RACK_DECK, z: front + 0.1 }]);
    this.rack.places.forEach(({ x, z }, index) => {
      for (const side of [-0.8, 1.2]) this.framing.push({ x: x + side, y: tubeTop(definition, index), z: z - 0.74 },
        { x: x + side, y: rimHeight(definition, index) + 0.6, z });
    });
    this.rebuild(state);
    this.resize();
  }

  private position(tube: number, slot: number): Point3 {
    const { x, z } = this.rack.places[tube]!;
    return { x, y: FIRST_SLOT + slot * STEP, z };
  }

  rebuild(state: TubeState): void {
    this.cancelMotion();
    this.sparks.clear();
    this.pulses.fill(0);
    this.celebrating = false;
    this.wave.clear();
    this.hops = [];
    this.arrivals.clear();
    this.owed = null;
    this.flights.clear();
    this.landings = [];
    this.clearAt.fill(0);
    this.presses.forEach((press, index) => {
      press.reset();
      this.leans[index]!.reset();
      this.lifted[index]!.on = false;
      this.posed[index] = true;
      for (const slot of this.lifts[index]!) this.settleSlot(slot, false);
      this.lids[index]!.age = completedTube(this.definition, state, index) ? Infinity : -1;
    });
    for (const plaque of this.plaques) { plaque.pulse = 0; plaque.group.scale.setScalar(1); }
    this.identities = state.tubes.map((tube) => tube.map(() => String(this.nextIdentity++)));
    for (const [index, cap] of this.caps) { cap.progress = state.opened[index] ? 1 : 0; }
    for (const [index, cup] of this.cups) { cup.progress = state.spent[index] ? 1 : 0; }
    this.layout(state);
    this.glow(state);
    this.commitmentPose(0);
    for (let tube = 0; tube < this.presses.length; tube++) this.poseTube(tube);
  }

  /** A tube holding one colour and one marble short of full is about to finish: its mouth lights up and stays lit. */
  private glow(state: TubeState): void {
    state.tubes.forEach((tube, index) => {
      const near = tube.length > 0 && tube.length === tubeContainer(this.definition, index).capacity - 1 && tube.every((color) => color === tube[0]);
      this.rims[index]!.material.emissive.setHex(near ? COLORS[tube[0]!].hex : 0).multiplyScalar(0.55);
    });
  }

  private layout(state: TubeState, animate = false): void {
    this.clearActors();
    this.syncMarbles(state.tubes.flatMap((tube, index) => tube.flatMap((color, slot) => {
      const id = this.identities[index]?.[slot];
      return id === undefined ? [] : [{ id, color, radius: RADIUS, at: this.position(index, slot), ...this.flights.get(id) }];
    })), animate);
    state.tubes.forEach((tube, index) => {
      let first = tube.length;
      while (first > 0 && tube[first-1] === tube.at(-1)) first--;
      this.groupStart[index] = first;
      this.jamStops[index]!.visible = state.status === 'jammed' && !!tube.length;
      // A finger's target is the tube from its foot to its rim, as wide as its share of the row.
      const at = this.position(index, 0), top = rimHeight(this.definition, index) + 0.15;
      const hit = new THREE.Mesh(new THREE.BoxGeometry(Math.min(2.6, this.rack.pitch), top - RACK_DECK, 1.9), new THREE.MeshBasicMaterial({ visible: false }));
      at.y = (top + RACK_DECK) / 2;
      hit.position.set(at.x + 0.16, at.y, at.z);
      this.actors.add(hit);
      this.hit(hit, `tube${index}`, at);
      this.badges[index]?.forEach((badge, slot) => {
        const color = tube[slot];
        badge.visible = color !== undefined;
        if (color) badge.material = this.railMaterials.get(color)!;
      });
      this.rims[index]!.userData['restColor'] = tube.at(-1) ? COLORS[tube.at(-1)!].hex : 0xe7f4f2;
      const lid = this.lids[index]!;
      if (!completedTube(this.definition, state, index)) lid.age = -1;
      else {
        lid.disc.material.color.setHex(COLORS[tube[0]!].hex);
        lid.mark.material = this.badgeMaterials.get(tube[0]!)!;
      }
    });
    for (const [index, cap] of this.caps) {
      if (animate && state.opened[index] && !cap.open) {
        const { x, z } = this.rack.places[index]!;
        this.sparks.burst({ x, y: TUBE_SEAT + cap.y, z }, 0xffefb8, 8);
      }
      cap.open = Boolean(state.opened[index]);
    }
    for (const [index, cup] of this.cups) cup.spent = Boolean(state.spent[index]);
    this.commitmentPose(0);
    this.select(this.selected);
  }

  select(index: number): void {
    this.selected = index;
    this.rims.forEach((rim, slot) => rim.material.color.setHex(slot === index ? 0xe0bb78 : rim.userData['restColor'] ?? 0xe7f4f2));
  }

  /** A move this tube cannot take part in: it rocks on its seat and stands still again. */
  refuse(index: number): void {
    if (!this.reducedMotion) this.leans[index]?.kick(ROCK / (rimHeight(this.definition, index) - TUBE_SEAT) * 55);
  }

  private pointOnPlane(point: ScreenPoint): THREE.Vector3 {
    const rect = this.services.stage.rect;
    this.dragRay.setFromCamera(new THREE.Vector2((point.x - rect.left) / rect.width * 2 - 1, -(point.y - rect.top) / rect.height * 2 + 1), this.camera);
    return this.dragRay.ray.intersectPlane(this.dragPlane, new THREE.Vector3()) ?? this.dragOrigin.clone();
  }

  beginDrag(index: number, state: TubeState, point: ScreenPoint): void {
    const tube = state.tubes[index] ?? [];
    const color = tube.at(-1);
    if (!color) return;
    let first = tube.length - 1;
    while (first > 0 && tube[first - 1] === color) first--;
    this.dragging = this.identities[index]?.slice(first) ?? [];
    const caught = this.dragging.filter((id) => this.stop(id)).length, arrival = this.arrivals.get(index);
    if (arrival && (arrival.left -= caught) <= 0) {
      this.arrivals.delete(index);
      if (arrival.completed) this.owed = { tube: index, color: arrival.color };
    }
    this.dragStart = this.dragging.map((id) => {
      const at = this.marblePosition(id);
      return new THREE.Vector3(at?.x, at?.y, at?.z);
    });
    this.dragClearance = Math.max(...this.rack.places.map((_, i) => tubeTop(this.definition, i) + .9));
    this.dragSource = index;
    const anchor = this.dragStart.at(-1) ?? new THREE.Vector3();
    this.dragPlane.setFromNormalAndCoplanarPoint(this.camera.getWorldDirection(new THREE.Vector3()), anchor);
    this.dragOrigin = this.pointOnPlane(point);
    this.select(index);
  }

  moveDrag(point: ScreenPoint, highlight: number): void {
    const offset = this.pointOnPlane(point).sub(this.dragOrigin);
    // Pull the group along its sightline until its lowest marble clears the rack. Its projection
    // stays underneath the finger while it passes over full tubes, rails and home plaques.
    const low = this.dragStart[0]?.clone().add(offset);
    if (low && low.y < this.dragClearance) {
      const towardEye = this.camera.position.clone().sub(low);
      offset.addScaledVector(towardEye, (this.dragClearance - low.y) / towardEye.y);
    }
    this.dragging.forEach((id, index) => {
      const start = this.dragStart[index];
      if (start) this.placeMarble(id, start.clone().add(offset));
    });
    this.select(highlight);
  }

  endDrag(): Point3[] {
    const positions = this.dragging.flatMap((id) => { const at = this.marblePosition(id); return at ? [at] : []; });
    // Put down over nothing, the group is back at the mouth of its own tube and drops in.
    this.dragging.forEach((id) => {
      this.restoreMarble(id);
      const slot = this.identities[this.dragSource]!.indexOf(id);
      this.settleSlot(this.lifts[this.dragSource]![slot]!, !this.reducedMotion);
      if (!this.reducedMotion) this.squeeze(id, LIFT);
    });
    if (this.dragging.length) { this.lifted[this.dragSource]!.on = true; this.posed[this.dragSource] = true; }
    this.dragging = [];
    this.dragStart = [];
    return positions;
  }

  private commitmentPose(delta: number): void {
    for (const cap of this.caps.values()) {
      cap.progress = cap.open ? Math.min(1, cap.progress + delta * 5) : 0;
      if (this.reducedMotion && cap.open) cap.progress = 1;
      const lift = 1 - (1 - cap.progress) ** 3;
      cap.mesh.position.y = cap.y + lift * 1.4;
      cap.mesh.rotation.z = cap.progress * -0.85;
      cap.mesh.scale.setScalar(1 - cap.progress * 0.7);
      cap.mesh.visible = cap.progress < 1;
    }
    for (const cup of this.cups.values()) {
      cup.progress = cup.spent ? Math.min(1, cup.progress + delta * 3.5) : 0;
      if (this.reducedMotion && cup.spent) cup.progress = 1;
      const fold = 0.06 + 0.94 * (1 - cup.progress) ** 3;
      cup.lid.position.y = cup.height * fold;
      cup.lid.visible = cup.progress > 0.4;
      cup.walls.scale.y = fold;
    }
  }

  /** Nothing on the board would move if it were drawn again. */
  get still(): boolean {
    return !this.posed.some(Boolean) && !this.presses.some((_, tube) => this.restless(tube)) && !this.busy && !this.sparks.active && !this.shake.active && !this.hops.length && !this.wave.active && this.pulses.every((pulse) => pulse === 0) && this.plaques.every((plaque) => plaque.pulse === 0)
      && [...this.caps.values()].every((cap) => cap.progress === (cap.open ? 1 : 0))
      && [...this.cups.values()].every((cup) => cup.progress === (cup.spent ? 1 : 0));
  }

  /** Whether a tube's top group belongs up: not while the finger has it, nor before the last marble has joined it. */
  private holds(tube: number): boolean {
    return this.selected === tube && !this.dragging.length && this.identities[tube]!.length > 0 && !this.arrivals.has(tube);
  }

  private restless(tube: number): boolean {
    if (!this.presses[tube]!.resting || !this.leans[tube]!.resting || this.holds(tube) !== this.lifted[tube]!.on) return true;
    const lid = this.lids[tube]!;
    if (lid.age >= 0 && lid.age < Infinity) return true;
    const slots = this.lifts[tube]!, first = this.groupStart[tube]!;
    for (let slot = 0; slot < slots.length; slot++) {
      if (!slots[slot]!.spring.resting || slots[slot]!.up !== (this.lifted[tube]!.on && slot >= first && slot < this.identities[tube]!.length)) return true;
    }
    return false;
  }

  private settleSlot(slot: { up: boolean; spring: Spring }, up: boolean): void {
    slot.up = up;
    slot.spring.reset();
  }

  /** Raises or drops a tube's top group one marble after another: the top one leads out, the bottom one leads in. */
  private stepLift(tube: number, room: number): void {
    const state = this.lifted[tube]!, slots = this.lifts[tube]!, top = this.identities[tube]!.length - 1, first = this.groupStart[tube]!;
    if (this.holds(tube) !== state.on) { state.on = !state.on; state.since = 0; }
    state.since += FIXED_SECONDS;
    let ceiling = Math.max(0, room);
    for (let slot = slots.length - 1; slot >= 0; slot--) {
      const { spring } = slots[slot]!, up = state.on && slot >= first && slot <= top;
      if (slots[slot]!.up !== up && (this.reducedMotion || state.since > Math.max(0, up ? top - slot : slot - first) * LIFT_STAGGER)) {
        slots[slot]!.up = up;
        if (!this.reducedMotion) spring.value += up ? -LIFT : LIFT;
      }
      spring.step(FIXED_SECONDS);
      const rest = slots[slot]!.up ? LIFT : 0;
      // Never into the marble above, never through the one below: a dropped group lands and the column gives.
      if (rest + spring.value > ceiling) { spring.value = ceiling - rest; spring.velocity = Math.min(0, spring.velocity); }
      if (rest + spring.value < 0) {
        spring.value = -rest;
        if (spring.velocity < -4) this.presses[tube]!.kick(-PRESS_KICK * 0.5 * this.weight);
        spring.velocity *= -0.2;
      }
      if (slot <= top) ceiling = rest + spring.value + 0.03;
    }
  }

  private stepLid(tube: number, carried: number): void {
    const lid = this.lids[tube]!, { group } = lid;
    group.visible = lid.age >= LID_WAIT;
    if (lid.age < 0) return;
    if (lid.age < LID_WAIT) {
      // It comes down only when nothing is in the air above the rack.
      if (this.reducedMotion) lid.age = Infinity;
      else if (lid.age + FIXED_SECONDS < LID_WAIT || !this.flying.length) lid.age += FIXED_SECONDS;
    } else lid.age += FIXED_SECONDS;
    const age = lid.age - LID_WAIT, since = age - LID_FALL;
    if (since > LID_SETTLE) lid.age = Infinity;
    group.visible = age >= 0;
    if (!group.visible) return;
    const fall = since >= 0 ? 0 : 1 - (age / LID_FALL) ** 2;
    const squash = since >= 0 && since <= LID_SETTLE ? 0.45 * Math.exp(-since * 14) * Math.cos(since * 36) : 0;
    if (since >= 0 && since < FIXED_SECONDS) this.presses[tube]!.kick(-PRESS_KICK * 0.6 * this.weight);
    const size = Math.min(1, 0.5 + age * 6);
    group.scale.set(size * (1 + squash * 0.12), size * (1 - squash), size * (1 + squash * 0.12));
    group.position.y = rimHeight(this.definition, tube) - TUBE_SEAT + fall * 1.3 + Math.max(0, carried);
  }

  override step(): void {
    super.step();
    this.clock += FIXED_SECONDS;
    if (this.weight === 1) for (const at of this.flying) this.sparks.trail(at, 0xffe2ab, .065, .105);
    if (this.hops.length) this.hops = this.hops.filter((hop) => (hop.age += FIXED_SECONDS) < HOP_SECONDS);
    for (let tube = 0; tube < this.presses.length; tube++) this.poseTube(tube);
    if (this.owed && !this.dragging.length && this.selected !== this.owed.tube && !this.restless(this.owed.tube)) this.payOff(this.owed.tube, this.owed.color);
    if (!this.celebrating) this.sparks.step(FIXED_SECONDS);
    // The water drifts only on ticks the board is already moving for.
    this.yard.step(FIXED_SECONDS);
    this.commitmentPose(FIXED_SECONDS);
    this.rims.forEach((rim, index) => {
      const pulse = Math.max(0, (this.pulses[index] ?? 0) - FIXED_SECONDS * 3);
      this.pulses[index] = pulse;
      const cup = this.cups.get(index);
      if (cup) rim.position.y = cup.lid.position.y;
      rim.scale.setScalar(1 + Math.sin(pulse * Math.PI) * .12 + (this.selected === index ? .06 : 0) + this.wave.pulse(index) * .085);
    });
    for (const plaque of this.plaques) {
      plaque.pulse = Math.max(0, plaque.pulse - FIXED_SECONDS / 0.45);
      plaque.group.scale.setScalar(1 + Math.sin(plaque.pulse * Math.PI) * 0.3);
    }
  }

  /** One tube and its column for this tick: the lifted group, the press of a landing, the hop, the bow and the rock on its seat. */
  private poseTube(tube: number): void {
    const bow = this.wave.pulse(tube) * .55, hop = this.hops.find((entry) => entry.tube === tube);
    if (!this.posed[tube] && !bow && !hop && !this.restless(tube)) return;
    const slots = this.lifts[tube]!, ids = this.identities[tube]!, { x, z } = this.rack.places[tube]!;
    // Room under whatever is still leaving this tube or passes over it.
    const room = this.headroom(x, z, ids) - FIRST_SLOT - (ids.length - 1) * STEP;
    this.stepLift(tube, room);
    const lean = this.leans[tube]!.step(FIXED_SECONDS);
    // It springs back only into that room, and taller than it stands only when nothing more is about to land on it.
    const tall = 1 + Math.max(-0.18, Math.min(this.arrivals.has(tube) ? 0 : 0.06, room / Math.max(0.5, ids.length - 0.5), this.presses[tube]!.step(FIXED_SECONDS)));
    const rise = bow + (hop ? Math.sin(hop.age / HOP_SECONDS * Math.PI) * 0.3 : 0);
    this.cages[tube]!.rotation.z = lean;
    // Marbles rest on one another: each one's foot stands on the top of the one below, however flat that is drawn.
    let sunk = 0, carried = 0;
    for (let slot = 0; slot < ids.length; slot++) {
      if (this.dragging.includes(ids[slot]!)) continue;
      const at = slots[slot]!, y = FIRST_SLOT + slot * STEP;
      carried = rise + (at.up ? LIFT : 0) + at.spring.value;
      sunk = this.squeeze(ids[slot]!, sunk + carried, tall, -Math.sin(lean) * (y + sunk + carried - TUBE_SEAT), y + Math.max(0, room)) - carried - y - RADIUS;
    }
    this.stepLid(tube, carried + sunk);
    this.posed[tube] = bow > 0 || !!hop || this.restless(tube);
  }

  /** What reached its tube since this was last asked: the sounds follow contact, never the accepted move. */
  takeLandings(): readonly TubeLanding[] {
    if (!this.landings.length) return this.landings;
    const landed = this.landings;
    this.landings = [];
    return landed;
  }

  /** A marble has touched down. The column gives under it; the first of a group wakes the rim, the last sets off what the move earned. */
  protected override contact(id: string, at: Point3): void {
    const tube = this.identities.findIndex((ids) => ids.includes(id));
    if (tube < 0) return;
    if (!this.reducedMotion) this.presses[tube]?.kick(-PRESS_KICK * this.weight);
    const arrival = this.arrivals.get(tube);
    if (!arrival) return;
    if (!this.reducedMotion) this.leans[tube]!.kick(arrival.push * this.weight);
    if (arrival.first) {
      arrival.first = false;
      this.landings.push('seat');
      this.pulses[tube] = this.reducedMotion ? 0 : 1;
    }
    if (--arrival.left > 0) return;
    this.arrivals.delete(tube);
    // Held fast forward keeps the payoff and drops the small glint.
    if (this.weight === 1) this.sparks.land({ ...at, y: at.y + 0.3 }, COLORS[arrival.color].hex);
    if (arrival.completed) this.payOff(tube, arrival.color);
  }

  /** A tube is finished: its sound, burst, hop and lid. */
  private payOff(tube: number, color: Color): void {
    this.owed = null;
    this.wave.last = tube;
    this.landings.push('complete');
    const top = this.position(tube, tubeContainer(this.definition, tube).capacity - 1);
    if (this.sparks.payoff({ ...top, y: top.y + 0.5 }, COLORS[color].hex) === 2 && this.weight === 1) this.shake.kick();
    this.lids[tube]!.age = 0;
    this.posed[tube] = true;
    if (!this.reducedMotion) this.hops.push({ tube, age: 0 });
  }

  celebrate(clean = 1): void {
    this.celebrating = true;
    const pieces = this.identities.flatMap((ids, index) => ids.length ? [{
      index, at: this.position(index, ids.length - 1), tint: Number(this.rims[index]!.userData['restColor']),
    }] : []);
    this.wave.start(pieces, this.yard.corners, this.camera, this.sparks, clean, this.reducedMotion);
    // The finished rack stays: it is the picture. The tube that completed it answers with more than any before it.
    const last = pieces.find(({ index }) => index === this.wave.last);
    if (last) this.sparks.bloom({ ...last.at, y: last.at.y + 0.9 }, [last.tint], clean, this.camera, innerWidth, innerHeight, 0.38 * screenWidth());
  }

  advanceCelebration(seconds: number): void {
    this.wave.step(seconds, this.sparks);
    this.sparks.step(seconds);
  }

  finishCelebration(): void {
    this.wave.clear();
    this.sparks.clear();
    // The footer can arrive between fixed ticks while a column is still drawn in its bow.
    this.identities.forEach((ids, tube) => {
      for (const id of ids) this.squeeze(id, 0);
      this.rims[tube]!.scale.setScalar(1);
      this.cages[tube]!.rotation.z = 0;
      if (this.lids[tube]!.age >= 0) { this.lids[tube]!.age = Infinity; this.stepLid(tube, 0); }
    });
  }

  override dispose(): void {
    this.sparks.dispose();
    this.yard.dispose();
    super.dispose();
    for (const material of [...this.badgeMaterials.values(), ...this.railMaterials.values()]) {
      material.map?.dispose();
      material.dispose();
    }
  }

  moved(result: Extract<TubeMoveResult, { ok: true }>, state: TubeState, starts?: readonly Point3[]): void {
    const moved = this.identities[result.from]?.splice(result.fromSlot, result.count) ?? [];
    const origins = starts?.slice(-result.count);
    moved.forEach((id, offset) => { const at = origins?.[offset]; if (at) this.placeMarble(id, at); });
    // A group is one colour, so which marble takes which place is free: the top one leaves first and lands deepest,
    // and no marble has to pass through another on the way out or on the way in. A dragged group already hangs above
    // the glass, so there its lowest marble goes first.
    if (!origins?.length) moved.reverse();
    const joined = this.identities[result.to]!, foot = joined.length;
    this.settle(joined);
    joined.push(...moved);
    const source = this.rack.places[result.from]!, destination = this.rack.places[result.to]!;
    const dx = destination.x - source.x, dz = destination.z - source.z, distance = Math.hypot(dx, dz);
    let clearance = 0;
    for (const [i, at] of this.rack.places.entries()) {
      // Include the rim, the right-hand pattern rail, and the marble's stretched radius.
      const t = Math.min(1, Math.max(0, ((at.x - source.x) * dx + (at.z - source.z) * dz) / (distance * distance)));
      if (Math.hypot(source.x + dx * t - at.x, source.z + dz * t - at.z) > 2.25) continue;
      const cap = this.caps.get(i);
      clearance = Math.max(clearance, rimHeight(this.definition, i) + RIM_CLEARANCE,
        cap && cap.progress === 1 ? 0 : tubeTop(this.definition, i) + 0.66);
    }
    const duration = origins?.length ? 0.185 : flightSeconds(distance), stagger = origins?.length ? 0.045 : chainSeconds(distance);
    // A group sent to a mouth that is still busy waits only as long as it needs to land behind the last marble there.
    // Nor does it leave before its own marbles have landed, or while its way crosses that of one already sent.
    const ends = moved.map((id, order) => ({ from: this.leaves(id), to: this.position(result.to, foot + order), duration, clear: clearance }));
    // A dragged group crosses level: an arc would lift the first marble into the one held above it.
    const arc = (end: { from: Point3; to: Point3 }): number => origins?.length ? 0 : arcHeight(Math.hypot(end.to.x - end.from.x, end.to.z - end.from.z));
    const wait = this.berth(moved, Math.max(this.clearAt[result.to]! + stagger - this.clock - duration, ...moved.map((id) => this.landsIn(id))), (after) =>
      ends.map((end, order) => ({ ...end, delay: after + order * stagger, arc: arc(end) })));
    const last = wait + (moved.length - 1) * stagger;
    this.clearAt[result.to] = this.clock + last + duration;
    this.clearAt[result.from] = Math.max(this.clearAt[result.from]!, this.clock + last + duration / 4);
    moved.forEach((id, order) => {
      this.flights.set(id, { delay: wait + order * stagger, duration, clear: clearance, arc: arc(ends[order]!), bounce: order === moved.length - 1 ? 1 : 0 });
    });
    // The marbles that leave take off from where they stand; any that found no room drop back.
    for (let slot = result.fromSlot; slot < result.fromSlot + result.count; slot++) this.settleSlot(this.lifts[result.from]![slot]!, false);
    this.posed[result.from] = true;
    this.layout(state, true);
    this.flights.clear();
    this.arrivals.delete(result.from);
    if (this.owed?.tube === result.from) this.owed = null;
    // A second group sent after one still in the air shares its landing: only the last marble of both finishes the tube.
    this.arrivals.set(result.to, { left: result.count + (this.arrivals.get(result.to)?.left ?? 0), first: true, completed: result.completedTube, color: result.color,
      push: -Math.sign(dx) * ROCK / (rimHeight(this.definition, result.to) - TUBE_SEAT) * 11 });
    this.glow(state);
    // Flecks where the group lifts off; everything the landing earns waits for contact.
    const lifted = origins?.[origins.length - 1] ?? this.position(result.from, result.fromSlot + result.count - 1);
    this.sparks.tap(lifted);
    // Full of one colour that belongs in another home: point at that home, without a sound or a word, since the move was legal.
    const tube = state.tubes[result.to]!;
    const container = tubeContainer(this.definition, result.to);
    if (!result.completedTube && !this.reducedMotion && tube.length === container.capacity && tube.every((color) => color === tube[0])) {
      for (const plaque of this.plaques) if (plaque.color === tube[0]) plaque.pulse = 1;
    }
  }
}
