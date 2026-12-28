import { CAMPAIGN } from '../../src/campaign';
import { enterGame } from '../fixtures/picker';
import { expect, test } from '../fixtures/undrawn';

// Two full pictures: one device pixel for each of the page's is enough of both.
test.use({ deviceScaleFactor: 1 });

/** The other specs rely on this fixture for their pictures: a blank one would be evidence of nothing. */
test('nothing lands on the canvas until a screenshot asks for it, on the map and on a board', async ({ page }) => {
  const seen = () => page.evaluate(() => {
    const canvas = document.querySelector<HTMLCanvasElement>('#scene')!, small = document.createElement('canvas').getContext('2d')!;
    const { app } = (window as unknown as { tumbleworks: { app: import('../../src/view/App').App } }).tumbleworks;
    app['redraw'] = app['world']['dirty'] = true;
    app.advance(0);
    small.drawImage(canvas, 0, 0, 40, 40);
    return new Set(new Uint32Array(small.getImageData(0, 0, 40, 40).data.buffer)).size;
  });
  await page.addInitScript((completed) => localStorage.setItem('tumbleworks.progress.v1', JSON.stringify({ completed, muted: true })), [CAMPAIGN[0]!.id]);
  await page.goto('/');
  await expect(page.locator('#boot')).toBeHidden({ timeout: 90_000 });
  for (const screen of ['map', 'board']) {
    if (screen === 'board') await enterGame(page);
    const clip = { x: 60, y: 180, width: 250, height: 250 };
    expect(await seen(), `${screen}: one colour`).toBe(1);
    expect((await page.screenshot({ clip })).length, `${screen}: a full picture`).toBeGreaterThan(20_000);
    expect(await seen(), `${screen}: and one colour again`).toBe(1);
  }
});
