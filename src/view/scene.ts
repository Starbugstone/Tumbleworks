import { WinWave } from './win-wave';
import { funnelChute, funnelFeed, funnelTransferPose, type FunnelChute } from './funnel-transfer';
import { dispatchPlates, jamShutter, transferRails } from './dispatch-plate';
import { crateRack } from './crate-rack';
import { beltWarmth, boxLeap, boxZ, crateFall, crateToss, docking, LEAP_SECONDS, QUEUE, rackLine, type Leap, type Toss } from './funnel-feel';
import { beltDeck, beltOutline, ring, slab } from './belt-deck';
import { FigureEightTrack, RoundedCircuit } from '../engine/belt-path';
import { BeltSurface } from './belt-surface';
import * as THREE from 'three';
import { bakeOcclusion, candy, moulded } from '../engine/candy';
import { Shake } from '../engine/shake';
import { landingWeight, seat, SEAT_SECONDS, Spring } from '../engine/arrival';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Sparks } from '../engine/sparks';
import { workshopGlass } from '../engine/glass';
import { FIXED_SECONDS } from '../engine/physics';
import { MarbleCrowd } from '../engine/crowd';
import { frameBoard } from '../engine/framing';
import { focusOn } from '../engine/finish';
import type { Stage } from '../engine/stage';
import type { Machine, MachineEvent, MarbleDelivery, Pose } from '../machine/machine';
import { BOX, CRATE, FUNNEL, funnelFaces, funnelHalfWidth, MARBLE_RADIUS, RACEWAY, Track, columnX, dockX } from '../machine/layout';
import { shelfMarks, type ShelfMarks } from '../sim/shelf-marks';
import type { Color } from '../sim/types';
import { COLORS, decal } from './art';
import { ARCADE, ArcadeYard, bodyPlastic, fuse, plate, roundRect, hull, tinted } from './arcade';

const DECK_TOP = RACEWAY.floorY;
const RIM_TOP = RACEWAY.floorY + RACEWAY.wallHeight;
const CAMERA_DIRECTION = new THREE.Vector3(0, 0.82, 0.57).normalize();
/** Wide enough to carry the machine, narrow enough that its near corners stay on the phone. */
const HULL_MAX = 4.6;
/** A well ends with the last box its queue shows. */
const wellEnd = (boxes: number): number => boxes > 1 ? QUEUE.z + (Math.min(BOX.queueVisible, boxes - 1) - 1) * QUEUE.spacing + .5 : BOX.z + 1.06;
const PLATFORM = ARCADE.deck;
const PLATFORM_DARK = ARCADE.edge;
const CHANNEL = ARCADE.track;

const plastic = (color: number, roughness = 0.42): THREE.MeshStandardMaterial =>
  candy(new THREE.MeshStandardMaterial({ color, roughness, metalness: 0, envMapIntensity: 0.7 }));
/** Glossy toy plastic, without the clearcoat layer the marbles keep. */
const shiny = (color: number): THREE.MeshStandardMaterial =>
  candy(new THREE.MeshStandardMaterial({ color, roughness: 0.12, metalness: 0, envMapIntensity: 1.5 }));

/**
 * A moulded toy tray: a floor and a wall that runs round it with round corners and a rolled lip, which is
 * what catches the light. Outer size, floor and wall are the machine's own measurements. The walls also come
 * alone: a tipped crate lets its floor go, so nothing passes through it.
 */
function trayGeometry(halfWidth: number, halfDepth: number, floor: number, wallHeight: number, wall: number, corner: number): { tray: THREE.BufferGeometry; walls: THREE.BufferGeometry } {
  const lip = Math.min(0.035, wall * 0.4);
  const outline = new THREE.Shape();
  roundRect(outline, halfWidth - lip, halfDepth - lip, corner);
  const base = new THREE.ExtrudeGeometry(outline, { depth: floor, bevelEnabled: false, curveSegments: 5 });
  const ring = new THREE.Shape();
  roundRect(ring, halfWidth - lip, halfDepth - lip, corner);
  const hole = new THREE.Path();
  roundRect(hole, halfWidth - wall + lip, halfDepth - wall + lip, Math.max(0.02, corner - wall));
  ring.holes.push(hole);
  const walls = new THREE.ExtrudeGeometry(ring, { depth: wallHeight - lip, bevelEnabled: true, bevelThickness: lip, bevelSize: lip, bevelSegments: 2, curveSegments: 5 });
  walls.translate(0, 0, floor);
  const merged = mergeGeometries([base, walls]);
  base.dispose();
  if (!merged) throw new Error('Tray geometry could not be merged');
  return { tray: moulded(merged.rotateX(-Math.PI / 2)), walls: moulded(walls.rotateX(-Math.PI / 2)) };
}

function stadium(track: Track, radius: number): THREE.Shape {
  const { straightHalf: s, centerZ: cz } = track;
  // Drawn in x-y and laid flat, so shape y becomes world -z.
  const shape = new THREE.Shape();
  shape.moveTo(-s, -cz + radius);
  shape.lineTo(s, -cz + radius);
  shape.absarc(s, -cz, radius, Math.PI / 2, -Math.PI / 2, true);
  shape.lineTo(-s, -cz - radius);
  shape.absarc(-s, -cz, radius, -Math.PI / 2, Math.PI / 2, true);
  return shape;
}
/** Only floors receive shadows: sampling them on every crate and box cost a tenth of a frame. */
function rounded(width: number, height: number, depth: number, material: THREE.Material, radius = 0.1, floor = false): THREE.Mesh {
  const mesh = new THREE.Mesh(new RoundedBoxGeometry(width, height, depth, 3, Math.min(radius, width / 2, height / 2, depth / 2)), material);
  mesh.castShadow = true;
  mesh.receiveShadow = floor;
  return mesh;
}

const BOX_FILL_ORDER: readonly number[] = [0, 2, 1];
const BOX_SHAKE_SECONDS = 0.24;
/** A box hops once as it rolls up to its dock; a crate swells once as it becomes the one to tap. */
const BOX_HOP_SECONDS = 0.3;
/** A landing drives the box down on its spring: a little under a tenth of a unit, one overshoot, then rest. */
const BOX_DIP_KICK = 5.6;
/** The deepest a box sinks, however many marbles land on it together. */
const BOX_DIP_DEPTH = 0.1;
/** The box rocks toward the pocket that was hit, about five degrees, and rocks back. */
const BOX_ROCK_KICK = 3.6;
/** Marbles already seated hop a moment after the blow reaches them. */
const BOX_JOSTLE_SECONDS = 0.2;
/** Where a seated marble's centre rests above its box's base, as the machine places it. */
const BOX_SEAT_Y = BOX.floorThickness + MARBLE_RADIUS;
/** Distance in one tick above which a marble is flying or falling, not riding the belt. */
const TRAIL_STEP = 0.115;
const CRATE_SWELL_SECONDS = 0.32;
/** An accepted tap answers on its own frame: the rim lights for a moment and the tray swells, outward only, round its load. */
const CRATE_FLASH_SECONDS = 0.055;
const CRATE_KICK_SECONDS = 0.13;
/** A crate that has fallen a row dips about a tenth of a unit and comes back once. */
const CRATE_LAND_KICK = 5;
const HOPPER_KICK = 3.6;
const WARM_RIM = new THREE.Color(0xd2452a);
/** The label face of a docked box leans back to look straight up at the phone camera. */
const APRON = { back: 0.34, top: 0.45, front: 0.98, foot: 0.05, lean: -0.85 } as const;
/** `kickAge` counts from the accepted tap, `rest` is the row the crate last stood on, and `y` and `z` are how far it is drawn from where the machine has it: its load goes with it. */
interface CrateVisual { readonly group: THREE.Group; readonly shell: THREE.Mesh; readonly paint: THREE.Material; kickAge: number; readonly settle: Spring; restY: number; restZ: number; loaded: boolean; y: number; z: number }
/** `leapAge` counts game time from the moment a finished box leaves its dock until it is gone; -1 while it stands. */
interface BoxVisual { group: THREE.Group; badge: THREE.Object3D; leapAge: number; gain: number; readonly trail: THREE.Vector3; machineScale: number; shakeAge: number; hopAge: number; jostleAge: number; readonly dip: Spring; readonly rock: Spring; bounce: number; spin: number; roll: number; seatY: number; offsetX: number; offsetY: number; offsetZ: number; shared?: true }
/** `pause` stands over a full box while its partner still fills: the same sign Loop Sort uses for a held pour. */
interface PalletVisual { mesh: THREE.Mesh; pause: THREE.Group; first: BoxVisual; second: BoxVisual; docks: readonly [number, number]; index: number; completed: boolean }
/** `flight` is how far through its throw to a box a marble is; `seatAge` is seconds since it touched down there. */
interface Tracked { previous: Pose; current: Pose; crate: CrateVisual | null; box: BoxVisual | null; slot: number; landed: boolean; flight: number; flightBefore: number; seatAge: number; seatWeight: number }
/** Forked shelves: a padlock on each crate that cannot be tipped yet, strapped to every crate still in its way. */
interface ShelfLocks {
  readonly straps: THREE.InstancedMesh;
  readonly bodies: THREE.InstancedMesh;
  readonly shackles: THREE.InstancedMesh;
  released: number;
  locked: ReadonlySet<number>;
  links: ShelfMarks['straps'];
  /** Ages in seconds of the padlocks popping off, the refused padlocks shaking and their straps flashing. */
  readonly popping: Map<number, number>;
  readonly shaking: Map<number, number>;
  readonly flashing: Map<number, number>;
}
const LOCK_POP_SECONDS = 0.22;
const LOCK_SHAKE_SECONDS = 0.32;
const STRAP_FLASH_SECONDS = 0.6;
const STRAP_COLOR = new THREE.Color(0x273f48);
const STRAP_FLASH = new THREE.Color(0xffe7a8);
/** Leans the padlock back so its face looks up at the phone camera. */
const LOCK_TILT = -1.0;
/** The padlock hangs beside the crate's centred pattern, never over it. */
const LOCK_SIDE = 0.68;
/** How far the pair handle rises above the crates' rims. */
const PAIR_RISE = 0.35;
const SEAL_POP_SECONDS = 0.2;

/** The Funnel Sort platform: crates over a clear dish, the belt loop, and docks of boxes in front. */
export class MachineScene {
  readonly scene: THREE.Scene;
  readonly camera = new THREE.PerspectiveCamera(46, 1, 1, 200);
  private machine: Machine | null = null;
  private crowd: MarbleCrowd | null = null;
  private readonly level = new THREE.Group();
  private belt: BeltSurface | null = null;
  private readonly tracked = new Map<number, Tracked>();
  /** Paired crates' shared handles. */
  private readonly links: { group: THREE.Group; from: number; to: number }[] = [];
  private shelf: ShelfLocks | null = null;
  private readonly lockMatrix = new THREE.Matrix4();
  private readonly lockTurn = new THREE.Quaternion();
  private readonly lockEuler = new THREE.Euler();
  private readonly lockPlace = new THREE.Vector3();
  private readonly lockSize = new THREE.Vector3();
  private readonly shackleOffset = new THREE.Matrix4().makeTranslation(0, 0.26, 0);
  private readonly strapA = new THREE.Vector3();
  private readonly strapB = new THREE.Vector3();
  private readonly strapAxis = new THREE.Vector3();
  private readonly unitX = new THREE.Vector3(1, 0, 0);
  private readonly linkA = new THREE.Vector3();
  private readonly linkB = new THREE.Vector3();
  private readonly linkAxis = new THREE.Vector3();
/** A sealed dock's lid sits over its front box; the matching key tab sits on the box that opens it. */
  private readonly shutters = new Map<number, { group: THREE.Group; key: THREE.Group; lift: number }>();
  private readonly crates = new Map<number, CrateVisual>();
  private readonly boxes = new Map<string, BoxVisual>();
  private readonly pallets: PalletVisual[] = [];
  /** Every box's three pockets, lit and unlit, in two draws: one mesh per pocket cost a draw each. */
  private pockets: { on: THREE.InstancedMesh; off: THREE.InstancedMesh } | null = null;
  private readonly pocketMatrix = new THREE.Matrix4();
  private readonly pocketOffsets = [0, 1, 2].map((slot) => new THREE.Matrix4().makeTranslation((slot - 1) * BOX.slotSpacing, BOX.height - 0.09, 0));
  /** One plastic and one printed pattern per colour, shared by every crate and box of that colour. */
  private readonly paints = new Map<Color, THREE.MeshStandardMaterial>();
  private boxShells: THREE.InstancedMesh | null = null;
  private readonly boxTints = new Map<Color, THREE.Color>();
  private crateShell: ReturnType<typeof trayGeometry> | null = null;
  /** Every docked box's sloping label face, in one draw. */
  private aprons: THREE.InstancedMesh | null = null;
  private readonly apronMatrix = new THREE.Matrix4();
  private readonly leap: Leap = { x: 0, y: 0, z: 0, spin: 0, tilt: 0, size: 1, squash: 0 };
  private readonly toss: Toss = { y: 0, z: 0, tilt: 0, size: 1 };
  private hopper: THREE.Group | null = null;
  /** The hopper gives under a pour and leans toward the side it lands on; the pile inside goes with it. */
  private readonly jolt = new Spring(5, 0.32);
  private readonly sway = new Spring(5, 0.32);
  /** The belt's rim, throat and chute lip share one enamel, which warms as the belt fills. */
  private rim: THREE.MeshStandardMaterial | null = null;
  private warmth = 0;
  private readonly coolRim = new THREE.Color(ARCADE.rim);
  private readonly decals = new Map<Color, THREE.MeshBasicMaterial>();
  private previousCrates: ReturnType<Machine['readCrates']> = [];
  private currentCrates: ReturnType<Machine['readCrates']> = [];
  private previousBoxes: ReturnType<Machine['readBoxes']> = [];
  private currentBoxes: ReturnType<Machine['readBoxes']> = [];
  private readonly hitTargets: THREE.Mesh[] = [];
  private readonly raycaster = new THREE.Raycaster();
  private readonly lightOff = plastic(0x202636, 0.54);
  private readonly lightOn = new THREE.MeshStandardMaterial({ color: 0xfff1b0, emissive: 0xffd45e, emissiveIntensity: 1.6 });
  private readonly flash = Object.assign(shiny(0xfff4d6), { vertexColors: true });
  private readonly glass = workshopGlass(new THREE.MeshStandardMaterial({ color: 0xd6ecff, transparent: true, opacity: 0.30, roughness: 0.10, metalness: 0, depthWrite: false, envMapIntensity: 1.6 }));
  /** The chute is a pipe the eye should follow, so it is a little milkier than the dish. */
  private readonly chuteGlass = workshopGlass(new THREE.MeshStandardMaterial({ color: 0xcfe9ff, transparent: true, opacity: 0.36, roughness: 0.12, metalness: 0, depthWrite: false, envMapIntensity: 1.8 }));
  /** Materials that outlive a level, shared by every level this scene draws. */
  private readonly kept = new Set<THREE.Material>([this.glass.back, this.glass.front, this.glass.flat, this.chuteGlass.back, this.chuteGlass.front, this.chuteGlass.flat, this.lightOff, this.lightOn, this.flash]);
  private readonly tempA = new THREE.Quaternion();
  private readonly tempB = new THREE.Quaternion();
  private readonly sparks: Sparks;
  private readonly swells = new Map<number, number>();
  private readonly reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  private readonly delivery: MarbleDelivery = { dock: -1, box: -1, slot: 0, fraction: 0, landed: false, release: { x: 0, y: 0, z: 0 } };
  private chutes: FunnelChute[] = [];
  private readonly deliveryTarget = new THREE.Vector3();
  private readonly cargo = new THREE.Vector3();
  private yard: ArcadeYard | null = null;
  private dispatch: ReturnType<typeof dispatchPlates> | null = null;
  private readonly jamStops: THREE.Mesh[] = [];
  private readonly shake = new Shake();
  restingWin = false;
  private readonly wave = new WinWave();
  /** 1 at the player's own speed, less while fast forward is held: every landing answers that much. */
  private weight = 1;
  private readonly seated = { lift: 0, wide: 1, tall: 1 };
  private framing: { x: number; y: number; z: number }[] = [];

  constructor(private readonly stage: Stage) {
    this.scene = stage.createScene('arcade');
    this.sparks = new Sparks(this.scene, BOX.halfWidth * 2);
    this.scene.add(this.level);
  }

  private buildPlatform(): void {
    if (!this.machine) return;
    // The belt is one textured strip whose plates scroll with belt travel: motion without heavy marks.
    // Plates are long enough that three ticks per frame at 30 fps still reads as forward travel,
    // and a whole number of them closes the loop, so no seam jumps at the join.
    const track = this.machine.track;
    const enamel = this.rim = shiny(ARCADE.rim);
    const plateLength = track instanceof RoundedCircuit
      ? track.length / Math.round(this.machine.board.beltCapacity / 3)
      : this.machine.slotPitch * 3;
    this.belt = new BeltSurface(track, RACEWAY.channelHalf - 0.03, DECK_TOP, plateLength);
    this.level.add(this.belt.mesh);
    if (track instanceof RoundedCircuit) {
      const { channelHalf, wallThickness } = RACEWAY;
      const base = beltOutline(track, channelHalf + wallThickness);
      const rim = ring(base.clone(), beltOutline(track, channelHalf));
      const island = beltOutline(track, -channelHalf);
      const side = plastic(ARCADE.shell);
      this.level.add(slab(base, 0, DECK_TOP, side, plastic(CHANNEL, 0.55)),
        slab(rim, DECK_TOP, RIM_TOP, side, enamel),
        slab(island, DECK_TOP, RIM_TOP, plastic(PLATFORM_DARK), shiny(PLATFORM)));
      return;
    }
    if (!(track instanceof Track)) {
      this.level.add(beltDeck(track, RACEWAY.channelHalf, DECK_TOP, RACEWAY.wallHeight, enamel));
      return;
    }
    const outer = track.radius + RACEWAY.channelHalf + RACEWAY.wallThickness;
    const inner = track.radius - RACEWAY.channelHalf;
    const side = plastic(ARCADE.shell);
    const deck = slab(stadium(track, outer), 0, DECK_TOP, side, plastic(CHANNEL, 0.55));
    const rim = slab(ring(stadium(track, outer), stadium(track, track.radius + RACEWAY.channelHalf)), DECK_TOP, RIM_TOP, side, enamel);
    const island = slab(stadium(track, inner), DECK_TOP, RIM_TOP, plastic(PLATFORM_DARK), shiny(PLATFORM));
    this.level.add(deck, rim, island);
  }

  /** A clear pipe from the neck to the belt entry: the one place marbles join the belt, on every track shape. */
  private buildChute(machine: Machine): void {
    const { top: neck, bottom: exit } = funnelFeed(machine.track, machine.entryDistance);
    const top = new THREE.Vector3(neck.x, neck.y, neck.z);
    const bottom = new THREE.Vector3(exit.x, exit.y, exit.z);
    const { chuteRadius } = FUNNEL;
    const axis = bottom.clone().sub(top);
    const length = axis.length();
    const pipe = this.chuteGlass.mesh(new THREE.CylinderGeometry(chuteRadius, chuteRadius, length, 24, 1, true), 1);
    pipe.position.copy(top).addScaledVector(axis, 0.5);
    pipe.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), axis.normalize());
    const lip = new THREE.Mesh(new THREE.TorusGeometry(chuteRadius + 0.02, 0.05, 10, 28), this.rim!);
    lip.position.copy(bottom);
    lip.quaternion.copy(pipe.quaternion);
    lip.rotateX(Math.PI / 2);
    this.level.add(pipe, lip);
  }

  /**
   * The toy's body in one draw: one moulded hull under the belt and the docks, a dark well under each queue,
   * and the rack behind the crates and the glass dish. Cargo is always read against the machine's own dark
   * plastic, never against the bright frame or the worktop around it.
   */
  private buildBody(machine: Machine, half: number, frontZ: number): void {
    const track = machine.track, queues = machine.board.docks, docks = queues.length;
    this.chutes = queues.map((_, i) => funnelChute(track, dockX(i, docks)));
    const samples = Array.from({ length: 64 }, (_, i) => track.point(i * track.length / 64));
    const span = Math.max(...samples.map(p => Math.abs(p.x))) + RACEWAY.channelHalf + .2;
    const back = Math.min(...samples.map(p => p.z)) - RACEWAY.channelHalf;
    const nose = Math.max(...samples.map(p => p.z)) + RACEWAY.channelHalf;
    const line = rackLine(machine.readCrates()), foot = line.foot.z - .2;
    const width = Math.min(HULL_MAX, Math.max(span + .3, dockX(0, docks) + BOX.halfWidth + .42));
    const columns = Array.from({ length: machine.sourceColumns }, (_, i) => columnX(i, machine.sourceColumns));
    const parts = [
      ...crateRack(half, columns, line),
      ...hull(width, (frontZ - foot) / 2, (frontZ + foot) / 2, .8).map(part => part.translate(0, -.06, 0)),
      // A belt wider than the hull keeps a foot of its own under it.
      plate(span + .07, (nose - back) / 2 + .13, -.09, .4, Math.min(span, (nose - back) / 2) * .83, .08, ARCADE.shell, (back + nose) / 2),
    ];
    if (!(track instanceof FigureEightTrack)) {
      // A bead round the island keeps the middle of the ring from reading as a blank lid.
      const inlay = (inset: number): THREE.Shape => track instanceof Track ? stadium(track, track.radius - inset) : beltOutline(track, -inset);
      const bead = new THREE.ExtrudeGeometry(ring(inlay(RACEWAY.channelHalf + .24), inlay(RACEWAY.channelHalf + .32)), { depth: .05, bevelEnabled: false });
      parts.push(tinted(bead.rotateX(-Math.PI / 2).translate(0, RIM_TOP - .01, 0), ARCADE.rim));
    }
    for (let dock = 0; dock < docks; dock++) {
      const x = dockX(dock, docks);
      parts.push(...transferRails(track, x));
      const { head, nose, yaw } = this.chutes[dock]!;
      const stop = jamShutter((head.x + nose.x) / 2, (head.y + nose.y) / 2 + .10,
        (head.z + nose.z) / 2, BOX.halfWidth * 1.45);
      stop.rotation.set(Math.atan(.12), yaw, 0, 'YXZ');
      this.jamStops.push(stop); this.level.add(stop);
      const end = wellEnd(queues[dock]!.length), start = BOX.z - .69;
      const depth = (end - start) / 2, mid = (start + end) / 2;
      parts.push(plate(BOX.halfWidth + .095, depth + .09, -.02, .3, .34, .03, ARCADE.shell, mid).translate(x, 0, 0));
      parts.push(plate(BOX.halfWidth + .03, depth + .025, .01, .12, .27, .02, CHANNEL, mid).translate(x, 0, 0));
    }
    const body = new THREE.Mesh(fuse(parts), bodyPlastic());
    body.castShadow = true;
    body.receiveShadow = true;
    this.level.add(body);
    const halfWidth = Math.max(half + .5, width) + .4;
    bakeOcclusion(this.stage.renderer, [body], { minX: -halfWidth, maxX: halfWidth, minZ: line.top.z - .6, maxZ: frontZ + .4 });
    this.dispatch = dispatchPlates(queues.map((queue,i) => ({
      x: dockX(i,docks), z: BOX.z + .3, halfWidth: BOX.halfWidth-.10, halfDepth: .96,
      color: queue.at(-1)!,
    })), .032, this.decals);
    this.level.add(this.dispatch);
    this.yard = new ArcadeYard(this.scene, halfWidth + .05, line.top.z - .3, frontZ, -.47);
  }

  private buildFunnel(columns: number): void {
    const half = funnelHalfWidth(columns);
    const { mouth, neck, mouthY, neckY, rimY } = FUNNEL;
    const midZ = (mouth.back + mouth.front) / 2;
    const depth = mouth.front - mouth.back;
    const group = new THREE.Group();
    const glassEdges: THREE.BufferGeometry[] = [];
    for (const face of funnelFaces(columns)) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(face.flatMap((p) => [p.x, p.y, p.z]), 3));
      geometry.setIndex([0, 1, 2, 0, 2, 3]);
      geometry.computeVertexNormals();
      group.add(new THREE.Mesh(geometry, this.glass.flat));
      const outer = face[0]!, inner = face[3]!;
      const start = new THREE.Vector3(outer.x, outer.y, outer.z);
      const end = new THREE.Vector3(inner.x, inner.y, inner.z);
      const direction = end.clone().sub(start);
      const edge = new THREE.CylinderGeometry(0.028, 0.028, direction.length(), 6);
      edge.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize()));
      edge.translate(...start.lerp(end, 0.5).toArray());
      glassEdges.push(edge);
    }
    const edgeGeometry = mergeGeometries(glassEdges)!;
    glassEdges.forEach(edge => edge.dispose());
    group.add(new THREE.Mesh(edgeGeometry, shiny(0xb3d1d5)));
    const rimHeight = rimY - mouthY;
    const rimMaterial = shiny(ARCADE.rim);
    const lips: THREE.BufferGeometry[] = [];
    for (const [x, z, w, d] of [[-half, midZ, 0.14, depth + 0.14], [half, midZ, 0.14, depth + 0.14], [0, mouth.back, half * 2 + 0.14, 0.14], [0, mouth.front, half * 2 + 0.14, 0.14]] as const) {
      const wall = this.glass.mesh(new THREE.BoxGeometry(w, 0.06, d));
      wall.position.set(x, mouthY + rimHeight / 2, z);
      wall.scale.y = rimHeight / 0.06;
      group.add(wall);
      const lip = rounded(w + 0.05, 0.10, d + 0.05, rimMaterial, 0.04);
      lip.position.set(x, rimY + 0.06, z);
      lip.updateMatrix();
      lips.push(lip.geometry.applyMatrix4(lip.matrix));
    }
    const rimGeometry = mergeGeometries(lips);
    for (const geometry of lips) geometry.dispose();
    if (!rimGeometry) throw new Error('Funnel rim geometry could not be merged');
    const rim = new THREE.Mesh(rimGeometry, rimMaterial);
    rim.castShadow = true;
    group.add(rim);
    const neckRing = new THREE.Mesh(new THREE.CylinderGeometry(neck.halfX + 0.17, neck.halfX + 0.12, 0.24, 28, 1, true), this.rim!);
    neckRing.position.set(0, neckY + 0.02, neck.z);
    group.add(neckRing);
    this.hopper = group;
    this.level.add(group);
  }

  private paint(color: Color): THREE.MeshStandardMaterial {
    let material = this.paints.get(color);
    if (!material) {
      // Crates and boxes are moulded in two tones: every shape drawn with this carries its own shading.
      material = shiny(COLORS[color].hex);
      material.vertexColors = true;
      this.paints.set(color, material);
    }
    return material;
  }

  private crateGroup(color: Color): CrateVisual {
    const group = new THREE.Group();
    const { halfWidth: hw, halfDepth: hd, floorThickness: ft, wallHeight: wh, wallThickness: wt } = CRATE;
    // One moulded tray per crate, shared by every crate on the board: one draw each.
    this.crateShell ??= trayGeometry(hw, hd, ft, wh, wt, 0.3);
    const paint = this.paint(color);
    const shell = new THREE.Mesh(this.crateShell.tray, paint);
    shell.castShadow = true;
    group.add(shell);
    const badge = decal(color, 0.60, this.decals);
    badge.position.set(0, ft + wh / 2, hd + 0.01);
    group.add(badge);
    return { group, shell, paint, kickAge: Infinity, settle: new Spring(4.5, 0.34), restY: 0, restZ: 0, loaded: true, y: 0, z: 0 };
  }

  /** All boxes have the same mould. Only their transform and paint vary between docks. */
  private buildBoxShells(count: number): THREE.InstancedMesh {
    const face = new THREE.Shape();
    roundRect(face, BOX.halfWidth - .025, BOX.halfDepth - .025, .18);
    for (const slot of [-1, 0, 1]) {
      const hole = new THREE.Path();
      hole.absarc(slot * BOX.slotSpacing, 0, MARBLE_RADIUS * .89, 0, Math.PI * 2, true);
      face.holes.push(hole);
    }
    const shell = new THREE.ExtrudeGeometry(face, { depth: BOX.height - .05, bevelEnabled: true,
      bevelThickness: .025, bevelSize: .025, bevelSegments: 2, curveSegments: 8 });
    shell.rotateX(-Math.PI / 2).translate(0, .025, 0);
    const material = shiny(0xffffff);
    material.vertexColors = true;
    const shells = new THREE.InstancedMesh(moulded(shell, .55, 1.12), material, count);
    shells.castShadow = true;
    shells.frustumCulled = false;
    shells.count = 0;
    shells.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    shells.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.level.add(shells);
    // A docked box grows a sloping face for its label: from the front wall alone the pattern was a sliver.
    const profile = new THREE.Shape([[APRON.back, .03], [APRON.front, .03], [APRON.front, APRON.foot], [BOX.halfDepth + .03, APRON.top], [APRON.back, APRON.top]].map(([z, y]) => new THREE.Vector2(-z!, y)));
    const width = BOX.halfWidth * 2 - .1;
    const apron = new THREE.ExtrudeGeometry(profile, { depth: width, bevelEnabled: true, bevelThickness: .03, bevelSize: .02, bevelSegments: 2 });
    this.aprons = new THREE.InstancedMesh(moulded(apron.rotateY(Math.PI / 2).translate(-width / 2, 0, 0), .55, 1.12), material, count);
    this.aprons.castShadow = true;
    this.aprons.frustumCulled = false;
    this.aprons.count = 0;
    this.aprons.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.aprons.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.level.add(this.aprons);
    return shells;
  }

  private boxGroup(color: Color): BoxVisual {
    const group = new THREE.Group();
    if (!this.boxTints.has(color)) this.boxTints.set(color, new THREE.Color(COLORS[color].hex));
    const badge = decal(color, 0.44, this.decals);
    group.add(badge);
    return { group, badge, leapAge: -1, gain: 0, trail: new THREE.Vector3(), machineScale: 1, shakeAge: BOX_SHAKE_SECONDS, hopAge: BOX_HOP_SECONDS, jostleAge: BOX_JOSTLE_SECONDS, dip: new Spring(4.5, 0.38), rock: new Spring(4.5, 0.3), bounce: 0, spin: 0, roll: 0, seatY: 0, offsetX: 0, offsetY: 0, offsetZ: 0 };
  }

  /** Three instanced draws for every padlock and strap on the board, whatever the number of crates. */
  private buildShelfLocks(machine: Machine): void {
    const crates = machine.rules.state.supplies.flat().length;
    const edges = Object.values(machine.board.predecessors ?? {}).reduce((sum, before) => sum + before.length, 0);
    const instanced = (geometry: THREE.BufferGeometry, material: THREE.Material, count: number): THREE.InstancedMesh => {
      const mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, count));
      mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.count = 0;
      this.level.add(mesh);
      return mesh;
    };
    // Each strap is a band plus a short hook down its blocker's front wall, both instances of one unit bar.
    const straps = instanced(new RoundedBoxGeometry(1, 0.07, 0.2, 2, 0.03), shiny(0xffffff), edges * 2);
    // Colour is per instance from the start, so a flash needs no new shader.
    for (let index = 0; index < edges * 2; index++) straps.setColorAt(index, STRAP_COLOR);
    const bodies = instanced(new RoundedBoxGeometry(0.66, 0.52, 0.18, 2, 0.07), shiny(0x273f48), crates);
    const shackles = instanced(new THREE.TorusGeometry(0.19, 0.06, 8, 14, Math.PI), shiny(0xd9e2e4), crates);
    const marks = shelfMarks(machine.rules);
    this.shelf = { straps, bodies, shackles, released: machine.rules.state.released.length, locked: new Set(marks.locked), links: marks.straps,
      popping: new Map(), shaking: new Map(), flashing: new Map() };
  }

  /** Straps fall and padlocks pop on accepted releases, never waiting for the crate's animation. */
  private updateShelfLocks(jump: boolean): void {
    const shelf = this.shelf, machine = this.machine;
    if (!shelf || !machine) return;
    // Like the shutter, these age on game ticks, so the belt's own clock drives them.
    for (const [ages, limit] of [[shelf.popping, LOCK_POP_SECONDS], [shelf.shaking, LOCK_SHAKE_SECONDS], [shelf.flashing, STRAP_FLASH_SECONDS]] as const) {
      for (const [id, age] of ages) if (age + FIXED_SECONDS >= limit) ages.delete(id); else ages.set(id, age + FIXED_SECONDS);
    }
    const released = machine.rules.state.released.length;
    if (!jump && released === shelf.released) return;
    const marks = shelfMarks(machine.rules);
    const locked = new Set(marks.locked);
    if (jump) for (const ages of [shelf.popping, shelf.shaking, shelf.flashing]) ages.clear();
    else if (!this.reducedMotion) for (const id of shelf.locked) if (!locked.has(id)) shelf.popping.set(id, 0);
    shelf.released = released;
    shelf.locked = locked;
    shelf.links = marks.straps;
  }

  /** A refused tap on a padlocked crate shakes its padlock and flashes the straps to the crates in its way. */
  refuse(id: number): boolean {
    const shelf = this.shelf;
    if (!shelf?.locked.has(id)) return false;
    if (!this.reducedMotion) shelf.shaking.set(id, 0);
    shelf.flashing.set(id, 0);
    return true;
  }

  /** An accepted tap: the crates answer on the very next frame, before the machine has let their marbles go. */
  tapped(ids: readonly number[]): void {
    for (const crate of this.currentCrates) if (ids.includes(crate.id)) {
      this.crates.get(crate.key)!.kickAge = FIXED_SECONDS;
      this.sparks.tap({ x: crate.x, y: crate.y + CRATE.wallHeight + 0.3, z: crate.z + CRATE.halfDepth });
    }
  }

  /** Draws a crate where it falls and lands rather than where the machine slides it evenly, then throws its walls clear once it is empty. */
  private renderCrate(crate: ReturnType<Machine['readCrates']>[number], previous: ReturnType<Machine['readCrates']>[number], alpha: number, seconds: number): void {
    const visual = this.crates.get(crate.key)!;
    const { group, shell } = visual;
    group.visible = crate.visible;
    if (!crate.visible) return;
    const blend = previous.visible ? alpha : 1;
    const open = previous.open + (crate.open - previous.open) * blend;
    const y = previous.y + (crate.y - previous.y) * blend, z = previous.z + (crate.z - previous.z) * blend;
    visual.loaded = open === 0;
    visual.y = visual.z = 0;
    const fallen = visual.restY - y;
    if (fallen > 1 - 1e-6) {
      visual.restY -= 1; visual.restZ = z;
      if (!this.reducedMotion && visual.loaded) {
        visual.settle.kick(-CRATE_LAND_KICK * this.weight);
        if (this.weight === 1) this.sparks.tap({ x: crate.x, y: crate.y + 0.1, z: crate.z + CRATE.halfDepth });
      }
    } else if (fallen > 0 && !this.reducedMotion) {
      const fall = crateFall(fallen);
      visual.y = fallen - fall;
      visual.z = (z - visual.restZ) * (fall / fallen - 1);
    }
    visual.y += visual.settle.step(seconds);
    // The swell is outward only: the crate's marbles are drawn where physics has them, so its walls must never close in on them.
    let swell = this.reducedMotion || visual.kickAge > CRATE_KICK_SECONDS ? 0 : 0.11 * Math.sin(Math.PI * visual.kickAge / CRATE_KICK_SECONDS);
    // The crate that has just become the one to tap swells once too, and then rests.
    const age = this.swells.get(crate.key);
    if (age !== undefined) {
      swell += 0.09 * Math.sin(Math.PI * age / CRATE_SWELL_SECONDS);
      if (age + seconds >= CRATE_SWELL_SECONDS) this.swells.delete(crate.key); else this.swells.set(crate.key, age + Math.max(0, seconds));
    }
    const { tray, walls } = this.crateShell!;
    shell.geometry = open > 0 ? walls : tray;
    shell.material = visual.kickAge <= CRATE_FLASH_SECONDS && !this.reducedMotion ? this.flash : visual.paint;
    visual.kickAge += Math.max(0, seconds);
    const toss = crateToss(this.reducedMotion ? 0 : open, this.toss);
    group.position.set(crate.x, y + visual.y + toss.y, z + visual.z + toss.z);
    group.rotation.x = toss.tilt;
    const size = this.reducedMotion ? 1 - open * 0.95 : toss.size;
    group.scale.set(size * (1 + swell), size, size * (1 + swell));
  }

  private renderShelfLocks(): void {
    const shelf = this.shelf;
    if (!shelf) return;
    const crate = (id: number) => this.currentCrates.find((entry) => entry.id === id && entry.visible);
    const rim = CRATE.floorThickness + CRATE.wallHeight;
    const m = this.lockMatrix, q = this.lockTurn, p = this.lockPlace, s = this.lockSize;
    shelf.bodies.count = shelf.shackles.count = shelf.straps.count = 0;
    for (const id of [...shelf.locked, ...shelf.popping.keys()]) {
      const at = crate(id);
      if (!at) continue;
      const pop = (shelf.popping.get(id) ?? 0) / LOCK_POP_SECONDS;
      const shake = shelf.shaking.get(id);
      const wobble = shake === undefined ? 0 : 0.28 * Math.sin(shake * Math.PI * 2 * 6) * (1 - shake / LOCK_SHAKE_SECONDS);
      q.setFromEuler(this.lockEuler.set(LOCK_TILT, 0, wobble));
      p.set(at.x + LOCK_SIDE, at.y + rim + 0.3 + pop * 0.45, at.z + CRATE.halfDepth - 0.02);
      s.setScalar(Math.max(0.001, 1 - pop * pop));
      m.compose(p, q, s);
      shelf.bodies.setMatrixAt(shelf.bodies.count++, m);
      shelf.shackles.setMatrixAt(shelf.shackles.count++, m.multiply(this.shackleOffset));
    }
    for (const [blocker, locked] of shelf.links) {
      const from = crate(locked), to = crate(blocker);
      if (!from || !to) continue;
      const flash = shelf.flashing.get(locked);
      const color = flash !== undefined && Math.floor(flash / 0.15) % 2 === 0 ? STRAP_FLASH : STRAP_COLOR;
      // The band leaves the padlock and hooks over the blocker's front lip, beside its pattern rather than on it.
      const side = Math.abs(to.x - from.x) < 0.01 ? 0.7 : Math.sign(from.x - to.x) * 0.7;
      this.strapA.set(from.x + LOCK_SIDE, from.y + rim + 0.06, from.z + CRATE.halfDepth - 0.02);
      this.strapB.set(to.x + side, to.y + rim + 0.06, to.z + CRATE.halfDepth + 0.04);
      this.strapBar(shelf.straps, this.strapA, this.strapB, color);
      this.strapA.copy(this.strapB).y -= 0.34;
      this.strapBar(shelf.straps, this.strapB, this.strapA, color);
    }
    shelf.bodies.instanceMatrix.needsUpdate = shelf.shackles.instanceMatrix.needsUpdate = shelf.straps.instanceMatrix.needsUpdate = true;
    if (shelf.straps.instanceColor) shelf.straps.instanceColor.needsUpdate = true;
  }

  private strapBar(mesh: THREE.InstancedMesh, a: THREE.Vector3, b: THREE.Vector3, color: THREE.Color): void {
    const axis = this.strapAxis.subVectors(b, a);
    const length = axis.length();
    this.lockTurn.setFromUnitVectors(this.unitX, axis.divideScalar(length || 1));
    this.lockMatrix.compose(this.lockPlace.addVectors(a, b).multiplyScalar(0.5), this.lockTurn, this.lockSize.set(length, 1, 1));
    mesh.setColorAt(mesh.count, color);
    mesh.setMatrixAt(mesh.count++, this.lockMatrix);
  }

  /** Builds everything that belongs to one level. */
  setMachine(machine: Machine): void {
    this.clearLevel();
    this.machine = machine;
    this.buildPlatform();
    const counts = new Map<Color, number>();
    for (const id of machine.marbleIds) counts.set(machine.marbleColor(id), (counts.get(machine.marbleColor(id)) ?? 0) + 1);
    this.crowd = new MarbleCrowd(this.level, counts, MARBLE_RADIUS);
    this.buildFunnel(machine.sourceColumns);
    this.buildChute(machine);
    for (const crate of machine.readCrates()) {
      const visual = this.crateGroup(crate.color);
      visual.group.userData['action'] = crate.action;
      visual.group.userData['crateId'] = crate.id;
      this.crates.set(crate.key, visual);
      this.level.add(visual.group);
    }
    const homes = new Map(machine.rules.state.supplies.flat().flatMap(({ marbles }) => marbles.map(({ id }) => [id, this.crates.get(marbles[0]!.id)!] as const)));
    for (const id of machine.marbleIds) {
      this.crowd.add(id, machine.marbleColor(id));
      const pose: Pose = { x: 0, y: 0, z: 0, qx: 0, qy: 0, qz: 0, qw: 1 };
      machine.readMarble(id, pose);
      this.tracked.set(id, { previous: { ...pose }, current: pose, crate: homes.get(id) ?? null, box: null, slot: 0, landed: false, flight: 0, flightBefore: 0, seatAge: SEAT_SECONDS, seatWeight: 0 });
    }
    const boxes = machine.readBoxes();
    this.boxShells = this.buildBoxShells(boxes.length);
    for (const box of boxes) {
      const visual = this.boxGroup(box.color);
      this.boxes.set(`${box.dock}:${box.index}`, visual);
      this.level.add(visual.group);
    }
    const palletMaterial = machine.board.pallets?.length ? shiny(0xd7d2b4) : null;
    const pauseBar = machine.board.pallets?.length ? new RoundedBoxGeometry(0.16, 0.56, 0.08, 2, 0.04) : null;
    for (const [a, b] of machine.board.pallets ?? []) {
      for (let index = 0; index < machine.board.docks[a]!.length; index++) {
        const first = this.boxes.get(`${a}:${index}`)!;
        const second = this.boxes.get(`${b}:${index}`)!;
        const mesh = rounded(1, 0.12, BOX.halfDepth * 2 + 0.22, palletMaterial!, 0.05);
        first.shared = second.shared = true;
        const pause = new THREE.Group();
        for (const side of [-1, 1]) {
          const bar = new THREE.Mesh(pauseBar!, this.lightOn);
          bar.position.x = side * 0.19;
          pause.add(bar);
        }
        pause.rotation.x = LOCK_TILT;
        pause.visible = false;
        this.pallets.push({ mesh, pause, first, second, docks: [a, b], index, completed: false });
        this.level.add(mesh, pause);
      }
    }
    const pocket = new THREE.CylinderGeometry(MARBLE_RADIUS * .99, MARBLE_RADIUS * .94, 0.05, 24);
    const pockets = (material: THREE.Material): THREE.InstancedMesh => {
      const mesh = new THREE.InstancedMesh(pocket, material, this.boxes.size * 3);
      mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.count = 0;
      this.level.add(mesh);
      return mesh;
    };
    this.pockets = { on: pockets(this.lightOn), off: pockets(this.lightOff) };
    const columns = machine.sourceColumns;
    const targets = machine.rules.crateActions ? machine.readCrates() : machine.readCrates().filter((crate) => crate.accessible);
    for (const crate of targets) {
      const target = new THREE.Mesh(new THREE.BoxGeometry(CRATE.halfWidth * 2 + 0.1, 0.9, 1.0), new THREE.MeshBasicMaterial({ visible: false }));
      target.position.set(crate.x, crate.y + 0.4, crate.z + CRATE.halfDepth * 0.65);
      target.userData['supply'] = crate.action;
      this.scene.add(target);
      this.hitTargets.push(target);
    }
    // A dark arch reads against the cream frame in grayscale; its gold grip stays the pairs' own colour.
    const arch = machine.board.pairs?.length ? shiny(0x273f48) : null;
    const grip = machine.board.pairs?.length ? shiny(0xffd080) : null;
    for (const [from, to] of machine.board.pairs ?? []) {
      const group = new THREE.Group();
      group.add(rounded(1, 0.18, 0.18, arch!, 0.05));
      const top = rounded(1, 0.12, 0.12, grip!, 0.04);
      top.position.y = 0.12;
      group.add(top);
      for (const x of [-0.5, 0.5]) {
        const post = rounded(0.1, PAIR_RISE + 0.05, 0.14, arch!, 0.03);
        post.position.set(x, -PAIR_RISE / 2, 0);
        group.add(post);
      }
      this.links.push({ group, from, to });
      this.level.add(group);
    }
    if (machine.board.predecessors) this.buildShelfLocks(machine);
    const slate = machine.board.seals?.length ? shiny(0x273f48) : null;
    const chrome = machine.board.seals?.length ? shiny(0xd9e2e4) : null;
    for (const seal of machine.board.seals ?? []) {
      const color = machine.board.docks[seal.after.dock]![seal.after.box]!;
      // The lid rests just above the pocket tops, inset so a strip of the box's own colour still shows all round.
      const group = new THREE.Group();
      const lid = rounded(BOX.halfWidth * 2 - 0.24, 0.08, BOX.halfDepth * 2 - 0.24, slate!, 0.04);
      lid.position.y = BOX.height + 0.09;
      const badge = decal(color, 0.62, this.decals);
      badge.rotation.x = -Math.PI / 2;
      badge.position.y = BOX.height + 0.14;
      const lock = new THREE.Group();
      lock.add(new THREE.Mesh(new RoundedBoxGeometry(0.5, 0.4, 0.14, 2, 0.05), slate!));
      const shackle = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.045, 8, 14, Math.PI), chrome!);
      shackle.position.y = 0.2;
      lock.add(shackle);
      lock.position.set(LOCK_SIDE, BOX.height + 0.3, BOX.halfDepth - 0.08);
      lock.rotation.x = LOCK_TILT;
      group.add(lid, badge, lock);
      // A sealed dock reserves nothing, so its front box is box 0 for as long as the lid is on.
      this.boxes.get(`${seal.dock}:0`)?.group.add(group);
      const key = new THREE.Group();
      const tab = rounded(0.6, 0.04, 0.6, slate!, 0.03);
      const mark = decal(color, 0.48, this.decals);
      mark.rotation.x = -Math.PI / 2;
      mark.position.y = 0.04;
      key.add(tab, mark);
      key.position.set(0, BOX.height + 0.06, -BOX.halfDepth * 0.7);
      this.boxes.get(`${seal.after.dock}:${seal.after.box}`)?.group.add(key);
      this.shutters.set(seal.dock, { group, key, lift: 0 });
    }
    const half = funnelHalfWidth(columns);
    const docks = machine.board.docks.length;
    const dockHalf = Math.abs(dockX(0, docks)) + BOX.halfWidth + 0.3;
    const front = wellEnd(Math.max(...machine.board.docks.map((queue) => queue.length))) + 0.3;
    this.buildBody(machine, half, front);
    this.framing = [
      { x: -half - 0.3, y: FUNNEL.rimY, z: FUNNEL.mouth.back }, { x: half + 0.3, y: FUNNEL.rimY, z: FUNNEL.mouth.back },
      { x: -dockHalf, y: 0, z: front }, { x: dockHalf, y: 0, z: front },
    ];
    for (const crate of machine.readCrates()) for (const side of [-1,1]) this.framing.push({ x:crate.x + side * CRATE.halfWidth, y:crate.y + 0.9, z:crate.z - CRATE.halfDepth - 0.3 });
    for (let i = 0; i < 64; i++) for (const side of [-1, 1]) {
      const point = machine.track.point(i / 64 * machine.track.length, side * (RACEWAY.channelHalf + RACEWAY.wallThickness));
      this.framing.push({ x: point.x, y: RIM_TOP + point.y + MARBLE_RADIUS, z: point.z });
    }
    this.stage.fitShadows(this.scene, this.framing, 2.5);
    this.syncAfterJump();
    this.resize();
  }

  private clearLevel(): void {
    for (const crate of this.crates.values()) crate.shell.material = crate.paint;
    this.jamStops.length = 0;
    this.yard?.dispose();
    this.yard = null;
    this.crowd?.dispose();
    this.crowd = null;
    this.tracked.clear();
    this.crates.clear();
    this.links.length = 0;
    this.shelf = null;
    this.shutters.clear();
    this.boxes.clear();
    this.pallets.length = 0;
    this.pockets = null;
    this.paints.clear();
    for (const geometry of Object.values(this.crateShell ?? {})) geometry.dispose();
    this.crateShell = null;
    this.boxShells = this.aprons = null;
    this.hopper = this.rim = null;
    this.boxTints.clear();
    this.decals.clear();
    for (const target of this.hitTargets) {
      this.scene.remove(target);
      target.geometry.dispose();
      for (const material of Array.isArray(target.material) ? target.material : [target.material]) material.dispose();
    }
    this.hitTargets.length = 0;
    this.level.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      if (object instanceof THREE.InstancedMesh) object.dispose();
      object.geometry.dispose();
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) if (!this.kept.has(material)) {
        if ('map' in material && material.map instanceof THREE.Texture) material.map.dispose();
        material.dispose();
      }
    });
    this.level.clear();
    this.belt = null;
  }

  celebrate(share = 1): void {
    if (!this.yard || !this.machine || !this.dispatch) return;
    const occupied = new Set(this.machine.readBoxes().filter(piece => piece.retained).map(piece => piece.dock));
    this.dispatch.celebrate(occupied, this.wave, this.yard.corners, this.camera, this.sparks, share, this.reducedMotion);
  }

  advanceCelebration(seconds: number): void {
    if (this.wave.active) {
      this.wave.step(seconds, this.sparks);
      this.dispatch?.pulse(this.wave);
    }
    this.sparks.step(seconds);
  }

  finishCelebration(): void {
    this.restingWin = true;
    this.wave.clear();
    this.dispatch?.pulse(this.wave);
    this.sparks.clear();
  }

  dispose(): void {
    this.clearLevel();
    this.sparks.dispose();
    for (const material of this.kept) material.dispose();
    this.stage.disposeScene(this.scene);
    this.machine = null;
  }

  /** Call after each physics tick, so drawing can blend between the last two states. */
  react(events: readonly MachineEvent[]): void {
    if (!this.machine) return;
    for (const event of events) {
      if (event.type === 'pour') {
        const crate = this.machine.readCrates().find((crate) => crate.supply === event.supply && crate.color === event.color && crate.visible);
        if (crate) this.sparks.burst({ x: crate.x, y: crate.y + CRATE.wallHeight + 0.3, z: crate.z }, COLORS[crate.color].hex, 14);
      }
      if (event.type === 'impact' && !this.reducedMotion && event.strength > 0.25) {
        // The load lands: the hopper gives under it and leans to the side that took the blow.
        const x = this.tracked.get(event.marbleId)?.current.x ?? 0;
        this.jolt.kick(-HOPPER_KICK * event.strength * this.weight, HOPPER_KICK * 1.4);
        this.sway.kick(-0.16 * x * event.strength * this.weight, 0.7);
      }
      if (event.type === 'captured' && !this.reducedMotion) {
        // Contact, never the earlier reservation: the marble arrives flat and large and springs back round.
        const marble = this.tracked.get(event.marbleId);
        if (marble) { marble.seatAge = 0; marble.seatWeight = this.weight; }
      }
      if (event.type === 'captured' && event.fill < this.machine.board.boxSize) {
        // A marble seats: the box gives under it, rocks toward the pocket it hit and comes back, and the pocket glints.
        const box = this.machine.readBoxes().find((box) => box.dock === event.dock && box.index === event.box);
        const visual = box && this.boxes.get(`${box.dock}:${box.index}`);
        if (box && visual && !this.reducedMotion) {
          const side = event.fill === 1 ? -1 : 1;
          // The second landing answers louder than the first, so the third is expected.
          visual.dip.kick(-BOX_DIP_KICK * (0.6 + 0.4 * event.fill) * this.weight);
          visual.rock.kick(-side * BOX_ROCK_KICK * this.weight);
          // Held fast forward brings landings several times as often: the box only breathes, with no hop and no flecks.
          if (this.weight === 1) {
            visual.jostleAge = 0;
            this.sparks.land({ x: box.x + side * BOX.slotSpacing, y: box.y + BOX.height + 0.25, z: box.z }, COLORS[box.color].hex);
            if (event.fill > 1) this.sparks.burst({ x: box.x + side * BOX.slotSpacing, y: box.y + BOX.height + 0.25, z: box.z }, COLORS[box.color].hex, 9);
          }
        }
      }
      if (event.type !== 'captured' || event.fill !== this.machine.board.boxSize) continue;
      this.wave.last = event.dock;
      const box = this.machine.readBoxes().find(box => box.dock === event.dock && box.index === event.box);
      if (!box) continue;
      const visual = this.boxes.get(`${box.dock}:${box.index}`);
      const streak = this.sparks.payoff({ x: box.x, y: box.y + BOX.height + 0.3, z: box.z }, COLORS[box.color].hex);
      if (visual) { visual.shakeAge = 0; visual.jostleAge = 0; visual.gain = visual.shared || this.weight < 1 ? 0 : streak; }
      // The slam runs through the rack: every other box jumps a little on its well.
      if (!this.reducedMotion) for (const other of this.boxes.values()) if (other !== visual) other.dip.kick(-BOX_DIP_KICK * 0.4 * this.weight);
      // The top of a streak, three finishes in quick succession, is the one moment the camera jolts; never under held fast forward.
      if (streak === 2 && this.weight === 1) this.shake.kick();
      if (visual?.shared) {
        const pallet = this.pallets.find((entry) => entry.first === visual || entry.second === visual);
        if (pallet && !pallet.completed && pallet.docks.every((dock) => this.machine!.rules.boxFill(dock, pallet.index) === this.machine!.board.boxSize)) {
          pallet.completed = true;
          const partner = this.machine.readBoxes().find((other) => other.index === pallet.index && other.dock !== box.dock && pallet.docks.includes(other.dock));
          if (partner && !this.reducedMotion) this.sparks.burst({ x: (box.x + partner.x) / 2, y: box.y + BOX.height + 0.45, z: box.z }, 0xffe7a8, 30);
        }
      }
    }
  }

  afterTick(): void {
    if (!this.dispatch?.visible) this.sparks.step(FIXED_SECONDS);

    const machine = this.machine;
    if (!machine) return;
    if (machine.rules.status === 'jammed') this.jamStops.forEach((stop,dock) => {
      stop.visible = machine.rules.dockColor(dock) !== null || !machine.rules.dockOpen(dock);
    });
    this.previousCrates = this.currentCrates;
    this.currentCrates = machine.readCrates();
    if (!this.reducedMotion) for (const [index, crate] of this.currentCrates.entries()) {
      if (crate.accessible && crate.visible && this.previousCrates[index]?.accessible === false) this.swells.set(crate.key, 0);
    }
    for (const [dock, shutter] of this.shutters) shutter.lift = machine.rules.dockOpen(dock) ? (this.reducedMotion ? 1 : Math.min(1, shutter.lift + FIXED_SECONDS / SEAL_POP_SECONDS)) : 0;
    this.updateShelfLocks(false);
    this.previousBoxes = this.currentBoxes;
    this.currentBoxes = machine.readBoxes();
    for (const [index, box] of this.currentBoxes.entries()) {
      const visual = this.boxes.get(`${box.dock}:${box.index}`)!;
      visual.machineScale = box.scale;
      if (box.docked && this.previousBoxes[index]?.docked === false && !this.reducedMotion) visual.hopAge = 0;
      if (box.departure !== null && this.previousBoxes[index]?.departure === null && !this.reducedMotion) { visual.leapAge = 0; visual.trail.copy(visual.group.position); }
      else if (visual.leapAge >= 0) visual.leapAge += FIXED_SECONDS;
      if (visual.leapAge >= 0 && visual.leapAge < LEAP_SECONDS && this.weight === 1) {
        // It leaves a ribbon of fine dust in its own colour, with gold through it, drawn along the way it came.
        const { x, y, z } = visual.group.position;
        for (let grain = 0; grain < 7; grain++) {
          const f = grain / 7, across = (grain % 3 - 1) * 0.55;
          this.sparks.trail({ x: visual.trail.x + (x - visual.trail.x) * f + across * Math.cos(visual.spin), y: visual.trail.y + (y - visual.trail.y) * f, z: visual.trail.z + (z - visual.trail.z) * f - across * Math.sin(visual.spin) },
            grain % 3 ? COLORS[box.color].hex : 0xffd76a, 0.075 + 0.015 * visual.gain, 0.5);
        }
        visual.trail.copy(visual.group.position);
        if (Math.abs(visual.leapAge - 0.5) < FIXED_SECONDS / 2) this.sparks.burst(visual.trail, COLORS[box.color].hex, 12 + 8 * visual.gain);
      }
      // One marble from done: a steady warm glow sits behind the box, so the eye finds what is about to pay off.
      if (box.docked && box.dock < 8) this.sparks.halo(box.dock, box.departure === null && box.fill === machine.board.boxSize - 1 ? { x: box.x, y: box.y + BOX.height * 0.4, z: box.z } : null);
    }
    for (const [id, entry] of this.tracked) {
      const swap = entry.previous;
      entry.previous = entry.current;
      entry.current = swap;
      entry.flightBefore = entry.flight;
      this.readMarble(id, entry);
      // Anything quicker than the belt, a marble falling from a crate or flying to its box, leaves a short trail.
      const dx = entry.current.x - entry.previous.x, dy = entry.current.y - entry.previous.y, dz = entry.current.z - entry.previous.z;
      const moved = dx * dx + dy * dy + dz * dz;
      if (moved <= TRAIL_STEP * TRAIL_STEP || moved >= 4 || entry.landed) continue;
      const tint = Number.parseInt(COLORS[machine.marbleColor(id)].light.slice(1), 16);
      // A throw to a box draws a fine tapering streak along its lob, so the marble itself stays the thing that is seen.
      if (entry.flight > 0) { if (this.weight === 1) this.sparks.trail(entry.current, tint, .075, .125); }
      else this.sparks.trail(entry.current, tint, .125, .15);
    }
  }

  /** Undo and restart jump the world, so blending across the jump would look wrong. */
  syncAfterJump(): void {
    this.finishCelebration();
    this.restingWin = false;
    if (this.dispatch) this.dispatch.visible = false;
    for (const stop of this.jamStops) stop.visible = false;
    this.swells.clear();
    for (const box of this.boxes.values()) { box.shakeAge = BOX_SHAKE_SECONDS; box.hopAge = BOX_HOP_SECONDS; box.jostleAge = BOX_JOSTLE_SECONDS; box.dip.reset(); box.rock.reset(); box.leapAge = -1; box.offsetX = box.offsetY = box.offsetZ = box.roll = box.bounce = box.spin = 0; }
    this.jolt.reset(); this.sway.reset();
    for (const entry of this.tracked.values()) { entry.seatAge = SEAT_SECONDS; entry.flight = entry.flightBefore = 0; }
    const machine = this.machine;
    if (!machine) return;
    this.previousCrates = this.currentCrates = machine.readCrates();
    for (const at of this.currentCrates) {
      const crate = this.crates.get(at.key)!;
      crate.kickAge = Infinity; crate.settle.reset(); crate.restY = at.y; crate.restZ = at.z;
    }
    for (const pallet of this.pallets) pallet.completed = pallet.docks.every((dock) => machine.rules.boxFill(dock, pallet.index) === machine.board.boxSize);
    for (const [dock, shutter] of this.shutters) shutter.lift = machine.rules.dockOpen(dock) ? 1 : 0;
    this.updateShelfLocks(true);
    this.previousBoxes = this.currentBoxes = machine.readBoxes();
    for (const box of this.currentBoxes) this.boxes.get(`${box.dock}:${box.index}`)!.machineScale = box.scale;
    for (const [id, entry] of this.tracked) {
      this.readMarble(id, entry);
      Object.assign(entry.previous, entry.current);
      entry.flightBefore = entry.flight;
    }
  }

  /** Held fast forward: landings come several times as often, so each one answers quietly. */
  pace(speed: number): void { this.weight = landingWeight(speed); }

  private readMarble(id: number, entry: Tracked): void {
    this.machine!.readMarble(id, entry.current, this.delivery);
    const delivery = this.delivery;
    entry.box = delivery.fraction > 0 ? this.boxes.get(`${delivery.dock}:${delivery.box}`) ?? null : null;
    entry.landed = delivery.landed;
    entry.flight = entry.box ? delivery.fraction : 0;
    entry.slot = BOX_FILL_ORDER[delivery.slot] ?? delivery.slot;
    if (entry.box) {
      // Remap the drawn flight and resting slot without changing physics or saved replay state.
      const { slot } = entry;
      if (delivery.landed) {
        entry.current.x += (slot - delivery.slot) * BOX.slotSpacing * entry.box.machineScale;
      } else {
        const box = this.currentBoxes.find(b => b.dock === delivery.dock && b.index === delivery.box)!;
        const target = this.deliveryTarget.set(box.x + (slot - 1) * BOX.slotSpacing * box.scale,
          box.y + (BOX.floorThickness + MARBLE_RADIUS) * box.scale, box.z);
        funnelTransferPose(this.chutes[delivery.dock]!, delivery.release!, target, delivery.fraction, entry.current);
      }
    }
  }

  render(alpha: number, seconds = 0): void {
    const machine = this.machine;
    if (!machine || !this.crowd) return;
    for (const [index, crate] of this.currentCrates.entries()) this.renderCrate(crate, this.previousCrates[index] ?? crate, alpha, seconds);
    const dip = this.jolt.step(seconds), lean = this.sway.step(seconds);
    // It leans about its own mouth, not about the floor.
    this.hopper?.position.set(FUNNEL.mouthY * lean, dip, 0);
    this.hopper?.rotation.set(0, 0, lean);
    for (const target of this.hitTargets) {
      const action = Number(target.userData['supply']);
      const at = machine.frontCrate(action);
      target.visible = Boolean(at);
      if (at) target.position.set(at.x, at.y + 0.4, at.z + CRATE.halfDepth * 0.65);
    }
    for (const link of this.links) {
      const from = this.currentCrates.find((crate) => crate.id === link.from);
      const to = this.currentCrates.find((crate) => crate.id === link.to);
      link.group.visible = Boolean(from?.visible && to?.visible && !machine.rules.state.released.includes(link.from) && !machine.rules.state.released.includes(link.to));
      if (!from || !to) continue;
      // Posts stand on each front wall beside its centred pattern, on the side facing the partner, never over it.
      const side = Math.sign(to.x - from.x) || 1, rim = CRATE.floorThickness + CRATE.wallHeight;
      const a = this.linkA.set(from.x + side * LOCK_SIDE, from.y + rim + PAIR_RISE, from.z + CRATE.halfDepth - 0.05);
      const b = this.linkB.set(to.x - side * LOCK_SIDE, to.y + rim + PAIR_RISE, to.z + CRATE.halfDepth - 0.05);
      const axis = this.linkAxis.subVectors(b, a);
      const length = axis.length();
      link.group.position.copy(a).addScaledVector(axis, 0.5);
      link.group.quaternion.setFromUnitVectors(this.unitX, axis.divideScalar(length || 1));
      const [bar, top, ...posts] = link.group.children;
      if (bar) bar.scale.x = length + 0.1;
      if (top) top.scale.x = Math.max(0.1, length - 0.2);
      for (const [index, post] of posts.entries()) post.position.x = (index ? 1 : -1) * length / 2;
    }
    for (const shutter of this.shutters.values()) {
      // The lid pops like a shelf padlock: a short lift and shrink, gone well before any marble lands.
      shutter.group.position.y = shutter.lift * 0.4;
      shutter.group.scale.setScalar(Math.max(0.001, 1 - shutter.lift * shutter.lift));
      shutter.group.visible = shutter.lift < 1;
      shutter.key.visible = shutter.lift === 0;
    }
    const pockets = this.pockets;
    const shells = this.boxShells, aprons = this.aprons;
    if (shells) shells.count = 0;
    if (aprons) aprons.count = 0;
    if (pockets) pockets.on.count = pockets.off.count = 0;
    for (const [index, box] of this.currentBoxes.entries()) {
      const visual = this.boxes.get(`${box.dock}:${box.index}`);
      if (!visual) continue;
      const previous = this.previousBoxes[index] ?? box;
      const blend = previous.visible ? alpha : 1;
      const scale = previous.scale + (box.scale - previous.scale) * blend;
      const leaping = visual.leapAge >= 0;
      visual.group.visible = leaping ? visual.leapAge < LEAP_SECONDS : box.visible;
      if (!visual.group.visible) continue;
      const machineZ = previous.z + (box.z - previous.z) * blend, dock = docking(machineZ);
      visual.offsetZ = this.reducedMotion || box.departure !== null ? 0 : boxZ(machineZ) - machineZ;
      visual.group.position.set(previous.x + (box.x - previous.x) * blend, previous.y + (box.y - previous.y) * blend, machineZ + visual.offsetZ);
      // Waiting boxes are drawn larger than the machine's own half size, which left their patterns too
      // small to read on a phone; they still grow to exactly full size as they reach the dock.
      const size = 1 - (1 - scale) * 0.34;
      // The last marble lands with weight: the box flattens for a moment before it jumps.
      const squash = this.reducedMotion || visual.shakeAge >= 0.09 ? 0 : Math.sin(visual.shakeAge / 0.09 * Math.PI);
      visual.group.scale.set(size * (1 + 0.07 * squash), size * (1 - 0.2 * squash), size * (1 + 0.07 * squash));
      // A waiting box shows its pattern large on top. As it docks the pattern slides down onto the sloping label
      // face that grows out of its front, clear of the pockets and square to the player.
      const preview = !box.docked && box.departure === null && box.fill === 0;
      visual.badge.position.set(0, (BOX.height + 0.07) * (1 - dock) + 0.276 * dock + 0.3 * Math.sin(Math.PI * dock), 0.778 * dock);
      visual.badge.rotation.x = -Math.PI / 2 + (Math.PI / 2 + APRON.lean) * dock;
      visual.badge.scale.setScalar((visual.shared ? 3 : 2.1) * (1 - dock) + 1.4 * dock);
      visual.shakeAge = Math.min(BOX_SHAKE_SECONDS, visual.shakeAge + Math.max(0, seconds));
      visual.offsetX = !this.reducedMotion && visual.shakeAge < BOX_SHAKE_SECONDS
        ? 0.157 * Math.sin(visual.shakeAge * Math.PI * 22) * Math.exp(-visual.shakeAge * 13) : 0;
      visual.offsetY = -Math.abs(visual.offsetX) * 0.35;
      // Where a seated marble rests in this box before any of the box's own motion is added.
      visual.seatY = visual.group.position.y + BOX_SEAT_Y * scale;
      // The box gives under a landing on its spring and rocks toward the pocket that was hit; both overshoot once and rest.
      // Two marbles a few frames apart press it further, but it bottoms out softly: never deeper than the well allows.
      const dip = visual.dip.step(Math.max(0, seconds));
      visual.offsetY += dip < 0 ? -BOX_DIP_DEPTH * Math.tanh(-dip / BOX_DIP_DEPTH) : dip;
      visual.roll = visual.rock.step(Math.max(0, seconds));
      // The marbles already seated hop in their pockets a moment after the blow.
      visual.jostleAge = Math.min(BOX_JOSTLE_SECONDS, visual.jostleAge + Math.max(0, seconds));
      visual.bounce = visual.jostleAge > 0.03 && visual.jostleAge < BOX_JOSTLE_SECONDS ? 0.15 * Math.sin((visual.jostleAge - 0.03) / (BOX_JOSTLE_SECONDS - 0.03) * Math.PI) : 0;
      visual.spin = 0;
      visual.hopAge = Math.min(BOX_HOP_SECONDS, visual.hopAge + Math.max(0, seconds));
      if (visual.hopAge < BOX_HOP_SECONDS) visual.offsetY += 0.2 * Math.abs(Math.sin(visual.hopAge / BOX_HOP_SECONDS * Math.PI * 2)) * (1 - visual.hopAge / BOX_HOP_SECONDS);
      if (leaping) {
        const leap = boxLeap(visual.leapAge + alpha * FIXED_SECONDS, visual.gain, visual.shared ? 0 : Math.sign(box.x), Boolean(visual.shared), this.leap);
        const { group } = visual;
        group.position.set(box.x + leap.x, leap.y, BOX.z + leap.z);
        group.scale.set(leap.size * (1 + 0.1 * leap.squash), leap.size * (1 - 0.3 * leap.squash), leap.size * (1 + 0.1 * leap.squash));
        group.rotation.set(leap.tilt, leap.spin, 0);
        visual.spin = leap.spin;
      } else {
      if (box.departure !== null) visual.offsetY -= BOX.leaveDrop * (previous.departure ?? 0) ** 2 + visual.group.position.y;
      visual.group.position.x += visual.offsetX;
      if (box.retained) visual.offsetY += this.wave.pulse(box.dock) * .65;
      visual.group.position.y += visual.offsetY;
      visual.group.rotation.set(0, 0, visual.roll);
      }
      visual.group.updateMatrix();
      if (shells) {
        shells.setColorAt(shells.count, this.boxTints.get(box.color)!);
        shells.setMatrixAt(shells.count++, visual.group.matrix);
      }
      if (aprons && dock > 0) {
        aprons.setColorAt(aprons.count, this.boxTints.get(box.color)!);
        aprons.setMatrixAt(aprons.count++, this.apronMatrix.makeScale(1, 1, dock).premultiply(visual.group.matrix));
      }
      if (!pockets || (preview && !visual.shared)) continue;
      this.pocketOffsets.forEach((offset, slot) => {
        const mesh = BOX_FILL_ORDER.indexOf(slot) < box.fill ? pockets.on : pockets.off;
        mesh.setMatrixAt(mesh.count++, this.pocketMatrix.multiplyMatrices(visual.group.matrix, offset));
      });
    }
    for (const { mesh, pause, first, second, docks, index } of this.pallets) {
      const a = first.group, b = second.group;
      // A full box held for its partner shows the pause sign until the partner's last reservation.
      const fills = docks.map((dock) => machine.rules.boxFill(dock, index));
      const full = fills.map((fill) => fill >= machine.board.boxSize);
      const held = full[0] !== full[1] ? (full[0] ? a : b) : null;
      pause.visible = Boolean(held?.visible);
      if (held) pause.position.set(held.position.x, held.position.y + BOX.height + 0.85, held.position.z);
      mesh.visible = a.visible && b.visible;
      if (!mesh.visible) continue;
      const scale = Math.min(a.scale.x, b.scale.x);
      mesh.position.set((a.position.x + b.position.x) / 2, (a.position.y + b.position.y) / 2 + 0.02, (a.position.z + b.position.z) / 2);
      mesh.scale.set(Math.abs(a.position.x - b.position.x) + (BOX.halfWidth * 2 + 0.12) * scale, scale, scale);
    }
    for (const mesh of [shells, aprons]) if (mesh) mesh.instanceColor!.needsUpdate = mesh.instanceMatrix.needsUpdate = true;
    if (pockets) pockets.on.instanceMatrix.needsUpdate = pockets.off.instanceMatrix.needsUpdate = true;
    for (const [id, entry] of this.tracked) {
      const { previous: p, current: c, box } = entry;
      this.tempA.set(p.qx, p.qy, p.qz, p.qw);
      this.tempB.set(c.qx, c.qy, c.qz, c.qw);
      this.tempA.slerp(this.tempB, alpha);
      const dx = entry.landed && box ? box.offsetX : 0;
      let x = p.x + (c.x - p.x) * alpha + dx;
      let z = p.z + (c.z - p.z) * alpha;
      let y = p.y + (c.y - p.y) * alpha;
      let wide = 1, tall = 1;
      if (entry.landed && box) {
        if (!box.group.visible) continue;
        if (box.leapAge >= 0) {
          // Cargo rides the leaping box, whatever way up it is.
          const at = this.cargo.set((entry.slot - 1) * BOX.slotSpacing, BOX_SEAT_Y, 0).applyMatrix4(box.group.matrix);
          this.crowd.set(id, at.x, at.y, at.z, 0, 0, 0, 1, box.group.scale.x, box.group.scale.y);
          continue;
        }
        z += box.offsetZ;
      } else if (entry.crate?.loaded) {
        y += entry.crate.y;
        z += entry.crate.z;
      } else if (y > FUNNEL.neckY - 0.7 && !box) {
        // The pile gives with the hopper that holds it.
        const held = Math.min(1, (y - FUNNEL.neckY + 0.7) / 0.6, Math.max(0, (FUNNEL.rimY + 0.6 - y) / 0.6));
        y += (dip + x * lean) * held;
      }
      if (entry.landed && box) {
        // A seated marble rides its box: down with the dip, up and down with the rock.
        const ride = box.offsetY + (x - box.group.position.x) * box.roll;
        if (entry.seatAge < SEAT_SECONDS) {
          // It has just touched down: the view seats it, in place of the machine's plain hop.
          seat(entry.seatAge, entry.seatWeight, this.seated);
          ({ wide, tall } = this.seated);
          const rest = box.seatY + this.seated.lift - MARBLE_RADIUS * (1 - tall);
          y = (entry.flightBefore < 1 ? p.y + (rest - p.y) * alpha : rest) + ride;
          entry.seatAge += Math.max(0, seconds);
        } else y += ride + box.bounce;
      }
      const vx = c.x - p.x, vy = c.y - p.y, vz = c.z - p.z;
      // Flying or falling faster than the belt: drawn a little long along its travel, and longer still as it dives at its box.
      const speed = Math.hypot(vx, vy, vz);
      if (!this.reducedMotion && !entry.landed && speed > TRAIL_STEP) {
        const long = Math.min(1.35, 1 + 1.4 * speed) + 0.12 * entry.flight;
        this.crowd.setStretched(id, x, y, z, vx, vy, vz, long, 1.16 - 0.16 * long - 0.05 * entry.flight);
      }
      else if (wide !== 1 || tall !== 1) this.crowd.set(id, x, y, z, 0, 0, 0, 1, wide, tall);
      else this.crowd.set(id, x, y, z, this.tempA.x, this.tempA.y, this.tempA.z, this.tempA.w);
    }
    this.crowd.commit();
    this.belt?.setTravel(machine.beltDistance + alpha * RACEWAY.speed * FIXED_SECONDS);
    this.belt?.setEnergy(this.sparks.heat);
    // The rim itself says how full the belt is: it warms and darkens slowly, and cools as boxes drain it.
    const load = machine.rules.status === 'won' ? 0 : machine.rules.occupancy / machine.board.beltCapacity;
    this.warmth += (beltWarmth(load) - this.warmth) * Math.min(1, Math.max(0, seconds) * 2.5);
    this.rim?.color.lerpColors(this.coolRim, WARM_RIM, this.warmth);
    this.rim?.emissive.copy(WARM_RIM).multiplyScalar(0.3 * this.warmth);
    this.renderShelfLocks();
    this.yard?.step(Math.max(0, seconds));
    this.shake.apply(this.camera, seconds);
    this.stage.draw(this.scene, this.camera);
  }

  /** Which supply column a tap landed on, if any. Coordinates are CSS pixels within the canvas. */
  pick(x: number, y: number): number | null {
    const rect = this.stage.rect;
    const ndc = new THREE.Vector2(((x - rect.left) / rect.width) * 2 - 1, -((y - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const groups = [...this.crates.values()].map(({ group }) => group).filter((group) => group.visible && !this.machine?.rules.state.released.includes(Number(group.userData['crateId'])));
    const surface = this.raycaster.intersectObjects(groups, true)[0];
    if (surface) {
      let group: THREE.Object3D | null = surface.object;
      while (group && group.userData['action'] === undefined) group = group.parent;
      const action: unknown = group?.userData['action'];
      // A classic column pours its front crate wherever on the column it is tapped, as before, so a quick second tap on
      // the crate sliding forward still lands; shelves and pairs map each crate to its own action.
      return typeof action === 'number' ? action : null;
    }
    // A small extension around the front rim gives the visible piece a comfortable touch floor.
    const hit = this.raycaster.intersectObjects(this.hitTargets.filter((target) => target.visible), false)[0];
    const supply: unknown = hit?.object.userData['supply'];
    return typeof supply === 'number' ? supply : null;
  }

  toScreen(x: number, y: number, z: number): { x: number; y: number } {
    const v = new THREE.Vector3(x, y, z).project(this.camera);
    const rect = this.stage.rect;
    return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height };
  }

  resize(): void {
    const element = this.stage.renderer.domElement;
    const width = element.clientWidth || window.innerWidth;
    const height = element.clientHeight || window.innerHeight;
    this.stage.renderer.setSize(width, height, false);
    if (!this.framing.length) return;
    frameBoard(this.camera, width, height, this.framing, width <= 600 ? new THREE.Vector3(0, 0.74, 0.67).normalize() : CAMERA_DIRECTION);
    focusOn(this.scene, this.camera, this.framing);
  }
}
