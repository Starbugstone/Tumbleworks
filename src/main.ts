import { App } from './view/App';
import { locale } from './preferences';
import { WORKSHOP_LEVELS } from './workshop';
import { testing } from './breaks/preview';

export async function start() {
  const canvas = document.getElementById('scene');
  if (!(canvas instanceof HTMLCanvasElement)) throw new Error('Missing canvas');
  document.documentElement.lang = locale();
  // Players never download these: the file is asked for on a tester's host only.
  const trials = testing(location, import.meta.env.DEV) ? await import('./trials').then(({ TRIALS }) => TRIALS, () => undefined) : undefined;
  const app = await App.start(canvas, WORKSHOP_LEVELS, trials);
  if (import.meta.env.DEV) Object.assign(window, { tumbleworks: { app } });
  return app;
}
