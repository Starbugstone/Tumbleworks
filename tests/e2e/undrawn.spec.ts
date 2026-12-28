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

/** The other specs rely on this fixture for their pictures: a blank or flattering one would be evidence of nothing. */
for (const screen of ['map', 'board', 'board with the finishing pass']) test(`a screenshot shows the last frame the game drew, and only that: ${screen}`, async ({ page }) => {
  await page.addInitScript((completed) => localStorage.setItem('tumbleworks.progress.v1', JSON.stringify({ completed, muted: true })), [CAMPAIGN[0]!.id]);
  await page.goto(screen.includes('pass') ? '/?fx=1' : '/');
  await expect(page.locator('#boot')).toBeHidden({ timeout: 90_000 });
  if (screen !== 'map') await enterGame(page);
  await page.evaluate(() => { (window as unknown as Game).tumbleworks.app.manualClock = true; });
  expect(await page.evaluate(() => Boolean((window as unknown as Game).tumbleworks.app['stage']['finish']))).toBe(screen.includes('pass'));

  await draw(page);
  const empty = await asIs(page), picture = await page.screenshot();
  expect(await different(page, empty, picture), 'nothing was on the canvas before').toBeGreaterThan(100_000);
  await draw(page, true);
  expect(await different(page, await asIs(page), picture), 'the picture is what the game draws').toBe(0);

  // The game changes and never asks for the frame: a player goes on seeing the old one.
  await page.evaluate(() => {
    const { app } = (window as unknown as Game).tumbleworks, stage = app['stage'], render = stage.draw;
    // Everything the next frame shows is gone from it.
    stage.draw = (scene, camera) => { for (const child of scene.children) child.visible = false; stage.draw = render; stage.draw(scene, camera); };
  });
  expect(await different(page, await page.screenshot(), picture), 'a frame nobody asked for stays missing').toBe(0);
  await draw(page);
  expect(await different(page, await page.screenshot(), picture), 'and arrives once the game draws').toBeGreaterThan(20_000);
});
