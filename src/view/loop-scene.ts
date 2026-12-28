import { WinWave } from './win-wave';
import { LastExit, pixelsPerUnit, pointUnder } from './last-exit';
import { dispatchPlates, jamShutter } from './dispatch-plate';
import { beltDeck, beltOutline, ring, slab } from './belt-deck';
import { BeltSurface } from './belt-surface';
import * as THREE from 'three';
import { bakeOcclusion, candy } from '../engine/candy';
import { Shake } from '../engine/shake';
import { CHAIN_SECONDS } from '../rewards/combo';
import { landingWeight, Spring } from '../engine/arrival';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { dust, Sparks } from '../engine/sparks';
import { cargoBrick, couplingBar, lorry, lorryMaterials, type LorryMaterials, type LorryShell } from './lorry';
import { arrival, departure, DOCKED_AT, GATE, SHORTEST_RUN, SWAP_AT, TIP, underway } from './lorry-motion';
import { LoopRoster, type RosterPick } from './loop-roster';
import { MarbleCrowd } from '../engine/crowd';
import { frameBoard } from '../engine/framing';
import { focusOn } from '../engine/finish';
import type { Stage } from '../engine/stage';
import type { LoopMachine, LoopMachineEvent, UnitPose } from '../loop/machine';
import { CrownTrack, DECK_TOP, LOOP, MARBLE_RADIUS, RoundedTrack, trackBounds, TRUCK, TUB, TICK_SECONDS, STREAM, laneSpacing } from '../loop/layout';
import type { Color } from '../sim/types';
import { COLORS, decal } from './art';
import { ARCADE, ArcadeYard, toyBody, hull, tinted } from './arcade';

const CAMERA_DIRECTION = new THREE.Vector3(0, 0.84, 0.54).normalize();
const PLATFORM = ARCADE.deck;
const PLATFORM_DARK = ARCADE.edge;
const CHANNEL = ARCADE.track;
const BAY = 0xb5b0cf;
const MAX_BLOCKS = 6;
const plastic = (color: number, roughness = 0.42): THREE.MeshStandardMaterial =>
  candy(new THREE.MeshStandardMaterial({ color, roughness, metalness: 0, envMapIntensity: 0.7 }));
/** Glossy toy plastic, without the clearcoat layer the marbles keep. */
const shiny = (color: number): THREE.MeshStandardMaterial =>
  candy(new THREE.MeshStandardMaterial({ color, roughness: 0.3, metalness: 0 }));

function roundedRect(halfWidth: number, halfDepth: number, radius: number): THREE.Shape {
  const shape = new THREE.Shape();
  const r = Math.min(radius, halfWidth, halfDepth);
  // Drawn in x-y and laid flat, so shape y becomes world -z.
  shape.moveTo(-halfWidth + r, halfDepth);
  shape.lineTo(halfWidth - r, halfDepth);
  shape.absarc(halfWidth - r, halfDepth - r, r, Math.PI / 2, 0, true);
  shape.lineTo(halfWidth, -halfDepth + r);
  shape.absarc(halfWidth - r, -halfDepth + r, r, 0, -Math.PI / 2, true);
  shape.lineTo(-halfWidth + r, -halfDepth);
  shape.absarc(-halfWidth + r, -halfDepth + r, r, -Math.PI / 2, -Math.PI, true);
  shape.lineTo(-halfWidth, halfDepth - r);
  shape.absarc(-halfWidth + r, halfDepth - r, r, Math.PI, Math.PI / 2, true);
  return shape;
}
interface Block { readonly group: THREE.Group; readonly box: THREE.Mesh; readonly setLength: (length: number) => void; readonly badge: THREE.Mesh; color: Color | null; units: number; previousUnits: number }
type Leg = 'docked' | 'leaving' | 'arriving' | 'gone';
interface TruckVisual {
  readonly group: THREE.Group; readonly blocks: Block[]; readonly shell: LorryShell;
  /** Where it is in the change of lorries, and for how many seconds of play. */
  leg: Leg; clock: number;
  /** Its place beside the dock, and what was left of its way in when it was sent off early. */
  readonly offset: { z: number; y: number }; readonly from: { z: number; y: number };
  /** Its springs, struck by what happens to it. `recoil` shoves it along its lane, `squat` presses it onto its wheels, `swell` grows the pattern on the cargo that receives. */
  readonly recoil: Spring; readonly squat: Spring; readonly pitch: Spring; readonly roll: Spring; readonly swell: Spring;
  /** How far the tailgate still is from its angle. */
  readonly gate: Spring; gateAt: number;
}
/** One load dropping in shoves the lorry about a tenth of a unit toward its cab; a stream of them holds it there, humming. */
const RECOIL_KICK = 3;
const SWELL_KICK = 9;
/** The last lorry: how high it is shown, the part of the toy's height its length and of its width a pair takes, its largest size, the height it reaches before it may turn, and its lean. */
const EXIT = { rise: 4.2, length: 0.8, pair: 0.55, most: 1.7, clear: 1.4, tilt: 0.22 } as const;
const within = (value: number, limit: number): number => Math.max(-limit, Math.min(limit, value));
/** The loop counts as filling up from here; the belt warms steadily from this share to full. */
const BUSY = 0.7;
const COOL = new THREE.Color(0xffffff), WARM = new THREE.Color(0xff9a4a);

/** The Loop Sort toy: the belt and the row of docked lorries. Numbers and waiting lorries live in the cards beneath it. */
export class LoopScene {
  readonly scene: THREE.Scene;
  // A long lens, so lorries at the far side of the ring stay nearly as large as those at the near side.
  readonly camera = new THREE.PerspectiveCamera(22, 1, 1, 400);
  private machine: LoopMachine | null = null;
  private crowd: MarbleCrowd | null = null;
  private readonly level = new THREE.Group();
  private readonly couplingBars: { pair: readonly [string, string]; mesh: THREE.Mesh }[] = [];
  private belt: BeltSurface | null = null;
  private readonly dummy = new THREE.Object3D();
  private readonly trucks = new Map<string, TruckVisual>();
  private roster: LoopRoster | null = null;
  private lorries: ReturnType<LoopMachine['readTrucks']> = [];
  private readonly hitTargets: THREE.Mesh[] = [];
  private readonly raycaster = new THREE.Raycaster();
  private readonly blockMaterials = new Map<Color, THREE.Material>();
  private readonly sparks: Sparks;
  private yard: ArcadeYard | null = null;
  private dispatch: ReturnType<typeof dispatchPlates> | null = null;
  private readonly jamStops: THREE.Mesh[] = [];
  private readonly shake = new Shake();
  private readonly reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  restingWin = false;
  private readonly wave = new WinWave();
  /** The last lorry on its way out, once the level is won. */
  private exit: LastExit | null = null;
  /** The part of the screen above the cards. */
  private toy: ReturnType<LoopRoster['layout']> | undefined;
  /** 1 at the player's own speed, less while fast forward is held: every landing answers that much. */
  private weight = 1;
  /** One printed pattern material per colour for every lorry on the level. */
  private readonly decals = new Map<Color, THREE.MeshBasicMaterial>();
  private readonly slateDecals = new Map<Color, THREE.MeshBasicMaterial>();
  private perUnit = 3;
  private previous = new Map<number, UnitPose[]>();
  private current = new Map<number, UnitPose[]>();
  private framing: { x: number; y: number; z: number }[] = [];
  /** How high a lorry must pass over the belt on its way in, and how far out each lane's is off the screen. */
  private lift = 0;
  private readonly runs: number[] = [];
  /** Units still hopping onto the belt: from which lane, and since which tick. */
  private readonly hopping = new Map<number, { readonly lane: number; readonly tick: number }>();
  /** What each lane's marbles are doing now: colours on the loop, and lanes with one in the air. */
  private readonly afloat = new Set<Color>();
  private readonly landing = new Set<number>();
  /** 0 with room on the loop, 1 when it is full; eased, never blinking. */
  private pressure = 0;
  private riding = 0;
  private readonly axis = new THREE.Vector3();

  constructor(private readonly stage: Stage) {
    this.scene = stage.createScene('arcade');
    this.scene.add(this.level);
    this.sparks = new Sparks(this.scene, 2, CHAIN_SECONDS.loop);
    for (const color of Object.keys(COLORS) as Color[]) {
      // Matt enough that the top keeps its palette colour wherever the light falls; the brick's own sides give it depth.
      this.blockMaterials.set(color, candy(new THREE.MeshStandardMaterial({ color: COLORS[color].hex, roughness: 0.5, vertexColors: true })));
    }
  }

  private buildPlatform(machine: LoopMachine): void {
    const { track } = machine;
    const bounds = trackBounds(track);
    const reach = LOOP.channelHalf + LOOP.wallThickness;
    const outerW = Math.max(-bounds.minX, bounds.maxX) + reach;
    const outerD = bounds.maxZ + reach;
    // An oval is the toy's own body, round the row. Every other belt lies above the row, on a hull.
    const raised = !(track instanceof RoundedTrack);
    // Long enough that five ticks per frame at 30 fps still reads as forward travel.
    this.belt = new BeltSurface(track, LOOP.channelHalf - 0.03, LOOP.floorY, MARBLE_RADIUS * 13);
    this.level.add(this.belt.mesh);
    // The parking deck is a pale lilac, so every lorry's shadow shows on it. No cargo is ever read against it.
    const top = plastic(BAY, 0.5);
    const lip = shiny(ARCADE.rim);
    if (track instanceof RoundedTrack) {
      const side = plastic(PLATFORM_DARK);
      const cornerOut = track.corner + reach;
      const deck = slab(roundedRect(outerW, outerD, cornerOut), 0, LOOP.floorY, side, plastic(CHANNEL, 0.55));
      const rim = slab(ring(roundedRect(outerW, outerD, cornerOut), roundedRect(track.halfWidth + LOOP.channelHalf, track.halfDepth + LOOP.channelHalf, track.corner + LOOP.channelHalf)), LOOP.floorY, DECK_TOP, side, lip);
      const plateau = slab(roundedRect(track.halfWidth - LOOP.channelHalf, track.halfDepth - LOOP.channelHalf, Math.max(0.2, track.corner - LOOP.channelHalf)), LOOP.floorY, DECK_TOP, side, top);
      this.level.add(deck, rim, plateau);
    } else if (track instanceof CrownTrack) {
      // A flat belt is one solid moulding like the oval: a floor, the rim round it and the island it goes round.
      const side = plastic(PLATFORM_DARK);
      const deck = slab(beltOutline(track, -reach), 0, LOOP.floorY, side, plastic(CHANNEL, 0.55));
      const rim = slab(ring(beltOutline(track, -reach), beltOutline(track, -LOOP.channelHalf)), LOOP.floorY, DECK_TOP, side, lip);
      const island = slab(beltOutline(track, LOOP.channelHalf), LOOP.floorY, DECK_TOP, side, top);
      this.level.add(deck, rim, island);
    } else this.level.add(beltDeck(track, LOOP.channelHalf, LOOP.floorY, LOOP.wallHeight));
    // One slab under the belt and every column: the toy, with no decorative margin.
    const ends = machine.bays.map((_, lane) => this.columnEnd(machine, lane));
    const front = Math.max(raised ? Math.max(...ends) : 0, outerD) + 0.2;
    const width = Math.max(outerW * 2 + 0.3, (machine.bays.at(-1)!.x - machine.bays[0]!.x) + TRUCK.bedWidth + 0.6);
    // The loop's own lilac rim is this toy's rail, so the hull adds none and stays within the old base's outline.
    const halfWidth = width / 2 - 0.2, back = bounds.minZ - reach - 0.1, edge = front - 0.05;
    // The hull, every lane's dark tray, its gold stop and a raised belt's strips are one fused body: one draw.
    const parts: THREE.BufferGeometry[] = raised ? hull(halfWidth, (edge - back) / 2, (edge + back) / 2, 0.7, false) : [];
    const part = (width: number, height: number, depth: number, radius: number, hex: number, x: number, y: number, z: number): void => {
      parts.push(tinted(new RoundedBoxGeometry(width, height, depth, 3, Math.min(radius, height / 2)).translate(x, y, z), hex));
    };
    this.yard = new ArcadeYard(this.scene, halfWidth, back, edge, raised ? -.61 : .006);
    machine.bays.forEach((bay, lane) => {
      const mouth = machine.mouthZ(lane);
      const stop = jamShutter(bay.x,DECK_TOP+.66,mouth-.12,TRUCK.bedWidth*.93);
      this.jamStops.push(stop); this.level.add(stop);
      const end = ends[lane]!;
      if (raised) {
        // A belt above the row has no plateau: its columns stand on raised strips running from its near edge. A flat
        // belt's strips meet the outer face of its solid rim, so no two tops share a plane.
        const start = mouth - TRUCK.mouthGap + (track instanceof CrownTrack ? reach : LOOP.channelHalf);
        part(TRUCK.bedWidth + 0.14, DECK_TOP, end - start, 0.05, PLATFORM, bay.x, DECK_TOP / 2, (end + start) / 2);
      }
      part(TRUCK.bedWidth + 0.12, 0.04, end - mouth + 0.2, 0.02, PLATFORM, bay.x, DECK_TOP + 0.015, (end + mouth - 0.2) / 2);
      part(TRUCK.bedWidth * 0.86, 0.05, 0.16, 0.02, ARCADE.gold, bay.x, DECK_TOP + 0.03, mouth - 0.3);
    });
    this.dispatch = dispatchPlates(machine.bays.map((bay,lane) => {
      const mouth = machine.mouthZ(lane), end = ends[lane]!;
      const truck = machine.readTrucks().filter(candidate => candidate.lane === lane).at(-1)!;
      return { x: bay.x, z: (end + mouth)/2, halfWidth: TRUCK.bedWidth*.47, halfDepth: (end-mouth)*.46,
        color: truck.finalColor };
    }), DECK_TOP+.045, this.decals);
    this.level.add(this.dispatch);
    const base = toyBody(parts);
    this.level.add(base);
    bakeOcclusion(this.stage.renderer, [base], { minX: -halfWidth - 0.4, maxX: halfWidth + 0.4, minZ: back - 0.4, maxZ: edge + 0.4 });
  }

  /** Just past a docked lorry's cab. */
  private columnEnd(machine: LoopMachine, lane: number): number {
    return machine.mouthZ(lane) + TRUCK.bedLength + TRUCK.cabLength + 0.1;
  }

  private print(color: Color): THREE.MeshBasicMaterial {
    let material = this.decals.get(color);
    if (!material) { decal(color, 1, this.decals).geometry.dispose(); material = this.decals.get(color)!; }
    return material;
  }

  private truckVisual(color: Color, bedLength: number, latchColor: Color | null, materials: LorryMaterials): TruckVisual {
    const group = new THREE.Group();
    const shell = lorry(color, bedLength, materials, latchColor, this.decals, this.slateDecals);
    group.add(shell.wheels, shell.sprung);
    const blocks: Block[] = [];
    for (let i = 0; i < MAX_BLOCKS; i++) {
      const block = new THREE.Group();
      const brick = cargoBrick(TRUCK.bedWidth - TUB.inset * 2);
      const box = new THREE.Mesh(brick.geometry, this.blockMaterials.get(color)!);
      box.castShadow = true;
      box.receiveShadow = true;
      box.frustumCulled = false;
      block.add(box);
      const badge = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.print(color));
      badge.rotation.x = -Math.PI / 2;
      badge.position.y = TUB.cargo + 0.006;
      block.add(badge);
      block.visible = false;
      shell.sprung.add(block);
      blocks.push({ group: block, box, setLength: brick.setLength, badge, color: null, units: 0, previousUnits: 0 });
    }
    return { group, blocks, shell, leg: 'docked', clock: 0, offset: { z: 0, y: 0 }, from: { z: 0, y: 0 }, gateAt: GATE.shut,
      recoil: new Spring(5, 0.42), squat: new Spring(4.5, 0.3), pitch: new Spring(3.4, 0.3), roll: new Spring(4.2, 0.22), swell: new Spring(5, 0.5), gate: new Spring(4.5, 0.36) };
  }

  setMachine(machine: LoopMachine): void {
    this.clearLevel();
    this.machine = machine;
    this.buildPlatform(machine);
    this.perUnit = machine.marblesPerUnit;
    const counts = new Map<Color, number>();
    for (const marble of machine.rules.state.marbles) counts.set(marble.color, (counts.get(marble.color) ?? 0) + this.perUnit);
    this.crowd = new MarbleCrowd(this.level, counts, MARBLE_RADIUS);
    for (const marble of machine.rules.state.marbles) {
      for (let k = 0; k < this.perUnit; k++) this.crowd.add(marble.id * this.perUnit + k, marble.color);
      this.previous.set(marble.id, Array.from({ length: this.perUnit }, () => ({ x: 0, y: 0, z: 0, roll: 0, visible: false, flight: 0 })));
      this.current.set(marble.id, Array.from({ length: this.perUnit }, () => ({ x: 0, y: 0, z: 0, roll: 0, visible: false, flight: 0 })));
    }
    const materials = lorryMaterials();
    for (const truck of machine.readTrucks()) {
      const visual = this.truckVisual(truck.finalColor, truck.bedLength, truck.latchColor, materials);
      this.trucks.set(`${truck.lane}:${truck.index}`, visual);
      this.level.add(visual.group);
    }
    for (const pair of machine.board.couplings ?? []) {
      const mesh = couplingBar(materials);
      mesh.name = 'coupling-bar';
      this.level.add(mesh);
      this.couplingBars.push({ pair, mesh });
    }
    this.roster = new LoopRoster(machine);
    machine.bays.forEach((bay, lane) => {
      const facing = machine.facing(lane);
      const target = new THREE.Mesh(new THREE.BoxGeometry(TRUCK.bedWidth + 0.4, 1.6, TRUCK.bedLength + TRUCK.cabLength + 0.4), new THREE.MeshBasicMaterial({ visible: false }));
      target.position.set(bay.x, DECK_TOP + 0.5, machine.mouthZ(lane) - facing * (TRUCK.bedLength + TRUCK.cabLength) / 2);
      target.userData['lane'] = lane;
      this.scene.add(target);
      this.hitTargets.push(target);
    });
    const { track } = machine;
    this.lift = 0.35;
    const bounds = trackBounds(track);
    const reach = LOOP.channelHalf + LOOP.wallThickness;
    const left = bounds.minX - reach - 0.05, right = bounds.maxX + reach + 0.05, back = bounds.minZ - reach, near = bounds.maxZ + reach;
    this.framing = [{ x: left, y: DECK_TOP, z: back }, { x: right, y: DECK_TOP, z: back }, { x: left, y: DECK_TOP + 0.4, z: back }, { x: right, y: DECK_TOP + 0.4, z: back }];
    if (track instanceof RoundedTrack) this.framing.push({ x: left, y: 0, z: near + 0.2 }, { x: right, y: 0, z: near + 0.2 });
    for (const [lane, bay] of machine.bays.entries()) {
      const z = this.columnEnd(machine, lane);
      for (const x of [bay.x - 0.5, bay.x + 0.5]) this.framing.push({ x, y: 0, z: z + 0.2 }, { x, y: DECK_TOP + 0.9, z });
    }
    for (let i = 0; i < 64; i++) {
      const point = track.point(i / 64 * track.length);
      this.framing.push({ x: point.x, y: DECK_TOP + point.y + 0.5, z: point.z });
      this.lift = Math.max(this.lift, point.y + 0.35);
    }
    this.stage.fitShadows(this.scene, this.framing, 2.5);
    this.syncAfterJump();
    this.resize();
  }

  private clearLevel(): void {
    this.decals.clear();
    this.slateDecals.clear();
    this.jamStops.length = 0;
    this.yard?.dispose();
    this.yard = null;
    this.crowd?.dispose();
    this.crowd = null;
    this.trucks.clear();
    this.roster?.dispose();
    this.roster = null;
    this.lorries = [];
    this.previous.clear();
    this.current.clear();
    this.hopping.clear();
    for (const target of this.hitTargets) {
      this.scene.remove(target);
      target.geometry.dispose();
      for (const material of Array.isArray(target.material) ? target.material : [target.material]) material.dispose();
    }
    this.hitTargets.length = 0;
    this.level.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      object.geometry.dispose();
      if (object instanceof THREE.InstancedMesh) object.dispose();
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
        if (![...this.blockMaterials.values()].includes(material)) {
          if ('map' in material && material.map instanceof THREE.Texture) material.map.dispose();
          material.dispose();
        }
      }
    });
    this.couplingBars.length = 0;
    this.level.clear();
    this.belt = null;
  }

  celebrate(share = 1): number {
    if (!this.yard || !this.machine || !this.dispatch) return 0;
    const last = this.machine.readTrucks().filter((truck) => truck.retained);
    if (!last.length) return 0;
    this.sparks.dim();
    // Straight up from its bay, then over the middle of the toy: the camera looks nearly straight down, so rising alone hardly shows.
    const toy = this.toy ?? { x: 0, y: 52, width: innerWidth, height: innerHeight - 132 }, across = (toy.x + toy.width / 2) / innerWidth, up = DECK_TOP + EXIT.rise;
    const pixels = pixelsPerUnit(this.camera, pointUnder(this.camera, across, (toy.y + toy.height / 2) / innerHeight, 'y', up), innerWidth), longest = Math.max(...last.map((truck) => truck.bedLength)) + TRUCK.cabLength;
    const size = Math.min(EXIT.most, toy.height * EXIT.length / pixels / longest, Math.min(toy.width, 480) * EXIT.pair / pixels / (last.length * TRUCK.bedWidth));
    // The cab reaches further down the screen than the bed does up.
    const at = pointUnder(this.camera, across, (toy.y + toy.height / 2 - TRUCK.cabLength / 4 * size * pixels) / innerHeight, 'y', up);
    this.exit = new LastExit(last.map((truck) => ({ lane: truck.lane, index: truck.index, x: truck.x, y: DECK_TOP, z: this.machine!.mouthZ(truck.lane) + truck.bedLength / 2, halfWidth: TRUCK.bedWidth / 2 + 0.06, tint: COLORS[truck.finalColor].hex })),
      { at, size, clear: DECK_TOP + EXIT.clear, tilt: EXIT.tilt, slip: 0 }, share, this.reducedMotion);
    this.roster?.unpin(true);
    if (this.reducedMotion) this.endExit();
    return this.exit.burstsIn;
  }

  /** Whatever was left of the last lorry is gone, and every bay shows its plate. */
  private endExit(): void {
    if (!this.exit) return;
    this.exit.end();
    this.dispatch?.rest();
  }

  advanceCelebration(seconds: number): void {
    const { exit } = this;
    if (exit?.step(seconds, this.sparks)) {
      exit.burst(this.sparks, this.camera);
      this.dispatch!.celebrate(this.wave, this.yard!.corners, this.camera, this.sparks, exit.share, false);
    }
    if (this.wave.active) {
      this.wave.step(seconds, this.sparks);
      this.dispatch?.pulse(this.wave);
      this.dispatch?.children.forEach((_, lane) => this.roster?.bow(lane, this.wave.pulse(lane)));
    }
    this.sparks.step(seconds);
  }

  finishCelebration(): void {
    this.restingWin = true;
    this.wave.clear();
    this.endExit();
    this.dispatch?.children.forEach((_, lane) => this.roster?.bow(lane, 0));
    // The board stops being drawn after this, so no lorry may be left rocking or swollen.
    for (const visual of this.trucks.values()) for (const spring of [visual.recoil, visual.squat, visual.pitch, visual.roll, visual.swell]) spring.reset();
    this.sparks.clear();
  }

  dispose(): void {
    this.clearLevel();
    this.sparks.dispose();
    for (const material of this.blockMaterials.values()) material.dispose();
    this.stage.disposeScene(this.scene);
    this.machine = null;
  }

  react(events: readonly LoopMachineEvent[]): void {
    const { machine } = this;
    if (!machine) return;
    let trucks: ReturnType<LoopMachine['readTrucks']> | undefined;
    for (const event of events) {
      if (event.type === 'enter') { this.hopping.set(event.unit, { lane: this.laneOf(event.unit), tick: machine.tick }); continue; }
      if (event.type !== 'pour' && event.type !== 'absorb' && event.type !== 'complete') continue;
      trucks ??= machine.readTrucks();
      const index = event.type === 'pour' ? machine.rules.front(event.lane)?.index : event.truck;
      const truck = trucks.find((candidate) => candidate.lane === event.lane && candidate.index === index);
      const visual = truck && this.trucks.get(`${truck.lane}:${truck.index}`);
      if (!truck || !visual) continue;
      const { weight } = this, tail = machine.mouthZ(truck.lane), dock = tail + truck.bedLength / 2, color = COLORS[event.type === 'absorb' ? truck.finalColor : event.color].hex;
      if (event.type === 'absorb') {
        // Contact: the load has dropped into the tub. The lorry is shoved back on its wheels and rolls forward again,
        // and the pattern on the cargo that took it swells; a stream of loads keeps both up until it ends.
        if (!this.reducedMotion) { visual.recoil.kick(RECOIL_KICK * weight); visual.swell.kick(SWELL_KICK * weight); }
        // Every third load glints where it landed; held fast forward brings them too often for that.
        if (event.fill % 3 === 0 && weight === 1 && visual.leg === 'docked') this.sparks.land(machine.intakeSeat(truck.lane, truck.index, event.fill), dust.gold);
      } else if (event.type === 'pour') {
        // The tap lands on this very frame: the tailgate falls open, the lorry is thrown back on its springs and rocks.
        if (!this.reducedMotion) { visual.recoil.kick(4.6 * weight, 9); visual.roll.kick(2.2 * weight); visual.squat.kick(1.2 * weight); }
        this.sparks.tap({ x: truck.x, y: DECK_TOP + 1, z: dock });
        if (weight === 1) this.sparks.burst({ x: truck.x, y: DECK_TOP + 0.45, z: tail - 0.1 }, color, 9);
      } else {
        this.wave.last = event.lane;
        if (this.sparks.payoff({ x: truck.x, y: DECK_TOP + 1.1, z: dock }, color) === 2 && weight === 1) this.shake.kick();
        // The last marble: the whole load thumps down. The winning lorry stays; any other is off, and the next follows.
        if (!this.reducedMotion) { visual.squat.kick(1.8 * weight); visual.swell.kick(16 * weight); }
        if (truck.retained) continue;
        Object.assign(visual.from, visual.offset);
        visual.leg = 'leaving'; visual.clock = 0;
        const next = trucks.find((candidate) => candidate.lane === truck.lane && candidate.index === truck.index + 1);
        const coming = next && this.trucks.get(`${next.lane}:${next.index}`);
        if (coming) { coming.leg = 'arriving'; coming.clock = 0; }
      }
    }
  }

  /** The lane a unit was just poured from: its marbles still hang at that lorry's tail. */
  private laneOf(unit: number): number {
    const poses = this.current.get(unit)!, { bays } = this.machine!;
    this.machine!.readUnit(unit, poses);
    return bays.reduce((best, bay, lane) => Math.abs(bay.x - poses[1]!.x) < Math.abs(bays[best]!.x - poses[1]!.x) ? lane : best, 0);
  }

  /** Counts what is on the loop once a tick: the tailgates and the belt's warmth both read it. */
  private readTraffic(): void {
    this.afloat.clear(); this.landing.clear();
    this.riding = 0;
    for (const marble of this.machine!.rules.state.marbles) {
      if (marble.status === 'on-loop') { this.afloat.add(marble.color); this.riding++; }
      else if (marble.status === 'absorbing') this.landing.add(marble.lane!);
    }
  }
  private crowding(): number { return Math.max(0, (this.riding / this.machine!.board.loopCapacity - BUSY) / (1 - BUSY)); }

  /** Open to pour and while the loop holds something for this lorry, otherwise shut. */
  private swingGate(truck: ReturnType<LoopMachine['readTrucks']>[number], visual: TruckVisual): void {
    const { rules } = this.machine!;
    const here = visual.leg === 'docked' ? !truck.retained : visual.leg === 'arriving' && visual.clock > 0.4;
    const wants = here && rules.front(truck.lane)?.index === truck.index ? rules.wants(truck.lane) : null;
    const target = here && (truck.unloading || this.landing.has(truck.lane) || (wants === 'any' ? this.riding > 0 : wants !== null && this.afloat.has(wants))) ? GATE.open : GATE.shut;
    if (target === visual.gateAt) return;
    visual.gate.value += visual.gateAt - target;
    visual.gateAt = target;
    if (this.reducedMotion) visual.gate.reset();
  }

  /** Moves a lane's change of lorries on by one tick: dust under the one that pulls away, a thump as the next one lands. */
  private drive(truck: ReturnType<LoopMachine['readTrucks']>[number], visual: TruckVisual): void {
    if (visual.leg !== 'leaving' && visual.leg !== 'arriving') return;
    visual.clock += TICK_SECONDS;
    const { clock } = visual;
    if (this.reducedMotion) { if (clock >= SWAP_AT) visual.leg = visual.leg === 'leaving' ? 'gone' : 'docked'; return; }
    const quiet = this.weight < 1, dock = this.machine!.mouthZ(truck.lane) + truck.bedLength / 2;
    if (visual.leg === 'leaving') {
      if (truck.visible) this.place(truck.lane, visual, 1);
      const rolling = visual.offset.z > 0.02;
      if (rolling && visual.offset.z < 9 && Math.round(clock / TICK_SECONDS) % (quiet ? 4 : 1) === 0) {
        // Two wheel tracks of dust, in the colour it carried and in the pale dust of the yard.
        const side = Math.round(clock / TICK_SECONDS) % 2 ? 1 : -1, z = dock + visual.offset.z - truck.bedLength * 0.4;
        this.sparks.trail({ x: truck.x + side * TRUCK.bedWidth * 0.44, y: DECK_TOP + 0.14, z }, COLORS[truck.finalColor].hex, 0.12, 0.3);
        this.sparks.trail({ x: truck.x - side * TRUCK.bedWidth * 0.3, y: DECK_TOP + 0.1, z: z - 0.15 }, 0xe9dfcb, 0.11, 0.26);
      }
      if (!truck.visible) visual.leg = 'gone';
    } else if (clock >= DOCKED_AT) {
      visual.leg = 'docked';
      const { weight } = this;
      visual.pitch.kick(1 * weight); visual.squat.kick(1.5 * weight); visual.recoil.kick(3.4 * weight);
      if (!quiet) for (const side of [-1, 1]) this.sparks.burst({ x: truck.x + side * TRUCK.bedWidth * 0.5, y: DECK_TOP + 0.12, z: dock + truck.bedLength * 0.4 }, 0xd9cdb8, 7);
    }
  }

  /** Where a lorry stands beside its dock, part of a tick back when `alpha` is under 1. */
  private place(lane: number, visual: TruckVisual, alpha: number): void {
    const { offset } = visual;
    const seconds = Math.max(0, visual.clock - (1 - alpha) * TICK_SECONDS);
    if (visual.leg === 'leaving' && !this.reducedMotion) {
      departure(seconds, offset);
      const late = Math.max(0, 1 - seconds / 0.12);
      offset.z += visual.from.z * late; offset.y += visual.from.y * late;
    } else if (visual.leg === 'arriving' && !this.reducedMotion) arrival(seconds, this.runs[lane] ?? 7, this.lift, offset);
    else offset.z = offset.y = 0;
  }

  private syncCargo(trucks: ReturnType<LoopMachine['readTrucks']>, snap: boolean): void {
    for (const truck of trucks) {
      const visual = this.trucks.get(`${truck.lane}:${truck.index}`);
      if (!visual) continue;
      const ordered = [...truck.blocks].reverse();
      visual.blocks.forEach((block, index) => {
        const entry = ordered[index];
        const target = entry?.units ?? 0;
        const changedColor = entry && entry.color !== block.color;
        block.previousUnits = block.units;
        block.units = snap || changedColor ? target : block.units + (target - block.units) * 0.42;
        if (Math.abs(target - block.units) < 0.01) block.units = target;
        if (snap || changedColor) block.previousUnits = block.units;
        if (changedColor) {
          block.color = entry.color;
          block.box.material = this.blockMaterials.get(entry.color)!;
          block.badge.material = this.print(entry.color);
        }
      });
    }
  }

  afterTick(): void {
    if (this.machine?.rules.status === 'jammed') this.jamStops.forEach((stop,lane) => {
      stop.visible = this.machine!.rules.front(lane) !== null;
    });
    const machine = this.machine;
    if (!machine) return;
    const trucks = machine.readTrucks();
    this.lorries = trucks;
    this.syncCargo(trucks, false);
    this.readTraffic();
    if (!this.exit) this.sparks.step(TICK_SECONDS);
    // A docked lorry holding one colour with room for three units or fewer is about to finish: it gets the steady glow.
    const lit = new Set<number>();
    for (const truck of trucks) {
      if (!truck.docked || this.trucks.get(`${truck.lane}:${truck.index}`)?.leg !== 'docked' || truck.lane >= 8 || truck.blocks.length !== 1) continue;
      const room = truck.capacity - truck.blocks[0]!.units;
      if (room > 0 && room <= 3) { lit.add(truck.lane); this.sparks.halo(truck.lane, { x: truck.x, y: truck.y + 0.5, z: truck.z }); }
    }
    for (let lane = 0; lane < 8; lane++) if (!lit.has(lane)) this.sparks.halo(lane, null);
    for (const truck of trucks) {
      const visual = this.trucks.get(`${truck.lane}:${truck.index}`)!;
      this.drive(truck, visual);
      this.swingGate(truck, visual);
    }
    this.pressure += (this.crowding() - this.pressure) * 0.05;

    this.roster?.sync(trucks);
    const reusable = this.previous;
    this.previous = this.current;
    this.current = reusable;
    for (const [id, poses] of this.current) machine.readUnit(id, poses);
  }

  syncAfterJump(): void {
    this.finishCelebration();
    this.roster?.settle();
    this.restingWin = false;
    this.exit = null;
    this.roster?.unpin(false);
    if (this.dispatch) this.dispatch.visible = false;
    for (const stop of this.jamStops) stop.visible = false;
    const trucks = this.machine?.readTrucks() ?? [];
    const machine = this.machine;
    this.lorries = trucks;
    this.syncCargo(trucks, true);
    this.hopping.clear();
    if (!machine) return;
    this.readTraffic();
    this.pressure = this.crowding();
    for (const truck of trucks) {
      const visual = this.trucks.get(`${truck.lane}:${truck.index}`)!;
      // A jump lands on settled lorries: one that was pulling away is gone, the one behind it stands in its bay.
      visual.leg = truck.departing ? 'gone' : 'docked';
      for (const spring of [visual.recoil, visual.squat, visual.pitch, visual.roll, visual.swell]) spring.reset();
      this.swingGate(truck, visual);
      visual.gate.reset();
    }
    this.roster?.sync(trucks);
    for (const [id, poses] of this.current) {
      machine.readUnit(id, poses);
      const previous = this.previous.get(id);
      if (previous) for (let k = 0; k < this.perUnit; k++) Object.assign(previous[k]!, poses[k]);
    }
  }

  /** Held fast forward: loads come several times as often, so each one answers quietly. */
  pace(speed: number): void { this.weight = landingWeight(speed); }

  render(alpha: number, seconds = 0): void {
    const machine = this.machine;
    if (!machine || !this.crowd) return;
    this.yard?.step(Math.max(0, seconds));
    this.shake.apply(this.camera, seconds);
    const { axis } = this;
    for (const truck of this.lorries) this.drawLorry(machine, truck, alpha, Math.max(0, seconds));
    for (const [id, poses] of this.current) {
      const previous = this.previous.get(id);
      const hop = this.hopping.get(id), marble = machine.rules.state.marbles[id]!;
      const age = hop ? (machine.tick - hop.tick + alpha) * TICK_SECONDS / STREAM.hopSeconds : 1;
      if (age >= 1 && hop) this.hopping.delete(id);
      // A lorry still rolling in pours from where it is, and marbles thrown at it follow it down.
      const moving = this.rollingIn(age < 1 ? hop!.lane : marble.status === 'absorbing' ? marble.lane! : -1);
      for (let k = 0; k < this.perUnit; k++) {
        const c = poses[k]!;
        const p = previous?.[k] ?? c;
        const actor = id * this.perUnit + k;
        if (!c.visible) continue;
        const blend = p.visible ? alpha : 1;
        const x = p.x + (c.x - p.x) * blend;
        let y = p.y + (c.y - p.y) * blend;
        let z = p.z + (c.z - p.z) * blend;
        const flight = c.flight > 0 && p.visible ? p.flight + (c.flight - p.flight) * alpha : 0;
        if (moving) {
          const pull = age < 1 ? 1 - age : flight;
          y += moving.y * pull; z += moving.z * pull;
        }
        // Thrown at its lorry or spilling out of one: drawn long along the throw, and smaller over the last stretch as it sinks into the tub.
        const sink = Math.max(0, (flight - 0.72) / 0.28), size = 1 - 0.5 * sink * sink;
        if (!this.reducedMotion && p.visible && (flight > 0 || age < 1) && Math.abs(c.x - p.x) + Math.abs(c.z - p.z) > 1e-3) {
          this.crowd.setStretched(actor, x, y, z, c.x - p.x, c.y - p.y, c.z - p.z, 1.22 * size, 0.9 * size);
          continue;
        }
        // Roll about the axis across the direction of travel, which the track gives as the step between poses.
        axis.set(c.z - p.z, 0, -(c.x - p.x));
        if (axis.lengthSq() < 1e-8) axis.set(0, 0, -1);
        const q = this.dummy.quaternion.setFromAxisAngle(axis.normalize(), p.roll + (c.roll - p.roll) * blend);
        this.crowd.set(actor, x, y, z, q.x, q.y, q.z, q.w, size);
      }
    }
    this.crowd.commit();
    for (const { pair, mesh } of this.couplingBars) {
      const lanes = pair.map((id) => machine.rules.state.lanes.findIndex((queue) => queue[0]?.id === id && queue[0].coupledWith !== null));
      mesh.visible = lanes.every((lane) => lane >= 0 && this.lorries.some((truck) => truck.lane === lane && truck.docked && truck.index === machine.rules.front(lane)?.index && this.trucks.get(`${lane}:${truck.index}`)?.leg === 'docked'));
      if (!mesh.visible) continue;
      const a = lanes[0]!, b = lanes[1]!;
      const x1 = machine.bays[a]!.x, x2 = machine.bays[b]!.x;
      const z1 = machine.mouthZ(a) + 0.16, z2 = machine.mouthZ(b) + 0.16;
      mesh.position.set((x1 + x2) / 2, DECK_TOP + TRUCK.bedHeight + TUB.wall + 0.14, (z1 + z2) / 2);
      mesh.scale.x = Math.hypot(x2 - x1, z2 - z1);
      mesh.rotation.y = -Math.atan2(z2 - z1, x2 - x1);
    }
    this.belt?.setTravel(machine.beltDistance + alpha * LOOP.speed * TICK_SECONDS);
    if (this.belt) {
      // The filling loop warms: lighter as well as warmer, and steady. A streak still lights it brighter.
      this.belt.setEnergy(this.sparks.heat);
      const { material } = this.belt.mesh;
      material.emissive.lerpColors(COOL, WARM, this.pressure);
      material.emissiveIntensity = Math.max(material.emissiveIntensity, this.pressure * 2.2);
    }
    this.stage.draw(this.scene, this.camera);
  }

  /** How far a lane's front lorry still is from its bay, or null once it stands there. */
  private rollingIn(lane: number): { z: number; y: number } | null {
    const index = lane < 0 ? undefined : this.machine!.rules.front(lane)?.index;
    const visual = index === undefined ? undefined : this.trucks.get(`${lane}:${index}`);
    return visual?.leg === 'arriving' && !this.reducedMotion ? visual.offset : null;
  }

  private drawLorry(machine: LoopMachine, truck: ReturnType<LoopMachine['readTrucks']>[number], alpha: number, seconds: number): void {
    const visual = this.trucks.get(`${truck.lane}:${truck.index}`);
    if (!visual) return;
    const { group, shell, leg, offset } = visual;
    group.visible = truck.visible && leg !== 'gone' && (leg !== 'arriving' || (!this.reducedMotion && underway(visual.clock)));
    if (!group.visible) return;
    this.place(truck.lane, visual, alpha);
    // Pushed toward its cab by what drops in at the tailgate; it overshoots back once as it rolls home.
    const recoil = visual.recoil.step(seconds), squat = within(visual.squat.step(seconds), TIP.squat);
    const roll = visual.roll.step(seconds), swell = Math.max(-0.12, visual.swell.step(seconds));
    // Pulling away lifts the nose and draws the lorry out a little.
    const surge = leg === 'leaving' && !this.reducedMotion ? Math.min(1, visual.clock / 0.12) : 0;
    const roomy = laneSpacing(machine.laneCount) > 1.3;
    const z = machine.mouthZ(truck.lane) + truck.bedLength / 2 + offset.z + recoil;
    group.position.set(truck.x, DECK_TOP + offset.y, z);
    if (this.exit?.place(truck.lane, truck.index, group)) { if (!group.visible) return; }
    else { group.scale.setScalar(1); group.rotation.set(0, 0, 0); }
    shell.sprung.position.y = -squat;
    shell.sprung.rotation.set(within(visual.pitch.step(seconds) - surge * TIP.pitch, TIP.pitch), 0, within(roll, roomy ? TIP.roll : TIP.roll / 2));
    shell.sprung.scale.set(roomy ? 1 + squat * 0.7 : 1, 1 - squat * 1.5, 1 - squat * 0.5 + Math.min(1, offset.z / 2) * surge * 0.05);
    shell.setWheelTravel(z);
    shell.setLatched(truck.latchColor !== null);
    shell.setUnloading(truck.unloading, (machine.tick + alpha) * TICK_SECONDS);
    shell.setGate(Math.max(GATE.stop, Math.min(1.5, visual.gateAt + visual.gate.step(seconds))));
    // Cargo packs against the cab; the open end stays free. Blocks are listed cab end first.
    const unit = machine.unitLength;
    let edge = truck.bedLength / 2;
    // The cargo at the open end is the one that receives.
    let receiving: Block | null = null;
    for (const block of visual.blocks) if (block.units > 0.05) receiving = block;
    for (const block of visual.blocks) {
      const length = (block.previousUnits + (block.units - block.previousUnits) * alpha) * unit;
      block.group.visible = length > 0.005;
      if (!block.group.visible) continue;
      block.group.position.set(0, TRUCK.bedHeight, edge - length / 2);
      block.setLength(Math.max(length - 0.03, 0.005));
      const side = Math.min(0.44, length - 0.05);
      block.badge.visible = side > 0.06;
      block.badge.scale.setScalar(side * (block === receiving ? 1 + Math.min(swell, 0.5) : 1));
      edge -= length;
    }
  }

  /** What is under a point: a lorry card, or a docked lorry on the toy. */
  pick(x: number, y: number): RosterPick | null {
    const card = this.roster?.pick(x, y);
    if (card) return card;
    const rect = this.stage.rect;
    const ndc = new THREE.Vector2(((x - rect.left) / rect.width) * 2 - 1, -((y - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const lane: unknown = this.raycaster.intersectObjects(this.hitTargets, false)[0]?.object.userData['lane'];
    return typeof lane === 'number' ? { lane, kind: 'now' } : null;
  }

  togglePeek(lane: number): void { this.roster?.togglePeek(lane); }
  closePeek(): void { this.roster?.closePeek(); }
  waitingBounds(): ReturnType<LoopRoster['waitingBounds']> { return this.roster?.waitingBounds() ?? []; }
  printedNumbers(): ReturnType<LoopRoster['printedNumbers']> { return this.roster?.printedNumbers() ?? []; }
  dockedCardHeight(): number { return this.roster?.dockedCardHeight() ?? 0; }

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
    if (!this.framing.length || !this.machine) return;
    const area = this.toy = this.roster?.layout(width, height);
    frameBoard(this.camera, width, height, this.framing, width <= 600 ? new THREE.Vector3(0, 0.94, 0.34).normalize() : CAMERA_DIRECTION, area);
    focusOn(this.scene, this.camera, this.framing);
    const machine = this.machine;
    // The next lorry starts with its cab just above the top of the screen.
    const ray = new THREE.Vector3(0, 1, 0.5).unproject(this.camera).sub(this.camera.position);
    const top = this.camera.position.z + ray.z * (DECK_TOP + this.lift - this.camera.position.y) / ray.y;
    machine.bays.forEach((_, lane) => { this.runs[lane] = Math.min(18, Math.max(SHORTEST_RUN, machine.mouthZ(lane) + TRUCK.bedLength + TRUCK.cabLength + 0.2 - top)); });
    // Each lane's number sits just behind its lorry's cab, where it covers no cargo.
    this.roster?.placePins((lane) => this.toScreen(machine.bays[lane]!.x, DECK_TOP + 0.3, machine.mouthZ(lane) + TRUCK.bedLength + TRUCK.cabLength + 0.17));
  }
}
