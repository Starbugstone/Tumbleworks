import type { Page } from '@playwright/test';
import { CAMPAIGN } from '../../src/campaign';
import { TUBE_BOARDS } from '../../src/puzzles/levels';
import type { App } from '../../src/view/App';
import { worldProgress } from '../../src/world/progression';
import old from '../fixtures/save-240-levels.json' with { type: 'json' };
import { FUNNEL_WITNESSES } from '../witnesses';
import { expect, picture, test } from '../fixtures/undrawn';

type GameWindow = Window & { tumbleworks: { app: App } };
const KEY = 'tumbleworks.progress.v1', VALLEY = 'tumbleworks.valley.v1';
const ids = CAMPAIGN.map((level) => level.id);
const filmKeys = (built: number): string[] => worldProgress(CAMPAIGN, new Set(ids.slice(0, built))).chapters.filter((chapter) => chapter.complete).map((chapter) => chapter.key);
const stored = (page: Page, key: string) => page.evaluate((key) => JSON.parse(localStorage.getItem(key)!) as Record<string, unknown>, key);
const state = (page: Page) => page.evaluate(() => (window as unknown as GameWindow).tumbleworks.app.debugState());

/** Opens the game on a stored save and reports every request that left the game's own server. */
async function open(page: Page, save: object, seen: readonly string[]): Promise<string[]> {
  const away: string[] = [];
  page.on('request', (request) => { const url = new URL(request.url()); if (url.protocol.startsWith('http') && url.host !== new URL(page.url()).host && page.url() !== 'about:blank') away.push(request.url()); });
  await page.addInitScript(({ KEY, VALLEY, save, seen }) => {
    if (localStorage.getItem(KEY)) return;
    localStorage.setItem(KEY, JSON.stringify(save));
    localStorage.setItem(VALLEY, JSON.stringify({ seen, chapter: seen.length - 1 }));
  }, { KEY, VALLEY, save, seen });
  await page.goto('/');
  await ready(page);
  return away;
}
async function ready(page: Page, screen = 'map'): Promise<void> {
  await expect(page.locator('#boot')).toBeHidden({ timeout: 120_000 });
  await expect(page.locator('body')).toHaveAttribute('data-screen', screen, { timeout: 30_000 });
  await expect(page.locator('#journey-transition')).toBeHidden();
}
/** Plays authored activations on the game's own clock, each once the board has come to rest. */
const win = (page: Page, taps: readonly string[]) => page.evaluate((taps) => {
  const { app } = (window as unknown as GameWindow).tumbleworks;
  app.manualClock = true;
  let next = 0;
  for (let tick = 0; tick < 24_000 && app['ending'] !== 'won'; tick++) {
    app.advance(1 / 60, false);
    const { busy, settling } = app.debugState();
    if (next < taps.length && !busy && !settling) app['activate'](taps[next++]!);
  }
  if (app['ending'] !== 'won') throw new Error(`The authored order did not win: ${JSON.stringify(app.debugState())}`);
  app['finishWin']('skip');
  app.manualClock = false;
}, taps);

test('a player who finished all 240 levels goes straight on to level 241 with everything they earned', async ({ page }) => {
  const completed = old.campaign as string[], best = Object.fromEntries(completed.map((id, index) => [id, 1 + index % 3]));
  const gold = Object.values(best).reduce((sum, count) => sum + count, 0);
  const away = await open(page, { completed, best, current: completed.at(-1), muted: true, trim: 'candy', poured: gold, looked: gold }, filmKeys(240));
  await expect(page.locator('.wv-heading h1')).toHaveText('Windward Ridge');
  await expect(page.locator('.jar')).toContainText(String(gold));
  await picture(page, { path: 'output/current/continuation/arrival.png' });

  await page.getByRole('button', { name: 'Play next level' }).tap();
  await ready(page, 'game');
  expect(await state(page)).toMatchObject({ levelIndex: 240, levelId: 'board-113' });
  await win(page, [...FUNNEL_WITNESSES['board-113']!].map((letter) => `supply${letter.charCodeAt(0) - 65}`));
  await page.reload();
  await ready(page);
  await page.getByRole('button', { name: 'Play next level' }).tap();
  await ready(page, 'game');
  expect(await state(page)).toMatchObject({ levelIndex: 241 });

  const after = await stored(page, KEY);
  expect(after['completed']).toEqual([...completed, 'board-113']);
  expect(after['best']).toMatchObject(best);
  expect(after['trim']).toBe('candy');
  expect((await stored(page, VALLEY))['seen']).toEqual(filmKeys(240));
  expect(away).toEqual([]);
});

test('level 300 places the last piece, plays the closing film and turns the map to gold', async ({ page }) => {
  const last = ids.at(-1)!, before = ids.slice(0, -1);
  const away = await open(page, { completed: before, muted: true, poured: before.length, looked: before.length }, filmKeys(270));
  await expect(page.locator('.wv-heading h1')).toHaveText('Starwatch Terrace');
  await page.getByRole('button', { name: 'Play next level' }).tap();
  await ready(page, 'game');
  expect(await state(page)).toMatchObject({ levelIndex: 299, levelId: last });
  await win(page, TUBE_BOARDS.find((board) => board.id === last)!.solution.flatMap(({ from, to }) => [`tube${from}`, `tube${to}`]));
  await page.getByRole('button', { name: 'Build', exact: true }).tap();
  await expect(page.locator('body')).toHaveAttribute('data-screen', 'film', { timeout: 60_000 });
  await expect(page.locator('html')).toHaveAttribute('data-village', 'starwatch-terrace');
  await expect(page.locator('#scene')).toHaveAttribute('data-world-film', 'ready', { timeout: 60_000 });
  await page.locator('#film-skip').tap();
  await ready(page);

  await expect(page.locator('.wv-heading h1')).toHaveText('Starwatch Terrace');
  await expect(page.locator('.wv-gold')).toContainText(/Gold \d+\/90/);
  await picture(page, { path: 'output/current/continuation/finished.png' });
  expect((await stored(page, VALLEY))['seen']).toEqual(filmKeys(300));
  await page.reload();
  await ready(page);
  await expect(page.locator('.wv-gold')).toBeVisible();
  await page.getByRole('button', { name: 'Islands', exact: true }).tap();
  // The overview shows a window of the valley around the island the player came from.
  await expect(page.locator('.wv-location[data-chapter="9"]')).toBeInViewport();
  await expect(page.locator('.wv-location[aria-disabled=true]')).toHaveCount(0);
  await picture(page, { path: 'output/current/continuation/islands.png' });
  expect(away).toEqual([]);
});
