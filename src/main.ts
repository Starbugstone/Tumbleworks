import { App } from './view/App';
import { locale } from './preferences';
import { WORKSHOP_LEVELS } from './workshop';
import { testing } from './breaks/preview';

export async function start() {
  const canvas = document.getElementById('scene');
  if (!(canvas instanceof HTMLCanvasElement)) throw new Error('Missing canvas');
  document.documentElement.lang = locale();
  // Players never download these: the files are asked for on a tester's host only, and one that is missing takes only itself away.
  const trials = !testing(location, import.meta.env.DEV) ? [] : (await Promise.allSettled([import('./trials'), import('./relay-trial')])).flatMap((file) => file.status === 'fulfilled' ? [file.value.TRIALS] : []);
  const app = await App.start(canvas, WORKSHOP_LEVELS, trials);
  if (import.meta.env.DEV) Object.assign(window, { tumbleworks: { app } });
  return app;
}
