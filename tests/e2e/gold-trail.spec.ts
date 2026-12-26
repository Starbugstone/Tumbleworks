import { expect, test, type Page } from '@playwright/test';
import { CAMPAIGN } from '../../src/campaign';
import type { App } from '../../src/view/App';
import { LOOP_WITNESSES } from '../witnesses';

type GameWindow = Window & { tumbleworks: { app: App } };
const KEY = 'tumbleworks.progress.v1';
const ids = CAMPAIGN.map((level) => level.id), most = 3 * ids.length;

/** The map of a player who has built everything and holds three marbles everywhere, except where `best` says otherwise. */
async function map(page: Page, best: Record<string, number>, completed: readonly string[] = ids, french = false): Promise<void> {
  await page.addInitScript(({ key, completed, best, french }) => {
    if (localStorage.getItem(key)) return;
    localStorage.setItem(key, JSON.stringify({ completed, best, muted: true, poured: 3 * completed.length, looked: 3 * completed.length }));
    if (french) localStorage.setItem('tumbleworks.preferences.v1', JSON.stringify({ locale: 'fr', guides: [] }));
  }, { key: KEY, completed, best: { ...Object.fromEntries(completed.map((id) => [id, 3])), ...best }, french });
  await page.goto('/');
  await ready(page);
}
async function ready(page: Page): Promise<void> {
  await expect(page.locator('#boot')).toBeHidden({ timeout: 120_000 });
  await expect(page.locator('body')).toHaveAttribute('data-screen', 'map');
  await expect(page.locator('#journey-transition')).toBeHidden();
}
const island = async (page: Page, chapter: number): Promise<void> => {
  await page.evaluate((chapter) => {
    const { app } = (window as unknown as GameWindow).tumbleworks;
    app['showMap'](chapter);
  }, chapter);
  await ready(page);
};

test('a finished campaign offers the exact puzzle whose gold is missing, and comes back to its island', async ({ page }) => {
  await map(page, { 'loop-1': 2 });
  await island(page, 0);
  // Another island's film may still be waiting; a replay for gold must not start it.
  await page.evaluate(() => localStorage.setItem('tumbleworks.valley.v1', JSON.stringify({ ...JSON.parse(localStorage.getItem('tumbleworks.valley.v1')!), seen: [] })));
  await page.reload();
  await expect(page.locator('body')).toHaveAttribute('data-screen', 'film', { timeout: 120_000 });
  await expect(page.locator('#scene')).toHaveAttribute('data-world-film', 'ready', { timeout: 60_000 });
  await page.locator('#film-skip').tap();
  await ready(page);
  await island(page, 0);
  const gold = page.locator('.wv-gold');
  await expect(gold).toHaveText('▶  Gold 89/90');
  await expect(gold).toHaveAccessibleName(/^Replay for gold: Little Harbour, stop 1, Loop Sort, best 2 of 3\. 89 of 90 gold marbles/);
  await expect(page.getByRole('button', { name: 'Film · Watch your machine' })).toBeVisible();
  const box = (await gold.boundingBox())!;
  expect(box.height).toBeGreaterThanOrEqual(48);
  expect(await gold.evaluate((button) => button.scrollWidth <= button.clientWidth)).toBe(true);
  await page.screenshot({ path: 'output/current/gold-trail/map.png' });

  await gold.tap();
  await expect(page.locator('body')).toHaveAttribute('data-screen', 'game');
  await expect(page.locator('#journey-transition')).toBeHidden();
  await page.locator('#restart').tap(); // a second try keeps the way back
  await page.evaluate((lanes) => {
    const { app } = (window as unknown as GameWindow).tumbleworks;
    app.manualClock = true;
    document.getElementById('guide-skip')?.click();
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
    app['finishWin']('skip');
    app.manualClock = false;
  }, [...LOOP_WITNESSES['loop-1']!].map((letter) => letter.charCodeAt(0) - 65));
  await expect(page.locator('#win-next')).toHaveText('Back to village');
  await page.locator('#win-next').tap();
  await ready(page);

  // The last marble is in: the count moves to the island's name and the film has the row to itself.
  await expect(page.locator('.wv-heading h1')).toHaveText('Little Harbour');
  await expect(page.locator('.wv-heading p')).toContainText('Gold 90/90');
  await expect(gold).toHaveCount(0);
  await expect(page.getByRole('button', { name: '▶ Watch your machine' })).toBeVisible();
  await page.screenshot({ path: 'output/current/gold-trail/perfect.png' });
  await page.getByRole('button', { name: 'Islands', exact: true }).tap();
  await expect(page.locator('.wv-location[data-chapter="0"] .wv-island-check')).toHaveClass(/perfect/);
  await expect(page.locator('.wv-location[data-chapter="0"]')).toHaveAccessibleName(/90 of 90 gold marbles/);
  await page.screenshot({ path: 'output/current/gold-trail/islands.png' });
});

test('the gold button waits for the last stop, fits in French and stays quiet about the missing bonus', async ({ page }) => {
  await map(page, { 'tube-1': 1, 'board-1': 1 }, ids, true);
  await island(page, 0);
  const gold = page.locator('.wv-gold');
  await expect(gold).toHaveText('▶  Or 86/90');
  await page.screenshot({ path: 'output/current/gold-trail/map-fr.png' });
  await expect(gold).toHaveAccessibleName(/^Rejouer pour l’or : Le petit port, étape 1, Funnel Sort, record 1 sur 3\. 86 billes d’or sur 90/);
  expect(await gold.evaluate((button) => button.scrollWidth <= button.clientWidth)).toBe(true);
  // One unbuilt stop, and there is still a next level instead.
  await page.evaluate(({ key, completed }) => localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key)!), completed })), { key: KEY, completed: ids.slice(0, -1) });
  await page.reload();
  await ready(page);
  await island(page, 0);
  await expect(gold).toHaveCount(0);
  await expect(page.locator('.wv-play')).toHaveText('▶ Jouer le niveau suivant');
});

test('past the last finish the jar counts the marbles of the campaign', async ({ page }) => {
  await map(page, { 'loop-1': 2 });
  const jar = page.locator('.jar'), line = page.locator('.jar-sheet p');
  await expect(jar).toHaveAccessibleName(`Marble jar, ${most - 1} of ${most} gold marbles`);
  await jar.tap();
  await expect(line).toHaveText(`${most - 1} / ${most}`);
  await expect(page.locator('.jar-trims [data-trim]')).toHaveCount(12);
  await expect(page.locator('.jar-trims [aria-disabled=true]')).toHaveCount(0);
  await page.screenshot({ path: 'output/current/gold-trail/jar.png' });
});
