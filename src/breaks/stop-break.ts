import type { Breaks } from 'playgama-consent';
import type { BreakChoice } from './choice';
import type { Pace } from './pace';
import { words } from './words';

/** The longest a player waits after "Show ad". */
export const PATIENCE_MS = 4000;
/** The panel ignores taps this long, so one meant for the map cannot land on it. */
const ARMING_MS = 400;
const NOTE_MS = 2500;

/** A window covers the game: no input, sound or drawing under it until it has gone. */
export type Cover = (on: boolean) => void;

/** Where the keyboard goes once a panel it was in has left. */
const focusPlay = (): void => document.querySelector<HTMLElement>('#world .wv-play')?.focus({ preventScroll: true });

/**
 * One finished stop's panel: the question, or the offer and what follows. Only a tap opens anything. `leave` ends it from
 * any state, and whatever arrives after that belongs to an older visit and is ignored.
 */
export class StopBreak {
  private panel: HTMLElement | null = null;
  private visit: AbortController | null = null;
  private kind: 'question' | 'offer' | 'note' = 'note';
  private timer = 0;
  private showing = false;
  /** Read out by screen readers, which announce a change to a status already on the page, not one that arrives with its words. */
  private readonly status = document.createElement('p');

  constructor(
    private readonly breaks: Breaks, private readonly choice: BreakChoice, private readonly pace: Pace,
    private readonly cover: Cover, private readonly parent: HTMLElement,
  ) {
    this.status.className = 'sr'; this.status.setAttribute('role', 'status');
    parent.append(this.status);
  }

  /** The building has risen and the map is still. */
  stopBuilt(stop: number): void {
    this.leave();
    if (document.hidden || !this.pace.past(stop)) return;
    if (this.choice.on) { if (this.pace.due()) this.offer(); }
    else if (this.choice.ask()) this.question();
  }

  /** The player moved on, or withdrew. An ad on screen goes too. */
  leave(): void {
    const visit = this.visit;
    this.visit = null;
    window.clearTimeout(this.timer);
    this.panel?.remove();
    this.panel = null;
    this.status.textContent = '';
    visit?.abort();
  }

  /** The tab went to the background: coming back never finds an offer. The question may wait. */
  hidden(): void { if (this.kind === 'offer' && !this.showing) this.leave(); }

  /** A touch anywhere else is the player going on, so the offer goes. */
  touched(target: EventTarget | null): void {
    if (this.kind === 'offer' && !this.showing && target instanceof Node && !this.panel?.contains(target)) this.leave();
  }

  /** Another tab answered. */
  check(): void {
    if (!this.visit) return;
    if (this.kind === 'offer' ? !this.choice.on : this.kind === 'question' && this.choice.on) this.leave();
  }

  private question(): void {
    const visit = this.open('question');
    this.fill(words.question, [
      [words.keepOff, () => { this.choice.refuse(); this.note(words.nowOff); }],
      [words.allow, () => {
        this.panel!.inert = true;
        void this.choice.allow(visit.signal).then(on => { if (this.visit === visit) this.note(on ? words.nowOn : words.nowOff); });
      }],
    ]);
  }

  private offer(): void {
    this.open('offer');
    this.fill(words.offer, [
      [words.notNow, () => { this.pace.decline(); this.dismiss(); }],
      [words.show, () => void this.request()],
    ]);
  }

  private async request(): Promise<void> {
    const visit = this.visit;
    if (!visit || !this.choice.on || !this.pace.begin()) { this.dismiss(); return; }
    this.fill(words.loading, [[words.cancel, () => this.dismiss()]]);
    // Its own signal: a late answer finds the request over, while the visit can still say so.
    const request = new AbortController();
    const end = (): void => request.abort();
    visit.signal.addEventListener('abort', end, { once: true });
    this.timer = window.setTimeout(end, PATIENCE_MS);
    const ad = await this.breaks.request({ signal: request.signal });
    if (this.visit !== visit) return;
    window.clearTimeout(this.timer);
    if (!ad || request.signal.aborted || document.hidden || !this.choice.on) {
      // A consent the platform no longer holds is a no here too, or Settings would go on saying On.
      if (!request.signal.aborted && this.breaks.consent !== 'granted') this.choice.refuse();
      this.note(words.none);
      return;
    }
    this.showing = true;
    this.cover(true);
    try { await ad.show(); }
    finally { this.showing = false; this.cover(false); }
    if (this.visit === visit) this.dismiss();
  }

  private open(kind: 'question' | 'offer'): AbortController {
    this.kind = kind;
    this.panel = document.createElement('section');
    this.panel.className = 'stop-break';
    this.panel.setAttribute('aria-labelledby', 'stop-break-title');
    const title = document.createElement('p');
    title.id = 'stop-break-title';
    this.panel.append(title, document.createElement('div'));
    this.panel.inert = true;
    this.parent.append(this.panel);
    this.timer = window.setTimeout(() => { if (this.panel) this.panel.inert = false; }, ARMING_MS);
    return (this.visit = new AbortController());
  }

  /** Same panel, new words: the keyboard stays in it if it was there. */
  private fill(title: string, buttons: readonly (readonly [label: string, action: () => void])[]): void {
    const panel = this.panel!;
    const held = panel.contains(document.activeElement);
    const [heading, answers] = panel.children as unknown as [HTMLElement, HTMLElement];
    heading.textContent = this.status.textContent = title;
    answers.replaceChildren(...buttons.map(([label, action]) => {
      const button = document.createElement('button');
      button.type = 'button'; button.textContent = label; button.addEventListener('click', action);
      return button;
    }));
    answers.hidden = !buttons.length;
    if (held) (answers.querySelector('button') ?? panel).focus({ preventScroll: true });
  }

  /** The last word, for a moment. */
  private note(text: string): void {
    // An inert panel or a closed window has already let go of the keyboard.
    const held = document.activeElement === document.body || (this.panel?.contains(document.activeElement) ?? false);
    this.kind = 'note';
    this.fill(text, []);
    if (held) focusPlay();
    this.timer = window.setTimeout(() => this.leave(), NOTE_MS);
  }

  private dismiss(): void {
    this.leave();
    focusPlay();
  }
}
