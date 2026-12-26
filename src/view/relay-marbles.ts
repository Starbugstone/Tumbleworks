import type { MarbleCrowd } from '../engine/crowd';
import { Spring } from '../engine/arrival';
import { FIXED_SECONDS, type Point3 } from '../engine/physics';
import { FIRST, rackPoint, STEP, tubeX, type Point } from '../relay/layout';
import type { RelayMachine } from '../relay/machine';
import { acrossWay, outWay, PASS } from '../relay/paths';
import { reaches, runPoint, type Run } from '../relay/runs';

/** A chosen group stands this much further up its tube: out of the mouth from a full one, and clear of the head. */
const LIFT = 0.7;
/** The hand is held this far out of the rack, in front of every flight, and its marbles hang this far apart. */
export const HAND = { out: 2.2, apart: 0.68, above: 0.75 } as const;
const HAND_SPEED = 0.5;
/** Ticks a marble let go in the wrong place takes to vanish there, and to be back in its tube. */
const VANISH = 5, RETURN = 6;
/** The most a column hops: its top marble stays below the lid. */
const HOP = 0.09;
const mix = (a: Point, b: Point, t: number, into: Point): Point => { into.x = a.x + (b.x - a.x) * t; into.y = a.y + (b.y - a.y) * t; into.z = a.z + (b.z - a.z) * t; return into; };
const origin = (): Point => ({ x: 0, y: 0, z: 0 });

interface Hand { readonly tube: number; readonly ids: readonly number[]; readonly base: readonly number[]; at: Point; reach: number; readonly shown: Point[]; readonly before: Point[] }
interface Glide { readonly run: Run; readonly place: number; readonly from: Point; readonly goal: Point; readonly start: number; readonly end: number }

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
    const base = ids.map((id, place) => (top - place) * STEP + this.lifted[id]! * LIFT), shown = base.map((far) => outWay(tube).point(far, origin()));
    for (const id of ids) { this.lifted[id] = 0; this.strays.delete(id); this.glides.delete(id); }
    this.hand = { tube, ids, base, at, reach: 0, shown, before: shown.map((each) => ({ ...each })) };
    if (this.still) this.carry(true);
  }
  hold(at: Point): void { if (this.hand) this.hand.at = at; }
  private carry(jump = false): void {
    const { hand } = this;
    if (!hand) return;
    const way = outWay(hand.tube);
    hand.reach += HAND_SPEED;
    hand.shown.forEach((shown, place) => {
      Object.assign(hand.before[place]!, shown);
      const far = hand.base[place]! + hand.reach;
      if (!jump && far < way.length && !this.still) { way.point(far, shown); return; }
      const down = place * HAND.apart * Math.SQRT1_2, { x, y, z } = hand.at;
      mix(shown, { x, y: y - down, z: z + down }, this.still ? 1 : 0.42, shown);
    });
  }
  /** Lets the marbles go. Accepted, they go on from the hand into the tube they were dropped on; otherwise they are back in their own. */
  drop(accepted: boolean): void {
    const { hand, game } = this;
    this.hand = null;
    if (!hand || this.still) return;
    hand.ids.forEach((id, place) => {
      const from = { ...hand.shown[place]! }, run = game.runOf(id, Infinity), out = hand.base[place]! + hand.reach >= outWay(hand.tube).length;
      if (!accepted || run?.kind !== 'across' || run.from !== hand.tube || game.waits(id)) { this.strays.set(id, { from, age: 0 }); return; }
      if (!out) { this.lifted[id] = (hand.base[place]! + hand.reach - run.head + run.ids.indexOf(id) * STEP) / LIFT; return; }
      // From the hand straight to the mouth of its new tube, there in time to take its own place in the file.
      const rest = tail(run), file = run.ids.indexOf(id), end = reaches(run, file, rest);
      this.glides.set(id, { run, place: file, from, goal: runPoint(run, file, end, origin()), start: game.clock, end });
    });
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
    for (const [id, glide] of this.glides) if (game.clock > glide.end) { this.glides.delete(id); this.lifted[id] = 0; }
    for (const [id, stray] of this.strays) if (++stray.age >= VANISH + RETURN) this.strays.delete(id);
    // A lead is used up once the file is well under way.
    for (const run of game.runs) if (run.kind === 'across' && game.clock >= run.start + run.ticks - 1) for (const id of run.ids) this.lifted[id] = 0;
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
    if (hand && held >= 0) { mix(hand.before[held]!, hand.shown[held]!, alpha, at); crowd.set(id, at.x, at.y, at.z, 0, 0, 0, 1); return at; }
    const stray = this.strays.get(id);
    if (stray && stray.age < VANISH) { const { from } = stray; crowd.set(id, from.x, from.y, from.z, 0, 0, 0, 1, Math.max(0, 1 - (stray.age + alpha) / VANISH)); return null; }
    const size = stray ? Math.min(1, (stray.age - VANISH + alpha) / RETURN) : 1, seat = this.seatOf(id);
    if (this.still) {
      // Nothing is seen on its way: a marble is in its tube until the crate is tipped, and next in the dish.
      if (!seat) return null;
      const { x, y, z } = rackPoint(tubeX(seat.tube), FIRST + seat.slot * STEP + this.lifted[id]! * LIFT, 0);
      crowd.set(id, x, y, z, 0, 0, 0, 1, size);
      return null;
    }
    const glide = this.glides.get(id);
    if (glide && time < glide.end) mix(glide.from, glide.goal, Math.max(0, (time - glide.start) / (glide.end - glide.start)) ** 1.35, at);
    else {
      const run = game.runOf(id, time), lead = glide ? 0 : this.lifted[id]! * LIFT;
      if (run) runPoint(run, run.ids.indexOf(id), time, at, run.kind === 'across' ? lead : 0);
      else if (game.above(id, time, at)) {
        const more = (lead + (seat ? Math.max(0, Math.min(HOP, this.hops[seat.tube]!.value)) : 0)) * Math.SQRT1_2;
        at.y += more; at.z -= more;
      }
    }
    crowd.set(id, at.x, at.y, at.z, 0, 0, 0, 1, size);
    return at;
  }
  private seatOf(id: number): { tube: number; slot: number } | null {
    for (let tube = 0; tube < this.hops.length; tube++) { const slot = this.game.held(tube).indexOf(id); if (slot >= 0) return { tube, slot }; }
    return null;
  }
}

const tails = new Map<number, number>();
/** How long the last stretch of a way is, from in front of the mouth down to the tube's lowest place. */
function tail(run: Run): number {
  const key = run.from * 8 + run.to;
  let rest = tails.get(key);
  if (rest === undefined) {
    const way = acrossWay(run.from, run.to), at = origin(), foot = rackPoint(0, 0, 0);
    rest = 0;
    while (way.point(way.length - rest, at) && (at.y - foot.y + at.z - foot.z) * Math.SQRT1_2 < PASS.out - 0.03) rest += 0.05;
    tails.set(key, rest);
  }
  return rest;
}
