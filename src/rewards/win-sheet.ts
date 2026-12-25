import { sfx } from '../audio';
import { t } from '../i18n';
import { levelIcon } from '../view/level-icon';
import type { Gold } from './gold';
import './rewards.css';

/** Seconds after the win. The marbles are let go on these beats and land `FALL` later, with their note. */
const RISE = 0.6;
const DROPS = [0.76, 0.94, 1.12];
const FALL = 0.13;
/** A note further behind than this is dropped: a stalled page never plays the three in one clump. */
const LATE = 0.1;

export interface WinResult {
  readonly gold: Gold;
  readonly hinted: boolean;
  readonly measure: number;
  readonly par: number | undefined;
  /** What fills the belt or loop; null where moves are counted. */
  readonly limit: number | null;
  readonly place: string;
  readonly pips: readonly { readonly kind: string; readonly done: boolean; readonly fresh: boolean }[];
  readonly action: string;
  readonly build: boolean;
}

const MOVES = 'M4 8h13l-4-4M20 16H7l4 4';
const BELT = 'M8 6h8a6 6 0 0 1 0 12H8A6 6 0 0 1 8 6ZM8 12h.1M12 12h.1M16 12h.1';
const WAITING = 'M6 3h12M6 21h12M8 3c0 5 3 6 4 9 1-3 4-4 4-9M8 21c0-5 3-6 4-9 1 3 4 4 4 9';

/** The number under the third marble. A board whose target lies past a full belt counts the marbles left waiting instead. */
export function targetOf({ measure, par, limit }: Pick<WinResult, 'measure' | 'par' | 'limit'>): { kind: 'moves' | 'load' | 'waiting'; value: number; par: number | undefined } {
  if (limit === null) return { kind: 'moves', value: measure, par };
  if (par === undefined || par < limit) return { kind: 'load', value: measure, par };
  return { kind: 'waiting', value: Math.max(0, measure - limit), par: par - limit };
}

export const goldLabel = (gold: number): string => t(`${gold} of 3 gold marbles`, `${gold} bille${gold > 1 ? 's' : ''} d’or sur 3`);

export class WinSheet {
  readonly element = document.getElementById('win')!;
  private readonly sockets = [...this.element.querySelectorAll<HTMLElement>('.socket')];
  private readonly next = document.getElementById('win-next')!;
  private readonly reduced = matchMedia('(prefers-reduced-motion: reduce)');
  private gold: Gold = 1;
  private landed = 0;

  get shown(): boolean { return !this.element.hidden; }

  /** Writes the result in the current language. `advance` or `finish` brings the sheet up. */
  fill(result: WinResult): void {
    this.gold = result.gold;
    const set = (name: string, text: string): void => { document.getElementById(`win-${name}`)!.textContent = text; };
    const { kind, value, par } = targetOf(result);
    const { classList } = this.element;
    document.getElementById('win-path')!.setAttribute('d', { moves: MOVES, load: BELT, waiting: WAITING }[kind]);
    set('number', par === undefined ? `${value}` : `${value}/${par}`);
    set('place', result.place);
    set('action', result.action);
    classList.toggle('hinted', result.hinted);
    classList.toggle('build', result.build);
    document.getElementById('win-pips')!.replaceChildren(...result.pips.map((entry) => {
      const pip = levelIcon(entry.kind);
      pip.classList.toggle('done', entry.done);
      pip.classList.toggle('fresh', entry.fresh);
      return pip;
    }));
    document.getElementById('win-replay')!.setAttribute('aria-label', t('Play this level again', 'Rejouer ce niveau'));
    const amount = { moves: t('Moves', 'Déplacements'), load: t('Fullest load', 'Charge maximale'), waiting: t('Most marbles left waiting', 'Billes en attente au maximum') }[kind];
    const done = result.pips.filter((pip) => pip.done).length;
    this.element.setAttribute('aria-label', [
      t('Nicely sorted!', 'Bien trié !'), goldLabel(result.gold),
      result.hinted ? t('Hint used', 'Indice utilisé') : t('No hint', 'Sans indice'),
      `${amount}${t(':', ' :')} ${value}${par === undefined ? '' : t(`, target ${par}`, `, objectif ${par}`)}`,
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
    while (this.landed < this.gold && seconds >= DROPS[this.landed]!) {
      if (seconds - DROPS[this.landed]! < LATE) sfx.goldMarble(this.landed, FALL);
      this.sockets[this.landed++]!.classList.add('in');
    }
  }

  /** Everything earned is in place. `still` shows the end state at once; otherwise the last movements play out. */
  finish(still: boolean): void {
    this.rise();
    if (still || this.reduced.matches) this.element.classList.add('settled');
    for (; this.landed < this.gold; this.landed++) this.sockets[this.landed]!.classList.add('in');
    this.element.classList.add('counted');
    if (!this.element.contains(document.activeElement)) this.next.focus({ preventScroll: true });
  }

  close(): void {
    this.element.hidden = true;
    document.getElementById('win-status')!.textContent = '';
  }
}
