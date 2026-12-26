import type { MarbleCrowd } from '../engine/crowd';
import { Spring } from '../engine/arrival';
import { FIXED_SECONDS, type Point3 } from '../engine/physics';
import { FIRST, LIFT, rackPoint, STEP, tubeX, type Point } from '../relay/layout';
import type { RelayMachine } from '../relay/machine';
import { FRONT_OF_MOUTH, handWay, outWay, PASS, type Way } from '../relay/paths';
import { leftToGo, runPoint, type Run } from '../relay/runs';

/** The hand is held this far out of the rack, in front of every flight, and its marbles hang this far apart. */
export const HAND = { out: 2.2, apart: 0.77, above: 0.75 } as const;
const HAND_SPEED = 0.5;
/** Ticks a marble let go in the wrong place takes to vanish there, and to be back in its tube. */
const VANISH = 5, RETURN = 6;
/** The most a column hops: its top marble stays below the lid. */
const HOP = 0.09;
const mix = (a: Point, b: Point, t: number, into: Point): Point => { into.x = a.x + (b.x - a.x) * t; into.y = a.y + (b.y - a.y) * t; into.z = a.z + (b.z - a.z) * t; return into; };
const foot = rackPoint(0, 0, 0);
/** How far out of the rack a point is. */
const inFront = ({ y, z }: Point): number => (y - foot.y + z - foot.z) * Math.SQRT1_2;
/** File length out of a tube up to where its top marble is still inside. */
const IN_MOUTH = PASS.along - FIRST;
const NEAREST = HAND.apart - 0.01;
function keepOff(at: Point, other: Point): void {
  const x = at.x - other.x, y = at.y - other.y, z = at.z - other.z, far = Math.hypot(x, y, z);
  if (far >= NEAREST) return;
  const by = far > 0.01 ? NEAREST / far : 0;
  if (by) { at.x = other.x + x * by; at.y = other.y + y * by; at.z = other.z + z * by; } else at.z = other.z + NEAREST;
}
const origin = (): Point => ({ x: 0, y: 0, z: 0 });

interface Hand { readonly tube: number; readonly ids: readonly number[]; readonly base: readonly number[]; at: Point; reach: number; reachBefore: number; clear: boolean; readonly shown: Point[]; readonly before: Point[] }
/** A group let go over its new tube: it goes there from the hand as one file, and joins its run in front of the mouth. */
interface Glide { readonly run: Run; readonly way: Way; readonly left: number; readonly behind: readonly number[]; readonly start: number; readonly joins: number }

/**
 * Where every marble above the dish is drawn. The machine says where it is at any moment; this adds what only the eye
 * needs: the chosen group standing up, the group in the player's hand and its way from there into the next tube.
 */
export class RelayMarbles {
  /** The tube whose top group stands up. */
  chosen = -1;
  private readonly lifted: number[];
  private readonly hops: Spring[];
  private hand: Hand | null = null;
  private readonly glides = new Map<number, Glide>();
  private readonly strays = new Map<number, { readonly from: Point; age: number }>();
  private readonly at = origin();

  constructor(private readonly game: RelayMachine, private readonly still: boolean) {
    this.lifted = game.machine.marbleIds.map(() => 0);
    this.hops = game.rack.tubes.map(() => new Spring(5.5, 0.42));
  }

  /** The matching marbles on top of a tube, top one first. */
  group(tube: number): number[] {
    const colors = this.game.rack.tubes[tube]!, ids = this.game.held(tube);
    let low = colors.length;
    while (low > 0 && colors[low - 1] === colors.at(-1)) low--;
    return ids.slice(low).reverse();
  }

  // ---- The hand ----

  get holding(): boolean { return this.hand !== null; }
  take(tube: number, at: Point): void {
    const ids = this.group(tube), top = this.game.held(tube).length - 1;
    const base = ids.map((id, place) => (top - place) * STEP + this.lifted[id]! * LIFT), shown = base.map((far) => outWay(tube).point(far + this.hopOf(tube), origin()));
    for (const id of ids) { this.lifted[id] = 0; this.strays.delete(id); this.glides.delete(id); }
    this.hand = { tube, ids, base, at, reach: 0, reachBefore: 0, clear: false, shown, before: shown.map((each) => ({ ...each })) };
    if (this.still) this.carry(true);
  }
  hold(at: Point): void { if (this.hand) this.hand.at = at; }
  private carry(jump = false): void {
    const { hand } = this;
    if (!hand) return;
    const way = outWay(hand.tube), hop = this.hopOf(hand.tube), top = hand.base[0]! + hop + HAND_SPEED;
    hand.reachBefore = hand.reach;
    // It leaves the mouth once nothing is about to fly past in front of it.
    hand.clear ||= top + hand.reach < IN_MOUTH ? false : this.nobodyPasses(hand);
    if (hand.clear || top + hand.reach < IN_MOUTH) hand.reach += HAND_SPEED;
    hand.shown.forEach((shown, place) => {
      Object.assign(hand.before[place]!, shown);
      const far = hand.base[place]! + hop + hand.reach;
      if (!jump && far < way.length && !this.still) { way.point(far, shown); return; }
      const down = place * HAND.apart * Math.SQRT1_2, { x, y, z } = hand.at;
      mix(shown, { x, y: y - down, z: z + down }, this.still ? 1 : 0.42, shown);
      // However the hand swings, one marble never passes through the one above it.
      for (let above = 0; above < place; above++) keepOff(shown, hand.shown[above]!);
    });
  }
  private nobodyPasses({ tube, at }: Hand): boolean {
    const { game } = this, out = rackPoint(tubeX(tube), PASS.along, PASS.out), here = origin(), x = at.x - out.x, y = at.y - out.y, z = at.z - out.z, long = x * x + y * y + z * z;
    return game.runs.every((run) => run.kind === 'down' || run.ids.every((_, place) => {
      for (let time = Math.max(run.start, game.clock); time < Math.min(game.clock + 16, run.start + run.ticks); time++) {
        runPoint(run, place, time, here);
        const t = Math.max(0, Math.min(1, ((here.x - out.x) * x + (here.y - out.y) * y + (here.z - out.z) * z) / long));
        if (Math.hypot(here.x - out.x - x * t, here.y - out.y - y * t, here.z - out.z - z * t) < NEAREST + 0.1) return false;
      }
      return true;
    }));
  }
  /**
   * Lets the marbles go. Accepted, they go on from the hand into the tube they were dropped on. In the wrong place, or
   * flicked across before they were all out in the hand, they vanish there and are seen again where they belong.
   */
  drop(accepted: boolean): void {
    const { hand, game } = this;
    this.hand = null;
    if (!hand || this.still) return;
    const run = game.runOf(hand.ids[0]!, Infinity), out = hand.shown.every((at) => inFront(at) > HAND.out - 0.12);
    if (!accepted || !out || run?.kind !== 'across' || run.from !== hand.tube || game.waits(hand.ids[0]!)) {
      hand.ids.forEach((id, place) => this.strays.set(id, { from: { ...hand.shown[place]! }, age: 0 }));
      return;
    }
    // A way starts with whoever is furthest from its end.
    const way = handWay([...hand.shown].reverse(), run.to), places = hand.shown.map((at) => way.nearest(at)), left = way.length - places[0]!, start = game.clock;
    let joins = start;
    while (joins < run.start + run.ticks && leftToGo(run, joins) > Math.min(left, FRONT_OF_MOUTH)) joins++;
    const glide: Glide = { run, way, left, behind: places.map((place) => places[0]! - place), start, joins };
    for (const id of hand.ids) this.glides.set(id, glide);
  }
  /** Never further on than its run: that one was given a way between all the others. */
  private glided({ run, way, left, behind, start, joins }: Glide, place: number, time: number, into: Point): void {
    const t = joins > start ? Math.max(0, Math.min(1, (time - start) / (joins - start))) : 1, front = Math.min(left, FRONT_OF_MOUTH);
    const ahead = t < 1 ? front + (left - front) * (1 - t) ** 2 : leftToGo(run, time);
    way.point(way.length - ahead - (behind[place]! + (place * STEP - behind[place]!) * t), into);
  }

  // ---- The tick ----

  hop(tube: number, speed: number): void { if (!this.still && !this.game.busy(tube)) this.hops[tube]!.kick(speed); }

  step(): void {
    const { game, still } = this, up = new Map<number, number>();
    if (this.chosen >= 0 && !this.hand && (still || !game.busy(this.chosen))) this.group(this.chosen).forEach((id, place) => up.set(id, place));
    this.carry();
    for (const hop of this.hops) hop.step(FIXED_SECONDS);
    let above = 1;
    for (const [id, place] of up) {
      // The top one goes first and the others follow, so they part on the way up and never meet on the way down.
      const now = this.lifted[id]!;
      above = still ? 1 : place === 0 ? now + (1 - now) * 0.42 : Math.max(now, now + (above - now) * 0.55);
      this.lifted[id] = above > 0.998 ? 1 : above;
    }
    this.lifted.forEach((now, id) => {
      if (!now || up.has(id)) return;
      // On its way a marble gives its lead up along the path itself.
      if (!still && (game.waits(id) || game.runs.some((run) => run.kind === 'across' && run.ids.includes(id)))) return;
      this.lifted[id] = still || now < 0.004 ? 0 : now * 0.58;
    });
    for (const [id, glide] of this.glides) if (game.clock >= glide.run.start + glide.run.ticks) { this.glides.delete(id); this.lifted[id] = 0; }
    for (const [id, stray] of this.strays) if (++stray.age >= VANISH + RETURN) this.strays.delete(id);
    // A lead is used up once the file is well under way. In the still picture no file is, and its marbles may be chosen again.
    if (!still) for (const run of game.runs) if (run.kind === 'across' && game.clock >= run.start + run.ticks - 1) for (const id of run.ids) this.lifted[id] = 0;
  }
  get resting(): boolean {
    return !this.hand && !this.glides.size && !this.strays.size && this.hops.every((hop) => hop.resting)
      && this.lifted.every((now, id) => now === (this.chosen >= 0 && this.group(this.chosen).includes(id) ? 1 : 0));
  }
  /** Undo of a tip and restart put every marble somewhere else: nothing the eye was following is left. */
  clear(): void {
    this.hand = null;
    this.glides.clear();
    this.strays.clear();
    this.lifted.fill(0);
    for (const hop of this.hops) hop.reset();
  }

  // ---- Drawing ----

  /** Draws a marble the dish does not have yet, at a moment that may fall between two ticks. */
  draw(crowd: MarbleCrowd, id: number, time: number, alpha: number): Point3 | null {
    const { game, at, hand } = this, held = hand?.ids.indexOf(id) ?? -1;
    if (hand && held >= 0) {
      // Until it is out of the tube it hops with the marbles below it.
      const far = hand.base[held]! + this.hopOf(hand.tube), way = outWay(hand.tube);
      if (far + hand.reach < way.length && !this.still) way.point(far + hand.reachBefore + (hand.reach - hand.reachBefore) * alpha, at); else mix(hand.before[held]!, hand.shown[held]!, alpha, at); crowd.set(id, at.x, at.y, at.z, 0, 0, 0, 1); return at; }
    const stray = this.strays.get(id);
    if (stray && stray.age < VANISH) { const { from } = stray; crowd.set(id, from.x, from.y, from.z, 0, 0, 0, 1, Math.max(0, 1 - (stray.age + alpha) / VANISH)); return null; }
    const size = stray ? Math.min(1, (stray.age - VANISH + alpha) / RETURN) : 1, seat = this.seatOf(id);
    if (this.still) {
      // Nothing is seen on its way: a marble is in its tube until the crate is tipped, and next in the dish.
      if (!seat) return null;
      // Up or down goes by what is chosen now, not by the last tick: another group may have come to lie on top since.
      const up = seat.tube === this.chosen && !hand && this.group(seat.tube).includes(id) ? LIFT : 0, { x, y, z } = rackPoint(tubeX(seat.tube), FIRST + seat.slot * STEP + up, 0);
      crowd.set(id, x, y, z, 0, 0, 0, 1, size);
      return null;
    }
    const run = game.runOf(id, time), glide = this.glides.get(id), lead = glide ? 0 : this.lifted[id]! * LIFT;
    if (glide && run === glide.run) this.glided(glide, run.ids.indexOf(id), time, at);
    else {
      if (run) runPoint(run, run.ids.indexOf(id), time, at, run.kind === 'across' ? lead + this.hopOf(run.from) : 0);
      else if (game.above(id, time, at)) {
        const more = (lead + (seat ? this.hopOf(seat.tube) : 0)) * Math.SQRT1_2;
        at.y += more; at.z -= more;
      }
    }
    crowd.set(id, at.x, at.y, at.z, 0, 0, 0, 1, size);
    return at;
  }
  private hopOf(tube: number): number { return Math.max(0, Math.min(HOP, this.hops[tube]!.value)); }
  private seatOf(id: number): { tube: number; slot: number } | null {
    for (let tube = 0; tube < this.hops.length; tube++) { const slot = this.game.held(tube).indexOf(id); if (slot >= 0) return { tube, slot }; }
    return null;
  }
}
