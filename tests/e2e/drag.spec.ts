import type { Page } from '@playwright/test';
import type { App } from '../../src/view/App';
import { CAMPAIGN } from '../../src/campaign';
import { chooseLevel } from '../fixtures/picker';
import { expect, test } from '../fixtures/undrawn';

type GameWindow = Window & { tumbleworks: { app: App } };
const state = (page: Page) => page.evaluate(() => (window as unknown as GameWindow).tumbleworks.app.debugState());
async function drag(page: Page, from: string, to: string | null, cancel = false) {
  const points = await page.evaluate(() => (window as unknown as GameWindow).tumbleworks.app.debugTargets());
  const start = points[from]!;
  const end = to ? points[to]! : { x: 5, y: 190 };
  const session = await page.context().newCDPSession(page);
  await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: start.x, y: start.y }] });
  for (let step = 1; step <= 8; step++) await session.send('Input.dispatchTouchEvent', {
    type: 'touchMove', touchPoints: [{ x: start.x + (end.x - start.x) * step / 8, y: start.y + (end.y - start.y) * step / 8 }],
  });
  await session.send('Input.dispatchTouchEvent', { type: cancel ? 'touchCancel' : 'touchEnd', touchPoints: [] });
  await session.detach();
}
test('touch dragging transfers a whole top group quickly and cancellation changes nothing', async ({ page }) => {
  await page.goto('/');
  await page.waitForFunction(() => Boolean((window as unknown as Partial<GameWindow>).tumbleworks?.app?.runtime));
  await chooseLevel(page, CAMPAIGN.findIndex((level) => level.id === 'tube-1'));
  await page.evaluate(() => { (window as unknown as GameWindow).tumbleworks.app.manualClock = true; });
  const before = await state(page);
  await drag(page, 'tube0', 'tube3', true);
  expect(await state(page)).toEqual(before);
  await drag(page, 'tube0', null);
  expect(await state(page)).toEqual(before);
  await drag(page, 'tube0', 'tube1'); // wrong top pattern
  expect(await state(page)).toEqual(before);
  await drag(page, 'tube0', 'tube3');
  expect(await state(page)).toMatchObject({ moves: 1, tubes: [['red', 'red'], ['blue', 'blue', 'green', 'green'], ['green', 'green', 'red', 'red'], ['blue', 'blue'], []] });
  await page.evaluate(() => {
    const app = (window as unknown as GameWindow).tumbleworks.app;
    for (let i = 0; i < 35; i++) app.advance(1 / 60, false);
    app.advance(0);
  });
  expect((await state(page)).busy).toBe(false);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  expect(await state(page)).toEqual(before);
});

test('dragging from the hinted tube plays the move and dismisses the hint, as a tap does', async ({ page }) => {
  await page.goto('/');
  await page.waitForFunction(() => Boolean((window as unknown as Partial<GameWindow>).tumbleworks?.app?.runtime));
  await chooseLevel(page, CAMPAIGN.findIndex((level) => level.id === 'tube-1'));
  await page.evaluate(() => {
    (window as unknown as GameWindow).tumbleworks.app.manualClock = true;
    // Software rendering can outlast the hint's own timeouts, which would hide the ring whatever the drag did.
    window.setTimeout = (() => 0) as unknown as typeof window.setTimeout;
  });
  const hint = page.getByRole('button', { name: 'Hint', exact: true });
  const ring = page.locator('#focus-ring');
  const message = page.locator('#message');

  await hint.click();
  await expect(ring).toBeVisible();
  await expect(message).toBeVisible();
  const before = await state(page);
  await drag(page, 'tube0', 'tube3', true);
  expect(await state(page)).toEqual(before);

  await hint.click();
  await expect(ring).toBeVisible();
  await drag(page, 'tube0', 'tube3');
  expect((await state(page)).moves).toBe(1);
  await expect(ring).toBeHidden();
  await expect(message).toBeHidden();
});

test('a hint asked for while a group is in the hand goes with the drop, with Undo and with Restart', async ({ page }) => {
  await page.goto('/');
  await page.waitForFunction(() => Boolean((window as unknown as Partial<GameWindow>).tumbleworks?.app?.runtime));
  await chooseLevel(page, CAMPAIGN.findIndex((level) => level.id === 'tube-1'));
  await page.evaluate(() => {
    (window as unknown as GameWindow).tumbleworks.app.manualClock = true;
    window.setTimeout = (() => 0) as unknown as typeof window.setTimeout;
  });
  const ring = page.locator('#focus-ring'), message = page.locator('#message'), points = await page.evaluate(() => (window as unknown as GameWindow).tumbleworks.app.debugTargets());
  const session = await page.context().newCDPSession(page), finger = (type: 'touchStart' | 'touchMove' | 'touchEnd', at?: { x: number; y: number }) => session.send('Input.dispatchTouchEvent', { type, touchPoints: at ? [at] : [] });
  const shown = async () => { await expect(ring).toBeVisible(); await expect(message).toBeVisible(); }, gone = async () => { await expect(ring).toBeHidden(); await expect(message).toBeHidden(); };
  const a = points['tube0']!, b = points['tube3']!;
  await finger('touchStart', a);
  for (let step = 1; step <= 4; step++) await finger('touchMove', { x: a.x + (b.x - a.x) * step / 4, y: a.y + (b.y - a.y) * step / 4 });
  await page.keyboard.press('h');
  await shown();
  await finger('touchEnd');
  expect((await state(page)).moves).toBe(1);
  await gone();
  for (const button of ['Undo', 'Restart']) {
    await page.keyboard.press('h');
    await shown();
    await page.getByRole('button', { name: button, exact: true }).click();
    await gone();
  }
});
