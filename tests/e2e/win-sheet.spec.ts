import { expect, test, type Page } from '@playwright/test';
import { CAMPAIGN } from '../../src/campaign';
import type { App } from '../../src/view/App';
import { LOOP_WITNESSES } from '../witnesses';

type GameWindow = Window & { tumbleworks: { app: App } };
const KEY = 'tumbleworks.progress.v1';

/** Opens a campaign level with its clock in the test's hands. */
async function open(page: Page, id: string, completed: readonly string[] = []): Promise<void> {
  await page.addInitScript(({ key, completed }) => { if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ completed, muted: true })); }, { key: KEY, completed });
  await page.goto(`/?try=${id}`);
  await page.waitForFunction(() => document.getElementById('boot')?.hidden && document.getElementById('journey-transition')?.hidden, undefined, { timeout: 90_000 });
  await page.evaluate(() => { const { app } = (window as unknown as GameWindow).tumbleworks; app.manualClock = true; document.getElementById('guide-skip')?.click(); });
}

/** Plays the authored order to the winning tick and stops the wall-clock deadline, so only `after` moves the sheet. */
async function win(page: Page, id: string): Promise<void> {
  await page.evaluate((lanes) => {
    const { app } = (window as unknown as GameWindow).tumbleworks;
    const rules = (app.runtime.game as unknown as { rules: { pending: number; canDrain(): boolean } }).rules;
    let next = 0;
    for (let tick = 0; tick < 12_000 && app['ending'] !== 'won'; tick++) {
      app.advance(1 / 60, false);
      if (next < lanes.length && rules.pending === 0 && !rules.canDrain()) {
        const before = app.runtime.game.actions.length;
        app['activate'](`lane${lanes[next]}`);
        if (app.runtime.game.actions.length > before) next++;
      }
    }
    if (app['ending'] !== 'won') throw new Error('The authored order did not win');
    clearTimeout(app['winTimer']);
  }, [...LOOP_WITNESSES[id]!].map((letter) => letter.charCodeAt(0) - 65));
}
const after = (page: Page, seconds: number): Promise<void> => page.evaluate((seconds) => {
  const { app } = (window as unknown as GameWindow).tumbleworks;
  app.advance(seconds - app['winElapsed']);
}, seconds);
const saved = (page: Page): Promise<{ completed: string[]; best?: Record<string, number> }> => page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), KEY);

test('the sheet rises, seats three marbles in turn, and Play next works from its first frame', async ({ page }) => {
  await open(page, 'loop-1', ['board-1']);
  await win(page, 'loop-1');
  const seated = page.locator('#win .socket.in');
  await after(page, 0.58);
  await expect(page.locator('#win')).toBeHidden();
  for (const [seconds, count] of [[0.61, 0], [0.77, 1], [0.95, 2], [1.13, 3]] as const) {
    await after(page, seconds);
    await expect(page.locator('#win')).toBeVisible();
    await expect(seated).toHaveCount(count);
  }
  expect((await saved(page)).best).toEqual({ 'loop-1': 3 });
  const box = (await page.locator('#win').boundingBox())!;
  expect(box.width).toBe(page.viewportSize()!.width - 24);
  await page.evaluate(() => (window as unknown as GameWindow).tumbleworks.app['loadBoard'](1));
  await win(page, 'loop-1');
  await after(page, 0.61);
  await expect(seated).toHaveCount(0);
  await page.getByRole('button', { name: 'Play next', exact: true }).tap();
  expect(await page.evaluate(() => (window as unknown as GameWindow).tumbleworks.app.debugState()['levelId'])).toBe('tube-1');
  await expect(page.locator('#win')).toBeHidden();
});

for (const surface of ['sheet', 'toy'] as const) test(`a tap on the ${surface} skips to the end state`, async ({ page }) => {
  await open(page, 'loop-1');
  await win(page, 'loop-1');
  await after(page, surface === 'sheet' ? 0.61 : 0.2);
  if (surface === 'sheet') await page.locator('#win .win-stop').tap(); else await page.touchscreen.tap(187, 250);
  await expect(page.locator('#win')).toHaveClass(/settled/);
  await expect(page.locator('#win .socket.in')).toHaveCount(3);
  await expect(page.locator('#win .fresh.done')).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Play next', exact: true })).toBeFocused();
});

test('a hint costs two marbles, a replay without it wins them back, and the best result stays', async ({ page }) => {
  await open(page, 'loop-1');
  await page.locator('#hint').tap();
  await win(page, 'loop-1');
  await page.touchscreen.tap(187, 250);
  await expect(page.getByRole('region', { name: /1 of 3 gold marbles\. Hint used\. Fullest load: \d+, target \d+/ })).toBeVisible();
  await expect(page.locator('#win .strike')).toBeVisible();
  await expect(page.locator('#win .socket.in')).toHaveCount(1);
  expect((await saved(page)).best).toBeUndefined();
  await page.getByRole('button', { name: 'Play this level again', exact: true }).tap();
  await expect(page.locator('#win')).toBeHidden();
  await win(page, 'loop-1');
  await page.touchscreen.tap(187, 250);
  await expect(page.locator('#win .socket.in')).toHaveCount(3);
  await page.locator('#win-replay').tap();
  await page.locator('#hint').tap();
  await win(page, 'loop-1');
  await page.touchscreen.tap(187, 250);
  await expect(page.locator('#win .socket.in')).toHaveCount(1);
  expect(await saved(page)).toMatchObject({ completed: ['loop-1'], best: { 'loop-1': 3 } });
  await page.locator('#levels-toggle').tap();
  await expect(page.getByRole('button', { name: 'Level 2: Loop Sort, completed, 3 of 3 gold marbles' }).locator('.on')).toHaveCount(3);
});

test('finishing a stop waits on Build, which survives a replay and then constructs on the map', async ({ page }) => {
  await open(page, 'loop-1', [CAMPAIGN[0]!.id, CAMPAIGN[2]!.id]);
  const construct = page.evaluate(() => new Promise<boolean>((resolve) => {
    const { world } = (window as unknown as { tumbleworks: { app: { world: { show(...args: unknown[]): void } } } }).tumbleworks.app;
    const show = world.show.bind(world);
    world.show = (...args) => { resolve(args[2] === true); show(...args); };
  }));
  await win(page, 'loop-1');
  await page.touchscreen.tap(187, 250);
  await expect(page.locator('#win-pips .done')).toHaveCount(3);
  await page.locator('#win-replay').tap();
  await win(page, 'loop-1');
  await page.touchscreen.tap(187, 250);
  await expect(page.locator('body')).toHaveAttribute('data-screen', 'game');
  await page.getByRole('button', { name: 'Build', exact: true }).tap();
  await expect(page.locator('body')).toHaveAttribute('data-screen', 'map');
  await expect(page.locator('.map-stop[data-round="0"]')).toHaveAttribute('data-status', 'built');
  expect(await construct).toBe(true);
});

test('reduced motion waits for the full hold and shows a still sheet', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page, 'loop-1');
  await win(page, 'loop-1');
  await after(page, 1.2);
  await expect(page.locator('#win')).toBeHidden();
  await page.evaluate(() => (window as unknown as GameWindow).tumbleworks.app['finishWin']('timeout'));
  await expect(page.locator('#win')).toHaveClass(/settled/);
  expect(await page.locator('#win').evaluate((element) => element.getAnimations({ subtree: true }).length)).toBe(0);
});

test('a win in a hidden tab is already at rest when the player comes back', async ({ page }) => {
  await open(page, 'loop-1');
  await win(page, 'loop-1');
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    document.dispatchEvent(new Event('visibilitychange'));
    (window as unknown as GameWindow).tumbleworks.app['finishWin']('timeout');
  });
  await expect(page.locator('#win')).toHaveClass(/settled/);
  await expect(page.locator('#win .socket.in')).toHaveCount(3);
});

test('close finishes build a combo in the counter pill, which drains, and undo clears it', async ({ page }) => {
  await open(page, 'loop-1');
  const load = page.locator('#load');
  const finish = (): Promise<void> => page.evaluate(() => { const { app } = (window as unknown as GameWindow).tumbleworks; app['feedback']([{ type: 'match' }]); app['refresh'](); });
  const run = (ticks: number): Promise<void> => page.evaluate((ticks) => { const { app } = (window as unknown as GameWindow).tumbleworks; for (let i = 0; i < ticks; i++) app.advance(1 / 60, false); }, ticks);
  const text = await load.textContent();
  await finish();
  await expect(load).not.toHaveAttribute('data-combo');
  await run(120); await finish();
  await expect(load).toHaveAttribute('data-combo', '2');
  await run(60);
  expect(Number(await load.evaluate((element) => element.style.getPropertyValue('--combo-left')))).toBeCloseTo(0.75, 1);
  for (let link = 0; link < 4; link++) await finish();
  await expect(load).toHaveAttribute('data-more', 'x6');
  expect(await load.textContent()).toBe(text);
  const pill = (await load.boundingBox())!, level = (await page.locator('#levels-toggle').boundingBox())!;
  expect(pill.x).toBeGreaterThan(level.x + level.width);
  await run(250);
  await expect(load).not.toHaveAttribute('data-combo');
  await finish(); await finish();
  await expect(load).toHaveAttribute('data-combo', '2');
  await page.evaluate(() => { const { app } = (window as unknown as GameWindow).tumbleworks; app['activate']('lane0'); app['undo'](); });
  await expect(load).not.toHaveAttribute('data-combo');
});
