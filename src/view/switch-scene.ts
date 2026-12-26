import * as THREE from 'three';
import { Spring } from '../engine/arrival';
import { bakeOcclusion } from '../engine/candy';
import { MarbleCrowd } from '../engine/crowd';
import { focusOn } from '../engine/finish';
import { frameBoard } from '../engine/framing';
import { workshopGlass } from '../engine/glass';
import { FIXED_SECONDS, type Point3 } from '../engine/physics';
import { Sparks } from '../engine/sparks';
import type { ScreenPoint } from '../engine/contracts';
import type { Stage } from '../engine/stage';
import type { MachineEvent, SwitchMachine } from '../switch/machine';
import { alternates, capacityOf, FORKS, GROUP, JARS, sideOf, TIMING, type Fork, type Jar, type Setting } from '../switch/rules';
import type { Color } from '../sim/types';
import { ArcadeYard } from './arcade';
import { COLORS } from './art';
import { carvedField } from './switch-field';
import { BEAM, BUTTON_AT, cupAt, FLOOR, FORK_AT, HUB, JAR, jarFloor, jarX, MARBLE_Z, RADIUS, RING, WALL, type Flat } from './switch-layout';
import { beamGeometry, buttonFace, buttonParts, chockGeometry, cupGeometry, cupGlow, faceGeometry, faceMaterial, FACES, grooveFloor, hubGeometry, INK, jarGeometry, jarGlass, lacquer, layTrail, LEAN, pinGeometry, printMaterial, ringGeometry, sky, TRAIL, trailGeometry, wallBody } from './switch-parts';
import { beamAngle, Rolling, steppedAngle, turnsBy } from './switch-rolling';

const VIEW = new THREE.Vector3(0, Math.sin(LEAN + 0.21), Math.cos(LEAN + 0.21)), LIGHT = new THREE.Vector3(-0.62, 0.95, 0.85);
/** Presentation seconds: a lost group and its cup step forward; marbles put away without a rewind change places. */
const RAISE = 0.14, PUT_AWAY = 0.2;
/** The part of `PUT_AWAY` in which marbles still leave: until then every part stays as it was drawn under them. */
const LEAVING = 0.4;
/** How far a lost group and its cup stand out of the wall: past the ring and everything else on its way home. */
const OUT = 0.9;
/** The way a lost group came stays this long after the player's first change, then fades. */
const LINGER = 1.5, FADE = 0.4;
const ease = (t: number): number => t * t * (3 - 2 * t);
const toward = (from: number, to: number, by: number): number => from < to ? Math.min(to, from + by) : Math.max(to, from - by);

interface ForkVisual {
  readonly beam: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  readonly hub: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  readonly face: THREE.Mesh;
  readonly pin: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  readonly chocks: readonly THREE.Mesh[];
  /** Added to the tilt the rules give: the swing after a tap, and the shake of a wrong or refused one. */
  readonly swing: Spring;
  readonly pop: Spring;
  setting: Setting;
  /** The tilt as last drawn. */
  angle: number;
  /** A fixed beam rests on its block: from then on it can only knock upwards. */
  propped: boolean;
}

/**
 * The Switch Machine: it looks every place up from the machine's clock and keeps only the springs of its own. Two rules
 * keep parts and marbles in one pose whatever cuts in. A spring moves a beam only while no marble can be on one, and a
 * jar only while its marbles ride it (`beamFree`, `lift`). And while marbles leave, every part they may touch stands
 * as it was last drawn.
 */
export class SwitchScene {
  readonly camera = new THREE.PerspectiveCamera(20, 1, 1, 300);
  readonly scene: THREE.Scene;
  restingWin = false;
  private readonly wall = new THREE.Group();
  private readonly yard: ArcadeYard;
  private readonly sparks: Sparks;
  private readonly crowd: MarbleCrowd;
  private readonly forks: ForkVisual[] = [];
  private readonly cups: THREE.Group[] = [];
  private readonly glow: THREE.Mesh;
  private readonly jars = new Map<Jar, { readonly group: THREE.Group; readonly hop: Spring }>();
  private readonly outline: THREE.InstancedMesh[] = [];
  private readonly ring: THREE.Mesh;
  private readonly dots: THREE.InstancedMesh;
  private readonly dome = new THREE.Group();
  private readonly press = new Spring(6, 0.4);
  private readonly signs: readonly THREE.Mesh[];
  private readonly gold = lacquer(0xffb52e, 0.24);
  private readonly slate = lacquer(0x9a94b4, 0.4);
  private readonly ivory = lacquer(INK.ivory);
  private readonly dark = lacquer(0x2d2342);
  private readonly faces: readonly THREE.BufferGeometry[];
  private readonly prints = new Map<Color, THREE.MeshBasicMaterial>();
  private readonly spare: { dispose(): void }[] = [];
  private readonly framing: Point3[];
  private readonly reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  private rolling: Rolling;
  /** Where each marble was last drawn, to leave from when a run is put away. */
  private readonly drawn: Point3[] = [];
  private readonly left: Point3[] = [];
  private away = 1;
  private raised = 0;
  private shaken = false;
  private pictured = false;
  private readonly trail: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  /** Seconds since the mistake on the trail was last on show. */
  private stale = Infinity;
  /** The last mistake shown: it stays known while its pieces settle back. */
  private guilty: { group: number; fork: Fork } | null = null;
  private readonly touched = new Set<Fork>();
  private nudged = false;
  private bow = 0;
  private readonly at: Flat = { x: 0, y: 0 };
  private readonly dummy = new THREE.Object3D();

  constructor(private readonly stage: Stage, private readonly machine: SwitchMachine) {
    const { board } = machine;
    this.scene = stage.createScene('arcade');
    const above = sky();
    this.scene.background = above;
    this.wall.rotation.x = -LEAN;
    this.scene.add(this.wall);
    this.sparks = new Sparks(this.scene, 1.5, 0.7);
    this.rolling = new Rolling(board, machine.plan);
    this.faces = FACES.map(faceGeometry);
    this.spare.push(this.gold, this.slate, this.ivory, this.dark, above, ...this.faces);

    const field = carvedField(), body = wallBody(field);
    this.wall.add(body, grooveFloor(field));
    this.yard = new ArcadeYard(this.scene, WALL.half + 0.35, -1.4, 3.2, -8.46);
    this.buildForks();
    const counts = new Map<Color, number>();
    for (const jar of board.delivery) counts.set(board.colors[jar], (counts.get(board.colors[jar]) ?? 0) + GROUP);
    this.crowd = new MarbleCrowd(this.wall, counts, RADIUS);
    board.delivery.forEach((jar, group) => {
      for (let marble = 0; marble < GROUP; marble++) {
        this.crowd.add(group * GROUP + marble, board.colors[jar]);
        this.drawn.push({ x: 0, y: 0, z: MARBLE_Z }); this.left.push({ x: 0, y: 0, z: MARBLE_Z });
      }
    });
    this.buildCups();
    this.buildJars();
    // Two shells round each guilty marble: white shows on the dark ones and dark on the white ones.
    for (const [size, color] of [[1.34, 0x1c1430], [1.2, 0xffffff]] as const) {
      const shell = new THREE.InstancedMesh(new THREE.SphereGeometry(RADIUS * size, 20, 14), new THREE.MeshBasicMaterial({ color, side: THREE.BackSide, toneMapped: false }), GROUP);
      shell.frustumCulled = false;
      shell.visible = false;
      this.outline.push(shell);
      this.wall.add(shell);
    }
    this.ring = new THREE.Mesh(ringGeometry(), new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }));
    this.ring.visible = false;
    this.dots = new THREE.InstancedMesh(new THREE.CircleGeometry(0.062, 12), new THREE.MeshBasicMaterial({ color: 0xffe9c4, transparent: true, opacity: 0.62, depthWrite: false, toneMapped: false }), 80);
    this.dots.frustumCulled = false;
    this.dots.renderOrder = 4;
    this.trail = new THREE.Mesh(trailGeometry(), new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, toneMapped: false }));
    this.trail.frustumCulled = false;
    this.trail.renderOrder = 3;
    this.trail.visible = false;
    this.trail.userData['mark'] = this.ring.userData['mark'] = true;
    this.glow = new THREE.Mesh(cupGlow(), this.ring.material);
    this.glow.visible = false;
    this.wall.add(this.ring, this.dots, this.glow, this.trail);
    this.signs = this.buildButton();
    bakeOcclusion(stage.renderer, [body], { minX: -WALL.half - 1.5, maxX: WALL.half + 1.5, minZ: -3, maxZ: 6 });

    this.wall.updateMatrixWorld(true);
    const corners = (z: number, half: number, low: number, high: number): Point3[] => [-half, half].flatMap((x) => [low, high].map((y) => this.world(x, y, z)));
    this.framing = [...corners(0.3, WALL.half, WALL.bottom, WALL.top), ...corners(FLOOR - 0.45, WALL.half, WALL.bottom, WALL.top), ...corners(1.2, WALL.half + 0.1, WALL.bottom - 0.6, WALL.bottom)];
    stage.lightFrom(this.scene, LIGHT);
    stage.fitShadows(this.scene, this.framing, 1.4);
    this.changed();
    this.settle();
    this.resize();
  }

  private buildForks(): void {
    const beam = beamGeometry(), hub = hubGeometry(), pin = pinGeometry(), chocks = [chockGeometry(true), chockGeometry(false)], print = faceMaterial();
    FORKS.forEach((fork) => {
      const { x, y } = FORK_AT[fork]!;
      const solid = <T extends THREE.BufferGeometry>(geometry: T, material: THREE.MeshStandardMaterial, dy = 0) => {
        const mesh = new THREE.Mesh(geometry as THREE.BufferGeometry, material);
        mesh.position.set(x, y + dy, 0);
        mesh.castShadow = mesh.receiveShadow = true;
        this.wall.add(mesh);
        return mesh;
      };
      const face = new THREE.Mesh(this.faces[0]!, print);
      face.position.set(x, y - HUB.drop, FLOOR + 0.735);
      this.wall.add(face);
      const visual: ForkVisual = { beam: solid(beam, this.gold), hub: solid(hub, this.ivory, -HUB.drop), face, pin: solid(pin, this.ivory), chocks: chocks.map((chock) => solid(chock, this.ivory)),
        swing: new Spring(4.6, 0.3), pop: new Spring(6, 0.35), setting: this.machine.program[fork], angle: 0, propped: true };
      for (const chock of visual.chocks) chock.visible = false;
      this.forks.push(visual);
    });
  }

  private print(color: Color): THREE.MeshBasicMaterial {
    let material = this.prints.get(color);
    if (!material) this.prints.set(color, material = printMaterial(color));
    return material;
  }

  private buildCups(): void {
    const { board } = this.machine, plastic = lacquer(0xffffff, 0.32), shapes = new Map<Color, THREE.BufferGeometry>(), mark = new THREE.PlaneGeometry(0.62, 0.62);
    board.delivery.forEach((jar) => {
      const color = board.colors[jar], cup = new THREE.Group();
      if (!shapes.has(color)) shapes.set(color, cupGeometry(color));
      const shell = new THREE.Mesh(shapes.get(color)!, plastic), print = new THREE.Mesh(mark, this.print(color));
      shell.castShadow = shell.receiveShadow = true;
      print.position.set(0, -0.5, 0.308);
      print.renderOrder = 4;
      cup.add(shell, print);
      this.wall.add(cup);
      this.cups.push(cup);
    });
  }

  private buildJars(): void {
    const { board } = this.machine, plastic = lacquer(0xffffff, 0.32);
    const glass = workshopGlass(new THREE.MeshStandardMaterial({ color: 0xe4f5ff, transparent: true, opacity: 0.2, roughness: 0.08, depthWrite: false }));
    this.spare.push(glass.front, glass.back);
    for (const jar of JARS) {
      const color = board.colors[jar], capacity = capacityOf(board, jar), group = new THREE.Group();
      const shell = new THREE.Mesh(jarGeometry(color, capacity), plastic), front = jarFloor(capacity) - JAR.foot, side = Math.min(1.45, front * 0.84), print = new THREE.Mesh(new THREE.PlaneGeometry(side, side), this.print(color));
      shell.castShadow = shell.receiveShadow = true;
      print.position.set(0, JAR.foot + front / 2, 0.228);
      print.renderOrder = 4;
      group.position.x = jarX(jar);
      group.userData['jar'] = jar;
      group.add(shell, jarGlass(glass, capacity), print);
      this.wall.add(group);
      this.jars.set(jar, { group, hop: new Spring(4.4, 0.32) });
    }
  }

  private buildButton(): readonly THREE.Mesh[] {
    const { collar, dome } = buttonParts(), signs = [false, true].map((rolling) => new THREE.Mesh(new THREE.PlaneGeometry(0.98, 0.98), buttonFace(rolling)));
    const base = new THREE.Mesh(collar, lacquer(0xffffff, 0.24)), cap = new THREE.Mesh(dome, this.ivory);
    for (const mesh of [base, cap]) { mesh.castShadow = mesh.receiveShadow = true; mesh.position.set(BUTTON_AT.x, BUTTON_AT.y, 0); }
    base.position.z = 0.002;
    this.dome.add(cap, ...signs);
    for (const sign of signs) { sign.position.set(BUTTON_AT.x, BUTTON_AT.y, 0.447); sign.renderOrder = 4; }
    this.wall.add(base, this.dome);
    return signs;
  }

  private world(x: number, y: number, z: number): THREE.Vector3 { return this.wall.localToWorld(new THREE.Vector3(x, y, z)); }

  /** The rules have moved on by a tap or an undo: a run on show is put away and the beams swing to their settings. */
  changed(fork?: Fork): void {
    const { machine } = this, showing = this.shown > 0;
    this.rolling = new Rolling(machine.board, machine.plan);
    this.shown = machine.clock;
    if (showing && machine.clock === 0 && !this.reducedMotion) {
      this.drawn.forEach((at, index) => Object.assign(this.left[index]!, at));
      this.away = 0;
    }
    this.forks.forEach((visual, index) => {
      const setting = machine.program[index]!;
      if (setting !== visual.setting) { visual.setting = setting; visual.propped = this.reducedMotion; if (!this.reducedMotion) visual.pop.kick(3.4); }
      this.dress(index as Fork);
      // A Stop only turns the clock round. Anything else empties the machine, and the parts swing home from where they are.
      if (machine.clock === 0 && !this.reducedMotion) visual.swing.value = visual.angle - this.tilt(index as Fork);
    });
    if (showing && machine.clock === 0) for (const { group, hop } of this.jars.values()) hop.value = group.position.y;
    if (fork !== undefined) {
      const { x, y } = FORK_AT[fork]!;
      this.sparks.tap(this.world(x, y - HUB.drop, 0.3));
      this.touched.add(fork);
      if (!this.nudged && FORKS.every((each) => machine.pinned(each) || this.touched.has(each))) { this.nudged = true; if (!this.reducedMotion) this.press.kick(3); }
    }
    this.plot();
  }
  private shown = 0;

  private tilt(fork: Fork): number { return (this.reducedMotion ? steppedAngle : beamAngle)(this.forks[fork]!.setting, this.machine.plan.rocks[fork]!, this.shown); }

  /** Paint and parts for a fork's setting. Pinned ones are slate, or gold-pinned when a hint set them. */
  private dress(fork: Fork): void {
    const visual = this.forks[fork]!, { machine } = this, free = alternates(visual.setting), given = machine.board.pinned.includes(fork), pinned = machine.pinned(fork);
    visual.beam.material = given ? this.slate : this.gold;
    visual.hub.material = free ? this.ivory : this.dark;
    visual.pin.material = given ? this.dark : pinned ? this.gold : this.ivory;
    visual.pin.scale.setScalar(pinned ? 1.25 : 1);
  }
  /** On a turning fork the arrow in front is always the next way out. */
  private face(fork: Fork): THREE.BufferGeometry {
    const { setting } = this.forks[fork]!;
    return this.faces[FACES.indexOf(!alternates(setting) ? setting : sideOf(setting, turnsBy(this.machine.plan.rocks[fork]!, this.shown, this.reducedMotion)) ? 'r' : 'l')]!;
  }

  private plot(): void {
    const points = this.machine.phase === 'set' ? this.rolling.preview(0.3) : [];
    this.dots.count = Math.min(points.length, 80);
    points.slice(0, 80).forEach((point, index) => {
      this.dummy.position.set(point.x, point.y, FLOOR + 0.02);
      this.dummy.updateMatrix();
      this.dots.setMatrixAt(index, this.dummy.matrix);
    });
    this.dots.instanceMatrix.needsUpdate = true;
  }

  pushed(): void { if (!this.reducedMotion) this.press.kick(-7); this.plot(); }
  refuse(fork: Fork): void { if (!this.reducedMotion) this.forks[fork]!.pop.kick(-2.6); }

  react(events: readonly MachineEvent[]): void {
    for (const event of events) {
      if (event.type === 'land') this.landed(event.group, event.marble);
      else if (event.type === 'wrong') { this.shaken = false; layTrail(this.trail.geometry, this.rolling.trail(this.machine.mark!.group, this.machine.mark!.fork, TRAIL.spacing)); }
    }
  }

  private landed(group: number, marble: number): void {
    if (marble < GROUP - 1) return;
    const { board } = this.machine, jar = board.delivery[group]!, visual = this.jars.get(jar)!, color = COLORS[board.colors[jar]].hex;
    const at = this.rolling.at(group, marble, this.machine.clock, { x: 0, y: 0 });
    if (this.isFull(jar)) {
      if (!this.reducedMotion) visual.hop.kick(2.6);
      this.sparks.payoff(this.world(jarX(jar), JAR.mouth - 0.2, 0.5), color);
    } else {
      if (!this.reducedMotion) visual.hop.kick(-0.7);
      this.sparks.land(this.world(at.x, at.y + 0.1, 0.2), color);
    }
  }
  isFull(jar: Jar): boolean {
    const { board, plan, clock } = this.machine;
    return board.delivery.every((each, group) => each !== jar || plan.routes[group]!.tick + (GROUP - 1) * TIMING.marble <= clock);
  }

  step(): void {
    const { machine } = this, still = this.reducedMotion;
    if (!this.resting) this.pictured = false;
    if (machine.mark) this.guilty = machine.mark;
    // Until marbles that leave are gone, the cup they may stand in stays where it is.
    this.raised = still ? Number(machine.mark !== null) : this.leaving ? this.raised : toward(this.raised, machine.mark ? 1 : 0, FIXED_SECONDS / RAISE);
    this.stale = machine.mark ? 0 : machine.phase === 'set' ? this.stale + FIXED_SECONDS : Infinity;
    // The fork knocks once the group it lost stands clear of it.
    if (machine.mark && this.raised === 1 && !this.shaken) { this.shaken = true; if (!still) this.forks[machine.mark.fork]!.swing.kick(sideOf(this.forks[machine.mark.fork]!.setting, 0) ? -5.2 : 5.2); }
    this.away = Math.min(1, this.away + FIXED_SECONDS / PUT_AWAY);
    this.press.step(FIXED_SECONDS);
    for (const { swing, pop } of this.forks) { if (!this.leaving) swing.step(FIXED_SECONDS); pop.step(FIXED_SECONDS); }
    if (!this.leaving) for (const { hop } of this.jars.values()) hop.step(FIXED_SECONDS);
    if (machine.phase !== 'won') this.sparks.step(FIXED_SECONDS);
    if (this.shown > 0 && machine.phase === 'set') { this.shown = 0; this.plot(); }
  }

  /** True when the next frame would be the same picture as the last one drawn: several ticks may pass between two. */
  get still(): boolean { return this.pictured && this.resting; }
  private get resting(): boolean {
    const { phase, mark } = this.machine;
    if (phase === 'won') return this.restingWin;
    return phase === 'set' && this.shown === 0 && this.away >= 1 && this.raised === (mark ? 1 : 0) && (mark !== null || this.stale >= LINGER + FADE) && this.press.resting && !this.sparks.active
      && this.forks.every(({ swing, pop }) => swing.resting && pop.resting) && [...this.jars.values()].every(({ hop }) => hop.resting);
  }

  render(alpha: number, seconds: number): void {
    const { machine } = this;
    this.pictured = true;
    this.yard.step(Math.max(0, seconds));
    this.shown = machine.phase === 'run' ? Math.min(machine.plan.end, machine.clock + alpha) : machine.clock;
    const rolling = machine.phase === 'run';
    this.signs[0]!.visible = !rolling;
    this.signs[1]!.visible = rolling;
    this.dome.position.z = Math.max(-0.2, Math.min(0.12, this.press.value * 0.9)) - (rolling ? 0.12 : 0);
    this.dots.visible = machine.phase === 'set' && !machine.mark;
    this.forks.forEach((visual, index) => {
      this.turn(visual, index as Fork);
      const size = 1 + Math.max(-0.16, Math.min(0.2, visual.pop.value));
      visual.face.geometry = this.face(index as Fork);
      visual.face.scale.setScalar(Math.min(1.02, size));
      visual.hub.scale.set(Math.min(1.1, size), Math.min(1.1, size), 1);
    });
    this.drawMarbles();
    this.drawMistake();
    let order = 0;
    if (!this.leaving) for (const { group, hop } of this.jars.values()) group.position.y = this.lift(hop, order++);
    this.stage.draw(this.scene, this.camera);
  }

  private get leaving(): boolean { return this.away < LEAVING; }
  /** Nothing rolls, or the first marble has not come to a fork yet. A run on show has stopped clear of the fork that knocks. */
  private get beamFree(): boolean { const { phase } = this.machine; return phase === 'set' || phase === 'stop' || this.shown < TIMING.lead; }

  private turn(visual: ForkVisual, fork: Fork): void {
    if (this.leaving) return;
    const rest = this.tilt(fork), { setting, chocks } = visual, up = rest > 0 ? 1 : -1;
    let off = this.beamFree ? visual.swing.value : 0;
    if (!alternates(setting)) {
      if (off * up > -0.02) visual.propped = true;
      if (visual.propped) off = Math.max(0, off * up) * up;
    }
    visual.angle = visual.beam.rotation.z = Math.max(-BEAM.tilt - 0.07, Math.min(BEAM.tilt + 0.07, rest + off));
    chocks[0]!.visible = setting === 'L' && visual.propped;
    chocks[1]!.visible = setting === 'R' && visual.propped;
  }

  private lift(hop: Spring, order: number): number {
    const t = (this.bow - 0.1 - order * 0.13) / 0.3, bow = t > 0 && t < 1 ? Math.sin(t * Math.PI) * 0.22 : 0;
    return this.machine.phase === 'back' ? 0 : Math.max(-0.05, Math.min(0.2, hop.value)) + bow;
  }

  private drawMarbles(): void {
    const { board, plan, phase } = this.machine, { rolling, at, shown } = this;
    const lifts = JARS.map((jar, index) => this.lift(this.jars.get(jar)!.hop, index));
    const { leaving } = this, size = leaving ? 1 - this.away / LEAVING : ease((this.away - LEAVING) / (1 - LEAVING));
    let outlined = 0;
    board.delivery.forEach((jar, group) => {
      const out = this.guilty?.group === group ? ease(this.raised) * OUT : 0;
      for (let marble = 0; marble < GROUP; marble++) {
        const id = group * GROUP + marble;
        if (this.reducedMotion) rolling.stepped(group, marble, shown, at); else rolling.at(group, marble, shown, at);
        if (phase === 'won' || plan.routes[group]!.tick + marble * TIMING.marble <= shown) at.y += lifts[JARS.indexOf(jar)]!;
        const { x, y, z } = leaving ? this.left[id]! : Object.assign(this.drawn[id]!, at, { z: MARBLE_Z + out });
        this.crowd.set(id, x, y, z, 0, 0, 0, 1, size);
        if (this.guilty?.group === group && this.machine.mark) {
          this.dummy.position.set(x, y, z);
          this.dummy.updateMatrix();
          for (const shell of this.outline) shell.setMatrixAt(outlined, this.dummy.matrix);
          outlined++;
        }
      }
    });
    this.crowd.commit();
    for (const shell of this.outline) { shell.visible = outlined > 0; shell.instanceMatrix.needsUpdate = outlined > 0; }
  }

  private drawMistake(): void {
    const { machine } = this, up = ease(this.raised);
    this.cups.forEach((cup, group) => {
      const mine = this.guilty?.group === group ? up : 0, at = cupAt(group);
      cup.position.set(at.x, at.y, mine * OUT);
      if (mine) this.glow.position.copy(cup.position);
    });
    const fading = (this.stale - LINGER) / FADE;
    this.trail.visible = machine.phase !== 'run' && fading < (this.reducedMotion ? 0 : 1);
    this.trail.material.opacity = Math.min(machine.mark ? 1 : 0.5, 0.5 * (1 - fading) + (machine.mark ? 1 : 0));
    this.glow.visible = machine.mark !== null;
    this.ring.visible = machine.mark !== null && this.raised === 1;
    if (!machine.mark) return;
    const { x, y } = FORK_AT[machine.mark.fork]!;
    this.ring.position.set(x, y - RING.drop, 0.2);
  }

  /** A tap finds the nearest control, with room for a thumb round each. */
  pick(x: number, y: number): string | null {
    let best: string | null = null, nearest = Infinity;
    for (const [id, at] of Object.entries(this.targets())) {
      const far = Math.hypot(at.x - x, at.y - y);
      if (far < nearest) { nearest = far; best = id; }
    }
    const reach = this.stage.rect.width * 0.115;
    return nearest <= Math.max(34, Math.min(70, reach)) ? best : null;
  }

  targets(): Record<string, ScreenPoint> {
    const rect = this.stage.rect, out: Record<string, ScreenPoint> = {};
    const put = (id: string, x: number, y: number, z: number): void => {
      const at = this.world(x, y, z).project(this.camera);
      out[id] = { x: rect.left + (at.x + 1) / 2 * rect.width, y: rect.top + (1 - at.y) / 2 * rect.height };
    };
    FORKS.forEach((fork) => put(`fork${fork}`, FORK_AT[fork]!.x, FORK_AT[fork]!.y - 0.4, 0.1));
    put('plunger', BUTTON_AT.x, BUTTON_AT.y, 0.4);
    return out;
  }

  celebrate(share = 1): void {
    this.bow = 0;
    const points = [[-1, WALL.top], [1, WALL.top], [-1, WALL.bottom], [1, WALL.bottom]] as const;
    this.sparks.finish(points.map(([side, y]) => this.world(side * (WALL.half - 0.4), y, 0.4)), share, this.camera, innerWidth, innerHeight);
  }
  advanceCelebration(seconds: number): void {
    if (!this.reducedMotion) this.bow += seconds;
    this.sparks.step(seconds);
  }
  finishCelebration(): void {
    this.restingWin = true;
    this.settle();
  }
  /** Every spring at rest where the rules stand. */
  settle(): void {
    this.quiet();
    for (const { swing } of this.forks) swing.reset();
    for (const { hop } of this.jars.values()) hop.reset();
  }
  /** Ends what a run left behind. Beams and jars still swing home once the marbles on them are gone. */
  quiet(): void {
    this.bow = 0;
    this.sparks.clear();
    this.press.reset();
    for (const { pop } of this.forks) pop.reset();
  }

  resize(): void {
    const { domElement } = this.stage.renderer, width = domElement.clientWidth || innerWidth, height = domElement.clientHeight || innerHeight;
    this.stage.renderer.setSize(width, height, false);
    frameBoard(this.camera, width, height, this.framing, VIEW);
    focusOn(this.scene, this.camera, this.framing);
  }

  dispose(): void {
    this.crowd.dispose();
    this.sparks.dispose();
    this.yard.dispose();
    this.stage.disposeScene(this.scene);
    for (const mesh of [...this.outline, this.dots]) mesh.dispose();
    for (const each of this.spare) each.dispose();
  }
}
