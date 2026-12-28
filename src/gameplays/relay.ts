import { patternName, t } from '../i18n';
import type { Feedback, GameRuntime, GameServices, GuideStep, ScreenPoint } from '../engine/contracts';
import { tubeMoveRejection } from '../puzzles/rules';
import type { RelayDef } from '../relay/boards';
import { RelayMachine } from '../relay/machine';
import { wantedColors } from '../relay/rules';
import { CHAIN_SECONDS } from '../rewards/combo';
import { marbleName } from '../view/art';
import { RelayScene } from '../view/relay-scene';

/** Sort the tubes: a finished one closes and is a crate. Tip each crate when the boxes below want it. */
export class RelayRuntime implements GameRuntime {
  readonly machine: RelayMachine;
  private readonly view: RelayScene;
  private selected: number | null = null;
  private dragFrom: number | null = null;
  private dragLeftSource = false;
  /** A hint found no way on from here: Undo is what helps. */
  deadEnd = false;

  constructor(readonly board: RelayDef, services: GameServices) {
    this.machine = new RelayMachine(board);
    this.view = new RelayScene(services.stage, this.machine);
  }
  get game() { return this.machine; }
  get status() { return this.machine.status; }
  get busy(): boolean { return this.machine.moving || (this.machine.machine.rules.status === 'jammed' && !this.machine.halted); }
  get still(): boolean { return this.view.still; }
  get canUndo() { return this.machine.canUndo; }
  readonly comboWindow = CHAIN_SECONDS.funnel;
  get counter() {
    const { rules } = this.machine.machine, all = this.board.docks.flatMap((queue, dock) => queue.map((_, box) => rules.boxFill(dock, box) >= 3));
    return { label: t('Boxes', 'Boîtes'), value: `${all.filter(Boolean).length} / ${all.length}`, full: rules.free <= 0 };
  }
  /**
   * The card shows only the first line, so it says what to do; the second is for a screen reader. A box may well want the crate
   * that jammed the belt, which earlier ones had crowded: what always holds is that this one came too early.
   */
  get jamSummary() { return this.machine.stuck ? this.jamReason : t('Belt full. Undo, and keep that crate for later.', 'Tapis plein. Annulez, et gardez cette caisse pour plus tard.'); }
  get jamReason() {
    return this.machine.stuck ? t('No marble can move. Undo.', 'Aucune bille ne peut bouger. Annulez.')
      : t('No box can take the marbles on the belt: undo, and keep that crate for later.', 'Aucune boîte ne peut prendre les billes du tapis : annulez, et gardez cette caisse pour plus tard.');
  }

  /** What the front boxes ask for, from left to right: dock 0 is on the right. */
  get readout(): string {
    const [first, second] = this.status === 'playing' ? [...new Set(wantedColors(this.machine.machine.rules).reverse())].map(patternName) : [];
    if (!first) return '';
    return second ? t(`The boxes want ${first} and ${second}.`, `Les boîtes demandent ${first} et ${second}.`) : t(`The boxes want ${first}.`, `Les boîtes demandent ${first}.`);
  }

  private index(target: string | null): number | null {
    const found = /^tube([0-5])$/.exec(target ?? '');
    return found ? Number(found[1]) : null;
  }
  private select(tube: number | null): void { this.selected = tube; this.view.choose(tube ?? -1); }
  /** A tube the player can take marbles from. */
  private open(tube: number): boolean { return this.status === 'playing' && this.machine.rack.tubes[tube]!.length > 0 && !this.machine.closed(tube); }

  press(target: string | null): void {
    if (this.dragFrom !== null) return;
    const tube = this.index(target);
    this.view.choose(this.selected ?? (tube !== null && this.open(tube) ? tube : -1));
  }
  readonly drag = {
    start: (target: string, point: ScreenPoint): boolean => {
      const tube = this.index(target);
      if (tube === null || !this.open(tube)) return false;
      this.dragFrom = tube;
      this.dragLeftSource = false;
      this.view.choose(-1);
      this.view.marbles.take(tube, this.view.hand(point));
      return true;
    },
    move: (point: ScreenPoint, target: string | null): void => {
      if (this.dragFrom === null) return;
      if (this.index(target) !== this.dragFrom) this.dragLeftSource = true;
      this.view.marbles.hold(this.view.hand(point));
    },
    end: (target: string | null): readonly Feedback[] => {
      const from = this.dragFrom, to = this.index(target);
      this.dragFrom = null;
      if (from === null) return [];
      if (to === null || to === from) {
        this.view.marbles.drop(false);
        this.select(this.selected);
        // A wobble inside the source is still a tap; dragging away and back is a change of mind.
        return to === from && !this.dragLeftSource ? this.activate(target!) : [];
      }
      return this.transfer(from, to, true);
    },
    cancel: (): void => {
      if (this.dragFrom === null) return;
      this.dragFrom = null;
      this.view.marbles.drop(false);
      this.select(this.selected);
    },
  };

  activate(target: string): readonly Feedback[] {
    const tube = this.index(target);
    if (this.status !== 'playing' || tube === null) return [];
    if (this.machine.closed(tube)) return this.tip(tube);
    if (this.selected === null) {
      if (!this.open(tube)) { this.view.choose(-1); return []; }
      this.select(tube);
      return [{ type: 'tap' }];
    }
    if (this.selected === tube) { this.select(null); return [{ type: 'tap' }]; }
    return this.transfer(this.selected, tube, false);
  }
  private tip(tube: number): readonly Feedback[] {
    if (this.machine.tip(tube) !== 'tipped') return [];
    // The tip that is one too many says so at once: Undo asks for attention while the belt still fills up.
    this.deadEnd = this.machine.doomed;
    this.select(null);
    this.view.tipped(tube);
    return [{ type: 'move' }];
  }
  private transfer(from: number, to: number, dragged: boolean): readonly Feedback[] {
    if (tubeMoveRejection(this.machine.rackDef, this.machine.rack, from, to) !== null || !this.machine.move(from, to).ok) {
      if (dragged) this.view.marbles.drop(false);
      // The tube that would not take them is the next one chosen, so a correction takes one tap.
      this.select(!dragged && this.open(to) ? to : dragged ? null : this.selected);
      this.view.refuse(to);
      return [{ type: 'blocked' }];
    }
    this.select(null);
    // An order from the keyboard leaves the group in the hand of a finger that is still down.
    if (dragged) this.view.marbles.drop(true);
    this.view.marbles.revised();
    return [{ type: 'move' }];
  }

  step(): readonly Feedback[] {
    this.view.aboutToStep();
    const events = this.machine.step(), feedback: Feedback[] = [];
    // The game may end under a finger that still holds a group.
    if (this.status !== 'playing') { this.drag.cancel(); if (this.selected !== null) this.select(null); }
    this.view.step(events);
    for (const event of events) {
      if (event.type === 'impact') feedback.push({ type: 'impact', strength: event.strength });
      else if (event.type === 'captured') feedback.push({ type: 'landing', arrival: event.fill });
      else if (event.type === 'arrived') feedback.push({ type: 'deliver', slot: Math.min(2, this.machine.held(event.tube).length >> 1) });
      // Not a finish: only a full box counts toward the chain.
      else if (event.type === 'shut') feedback.push({ type: 'landing', arrival: 2 });
      else if (event.type === 'jammed') feedback.push({ type: 'blocked' });
    }
    return feedback;
  }
  pace(speed: number): void { this.view.setPace(speed); }

  /** Lifts the group to move and rings where it goes, or rings the crate to tip. */
  hint(): readonly Feedback[] {
    if (this.status !== 'playing') return [];
    const next = this.machine.hint();
    this.deadEnd = next === 'undo';
    if (next === 'undo') return [{ type: 'message', text: t('No way on from here. Undo.', 'Plus d’issue ici. Annulez.') }];
    if (next === 'wait') return [{ type: 'message', text: t('Wait for the boxes to move up.', 'Attendez que les boîtes avancent.') }];
    if (!next) return [];
    this.select(next.type === 'move' ? next.from : null);
    return [{ type: 'tap', target: `tube${next.type === 'move' ? next.to : next.tube}` }];
  }
  undo(): boolean {
    const back = this.machine.undo();
    if (!back) return false;
    this.deadEnd = false;
    this.drag.cancel();
    this.select(null);
    if (back === 'tip') this.view.jumped(); else this.view.marbles.revised();
    return true;
  }

  pick(x: number, y: number): string | null { const tube = this.view.pick(x, y); return tube === null ? null : `tube${tube}`; }
  targets(): Record<string, ScreenPoint> {
    return Object.fromEntries(this.view.targets().map((at, tube) => {
      const marbles = this.machine.rack.tubes[tube]!, top = marbles.at(-1), n = tube + 1;
      const label = this.machine.closed(tube) ? t(`Crate ${n}: ${marbleName(top!)}`, `Caisse ${n} : ${marbleName(top!)}`)
        : top ? t(`Tube ${n}: ${marbleName(top)} on top`, `Tube ${n} : ${marbleName(top)} en haut`) : t(`Tube ${n}: empty`, `Tube ${n} : vide`);
      return [`tube${tube}`, { ...at, label }];
    }));
  }

  get guideId() { return this.board.id === 'relay-1' ? 'relay-basics' : undefined; }
  private tips = 0;
  guide(): GuideStep {
    const { machine } = this, front = wantedColors(machine.machine.rules);
    const shut = machine.rack.tubes.flatMap((held, tube) => (machine.closed(tube) ? [{ tube, wanted: front.includes(held[0]!) }] : [])), crate = shut.find(({ wanted }) => wanted)?.tube;
    this.tips = machine.machine.rules.state.released.length;
    if (this.tips) return { done: true, text: t('Keep a crate shut until a box below wants its colour.', 'Gardez une caisse fermée tant qu’aucune boîte ne demande sa couleur.') };
    // The hand never asks for a crate no front box wants: keeping that one is what there is to learn.
    if (crate === undefined && shut.length) return { text: t('No box wants this crate yet. Keep it, and fill another tube.', 'Aucune boîte ne demande encore cette caisse. Gardez-la et remplissez un autre tube.') };
    if (crate !== undefined) return { target: `tube${crate}`, prompt: t('Tip the crate', 'Videz la caisse'), text: t('A full tube is a crate, and a box wants this one. Tap it to tip it.', 'Un tube plein est une caisse, et une boîte demande celle-ci. Touchez-la pour la vider.') };
    if (machine.canUndo) return { text: t('Fill a tube with one colour.', 'Remplissez un tube d’une seule couleur.') };
    if (this.selected === FIRST.from) return { target: `tube${FIRST.to}`, text: t('Now tap the tube to fill.', 'Touchez maintenant le tube à remplir.') };
    return { target: `tube${FIRST.from}`, prompt: t('Tap the tube', 'Touchez le tube'), text: t('Tap a tube, then the one to move its marbles to.', 'Touchez un tube, puis celui où déplacer ses billes.') };
  }

  render(alpha: number, seconds: number): void { this.view.render(alpha, seconds); }
  resize(): void { this.view.resize(); }
  celebrate(share = 1): number { return this.view.celebrate(share); }
  advanceCelebration(seconds: number): void { this.view.advanceCelebration(seconds); }
  finishCelebration(): void { this.view.finishCelebration(); }
  inspect(): Record<string, unknown> { return { ...this.machine.snapshot(), selected: this.selected, recoveries: this.machine.machine.recoveries }; }
  dispose(): void { this.view.dispose(); this.machine.dispose(); }
}
/** What the hand shows first: the opening of the win the hint finds. */
const FIRST = { from: 1, to: 4 } as const;
