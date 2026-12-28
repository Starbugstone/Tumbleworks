import { sfx } from '../audio';
import { t } from '../i18n';
import { levelIcon } from '../view/level-icon';
import type { Gold } from './gold';
import './rewards.css';

/** Seconds after the win. The marbles are let go on these beats and land `FALL` later, with their note. */
export const RISE = 0.6;
const DROPS = [0.76, 0.94, 1.12];
const FALL = 0.13;
/** A note further behind than this is dropped: a stalled page never plays the three in one clump. */
const LATE = 0.1;

export interface WinResult {
  readonly gold: Gold;
  /** Which of the three sockets were earned, in order. */
  readonly seats: readonly number[];
  readonly hinted: boolean;
  /** The longest chain, or the moves made, against the target. */
  readonly best: number;
  readonly target: number | undefined;
  readonly moves: boolean;
  readonly movesLabel?: string | undefined;
  readonly place: string;
  readonly pips: readonly { readonly kind: string; readonly done: boolean; readonly fresh: boolean }[];
  readonly action: string;
  readonly build: boolean;
}

export const goldLabel = (gold: number): string => t(`${gold} of 3 gold marbles`, `${gold} bille${gold > 1 ? 's' : ''} d’or sur 3`);

export class WinSheet {
  readonly element = document.getElementById('win')!;
  private readonly sockets = [...this.element.querySelectorAll<HTMLElement>('.socket')];
  private readonly next = document.getElementById('win-next')!;
  private readonly reduced = matchMedia('(prefers-reduced-motion: reduce)');
  private seats: readonly number[] = [0];
  private landed = 0;

  get shown(): boolean { return !this.element.hidden; }

  /** Writes the result in the current language. `advance` or `finish` brings the sheet up. */
  fill(result: WinResult): void {
    this.seats = result.seats;
    const set = (name: string, text: string): void => { document.getElementById(`win-${name}`)!.textContent = text; };
    const { best, target, moves } = result;
    const { classList } = this.element;
    set('number', target === undefined ? `${best}` : `${best}/${target}`);
    // Three dots stand for the target, whatever its length: the last one lights only when it was reached.
    this.element.style.setProperty('--won', `${target === undefined || best >= target ? 3 : Math.min(2, best)}`);
    set('place', result.place);
    set('action', result.action);
    classList.toggle('hinted', result.hinted);
    classList.toggle('moves', moves);
    classList.toggle('build', result.build);
    document.getElementById('win-pips')!.replaceChildren(...result.pips.map((entry) => {
      const pip = levelIcon(entry.kind);
      pip.classList.toggle('done', entry.done);
      pip.classList.toggle('fresh', entry.fresh);
      return pip;
    }));
    document.getElementById('win-replay')!.setAttribute('aria-label', t('Play this level again', 'Rejouer ce niveau'));
    const done = result.pips.filter((pip) => pip.done).length;
    this.element.setAttribute('aria-label', [
      t('Nicely sorted!', 'Bien trié !'), goldLabel(result.gold),
      result.hinted ? t('Hint used', 'Indice utilisé') : t('No hint', 'Sans indice'),
      `${moves ? result.movesLabel ?? t('Moves:', 'Déplacements :') : t('Best chain:', 'Meilleure chaîne :')} ${best}${target === undefined ? '' : t(`, target ${target}`, `, objectif ${target}`)}`,
      result.place, ...(done ? [t(`${done} of 3 puzzles complete`, `${done} jeux terminés sur 3`)] : []),
    ].join('. '));
  }

  private rise(): void {
    if (this.shown) return;
    this.landed = 0;
    this.element.classList.remove('settled', 'counted');
    for (const socket of this.sockets) socket.classList.remove('in');
    this.element.hidden = false;
    document.getElementById('win-status')!.textContent = this.element.getAttribute('aria-label');
  }

  /** The sheet at this many seconds after the win. Without motion it waits for `finish`. */
  advance(seconds: number): void {
    if (this.reduced.matches || seconds < RISE) return;
    this.rise();
    while (this.landed < this.seats.length && seconds >= DROPS[this.landed]!) {
      if (seconds - DROPS[this.landed]! < LATE) sfx.goldMarble(this.landed, FALL);
      this.sockets[this.seats[this.landed++]!]!.classList.add('in');
    }
  }

  /** Everything earned is in place. `still` shows the end state at once; otherwise the last movements play out. */
  finish(still: boolean): void {
    this.rise();
    if (still || this.reduced.matches) this.element.classList.add('settled');
    for (; this.landed < this.seats.length; this.landed++) this.sockets[this.seats[this.landed]!]!.classList.add('in');
    this.element.classList.add('counted');
    if (document.getElementById('levels')!.hidden && !this.element.contains(document.activeElement)) this.next.focus({ preventScroll: true });
  }

  close(): void {
    this.element.hidden = true;
    document.getElementById('win-status')!.textContent = '';
  }
}
