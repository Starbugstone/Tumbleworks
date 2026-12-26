import { sfx } from '../audio';
import { t } from '../i18n';
import { chooseTrim, lookAtGold, lookedGold, pouredGold, pourGold } from '../progress';
import { nextTrim, TRIMS, trimFor } from './trims';
import './jar.css';

const hex = (color: number): string => `#${color.toString(16).padStart(6, '0')}`;
/** Marbles flown in after one visit: a round earns nine at most, and more than that only blurs. */
const MOST_FLYING = 9;

/** How full the glass looks, from 0 to 1. */
export const jarFill = (gold: number): number => gold <= 0 ? 0 : Math.min(1, 0.2 + 0.8 * Math.sqrt(gold / TRIMS.at(-1)!.at));

/** The marble jar on the village map, and the sheet of machine trims it opens. */
export class MarbleJar {
  readonly button = document.createElement('button');
  readonly sheet = document.createElement('section');
  private readonly count = document.createElement('b');
  private gold = 0;
  private most = 0;
  private timers: number[] = [];
  private held = false;

  constructor(private readonly reduced: () => boolean) {
    this.button.className = 'jar';
    this.button.type = 'button';
    this.button.innerHTML = '<span class="jar-glass" aria-hidden="true"><i></i></span>';
    this.button.append(this.count);
    this.button.addEventListener('click', () => { sfx.unlock(); sfx.tap(); this.open(this.sheet.hidden !== false); });
    this.sheet.className = 'jar-sheet';
    this.sheet.hidden = true;
    // A tap anywhere else puts it away.
    document.addEventListener('pointerdown', ({ target }) => { if (!this.sheet.hidden && !this.sheet.contains(target as Node) && !this.button.contains(target as Node)) this.open(false); });
    this.sheet.addEventListener('keydown', (event) => { if (event.key === 'Escape') { event.stopPropagation(); this.open(false); this.button.focus(); } });
  }

  /** The map is on screen with this many gold marbles earned, of all the campaign holds; new ones fly in. */
  show(gold: number, most: number): void {
    this.most = most;
    this.cancel();
    this.button.hidden = false;
    const before = Math.min(gold, pouredGold());
    this.gold = gold;
    this.open(false);
    const earned = gold - before;
    const opened = nextTrim(before) !== nextTrim(gold);
    if (earned <= 0 || this.reduced()) {
      pourGold(gold);
      this.write(gold);
      return;
    }
    // Each marble counts as poured only once it is in: a film or a quick tap on Play must not swallow the rest.
    this.write(before);
    // Nothing pours behind the loading screen; `arrive` starts it when that goes.
    this.held = !document.getElementById('boot')!.hidden;
    if (this.held) return;
    const flying = Math.min(earned, MOST_FLYING);
    for (let index = 0; index < flying; index++) {
      const marble = document.createElement('i');
      marble.className = 'jar-marble';
      marble.style.setProperty('--sway', `${(index % 3 - 1) * 34}px`);
      marble.style.animationDelay = `${0.25 + index * 0.08}s`;
      this.button.append(marble);
      this.timers.push(window.setTimeout(() => {
        marble.remove();
        const inside = index === flying - 1 ? gold : before + index + 1;
        if (inside > pouredGold()) pourGold(inside); // another tab may be further on
        this.write(inside);
        this.button.classList.remove('fed');
        void this.button.offsetWidth;
        this.button.classList.add('fed');
        sfx.deliver(index % 5);
        if (index === flying - 1 && opened) sfx.goldMarble(2, 0.1);
      }, 850 + index * 80));
    }
  }

  /** The loading screen is gone: what waited behind it pours in now. */
  arrive(): void { if (this.held) this.show(this.gold, this.most); }

  /** Any other screen: marbles still in the air wait for the next visit. */
  hide(): void { this.cancel(); this.open(false); this.button.hidden = true; }

  private cancel(): void {
    this.held = false;
    for (const timer of this.timers) window.clearTimeout(timer);
    this.timers = [];
    for (const marble of this.button.querySelectorAll('.jar-marble')) marble.remove();
  }

  /** The glass only ever fills: quickly at first, to the brim at the last trim. The sheet shows the way to the next one. */
  private write(gold: number): void {
    const next = nextTrim(gold);
    this.count.textContent = String(gold);
    const unseen = nextTrim(lookedGold());
    this.button.classList.toggle('opened', unseen !== undefined && unseen.at <= gold);
    this.button.style.setProperty('--full', String(jarFill(gold)));
    this.button.setAttribute('aria-label', next
      ? t(`Marble jar, ${gold} gold marbles, next finish at ${next.at}`, `Bocal à billes, ${gold} billes d’or, prochaine finition à ${next.at}`)
      : t(`Marble jar, ${gold} of ${this.most} gold marbles`, `Bocal à billes, ${gold} billes d’or sur ${this.most}`));
  }

  private open(open: boolean): void {
    this.sheet.hidden = !open;
    this.button.setAttribute('aria-expanded', String(open));
    if (!open) return;
    // The sheet shows the whole count, so whatever is still in the air is in.
    this.cancel();
    // Another tab may have saved more since this map was drawn: neither count goes back.
    pourGold(Math.max(this.gold, pouredGold()));
    lookAtGold(Math.max(this.gold, lookedGold()));
    this.write(this.gold);
    const next = nextTrim(this.gold), current = trimFor(this.gold);
    const title = document.createElement('h2');
    title.textContent = t('Machine finish', 'Finition de la machine');
    const close = document.createElement('button');
    close.type = 'button'; close.className = 'jar-close'; close.textContent = '×';
    close.setAttribute('aria-label', t('Close', 'Fermer'));
    close.addEventListener('click', () => { this.open(false); this.button.focus(); });
    const goal = document.createElement('p'), far = document.createElement('b');
    // Past the last finish the line counts the campaign's own marbles: a marble before the number, never a thirteenth tile.
    const all = !next && this.gold >= this.most;
    far.textContent = next ? `${this.gold} / ${next.at}` : all ? `✓ ${this.gold}` : `${this.gold} / ${this.most}`;
    far.classList.toggle('all', !next);
    goal.append(far);
    goal.style.setProperty('--full', String(this.gold / (next?.at ?? this.most)));
    const grid = document.createElement('div');
    grid.className = 'jar-trims';
    grid.append(...TRIMS.map((entry) => {
      const earned = entry.at <= this.gold, choice = document.createElement('button');
      choice.type = 'button';
      choice.dataset['trim'] = entry.id;
      choice.setAttribute('aria-pressed', String(entry === current));
      choice.setAttribute('aria-disabled', String(!earned));
      choice.setAttribute('aria-label', earned ? entry.name : t(`${entry.name}, opens at ${entry.at} gold marbles`, `${entry.name}, à ${entry.at} billes d’or`));
      choice.style.setProperty('--rim', hex(entry.rim));
      choice.style.setProperty('--metal', hex(entry.gold));
      choice.style.setProperty('--joint', hex(entry.trim));
      const swatch = document.createElement('i'), label = document.createElement('span');
      label.textContent = earned ? entry.name : String(entry.at);
      choice.append(swatch, label);
      choice.addEventListener('click', () => {
        if (!earned) { sfx.blocked(); return; }
        chooseTrim(entry.id);
        sfx.landing(2);
        for (const other of grid.children) other.setAttribute('aria-pressed', String(other === choice));
      });
      return choice;
    }));
    this.sheet.setAttribute('aria-label', title.textContent);
    this.sheet.replaceChildren(title, close, goal, grid);
    close.focus({ preventScroll: true });
  }
}
