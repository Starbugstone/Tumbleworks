import { t } from '../i18n';
import type { Feedback, GameRuntime, GameServices, ScreenPoint } from '../engine/contracts';
import type { Point3 } from '../engine/physics';
import { completedTube, tubeMoveRejection, TubeRules } from '../puzzles/rules';
import type { TubeDef } from '../puzzles/types';
import { marbleName } from '../view/art';
import { TubeView } from '../view/tubes';

export class TubeRuntime implements GameRuntime {
  readonly rules: TubeRules;
  private readonly view: TubeView;
  private selected: number | null = null;
  private dragFrom: number | null = null;
  private dragLeftSource = false;
  readonly drag = {
    start: (target: string, point: ScreenPoint): boolean => {
      const index = this.index(target);
      if (this.status !== 'playing' || index === null || !this.rules.state.tubes[index]?.length) return false;
      if (this.sourceBlocked(index)) return false;
      this.dragFrom = index;
      this.dragLeftSource = false;
      this.view.beginDrag(index, this.rules.state, point);
      return true;
    },
    move: (point: ScreenPoint, target: string | null): void => {
      const to = this.index(target);
      if (to !== this.dragFrom) this.dragLeftSource = true;
      const valid = this.dragFrom !== null && to !== null && tubeMoveRejection(this.board, this.rules.state, this.dragFrom, to) === null;
      this.view.moveDrag(point, valid && to !== null ? to : this.dragFrom ?? -1);
    },
    end: (target: string | null): readonly Feedback[] => {
      const from = this.dragFrom;
      const to = this.index(target);
      const starts = this.view.endDrag();
      this.dragFrom = null;
      this.view.select(this.selected ?? -1);
      // A wobble inside the source is still a tap; dragging away and back keeps its cancel meaning.
      if (from !== null && from === to && !this.dragLeftSource) return this.activate(target!);
      return from !== null && to !== null && from !== to ? this.transfer(from, to, starts) : [];
    },
    cancel: (): void => {
      if (this.dragFrom === null) return;
      this.dragFrom = null;
      this.view.endDrag();
      this.view.select(this.selected ?? -1);
    },
  };

  press(target: string | null): void {
    if (this.dragFrom !== null) return;
    const index = this.index(target);
    const legal = index !== null && this.status === 'playing' && this.rules.state.tubes[index]?.length && !this.sourceBlocked(index);
    this.view.select(this.selected ?? (legal ? index : -1));
  }

  private index(target: string | null): number | null {
    if (target === null || !/^tube\d+$/.test(target)) return null;
    const index = Number(target.slice(4));
    return this.rules.state.tubes[index] ? index : null;
  }

  constructor(readonly board: TubeDef, services: GameServices) {
    this.rules = new TubeRules(board);
    this.view = new TubeView(services, board, this.rules.state);
  }
  get game() { return this.rules; }
  advanceCelebration(seconds: number): void { this.view.advanceCelebration(seconds); }
  finishCelebration(): void { this.view.finishCelebration(); }
  celebrate(clean = 1): void { this.view.celebrate(clean); }
  get status() { return this.rules.status; }
  get busy() { return this.view.busy; }
  get canUndo() { return this.rules.canUndo; }
  get measure() { return this.rules.state.moves; }
  readonly measureLimit = null;
  readonly comboWindow = 2;
  get counter() {
    const complete = this.rules.state.tubes.filter((_, index) => completedTube(this.board, this.rules.state, index)).length;
    const colors = new Set(this.board.tubes.flat()).size;
    return { label: t('Sorted', 'Triés'), value: `${complete} / ${colors}` };
  }
  get jamSummary() { return t('No matching tube has room', 'Aucun tube compatible'); }
  get jamReason() { return t('No top marble can move. Undo a move to make room, or restart this board.', 'Aucune bille du haut ne peut bouger. Annulez un déplacement ou recommencez.'); }

  activate(target: string): readonly Feedback[] {
    if (this.status !== 'playing') return [];
    const index = Number(target.replace(/^tube/, ''));
    if (!/^tube\d+$/.test(target) || !this.rules.state.tubes[index]) return [];
    if (this.selected === null) {
      const blocked = this.sourceBlocked(index);
      if (blocked) {
        this.view.refuse(index);
        return [{ type: 'blocked', text: blocked }];
      }
      if (!this.rules.state.tubes[index]?.length) return [{ type: 'message', text: t('Choose a tube with a marble first.', 'Choisissez d’abord un tube contenant des billes.') }];
      this.selected = index;
      this.view.select(index);
      return [{ type: 'tap' }];
    }
    if (this.selected === index) {
      this.selected = null;
      this.view.select(-1);
      return [{ type: 'tap' }];
    }
    return this.transfer(this.selected, index);
  }

  private sourceBlocked(index: number): string | null {
    const role = this.board.containers?.[index];
    if (role?.role === 'capped' && !this.rules.state.opened[index]) return this.blockedText('capped');
    if (this.rules.state.spent[index]) return this.blockedText('spent');
    return null;
  }

  private blockedText(reason: string): string {
    switch (reason) {
      case 'capped': return t('Complete the cap’s colour first.', 'Complétez d’abord la couleur du couvercle.');
      case 'spent': return t('This cup has folded shut.', 'Cette coupelle s’est refermée.');
      case 'full': return t('That tube is full.', 'Ce tube est plein.');
      default: return t('Choose an empty tube or the same top color.', 'Choisissez un tube vide ou la même couleur en haut.');
    }
  }

  private transfer(from: number, index: number, starts?: readonly Point3[]): readonly Feedback[] {
    const result = this.rules.move(from, index);
    if (!result.ok) {
      const text = this.blockedText(result.reason);
      // The destination becomes the next selected source, so correcting a choice takes one tap.
      if (!starts) this.selected = this.rules.state.tubes[index]?.length ? index : this.selected;
      this.view.select(this.selected ?? -1);
      this.view.refuse(index);
      return [{ type: 'blocked', text }];
    }
    this.selected = null;
    this.view.select(-1);
    this.view.moved(result, this.rules.state, starts);
    // The landing and, for a finished tube, the completion are reported by `step` when the marbles touch down.
    return [{ type: 'move' }];
  }

  get still(): boolean { return this.view.still; }
  step(): readonly Feedback[] {
    this.view.step();
    return this.view.takeLandings().map((landing) => ({ type: landing === 'complete' ? 'match' : 'deliver' }));
  }
  pace(speed: number): void { this.view.pace(speed); }
  hint(): readonly Feedback[] {
    if (this.status !== 'playing') return [];
    const move = this.rules.hint();
    if (!move) return [{ type: 'message', text: t('No safe move found from here. Try undoing a move.', 'Aucun déplacement sûr trouvé. Essayez d’annuler un déplacement.') }];
    const color = this.rules.state.tubes[move.from]?.at(-1);
    return [{ type: 'message', text: t(`${color ? marbleName(color) : 'Marble'} group: tube ${move.from + 1} → tube ${move.to + 1}.`, `Groupe ${color ? marbleName(color) : 'de billes'} : tube ${move.from + 1} → tube ${move.to + 1}.`), target: `tube${move.from}` }];
  }
  undo(): boolean {
    if (!this.rules.undo()) return false;
    this.view.cancelMotion();
    this.selected = null;
    this.view.select(-1);
    this.view.rebuild(this.rules.state);
    return true;
  }
  pick(x: number, y: number) { return this.view.pick(x, y); }
  targets() { return Object.fromEntries(Object.entries(this.view.targets()).map(([key, point]) => [key, { ...point, label: t(`Tube ${Number(key.slice(4)) + 1}`, `Tube ${Number(key.slice(4)) + 1}`) }])); }
  render() { this.view.render(); }
  resize() { this.view.resize(); }
  get guideId() { return this.board.id === 'tube-1' ? 'tube-basics' : undefined; }
  guide() {
    if (this.rules.state.moves > 0) return { done: true, text: t('That whole group moved together. Fill each tube with one colour.', 'Tout le groupe s’est déplacé. Remplissez chaque tube d’une seule couleur.') };
    if (this.selected === 0) return { target: 'tube3', text: t('Now tap this empty tube to move the blue diamond group.', 'Touchez ce tube vide pour déplacer le groupe bleu à losange.') };
    return { prompt: t('Tap the tube', 'Touchez le tube'), target: 'tube0', text: t('Tap this tube to select its top group. Dragging works too.', 'Touchez ce tube pour sélectionner le groupe du haut. Vous pouvez aussi le faire glisser.') };
  }
  inspect() { return { ...this.rules.snapshot(), selected: this.selected }; }
  dispose() { this.view.dispose(); }
}
