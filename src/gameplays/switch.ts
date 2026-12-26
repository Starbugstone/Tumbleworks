import { t } from '../i18n';
import type { Feedback, GameRuntime, GameServices, GuideStep, ScreenPoint } from '../engine/contracts';
import { BUTTON, HINT, SwitchMachine } from '../switch/machine';
import { FORKS, GROUP, type Fork, type Setting, type SwitchDef } from '../switch/rules';
import { SwitchScene } from '../view/switch-scene';

const forkOf = (target: string): Fork | null => { const found = /^fork([0-3])$/.exec(target); return found ? Number(found[1]) as Fork : null; };

/** Set every fork, then let the marbles run: each group must reach the jar with its pattern. */
export class SwitchRuntime implements GameRuntime {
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
  readonly comboWindow = 0;
  get counter() { return { label: t('Sorted', 'Triés'), value: `${this.machine.sorted} / ${this.board.delivery.length}` }; }
  readonly jamReason = '';

  activate(target: string): readonly Feedback[] {
    if (this.status !== 'playing') return [];
    const fork = forkOf(target);
    if (fork === null && target !== 'plunger') return [];
    const result = this.machine.tap(fork ?? BUTTON);
    if (result === 'refused') { this.view.refuse(fork!); return [{ type: 'blocked' }]; }
    if (result === 'set') this.view.changed(fork!);
    else {
      if (result === 'put-away') this.view.changed();
      this.view.pushed();
    }
    return [{ type: result === 'started' ? 'move' : 'tap' }];
  }

  step(): readonly Feedback[] {
    const events = this.machine.step(), feedback: Feedback[] = [];
    this.view.react(events);
    this.view.step();
    for (const event of events) {
      if (event.type === 'fork') feedback.push({ type: 'impact', strength: 0.5 });
      else if (event.type === 'wrong') feedback.push({ type: 'blocked' });
      else if (event.type === 'land' && event.marble === GROUP - 1) {
        // Each group home is a step higher; a full jar has its own, rounder sound.
        feedback.push(this.view.isFull(this.board.delivery[event.group]!) ? { type: 'match' } : { type: 'deliver', slot: this.machine.sorted - 1 });
      }
    }
    return feedback;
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
    this.view.settle();
    return true;
  }

  pick(x: number, y: number) { return this.view.pick(x, y); }
  targets(): Record<string, ScreenPoint> {
    const at = this.view.targets();
    const names: Readonly<Record<Setting, string>> = {
      L: t('always left', 'toujours à gauche'), R: t('always right', 'toujours à droite'),
      l: t('takes turns, left first', 'alterne, gauche d’abord'), r: t('takes turns, right first', 'alterne, droite d’abord'),
    };
    const places = [t('Top fork', 'Aiguillage du haut'), t('Left fork', 'Aiguillage de gauche'), t('Right fork', 'Aiguillage de droite'), t('Bottom fork', 'Aiguillage du bas')];
    return Object.fromEntries([
      ...FORKS.map((fork) => [`fork${fork}`, { ...at[`fork${fork}`]!, label: `${places[fork]}: ${names[this.machine.program[fork]]}${this.machine.pinned(fork) ? t(', locked', ', verrouillé') : ''}` }]),
      ['plunger', { ...at['plunger']!, label: this.machine.phase === 'set' ? t('Start the marbles', 'Lancer les billes') : t('Stop', 'Arrêter') }],
    ]);
  }

  get guideId() { return this.board.id === 'switch-1' ? 'switch-basics' : undefined; }
  guide(): GuideStep {
    if (this.machine.runs > 0) return { done: true, text: t('Each group must reach the jar with its pattern.', 'Chaque groupe doit atteindre le bocal à son motif.') };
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
