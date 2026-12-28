import type { Page } from '@playwright/test';
import { CAMPAIGN } from '../../src/campaign';
import { enterGame } from '../fixtures/picker';
import { expect, test, type Undrawn } from '../fixtures/undrawn';

type Game = Undrawn & { tumbleworks: { app: import('../../src/view/App').App } };

// One device pixel for each of the page's is enough of a picture. A still map: only what these tests do changes it.
test.use({ deviceScaleFactor: 1, contextOptions: { reducedMotion: 'reduce' } });

/** The game draws one frame, as it would after a change. */
const draw = (page: Page, seen = false) => page.evaluate((seen) => {
  const view = window as unknown as Game, { app } = view.tumbleworks;
  view.canvasDrawn = seen;
  app['redraw'] = app['world']['dirty'] = true;
  app.advance(0);
  view.canvasDrawn = false;
}, seen);
/** The page as it stands, without the fixture's help. */
const asIs = (page: Page) => page.locator('body').screenshot();
/** How many pixels of the canvas area differ between two pictures by more than a rounding step. */
const different = (page: Page, a: Buffer, b: Buffer) => page.evaluate(async (pictures) => {
  const [a, b] = await Promise.all(pictures.map(async (data) => {
    const image = new Image(), context = document.createElement('canvas').getContext('2d')!;
    image.src = `data:image/png;base64,${data}`;
    await image.decode();
    context.canvas.width = image.width; context.canvas.height = image.height;
    context.drawImage(image, 0, 0);
    return context.getImageData(0, 0, image.width, image.height).data;
  }));
  let count = Math.abs(a!.length - b!.length);
  for (let i = 0; i < a!.length; i += 4) if ([0, 1, 2].some((channel) => Math.abs(a![i + channel]! - b![i + channel]!) > 2)) count++;
  return count;
}, [a.toString('base64'), b.toString('base64')]);

/** Everything the next frame would show is gone from it. */
const clearOut = (page: Page) => page.evaluate(() => {
  const { app } = (window as unknown as Game).tumbleworks, stage = app['stage'], render = stage.draw;
  stage.draw = (scene, camera) => { for (const child of scene.children) child.visible = false; stage.draw = render; stage.draw(scene, camera); };
});
/** One frame in which the game changes everything and does all its work but the draws to the canvas. */
const interrupted = (page: Page) => page.evaluate(() => {
  const { app } = (window as unknown as Game).tumbleworks, stage = app['stage'], gl = stage.renderer.getContext() as WebGL2RenderingContext;
  const draw = stage.draw, names = ['clear', 'drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced'] as const;
  stage.draw = (scene, camera) => {
    const shown = scene.children.filter((child) => child.visible && !('isLight' in child));
    for (const child of shown) child.visible = false;
    for (const name of names) {
      const run = gl[name] as (...args: unknown[]) => void;
      Object.assign(gl, { [name]: (...args: unknown[]) => { if (gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING)) run.apply(gl, args); } });
    }
    draw.call(stage, scene, camera);
    for (const name of names) delete (gl as Partial<WebGL2RenderingContext>)[name];
    for (const child of shown) child.visible = true;
  };
  app['redraw'] = app['world']['dirty'] = true;
  app.advance(0);
  stage.draw = draw;
});
const open = async (page: Page, screen: string) => {
  await page.addInitScript((completed) => localStorage.setItem('tumbleworks.progress.v1', JSON.stringify({ completed, muted: true })), [CAMPAIGN[0]!.id]);
  await page.goto(screen.includes('pass') ? '/?fx=1' : '/');
  await expect(page.locator('#boot')).toBeHidden({ timeout: 90_000 });
  if (screen !== 'map') await enterGame(page);
  await page.evaluate(() => { (window as unknown as Game).tumbleworks.app.manualClock = true; });
  // Only the canvas is compared: the instructions over it leave by themselves after a few seconds.
  await page.addStyleTag({ content: 'body * { visibility: hidden !important; } #scene { visibility: visible !important; }' });
  expect(await page.evaluate(() => Boolean((window as unknown as Game).tumbleworks.app['stage']['finish']))).toBe(screen.includes('pass'));
};

/** The other specs rely on this fixture for their pictures: a blank or flattering one would be evidence of nothing. */
for (const screen of ['map', 'board']) test(`a screenshot shows the last frame the game drew, and only that: ${screen}`, async ({ page }) => {
  await open(page, screen);
  await draw(page); // the first frame of a scene is always drawn
  await draw(page, true);
  const drawn = await asIs(page), picture = await page.screenshot();
  expect(await different(page, drawn, picture), 'the picture is what the game draws').toBe(0);

  // The game changes and never asks for the frame: a player goes on seeing the old one.
  await clearOut(page);
  expect(await different(page, await page.screenshot(), picture), 'a frame nobody asked for stays missing').toBe(0);
  await draw(page);
  expect(await different(page, await asIs(page), picture), 'the new frame is left out of the canvas').toBe(0);
  expect(await different(page, await page.screenshot(), picture), 'and is in the picture').toBeGreaterThan(20_000);
});

test('no screenshot is taken once the game has changed what its last frame was drawn from', async ({ page }) => {
  await open(page, 'board');
  await draw(page);
  await draw(page);
  await page.screenshot();
  // The shadows are drawn afresh and the marbles' places sent to the graphics card, then the canvas is not drawn.
  await interrupted(page);
  await expect(page.screenshot()).rejects.toThrow('has not drawn another');
  await draw(page);
  await page.screenshot();
});

test('with the finishing pass the canvas is drawn as for a player, whatever the pass has rendered since', async ({ page }) => {
  await open(page, 'board with the finishing pass');
  await draw(page);
  const picture = await asIs(page);
  expect(await different(page, picture, await page.screenshot()), 'nothing is replayed').toBe(0);
  // The pass renders the changed scene into its texture, and its last draw, to the canvas, never comes.
  await interrupted(page);
  expect(await different(page, await asIs(page), picture), 'the canvas has not changed').toBe(0);
  expect(await different(page, await page.screenshot(), picture), 'nor has the screenshot').toBe(0);
  await clearOut(page);
  await draw(page);
  expect(await different(page, await page.screenshot(), picture), 'and does once the pass is drawn').toBeGreaterThan(20_000);
});

test('after a lost context the canvas is drawn as for a player', async ({ page }) => {
  await open(page, 'board');
  await draw(page);
  await draw(page);
  await page.screenshot();
  await page.evaluate(async () => {
    const view = window as unknown as Game, { canvas, renderer } = view.tumbleworks.app['stage'], context = renderer.getContext().getExtension('WEBGL_lose_context')!;
    const lost = new Promise((resolve) => canvas.addEventListener('webglcontextlost', resolve, { once: true }));
    context.loseContext();
    await lost;
    const back = new Promise((resolve) => canvas.addEventListener('webglcontextrestored', resolve, { once: true }));
    setTimeout(() => context.restoreContext());
    await back;
  });
  const gone = await asIs(page);
  expect(await different(page, await page.screenshot(), gone), 'no frame from before comes back').toBe(0);
  await draw(page);
  const picture = await asIs(page);
  expect(await different(page, picture, gone), 'the game draws again').toBeGreaterThan(100_000);
  expect(await different(page, await page.screenshot(), picture), 'and that is the picture').toBe(0);
  expect(await page.evaluate(() => (window as unknown as Game).tumbleworks.app['stage'].renderer.getContext().getError())).toBe(0);
});
