import { patternName, t } from '../i18n';
import type { Feedback, GameRuntime, GameServices, GuideStep, ScreenPoint } from '../engine/contracts';
import { BUTTON, HINT, SwitchMachine } from '../switch/machine';
import { FORKS, GROUP, type Fork, type Setting, type SwitchDef } from '../switch/rules';
import { SwitchScene } from '../view/switch-scene';

const placeNames = () => [t('Top fork', 'Aiguillage du haut'), t('Left fork', 'Aiguillage de gauche'), t('Right fork', 'Aiguillage de droite'), t('Bottom fork', 'Aiguillage du bas')] as const;
const goal = () => t('Each group must reach the jar with its pattern.', 'Chaque groupe doit atteindre le bocal à son motif.');
const forkOf = (target: string): Fork | null => { const found = /^fork([0-3])$/.exec(target); return found ? Number(found[1]) as Fork : null; };

/** Set every fork, then let the marbles run: each group must reach the jar with its pattern. */
export class SwitchRuntime implements GameRuntime {
  /** The sentences about a lost group put on screen since the page opened: each once. After that its ring and its line speak for themselves. */
  static readonly shown = new Set<'top' | 'line'>();
  readonly machine: SwitchMachine;
  private readonly view: SwitchScene;

  constructor(readonly board: SwitchDef, services: GameServices) {
    this.machine = new SwitchMachine(board);
    this.view = new SwitchScene(services.stage, this.machine);
  }
  get game() { return this.machine; }
  get status() { return this.machine.phase === 'won' ? 'won' as const : 'playing' as const; }
  readonly busy = false;
  get still(): boolean { return this.view.still; }
  get canUndo() { return this.machine.canUndo; }
  /** Runs, not taps: a fork may be tried as often as the player likes. */
  get moves() { return this.machine.runs; }
  get movesLabel() { return t('Runs:', 'Essais :'); }
  readonly comboWindow = 0;
  get counter() { return { label: t('Sorted', 'Triés'), value: `${this.machine.sorted} / ${this.board.delivery.length}` }; }
  readonly jamReason = '';

  activate(target: string): readonly Feedback[] {
    if (this.status !== 'playing') return [];
    const fork = forkOf(target);
    if (fork === null && target !== 'plunger') return [];
    const result = this.machine.tap(fork ?? BUTTON);
    if (result === 'refused') { this.view.refuse(fork!); return [{ type: 'blocked' }]; }
    this.view.changed(fork ?? undefined);
    if (fork === null) this.view.pushed();
    return [{ type: result === 'started' ? 'move' : 'tap' }];
  }

  step(): readonly Feedback[] {
    const events = this.machine.step(), feedback: Feedback[] = [];
    this.view.react(events);
    this.view.step();
    for (const event of events) {
      if (event.type === 'fork') feedback.push({ type: 'impact', strength: 0.5 });
      else if (event.type === 'wrong') {
        const kind = this.machine.mark!.fork === 0 ? 'top' : 'line';
        feedback.push(SwitchRuntime.shown.has(kind) ? { type: 'blocked' } : { type: 'blocked', text: this.lost });
        SwitchRuntime.shown.add(kind);
      }
      else if (event.type === 'land' && event.marble === GROUP - 1) {
        // Each group home is a step higher; a full jar has its own, rounder sound.
        feedback.push(this.view.isFull(this.board.delivery[event.group]!) ? { type: 'match' } : { type: 'deliver', slot: this.machine.sorted - 1 });
      }
    }
    return feedback;
  }

  /**
   * What the ring and the line mean. The mistake may be further up than the ring, and saying when it is would give the
   * answer away: only at the top fork, which has nothing above it, is the ring certain.
   */
  private get lost(): string {
    return this.machine.mark?.fork === 0 ? t('Lost here: the mistake is at this fork.', 'Perdu ici : l’erreur est à cet aiguillage.')
      : t('Lost here: the mistake is at this fork or further up the white line.', 'Perdu ici : l’erreur est à cet aiguillage ou plus haut sur la ligne blanche.');
  }
  get readout(): string {
    const { mark, phase } = this.machine;
    if (mark) {
      const group = patternName(this.board.colors[this.board.delivery[mark.group]!]), fork = placeNames()[mark.fork]!.toLowerCase();
      return `${t(`${group} group, ${fork}.`, `Groupe ${group}, ${fork}.`)} ${this.lost}`;
    }
    if (phase === 'run') return goal();
    return phase === 'won' ? '' : t('Set the forks, then start the marbles.', 'Réglez les aiguillages, puis lancez les billes.');
  }

  hint(): readonly Feedback[] {
    const fork = this.machine.wrongFork;
    if (this.status !== 'playing' || this.machine.tap(HINT) === 'refused') return [];
    this.view.changed(fork!);
    return [{ type: 'move', target: `fork${fork}` }];
  }
  undo(): boolean {
    if (!this.machine.undo()) return false;
    this.view.restingWin = false;
    this.view.changed();
    this.view.quiet();
    return true;
  }

  pick(x: number, y: number) { return this.view.pick(x, y); }
  targets(): Record<string, ScreenPoint> {
    const at = this.view.targets();
    const names: Readonly<Record<Setting, string>> = {
      L: t('always left', 'toujours à gauche'), R: t('always right', 'toujours à droite'),
      l: t('takes turns, left first', 'alterne, gauche d’abord'), r: t('takes turns, right first', 'alterne, droite d’abord'),
    };
    const places = placeNames();
    return Object.fromEntries([
      ...FORKS.map((fork) => [`fork${fork}`, { ...at[`fork${fork}`]!, label: `${places[fork]}: ${names[this.machine.program[fork]]}${this.machine.pinned(fork) ? t(', locked', ', verrouillé') : ''}` }]),
      ['plunger', { ...at['plunger']!, label: this.machine.phase === 'run' ? t('Stop', 'Arrêter') : t('Start the marbles', 'Lancer les billes') }],
    ]);
  }

  get guideId() { return this.board.id === 'switch-1' ? 'switch-basics' : undefined; }
  guide(): GuideStep {
    if (this.machine.runs > 0) return { done: true, text: goal() };
    if (!this.machine.canUndo) return { target: 'fork0', prompt: t('Tap the fork', 'Touchez l’aiguillage'), text: t('Tap a fork to change where it sends the marbles.', 'Touchez un aiguillage pour changer où il envoie les billes.') };
    return { target: 'plunger', prompt: t('Start the marbles', 'Lancez les billes'), text: t('Now start the marbles.', 'Lancez maintenant les billes.') };
  }

  render(alpha: number, seconds: number): void { this.view.render(alpha, seconds); }
  resize(): void { this.view.resize(); }
  celebrate(share = 1): void { this.view.celebrate(share); }
  advanceCelebration(seconds: number): void { this.view.advanceCelebration(seconds); }
  finishCelebration(): void { this.view.finishCelebration(); }
  inspect(): Record<string, unknown> { return { ...this.machine.snapshot() }; }
  dispose(): void { this.view.dispose(); }
}
