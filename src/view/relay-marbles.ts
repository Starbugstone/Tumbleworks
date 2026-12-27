import type { MarbleCrowd } from '../engine/crowd';
import { Spring } from '../engine/arrival';
import { FIXED_SECONDS, type Point3 } from '../engine/physics';
import { FIRST, LIFT, RADIUS, rackPoint, STEP, tubeX, type Point } from '../relay/layout';
import { BLINK, type RelayMachine } from '../relay/machine';
import { FRONT_OF_MOUTH, HAND_OUT, HANGING, handWay, HUNG, OUT_AT, outWay, PASS, type Way } from '../relay/paths';
import { leftToGo, runPoint, type Run } from '../relay/runs';

/** The marbles hang this far above the finger, and this far apart once they have left their tube. */
export const HAND = { out: HAND_OUT, apart: HANGING, above: 0.75 } as const;
const HAND_SPEED = 0.5;
/** Ticks a marble let go in the wrong place takes to vanish there, and to be back in its tube. */
const { gone: VANISH, back: RETURN } = BLINK;
/** The most a column hops: its top marble stays below the lid. */
const HOP = 0.09;
const mix = (a: Point, b: Point, t: number, into: Point): Point => { into.x = a.x + (b.x - a.x) * t; into.y = a.y + (b.y - a.y) * t; into.z = a.z + (b.z - a.z) * t; return into; };
/** File length out of a tube up to where its top marble is still inside. */
const IN_MOUTH = PASS.along - FIRST;
/** A flight that comes this near to the way into the hand is let past first. */
const NEAREST = 0.86;
/** Marbles that go one behind the other keep this far apart. */
const APART = RADIUS * 2 + 0.008;
const origin = (): Point => ({ x: 0, y: 0, z: 0 });

/** A group in the hand leaves its tube as one file. Once all of it is out, it hangs from `top` and follows the finger as one piece. */
interface Hand { readonly tube: number; readonly ids: readonly number[]; readonly base: readonly number[]; at: Point; reach: number; reachBefore: number; clear: boolean; top: Point | null; before: Point }
/** A group let go over its new tube: it goes there from the hand as one file, and joins its run in front of the mouth. */
interface Glide { readonly run: Run; readonly way: Way; readonly left: number; readonly start: number; readonly joins: number }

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
  private readonly front = origin();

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
    const ids = this.group(tube), top = this.game.held(tube).length - 1, base = ids.map((id, place) => (top - place) * STEP + this.lifted[id]! * LIFT);
    for (const id of ids) { this.lifted[id] = 0; this.strays.delete(id); this.glides.delete(id); }
    this.hand = { tube, ids, base, at, reach: 0, reachBefore: 0, clear: false, top: this.still ? { ...at } : null, before: { ...at } };
  }
  hold(at: Point): void { if (this.hand) this.hand.at = at; }
  private carry(): void {
    const { hand } = this;
    if (!hand) return;
    if (hand.top) {
      Object.assign(hand.before, hand.top);
      hand.reachBefore = hand.reach;
      mix(hand.top, hand.at, this.still ? 1 : 0.42, hand.top);
      return;
    }
    const hop = this.hopOf(hand.tube), top = hand.base[0]! + hop + HAND_SPEED;
    hand.reachBefore = hand.reach;
    // It leaves the mouth once nothing is about to fly past in front of it.
    hand.clear ||= top + hand.reach < IN_MOUTH ? false : this.nobodyPasses(hand);
    if (hand.clear || top + hand.reach < IN_MOUTH) hand.reach += HAND_SPEED;
    const last = hand.base.at(-1)! + hop + hand.reach;
    // The first marble out is now the lowest. They are all alike, so from here on the first is the one on top.
    if (last >= OUT_AT) hand.top = outWay(hand.tube).point(last, origin());
  }
  /** Where a marble of the hand is, between the last tick and this one. */
  private inHand(hand: Hand, place: number, alpha: number, into: Point): Point {
    const { top, before } = hand;
    // Until it is out of the tube it hops with the marbles below it. The tick it comes out, it was still on its way.
    if (!top || hand.reach !== hand.reachBefore) return outWay(hand.tube).point(hand.base[top ? hand.ids.length - 1 - place : place]! + this.hopOf(hand.tube) + hand.reachBefore + (hand.reach - hand.reachBefore) * alpha, into);
    mix(before, top, alpha, into);
    into.y -= place * HAND.apart * Math.SQRT1_2; into.z += place * HAND.apart * Math.SQRT1_2;
    return into;
  }
  private nobodyPasses({ tube }: Hand): boolean {
    const { game } = this, out = rackPoint(tubeX(tube), PASS.along, 0), front = rackPoint(tubeX(tube), PASS.along, HAND_OUT), here = origin(), x = front.x - out.x, y = front.y - out.y, z = front.z - out.z, long = x * x + y * y + z * z;
    return game.runs.every((run) => run.kind === 'down' || run.ids.every((_, place) => {
      for (let time = Math.max(run.start, game.clock); time < Math.min(game.clock + 16, run.start + run.ticks); time++) {
        runPoint(run, place, time, here);
        const t = Math.max(0, Math.min(1, ((here.x - out.x) * x + (here.y - out.y) * y + (here.z - out.z) * z) / long));
        if (Math.hypot(here.x - out.x - x * t, here.y - out.y - y * t, here.z - out.z - z * t) < NEAREST) return false;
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
    const run = game.runOf(hand.ids[0]!, Infinity), shown = hand.ids.map((_, place) => this.inHand(hand, place, 1, origin()));
    if (!accepted || !hand.top || run?.kind !== 'across' || run.from !== hand.tube || game.waits(hand.ids[0]!)) {
      hand.ids.forEach((id, place) => this.strays.set(id, { from: shown[place]!, age: 0 }));
      return;
    }
    const way = handWay(hand.top, run.to), left = way.length - HUNG, start = game.clock;
    let joins = start;
    while (joins < run.start + run.ticks && leftToGo(run, joins) > Math.min(left, FRONT_OF_MOUTH)) joins++;
    const glide: Glide = { run, way, left, start, joins };
    // Whoever the tube has no room for goes home like a group let go in the wrong place.
    hand.ids.forEach((id, place) => { if (run.ids.includes(id)) this.glides.set(id, glide); else this.strays.set(id, { from: shown[place]!, age: 0 }); });
  }
  /** The rack has changed. A group on its way from the hand whose move is off before it began goes home from where it is. */
  revised(): void {
    const { game } = this;
    for (const [id, glide] of this.glides) if (game.clock < glide.run.start + glide.run.ticks && !game.runs.includes(glide.run)) {
      const from = origin();
      this.glided(glide, glide.run.ids.indexOf(id), game.clock, from);
      this.glides.delete(id);
      this.strays.set(id, { from, age: 0 });
    }
  }
  /** Never further on than its run: that one was given a way between all the others. */
  private glided({ run, way, left, start, joins }: Glide, place: number, time: number, into: Point): void {
    const t = joins > start ? Math.max(0, Math.min(1, (time - start) / (joins - start))) : 1, front = Math.min(left, FRONT_OF_MOUTH);
    const ahead = t < 1 ? front + (left - front) * (1 - t) ** 2 : leftToGo(run, time);
    // One behind the other: in a turn as tight as the hand makes it, whoever follows hangs back until there is room.
    let at = way.length - ahead;
    way.point(at, into);
    for (let each = 0; each < place; each++) {
      Object.assign(this.front, into);
      way.point(at -= STEP, into);
      while (Math.hypot(into.x - this.front.x, into.y - this.front.y, into.z - this.front.z) < APART) way.point(at -= 0.01, into);
    }
  }

  // ---- The tick ----

  hop(tube: number, speed: number): void { if (!this.still && !this.game.busy(tube)) this.hops[tube]!.kick(speed); }

  step(): void {
    const { game, still } = this, up = new Map<number, number>();
    if (this.chosen >= 0 && !this.hand && (still || !game.busy(this.chosen))) this.group(this.chosen).forEach((id, place) => up.set(id, place));
    this.carry();
    this.revised();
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
    if (hand && held >= 0) { this.inHand(hand, held, alpha, at); crowd.set(id, at.x, at.y, at.z, 0, 0, 0, 1); return at; }
    const stray = this.strays.get(id);
    if (stray && stray.age < VANISH) { const { from } = stray; crowd.set(id, from.x, from.y, from.z, 0, 0, 0, 1, Math.max(0, 1 - (stray.age + alpha) / VANISH)); return null; }
    const size = stray ? Math.min(1, (stray.age - VANISH + alpha) / RETURN) : game.size(id, time), seat = this.seatOf(id);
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
