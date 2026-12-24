import type { Breaks, KeyValueStore } from 'playgama-consent';
import { PretendBreaks } from 'playgama-consent/pretend';
import { onLocaleChange } from '../preferences';
import { BreakChoice, CHOICE_KEY, GRANT_KEY } from './choice';
import { Pace } from './pace';
import { StopBreak, type Cover } from './stop-break';
import { words } from './words';
import './breaks.css';

/** Where the pretend consent window keeps its answer. A real platform keeps its own, on the ad host. */
export const CONSENT_KEY = 'tumbleworks.breaks.preview.consent';

/** The new building has this long to be looked at before anything else is said. */
const LOOK_SECONDS = 0.8;

export interface PreviewSettings {
  readonly outcome: 'fill' | 'none' | 'slow';
  /** For testers: every stop after the first may have one, without waiting. */
  readonly everyStop: boolean;
}

export function previewSettings(search: string): PreviewSettings {
  const query = new URLSearchParams(search), ad = query.get('ad');
  return { outcome: ad === 'none' || ad === 'slow' ? ad : 'fill', everyStop: query.get('pace') === 'every' };
}

/** What the game reports. Nothing it holds or saves depends on an answer. */
export interface StopBreaks {
  /** This page's own first win has just finished this stop, and its building is rising on the map. */
  built(stop: number): void;
  /** Time passed on the map. */
  rest(seconds: number, settled: boolean): void;
  /** The player moved on. The moment is lost for good. */
  leave(): void;
}

function browserStorage(): KeyValueStore | null {
  try { return window.localStorage; } catch { return null; }
}

/** The package's stand-in reports an answer kept or cleared even when the browser did neither. This one checks. */
export function pretendBreaks(storage: KeyValueStore | null, outcome: PreviewSettings['outcome'], yes: () => string | null, cover: Cover): Breaks {
  const breaks = new PretendBreaks({ yes, storage, key: CONSENT_KEY, outcome, words: words.pretend });
  const granted = (): boolean => {
    const mine = yes();
    try { return mine !== null && storage?.getItem(CONSENT_KEY) === `${mine} granted`; } catch { return false; }
  };
  return {
    get consent() { return breaks.consent === 'granted' && !granted() ? 'none' : breaks.consent; },
    confirm: async signal => {
      cover(true);
      try {
        const answer = await breaks.confirm(signal);
        return answer !== 'granted' || granted() ? answer : 'none';
      } finally { cover(false); }
    },
    request: async options => {
      const ad = await breaks.request(options);
      return granted() ? ad : null;
    },
    forget: async () => {
      await breaks.forget();
      try { return !storage || storage.getItem(CONSENT_KEY) === null; } catch { return false; }
    },
  };
}

/** The whole preview, with stand-ins that contact nobody. Real ads need the steps in docs/breaks.md first. */
export function createBreaks(cover: Cover, settings = previewSettings(location.search)): StopBreaks {
  const storage = browserStorage();
  let choice!: BreakChoice;
  const breaks = pretendBreaks(storage, settings.outcome, () => choice.yes(), cover);
  choice = new BreakChoice(storage, breaks);
  const stop = new StopBreak(breaks, choice, new Pace(storage, settings.everyStop), cover, document.getElementById('hud')!);
  let rising: { readonly stop: number; look: number } | null = null;
  const refresh = settingsRow(choice, () => stop.check());
  window.addEventListener('storage', event => {
    if (event.key !== null && event.key !== CHOICE_KEY && event.key !== GRANT_KEY) return;
    choice.check(); stop.check(); refresh();
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) { rising = null; stop.hidden(); } else { choice.check(); stop.check(); refresh(); } });
  // A hand on the map is busy, before the building stands too.
  document.addEventListener('pointerdown', event => { rising = null; stop.touched(event.target); }, { capture: true, passive: true });
  void choice.settle();
  return {
    // A win can finish celebrating in a tab nobody is looking at.
    built: index => { rising = document.hidden ? null : { stop: index, look: LOOK_SECONDS }; },
    rest: (seconds, settled) => {
      if (!rising || !settled || (rising.look -= seconds) > 0) return;
      const built = rising.stop;
      rising = null;
      stop.stopBuilt(built);
    },
    leave: () => { rising = null; stop.leave(); refresh(); },
  };
}

/** Settings: Off and On, beside the language. On opens the consent window like the first question does. */
function settingsRow(choice: BreakChoice, changed: () => void): () => void {
  const row = document.createElement('div');
  row.id = 'break-setting';
  const label = document.createElement('span'), answers = document.createElement('div'), note = document.createElement('small');
  label.id = 'break-setting-label'; answers.setAttribute('role', 'group'); answers.setAttribute('aria-labelledby', label.id);
  const button = (action: () => void): HTMLButtonElement => {
    const element = document.createElement('button');
    element.type = 'button'; element.addEventListener('click', action);
    return element;
  };
  const off = button(() => { choice.refuse(); changed(); refresh(); });
  const on = button(() => void choice.allow().then(() => { changed(); refresh(); }));
  answers.append(off, on); row.append(label, answers, note);
  const refresh = (): void => {
    label.textContent = words.title; off.textContent = words.off; on.textContent = words.on; note.textContent = words.preview;
    off.setAttribute('aria-pressed', String(!choice.on)); on.setAttribute('aria-pressed', String(choice.on));
  };
  refresh(); onLocaleChange(refresh);
  document.getElementById('language')!.after(row);
  return refresh;
}
