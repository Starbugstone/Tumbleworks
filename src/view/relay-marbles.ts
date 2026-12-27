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
interface Held { readonly ids: readonly number[]; readonly base: readonly number[]; reach: number; reachBefore: number; clear: boolean; top: Point | null; before: Point }
/** The finger has a tube's top group from the moment it asks for it. It is seen lifted, as `held`, once those marbles are at rest and their way out is free. */
interface Hand { readonly tube: number; at: Point; held: Held | null }
/** A group let go over its new tube: it goes there from the hand as one file, and joins its run in front of the mouth. `was` is where the hand had it a tick before. */
interface Glide { readonly run: Run; readonly way: Way; readonly left: number; readonly start: number; readonly joins: number; readonly was: readonly Point[] }
/** A marble let go in the wrong place: where it was a tick before that, where it is let go, and for how long now. */
interface Stray { readonly was: Point; readonly from: Point; age: number }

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
  private readonly strays = new Map<number, Stray>();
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

  get holding(): boolean { return !!this.hand?.held; }
  /** The marbles seen in the hand, top one first. */
  get inside(): readonly number[] { return this.hand?.held?.ids ?? []; }
  take(tube: number, at: Point): void { this.hand = { tube, at, held: null }; this.grasp(); }
  hold(at: Point): void { if (this.hand) this.hand.at = at; }
  /** What the hand holds is what the rules would move from its tube, now. */
  private grasp(): void {
    const { hand, game, still } = this;
    if (!hand) return;
    const ids = game.closed(hand.tube) ? [] : this.group(hand.tube);
    if (hand.held && ids.join() !== hand.held.ids.join()) {
      // Another order has changed the tube under the finger.
      if (still) { hand.held = ids.length ? { ...hand.held, ids } : null; return; }
      this.astray(hand, hand.held.ids);
      hand.held = null;
    }
    if (hand.held || !ids.length || !still && (!game.clear(hand.tube) || ids.some((id) => this.strays.has(id) || this.glides.has(id)))) return;
    const top = game.held(hand.tube).length - 1, base = ids.map((id, place) => (top - place) * STEP + this.lifted[id]! * LIFT);
    for (const id of ids) this.lifted[id] = 0;
    hand.held = { ids, base, reach: 0, reachBefore: 0, clear: false, top: still ? { ...hand.at } : null, before: { ...hand.at } };
  }
  private carry(): void {
    this.grasp();
    const { hand } = this, held = hand?.held;
    if (!hand || !held) return;
    if (held.top) {
      Object.assign(held.before, held.top);
      held.reachBefore = held.reach;
      mix(held.top, hand.at, this.still ? 1 : 0.42, held.top);
      return;
    }
    const hop = this.hopOf(hand.tube), top = held.base[0]! + hop + HAND_SPEED;
    held.reachBefore = held.reach;
    // Another order may send a file past while the group is half out: then it goes home, and is lifted again after that.
    if (held.clear && !this.nobodyPasses(hand, Math.ceil((OUT_AT - held.base.at(-1)! - hop - held.reach) / HAND_SPEED) + 1)) { this.astray(hand, held.ids); hand.held = null; return; }
    // It leaves the mouth once nothing is about to fly past in front of it, and the group let go before it is out of the hand's reach.
    held.clear ||= top + held.reach < IN_MOUTH ? false : this.nobodyPasses(hand, 16) && this.lettingGo.length === 0;
    if (held.clear || top + held.reach < IN_MOUTH) held.reach += HAND_SPEED;
    const last = held.base.at(-1)! + hop + held.reach;
    // The first marble out is now the lowest. They are all alike, so from here on the first is the one on top.
    if (last >= OUT_AT) held.top = outWay(hand.tube).point(last, origin());
  }
  /** Groups let go that are still as far out in front of the rack as the hand is. */
  private get lettingGo(): readonly Glide[] {
    const here = origin(), foot = rackPoint(0, 0, 0);
    return [...new Set(this.glides.values())].filter((glide) => { this.glided(glide, glide.run.ids.length - 1, this.game.clock, here); return (here.y - foot.y + here.z - foot.z) * Math.SQRT1_2 > PASS.out + 0.25; });
  }
  /** Where a marble of the hand is, between the last tick and this one. */
  private inHand(tube: number, held: Held, place: number, alpha: number, into: Point): Point {
    const { top, before } = held;
    // Until it is out of the tube it hops with the marbles below it. The tick it comes out, it was still on its way.
    if (!top || held.reach !== held.reachBefore) return outWay(tube).point(held.base[top ? held.ids.length - 1 - place : place]! + this.hopOf(tube) + held.reachBefore + (held.reach - held.reachBefore) * alpha, into);
    mix(before, top, alpha, into);
    into.y -= place * HAND.apart * Math.SQRT1_2; into.z += place * HAND.apart * Math.SQRT1_2;
    return into;
  }
  /** These marbles vanish from the hand where they are, and are seen again where they belong. */
  private astray({ tube, held }: Hand, ids: readonly number[]): void {
    for (const id of ids) { const place = held!.ids.indexOf(id); this.strays.set(id, { was: this.inHand(tube, held!, place, 0, origin()), from: this.inHand(tube, held!, place, 1, origin()), age: 0 }); }
  }
  /** No file comes near the way out of this tube in the next so many ticks. */
  private nobodyPasses({ tube }: Hand, ticks: number): boolean {
    const { game } = this, out = rackPoint(tubeX(tube), PASS.along, 0), front = rackPoint(tubeX(tube), PASS.along, HAND_OUT), here = origin(), x = front.x - out.x, y = front.y - out.y, z = front.z - out.z, long = x * x + y * y + z * z;
    return game.runs.every((run) => run.kind === 'down' || run.ids.every((_, place) => {
      for (let time = Math.max(run.start, game.clock); time < Math.min(game.clock + ticks, run.start + run.ticks); time++) {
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
    const { hand, game } = this, held = hand?.held;
    this.hand = null;
    if (!held || this.still) return;
    const run = game.runOf(held.ids[0]!, Infinity);
    if (!accepted || !held.top || run?.kind !== 'across' || run.from !== hand.tube || game.waits(held.ids[0]!)) { this.astray(hand, held.ids); return; }
    const way = handWay(held.top, run.to), left = way.length - HUNG, start = game.clock;
    let joins = start;
    while (joins < run.start + run.ticks && leftToGo(run, joins) > Math.min(left, FRONT_OF_MOUTH)) joins++;
    const glide: Glide = { run, way, left, start, joins, was: run.ids.map((id) => this.inHand(hand.tube, held, held.ids.indexOf(id), 0, origin())) };
    // Whoever the tube has no room for goes home like a group let go in the wrong place.
    for (const id of held.ids) if (run.ids.includes(id)) this.glides.set(id, glide);
    this.astray(hand, held.ids.filter((id) => !run.ids.includes(id)));
  }
  /** The rack has changed. A group on its way from the hand whose move is off before it began goes home from where it is. */
  revised(): void {
    const { game } = this;
    this.grasp();
    for (const [id, glide] of this.glides) if (game.clock < glide.run.start + glide.run.ticks && !game.runs.includes(glide.run)) {
      const place = glide.run.ids.indexOf(id), was = origin(), from = origin();
      this.glided(glide, place, game.clock - 1, was);
      this.glided(glide, place, game.clock, from);
      this.glides.delete(id);
      this.strays.set(id, { was, from, age: 0 });
    }
  }
  /** Never further on than its run: that one was given a way between all the others. */
  private glided(glide: Glide, place: number, time: number, into: Point): void {
    const { run, way, left, start, joins, was } = glide;
    // Between the last tick in the hand and the first out of it, at the same moment as everything else in the picture.
    if (time < start) { this.glided(glide, place, start, into); mix(was[place]!, into, Math.max(0, time - start + 1), into); return; }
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
    if (this.chosen >= 0 && !this.hand && (still || game.clear(this.chosen))) this.group(this.chosen).forEach((id, place) => up.set(id, place));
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
    const { game, at, hand } = this, place = hand?.held?.ids.indexOf(id) ?? -1;
    if (place >= 0) { this.inHand(hand!.tube, hand!.held!, place, alpha, at); crowd.set(id, at.x, at.y, at.z, 0, 0, 0, 1); return at; }
    const stray = this.strays.get(id);
    if (stray && stray.age < VANISH) { mix(stray.was, stray.from, stray.age ? 1 : alpha, at); crowd.set(id, at.x, at.y, at.z, 0, 0, 0, 1, Math.max(0, 1 - (stray.age + alpha) / VANISH)); return null; }
    const size = stray ? Math.min(1, (stray.age - VANISH + alpha) / RETURN) : game.size(id, time), seat = this.seatOf(id);
    if (this.still) {
      // Nothing is seen on its way: a marble is in its tube until the crate is tipped, and next in the dish.
      if (!seat) return null;
      // Up or down goes by what is chosen now, not by the last tick: another group may have come to lie on top since.
      const up = seat.tube === this.chosen && !hand && this.group(seat.tube).includes(id) ? LIFT : 0, { x, y, z } = rackPoint(tubeX(seat.tube), FIRST + seat.slot * STEP + up, 0);
      crowd.set(id, x, y, z, 0, 0, 0, 1);
      return null;
    }
    const run = game.runOf(id, time), glide = this.glides.get(id), lead = glide ? 0 : this.lifted[id]! * LIFT;
    if (glide && run === glide.run) this.glided(glide, run.ids.indexOf(id), time, at);
    else {
      if (run) runPoint(run, run.ids.indexOf(id), time, at, run.kind === 'across' ? lead + this.hopOf(run.from) : 0);
      else if (game.above(id, time, at)) {
        const more = (lead + (seat ? this.hopOf(seat.tube) : 0)) * size * Math.SQRT1_2;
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
