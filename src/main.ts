import { GAME_NAMES } from './gameplays/names';
import { App } from './view/App';
import { locale } from './preferences';
import { WORKSHOP_LEVELS } from './workshop';
import { testing } from './breaks/preview';

export async function start() {
  const canvas = document.getElementById('scene');
  if (!(canvas instanceof HTMLCanvasElement)) throw new Error('Missing canvas');
  document.documentElement.lang = locale();
  // Players never download these: the files are asked for on a tester's host only, and a missing one takes only itself away.
  const [first, relay] = testing(location, import.meta.env.DEV) ? await Promise.all([import('./trials').catch(() => null), import('./relay-trial').catch(() => null)]) : [];
  const trials = first ? [first.TRIALS, ...relay ? [first.trialCards(GAME_NAMES.relay, relay.LEVELS)] : []] : [];
  const app = await App.start(canvas, WORKSHOP_LEVELS, trials);
  if (import.meta.env.DEV) Object.assign(window, { tumbleworks: { app } });
  return app;
}
