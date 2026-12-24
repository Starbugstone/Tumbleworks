import { StoredPreference, type Breaks, type KeyValueStore } from 'playgama-consent';

const DAY = 24 * 60 * 60 * 1000;
/** Raise when the notice changes what a player agrees to: earlier answers stop counting. */
const NOTICE = 1;
/** `preview` keeps a tester's answers from ever counting for real ads. None of these keys belongs to the save. */
export const CHOICE_KEY = 'tumbleworks.breaks.preview.choice';
export const GRANT_KEY = 'tumbleworks.breaks.preview.grant';

/** True only when the value can be read back, so nothing relies on a browser that drops writes. */
export function stored(storage: KeyValueStore | null, key: string, value: string): boolean {
  try {
    storage?.setItem(key, value);
    return storage?.getItem(key) === value;
  } catch { return false; }
}

function remove(storage: KeyValueStore | null, key: string): void {
  try { storage?.removeItem(key); } catch { /* Blocked: nothing can be read back either. */ }
}

const read = (storage: KeyValueStore | null, key: string): string | null => {
  try { return storage?.getItem(key) ?? null; } catch { return null; }
};

/**
 * Two answers, both needed: the game's own question, which is only a preference, and the consent platform's window. Ads
 * are on while this browser holds both for the same yes. A reload in the middle, another tab's no, or storage that
 * fails therefore all mean off.
 */
export class BreakChoice {
  private readonly preference: StoredPreference;
  private confirming: { readonly yes: string; readonly window: AbortController } | null = null;
  private clearing = false;

  constructor(private readonly storage: KeyValueStore | null, private readonly breaks: Breaks, now?: () => number) {
    this.preference = new StoredPreference({ storage, key: CHOICE_KEY, notice: NOTICE, lastsMs: { granted: 180 * DAY, denied: Infinity }, ...(now && { now }) });
  }

  /** Names the yes in force, for the platform. */
  readonly yes = (): string | null => this.preference.yes();

  get on(): boolean {
    const yes = this.yes();
    return yes !== null && read(this.storage, GRANT_KEY) === yes;
  }

  /** The game asks once. The question counts as a no from the moment it shows; false when even that cannot be kept. */
  ask(): boolean {
    const answer = (): string | undefined => this.preference.answer?.choice;
    return !answer() && this.preference.choose('denied') && answer() === 'denied';
  }

  /** Opens the consent window. A yes already in force stays as it is, with its first date. */
  async allow(signal?: AbortSignal): Promise<boolean> {
    if (this.on) return true;
    const before = this.yes();
    const kept = this.preference.choose('granted'), yes = this.yes();
    // A write the browser dropped leaves the old yes, or none.
    if (!kept || yes === null || yes === before) return this.refuse();
    const window = new AbortController();
    const leave = (): void => window.abort();
    signal?.addEventListener('abort', leave, { once: true });
    if (signal?.aborted) leave();
    this.confirming = { yes, window };
    const consent = await this.breaks.confirm(window.signal);
    signal?.removeEventListener('abort', leave);
    if (this.confirming?.yes === yes) this.confirming = null;
    // Answered again meanwhile, here or in another tab: that answer stands.
    if (this.preference.yes() !== yes) return this.on;
    return consent === 'granted' && !window.signal.aborted && stored(this.storage, GRANT_KEY, yes) ? true : this.refuse();
  }

  /** Off at once, in a browser that takes no more writes too. */
  refuse(): false {
    this.preference.choose('denied');
    remove(this.storage, GRANT_KEY);
    if (this.yes() !== null) {
      // The no was dropped, and with it the note that the platform still holds something.
      remove(this.storage, CHOICE_KEY);
      void this.breaks.forget();
    }
    this.check();
    void this.settle();
    return false;
  }

  /** Another tab may have answered: a consent window for an older yes closes. */
  check(): void {
    if (this.confirming && this.preference.yes() !== this.confirming.yes) this.confirming.window.abort();
  }

  /** Clears what an earlier yes left with the platform, again on a later visit if that fails. */
  async settle(): Promise<void> {
    if (this.clearing || !this.preference.leftovers) return;
    this.clearing = true;
    if (await this.breaks.forget()) this.preference.cleared();
    this.clearing = false;
  }
}
