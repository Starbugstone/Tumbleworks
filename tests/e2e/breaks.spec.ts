import type { Page } from '@playwright/test';
import { CAMPAIGN } from '../../src/campaign';
import { TUBE_BOARDS } from '../../src/puzzles/levels';
import type { App } from '../../src/view/App';
import { openMenuSettings } from '../fixtures/picker';
import { DESKTOP } from '../fixtures/viewports';
import { expect, test } from '../fixtures/undrawn';

type GameWindow = Window & { tumbleworks: { app: App } };
// Several whole stops are played by touch: over two minutes each on an ordinary runner, twice that on a slow one.
test.describe.configure({ timeout: 480_000 });
// Layout is in CSS pixels, so the software renderer need not draw 2.6 device pixels for each.
test.use({ deviceScaleFactor: 1 });
const PROGRESS = 'tumbleworks.progress.v1';
const OURS = 'tumbleworks.breaks.preview.';
const SHOTS = 'output/current/breaks';
const SOLUTIONS = Object.fromEntries(TUBE_BOARDS.map(board => [board.id, board.solution]));
/** Every board that ends a stop here, and the levels won before it. Each is sorted once by finger, below; only then may the tests about ads be quick with it. */
const BOARDS: Record<string, number> = { 'tube-32': 8, 'tube-38': 11, 'tube-39': 14, 'tube-40': 17, 'tube-41': 20, 'tube-44': 29 };

const panel = (page: Page) => page.locator('.stop-break');
const consent = (page: Page) => page.locator('#pretend-consent');
const ad = (page: Page) => page.locator('#pretend-break');
const play = (page: Page) => page.locator('#world .wv-play');
const app = (page: Page) => page.evaluate(() => {
  const { app } = (window as unknown as GameWindow).tumbleworks;
  return { ...app.debugState(), points: app.debugTargets() } as Record<string, unknown> & { points: Record<string, { x: number; y: number }> };
});

/** Every address the page asked for outside the game. */
const outside = new WeakMap<Page, string[]>();
test.beforeEach(({ page, baseURL }) => {
  const seen: string[] = [];
  outside.set(page, seen);
  page.on('request', request => { const url = new URL(request.url()); if (/^(http|ws)/.test(url.protocol) && url.host !== new URL(baseURL!).host) seen.push(url.href); });
});
test.afterEach(({ page }) => expect(outside.get(page), 'the preview contacts nobody').toEqual([]));

async function open(page: Page, query: string, completed: number, locale = 'en'): Promise<void> {
  await page.addInitScript(([key, ids, locale]) => {
    if (localStorage.getItem(key)) return;
    localStorage.setItem(key, JSON.stringify({ completed: ids, muted: false, current: null }));
    localStorage.setItem('tumbleworks.preferences.v1', JSON.stringify({ locale, guides: [] }));
  }, [PROGRESS, CAMPAIGN.slice(0, completed).map(level => level.id), locale] as const);
  await page.goto(`/${query}`);
  await settled(page);
}
async function settled(page: Page): Promise<void> {
  await expect(page.locator('#boot')).toBeHidden({ timeout: 120_000 });
  await expect(page.locator('canvas[data-world-scene="ready"]')).toBeVisible({ timeout: 120_000 });
  await expect(page.locator('#journey-transition')).toBeHidden();
}
/** Longer than an offer takes to appear on a map at rest. */
async function rested(page: Page): Promise<void> {
  await settled(page);
  await expect.poll(() => page.evaluate(() => (window as unknown as GameWindow).tumbleworks.app['world'].settled), { timeout: 60_000 }).toBe(true);
  await page.waitForTimeout(2000);
}
/** From the map into the stop's last puzzle, its winning touch and Build. */
async function finishStop(page: Page): Promise<void> {
  await play(page).tap();
  await playTube(page);
  await page.locator('#win-next').tap({ timeout: 30_000 });
  await expect.poll(async () => (await app(page)).screen, { timeout: 30_000 }).not.toBe('game');
}
/** The ads care about the win, not about the sorting: a finger makes the last move, the rest are put in at once. */
async function playTube(page: Page, by: 'finger' | 'last move' = 'last move'): Promise<void> {
  await expect.poll(async () => { const now = await app(page); return now.screen === 'game' && now.kind === 'tube' && !now.busy; }, { timeout: 60_000 }).toBe(true);
  await expect(page.locator('#journey-transition')).toBeHidden();
  const board = String((await app(page)).levelId), moves = SOLUTIONS[board]!, quick = by === 'finger' ? 0 : moves.length - 1;
  expect(Object.keys(BOARDS), 'a finger sorts this board too').toContain(board);
  await page.evaluate((moves) => {
    const { app } = (window as unknown as GameWindow).tumbleworks;
    for (const { from, to } of moves) {
      app['activate'](`tube${from}`); app['activate'](`tube${to}`);
      for (let tick = 0; tick < 90; tick++) app.advance(1 / 60, false);
    }
  }, moves.slice(0, quick));
  for (const { from, to } of moves.slice(quick)) {
    const { points } = await app(page);
    for (const tube of [from, to]) await page.touchscreen.tap(points[`tube${tube}`]!.x, points[`tube${tube}`]!.y);
    await expect.poll(async () => (await app(page)).busy, { timeout: 20_000 }).toBe(false);
  }
  await expect.poll(async () => (await app(page)).status, { timeout: 20_000 }).toBe('won');
}
async function closeMenu(page: Page): Promise<void> {
  await page.locator('#menu-close').click();
  await expect(page.locator('#levels')).toBeHidden();
}
const saved = (page: Page) => page.evaluate(ours => ({
  progress: JSON.parse(localStorage.getItem('tumbleworks.progress.v1')!) as { completed: string[]; current: string | null },
  ours: Object.keys(localStorage).filter(key => key.startsWith(ours)).map(key => key.slice(ours.length)).sort(),
}), OURS);

for (const [board, completed] of Object.entries(BOARDS)) test(`fingers sort ${board} from the first tap to the last`, async ({ page }) => {
  await open(page, '', completed);
  await play(page).tap();
  await playTube(page, 'finger');
  expect((await app(page)).levelId).toBe(board);
  expect((await saved(page)).progress.completed).toContain(board);
});

test('without the preview a finished stop is as it always was', async ({ page }) => {
  const scripts: string[] = [];
  page.on('request', request => scripts.push(request.url()));
  await open(page, '', 11);
  await finishStop(page);
  await rested(page);
  await expect(panel(page)).toHaveCount(0);
  await expect(page.locator('#break-setting')).toHaveCount(0);
  expect((await saved(page)).ours).toEqual([]);
  expect(scripts.filter(url => /playgama|breaks\/(index|choice|stop-break)/.test(url))).toEqual([]);
});

test('the first stops say nothing; then one question, off unless allowed', async ({ page }) => {
  await open(page, '?ads=preview', 8);
  await page.waitForTimeout(3000);
  await expect(panel(page), 'nothing on opening the map').toHaveCount(0);
  await finishStop(page);
  await rested(page);
  await expect(panel(page), 'nothing after the third stop').toHaveCount(0);

  const footer = await play(page).boundingBox();
  await page.evaluate(([key, ids]) => localStorage.setItem(key, JSON.stringify({ completed: ids, muted: false, current: null })),
    [PROGRESS, CAMPAIGN.slice(0, 11).map(level => level.id)] as const);
  await page.reload();
  await settled(page);
  await finishStop(page);
  await expect(panel(page)).toBeVisible({ timeout: 60_000 });
  await expect(panel(page)).toContainText('Allow ads between stops?');
  expect(await play(page).boundingBox(), 'the footer has not moved').toEqual(footer);
  await clear(page);
  await page.screenshot({ path: `${SHOTS}/question-en.png` });
  await panel(page).getByRole('button', { name: 'Keep off' }).tap();
  await expect(panel(page)).toContainText('Ads stay off. You can change this in Settings.');
  await expect(panel(page)).toHaveCount(0, { timeout: 10_000 });
  await expect(consent(page)).toHaveCount(0);
  expect((await saved(page)).progress.completed).toEqual(CAMPAIGN.slice(0, 12).map(level => level.id));
  expect((await saved(page)).ours).toEqual(['choice']);
  await openMenuSettings(page);
  await expect(page.locator('#break-setting button', { hasText: 'Off' })).toHaveAttribute('aria-pressed', 'true');
});

/** Clear of every pin and of the footer, inside the screen, with buttons a thumb can hit. */
async function clear(page: Page): Promise<void> {
  const box = (await panel(page).boundingBox())!, view = page.viewportSize()!;
  // The highest pin of the eight islands starts at 163 on the phone; only one island is open here.
  if (view.width === 375) expect(box.y + box.height).toBeLessThanOrEqual(161);
  expect(await panel(page).locator('p').evaluate(text => text.clientHeight), 'two lines at most').toBeLessThanOrEqual(37);
  expect(box.x).toBeGreaterThanOrEqual(0); expect(box.x + box.width).toBeLessThanOrEqual(view.width);
  for (const other of [...await page.locator('.map-stop:visible, .wv-heading, .wv-primary, .wv-view-controls:visible').all()]) {
    const it = await other.boundingBox();
    if (!it) continue;
    const apart = it.x >= box.x + box.width || it.x + it.width <= box.x || it.y >= box.y + box.height || it.y + it.height <= box.y;
    expect(apart, `${await other.getAttribute('class')} ${JSON.stringify(it)} is clear of ${JSON.stringify(box)}`).toBe(true);
  }
  for (const button of await panel(page).getByRole('button').all()) {
    expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    expect(await button.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
  }
}

test('allow, offer, ad and close, then withdraw in Settings', async ({ page }) => {
  await open(page, '?ads=preview&pace=every', 11);
  await finishStop(page);
  await panel(page).getByRole('button', { name: 'Allow' }).tap({ timeout: 60_000 });
  await page.screenshot({ path: `${SHOTS}/consent-en.png` });
  const before = await view(page);
  for (const key of ['ArrowLeft', '+']) await page.keyboard.press(key);
  await consent(page).getByRole('button', { name: 'Accept' }).tap();
  await expect(panel(page)).toContainText('Ads are on.');
  await expect(panel(page)).toHaveCount(0, { timeout: 10_000 });
  expect(await view(page), 'keys pressed in the window never reached the map').toEqual(before);
  await expect(ad(page), 'allowing shows no ad').toHaveCount(0);

  await nextStop(page, 14);
  await expect(panel(page)).toContainText('Ad break', { timeout: 60_000 });
  await clear(page);
  await page.screenshot({ path: `${SHOTS}/offer-en.png` });
  await page.waitForTimeout(1500);
  await expect(ad(page), 'nothing opens by itself').toHaveCount(0);
  await panel(page).getByRole('button', { name: 'Show ad' }).tap();
  await expect(ad(page)).toBeVisible();
  const covered = await page.evaluate(async () => {
    const { renderer } = (window as unknown as GameWindow).tumbleworks.app.stage, before = renderer.info.render.frame;
    await new Promise(resolve => setTimeout(resolve, 700));
    return renderer.info.render.frame - before;
  });
  expect(covered, 'the game rests under the ad').toBe(0);
  expect(await sound(page), 'and is silent').toEqual({ hushed: true, gain: 0 });
  await ad(page).getByRole('button', { name: 'Close' }).tap();
  await expect(panel(page)).toHaveCount(0);
  await expect(play(page)).toBeFocused();
  expect(await sound(page), 'the player had sound on').toEqual({ hushed: false, gain: expect.closeTo(0.8) });
  expect((await saved(page)).progress.completed).toHaveLength(15);

  await openMenuSettings(page);
  const row = page.locator('#break-setting');
  await expect(row.locator('button', { hasText: 'On' })).toHaveAttribute('aria-pressed', 'true');
  await row.scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${SHOTS}/settings-en.png` });
  await row.locator('button', { hasText: 'Off' }).tap();
  await expect(row.locator('button', { hasText: 'Off' })).toHaveAttribute('aria-pressed', 'true');
  expect((await saved(page)).ours).toEqual(['choice', 'last']);
  await closeMenu(page);
  await nextStop(page, 17);
  await rested(page);
  await expect(panel(page), 'off means nothing more').toHaveCount(0);
});

const view = (page: Page) => page.evaluate(() => {
  const { camera } = (window as unknown as GameWindow).tumbleworks.app['world']['scene']!;
  return [...camera.position.toArray(), camera.zoom];
});
const hide = (page: Page, hidden: boolean) => page.evaluate(hidden => {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
  document.dispatchEvent(new Event('visibilitychange'));
}, hidden);
const sound = (page: Page) => page.evaluate(async () => {
  const path = '/src/audio.ts';
  const { sfx } = await import(/* @vite-ignore */ path) as { sfx: { hushed: boolean; master: GainNode | null } };
  return { hushed: sfx.hushed, gain: sfx.master?.gain.value };
});

/** Skips the next stop's first two puzzles, reloads as a returning player would, and wins the third. */
async function nextStop(page: Page, completed: number): Promise<void> {
  await returning(page, completed);
  await finishStop(page);
}
async function returning(page: Page, completed: number): Promise<void> {
  await page.evaluate(([key, ids]) => localStorage.setItem(key, JSON.stringify({ completed: ids, muted: false, current: null })),
    [PROGRESS, CAMPAIGN.slice(0, completed).map(level => level.id)] as const);
  await page.reload();
  await settled(page);
}
/** A browser that already said yes to both. */
async function allowed(page: Page): Promise<void> {
  await page.addInitScript(ours => {
    if (localStorage.getItem(`${ours}choice`)) return;
    localStorage.setItem(`${ours}choice`, JSON.stringify({ choice: 'granted', at: Date.now(), id: 'yes', notice: 1, leftovers: true }));
    localStorage.setItem(`${ours}grant`, 'yes');
    localStorage.setItem(`${ours}consent`, 'yes granted');
  }, OURS);
}

test('refusing or leaving the consent window means off', async ({ page }) => {
  await open(page, '?ads=preview&pace=every', 11);
  await finishStop(page);
  await panel(page).getByRole('button', { name: 'Allow' }).tap({ timeout: 60_000 });
  await consent(page).getByRole('button', { name: 'Refuse' }).tap();
  await expect(panel(page)).toContainText('Ads stay off.');
  await openMenuSettings(page);
  const row = page.locator('#break-setting');
  await expect(row.locator('button', { hasText: 'Off' })).toHaveAttribute('aria-pressed', 'true');
  await row.locator('button', { hasText: 'On' }).tap();
  await page.keyboard.press('Escape');
  await expect(consent(page)).toHaveCount(0);
  await expect(page.locator('#levels'), 'Escape closed only the window').toBeVisible();
  await expect(row.locator('button', { hasText: 'Off' })).toHaveAttribute('aria-pressed', 'true');
  await row.locator('button', { hasText: 'On' }).tap();
  await expect(consent(page)).toBeVisible();
  await page.reload();
  await settled(page);
  await openMenuSettings(page);
  await expect(row.locator('button', { hasText: 'Off' }), 'a reload in the window').toHaveAttribute('aria-pressed', 'true');
});

test('no ad, a slow ad and moving on', async ({ page }) => {
  await allowed(page);
  await open(page, '?ads=preview&pace=every&ad=none', 11);
  await finishStop(page);
  await panel(page).getByRole('button', { name: 'Show ad' }).tap({ timeout: 60_000 });
  await expect(panel(page)).toContainText('No ad this time.');
  await expect(panel(page)).toHaveCount(0, { timeout: 10_000 });

  await page.goto('/?ads=preview&pace=every&ad=slow');
  await nextStop(page, 14);
  await panel(page).getByRole('button', { name: 'Show ad' }).tap({ timeout: 60_000 });
  await expect(panel(page)).toContainText('Loading…');
  await expect(panel(page)).toContainText('No ad this time.', { timeout: 8000 });

  await nextStop(page, 17);
  await panel(page).getByRole('button', { name: 'Show ad' }).tap({ timeout: 60_000 });
  await panel(page).getByRole('button', { name: 'Cancel' }).tap();
  await expect(panel(page)).toHaveCount(0);

  await nextStop(page, 20);
  await panel(page).getByRole('button', { name: 'Show ad' }).tap({ timeout: 60_000 });
  await play(page).tap();
  await expect.poll(async () => (await app(page)).screen).toBe('game');
  await expect(panel(page)).toHaveCount(0);
  await page.waitForTimeout(4500);
  await expect(panel(page), 'and nothing follows into the puzzle').toHaveCount(0);
  await expect(ad(page)).toHaveCount(0);
});

test('the offer leaves with the menu or a touch elsewhere', async ({ page }) => {
  await allowed(page);
  await open(page, '?ads=preview&pace=every', 11);
  await finishStop(page);
  await expect(panel(page)).toBeVisible({ timeout: 60_000 });
  await openMenuSettings(page);
  await expect(panel(page)).toHaveCount(0);
  await closeMenu(page);
  await expect(panel(page)).toHaveCount(0);

  await nextStop(page, 14);
  await expect(panel(page)).toBeVisible({ timeout: 60_000 });
  await page.touchscreen.tap(187, 540);
  await expect(panel(page)).toHaveCount(0);

  await nextStop(page, 17);
  await settled(page);
  await expect(panel(page), 'the building is still rising').toHaveCount(0);
  await page.touchscreen.tap(187, 540);
  await rested(page);
  await expect(panel(page), 'a hand on the map before the building stands').toHaveCount(0);

});

test('a hidden tab ends an offer and never earns one', async ({ page }) => {
  await allowed(page);
  await open(page, '?ads=preview&pace=every', 11);
  await finishStop(page);
  await expect(panel(page)).toBeVisible({ timeout: 60_000 });
  await hide(page, true);
  await expect(panel(page)).toHaveCount(0);

  await returning(page, 14);
  await play(page).tap();
  await playTube(page);
  await hide(page, true);
  await page.waitForTimeout(3000);
  await hide(page, false);
  await expect(page.locator('#win-action')).toHaveText('Build', { timeout: 30_000 });
  expect((await app(page)).screen, 'the finished stop waits for the player').toBe('game');
  await expect(panel(page), 'the win finished while nobody was looking').toHaveCount(0);
});

test('going on before the building stands loses the offer, and a replay never brings one', async ({ page }) => {
  await allowed(page);
  await open(page, '?ads=preview&pace=every', 11);
  await finishStop(page);
  await page.waitForTimeout(500); // a tap at once would be the second half of a double tap on Build
  await play(page).tap();
  await expect.poll(async () => (await app(page)).screen).toBe('game');
  await page.waitForTimeout(3000);
  await expect(panel(page)).toHaveCount(0);
  await page.reload();
  await settled(page);
  await page.waitForTimeout(3000);
  await expect(panel(page), 'it is not kept for later').toHaveCount(0);

  await page.evaluate(index => (window as unknown as GameWindow).tumbleworks.app['loadBoard'](index, 'campaign'), 11);
  await playTube(page);
  await page.locator('#win-next').tap({ timeout: 30_000 });
  await expect.poll(async () => (await app(page)).screen).toBe('map');
  await rested(page);
  await expect(panel(page), 'a replay').toHaveCount(0);
});

test('the last stop of an island goes to its film', async ({ page }) => {
  await allowed(page);
  await open(page, '?ads=preview&pace=every', 29);
  await finishStop(page);
  await expect.poll(async () => (await app(page)).screen).toBe('film');
  await page.waitForTimeout(4000);
  await expect(panel(page)).toHaveCount(0);
});

/** Two whole taps on Build inside one task, as fast as a finger can be. */
async function doubleTapBuild(page: Page): Promise<void> {
  await expect(page.locator('#win-action')).toHaveText('Build', { timeout: 30_000 });
  // Found and tapped in one task: measured from here, the sheet could still move before the taps arrive.
  await page.waitForFunction(() => {
    const state = window as unknown as { rest?: { y: number; frames: number } }, box = document.getElementById('win-next')!.getBoundingClientRect();
    const x = box.left + box.width / 2, y = box.top + box.height / 2;
    state.rest = state.rest?.y === y ? { y, frames: state.rest.frames + 1 } : { y, frames: 0 };
    if (state.rest.frames < 5 || !document.elementFromPoint(x, y)?.closest('#win-next')) return false;
    for (let tap = 0; tap < 2; tap++) {
      const target = document.elementFromPoint(x, y)!, options = { bubbles: true, cancelable: true, clientX: x, clientY: y, detail: 1 };
      target.dispatchEvent(new PointerEvent('pointerdown', options)); target.dispatchEvent(new PointerEvent('pointerup', options)); target.dispatchEvent(new MouseEvent('click', options));
    }
    return true;
  }, undefined, { polling: 'raf', timeout: 30_000 });
}
/** Counts every panel that ever appears, however briefly. */
const countOffers = (page: Page) => page.evaluate(() => {
  const state = window as unknown as { offers: number };
  state.offers = 0;
  new MutationObserver(records => { for (const { addedNodes } of records) for (const node of addedNodes) if (node instanceof Element && (node.matches('.stop-break') || node.querySelector('.stop-break'))) state.offers++; })
    .observe(document.body, { childList: true, subtree: true });
});
const offers = (page: Page) => page.evaluate(() => (window as unknown as { offers: number }).offers);

test('a double tap on Build brings one offer, one building and every finished level', async ({ page }) => {
  await allowed(page);
  await open(page, '?ads=preview&pace=every', 11);
  await countOffers(page);
  await play(page).tap();
  await playTube(page);
  await doubleTapBuild(page);
  await expect.poll(async () => (await app(page)).screen).toBe('map');
  await expect(panel(page)).toBeVisible({ timeout: 60_000 });
  await rested(page);
  expect((await app(page)).screen, 'the second tap started nothing').toBe('map');
  await expect(panel(page)).toHaveCount(1);
  expect(await offers(page)).toBe(1);
  await expect(page.locator('.map-stop[data-status="built"]')).toHaveCount(4);
  expect((await saved(page)).progress.completed).toEqual(CAMPAIGN.slice(0, 12).map(level => level.id));
});

test('a reload between the third win and Build keeps the win and the building, and brings no offer', async ({ page }) => {
  await allowed(page);
  await open(page, '?ads=preview&pace=every', 11);
  await play(page).tap();
  await playTube(page);
  await expect(page.locator('#win-action')).toHaveText('Build', { timeout: 30_000 });
  const before = (await saved(page)).progress;
  expect(before.completed).toEqual(CAMPAIGN.slice(0, 12).map(level => level.id));
  await page.reload();
  await settled(page);
  await countOffers(page);
  await rested(page);
  await page.waitForTimeout(3000);
  expect([await offers(page), await panel(page).count()], 'restoring a stop is not finishing one').toEqual([0, 0]);
  await expect(page.locator('.map-stop[data-status="built"]')).toHaveCount(4);
  // Only the bookmark moves on, to the first level still to play.
  expect((await saved(page)).progress).toEqual({ ...before, current: CAMPAIGN[12]!.id, poured: expect.any(Number) });
  // The next stop offers as usual, once.
  await nextStop(page, 14);
  await expect(panel(page)).toBeVisible({ timeout: 60_000 });
  await expect(panel(page)).toHaveCount(1);
});

test('an island’s last stop goes to its film without an offer after a double tap, and after a reload before Build', async ({ page }) => {
  await allowed(page);
  await open(page, '?ads=preview&pace=every', 29);
  await countOffers(page);
  await play(page).tap();
  await playTube(page);
  await expect(page.locator('#win-action')).toHaveText('Build', { timeout: 30_000 });
  const completed = CAMPAIGN.slice(0, 30).map(level => level.id);
  expect((await saved(page)).progress.completed).toEqual(completed);
  await page.reload();
  await countOffers(page);
  // The film is the first screen; waiting for the map would only find it once the film is over.
  await expect(page.locator('#boot')).toBeHidden({ timeout: 120_000 });
  expect((await app(page)).screen).toBe('film');
  await page.waitForTimeout(4000);
  expect(await offers(page)).toBe(0);
  expect((await saved(page)).progress.completed).toEqual(completed);

  // The same win again in a fresh save, with both taps on Build.
  await page.evaluate(() => { for (const key of Object.keys(localStorage)) if (/film|valley/i.test(key)) localStorage.removeItem(key); });
  await returning(page, 29);
  await countOffers(page);
  await play(page).tap();
  await playTube(page);
  await doubleTapBuild(page);
  await expect.poll(async () => (await app(page)).screen).toBe('film');
  await page.waitForTimeout(4000);
  expect((await app(page)).screen, 'the second tap did not close the film').toBe('film');
  expect(await offers(page)).toBe(0);
  expect((await saved(page)).progress.completed).toEqual(completed);
});

test('a no in another tab closes the ad here', async ({ page, context }) => {
  await allowed(page);
  await open(page, '?ads=preview&pace=every', 11);
  await finishStop(page);
  await panel(page).getByRole('button', { name: 'Show ad' }).tap({ timeout: 60_000 });
  await expect(ad(page)).toBeVisible();
  const other = await context.newPage();
  await other.goto('/?ads=preview');
  await settled(other);
  await openMenuSettings(other);
  await other.locator('#break-setting button', { hasText: 'Off' }).tap();
  await expect(ad(page)).toHaveCount(0);
  // This page heard it from the other: nobody has come back to it or opened its menu, which would look again.
  await expect(page.locator('#break-setting button', { hasText: 'Off' })).toHaveAttribute('aria-pressed', 'true');
  await other.close();
  await page.bringToFront();
  await expect(panel(page)).toHaveCount(0);
  await openMenuSettings(page);
  await expect(page.locator('#break-setting button', { hasText: 'Off' })).toHaveAttribute('aria-pressed', 'true');
});

test('a no in another tab takes the offer away here', async ({ page, context }) => {
  await allowed(page);
  await open(page, '?ads=preview&pace=every', 11);
  const other = await context.newPage();
  await other.goto('/?ads=preview');
  await settled(other);
  await openMenuSettings(other);
  await page.bringToFront();
  await finishStop(page);
  await expect(panel(page).getByRole('button', { name: 'Show ad' })).toBeVisible({ timeout: 60_000 });
  // Pressed without going there, so this page is never left and never looks again by itself.
  await other.evaluate(() => [...document.querySelectorAll<HTMLElement>('#break-setting button')].find(button => button.textContent === 'Off')!.click());
  await expect(panel(page)).toHaveCount(0);
  await expect(ad(page)).toHaveCount(0);
});

test('storage that keeps nothing of ours is never asked about', async ({ page }) => {
  await page.addInitScript(ours => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key: string, value: string) { if (key.startsWith(ours)) throw new DOMException('full', 'QuotaExceededError'); set.call(this, key, value); };
  }, OURS);
  await open(page, '?ads=preview&pace=every', 11);
  await finishStop(page);
  await rested(page);
  await expect(panel(page)).toHaveCount(0);
  await openMenuSettings(page);
  await page.locator('#break-setting button', { hasText: 'On' }).tap();
  await expect(consent(page)).toHaveCount(0);
  await expect(page.locator('#break-setting button', { hasText: 'Off' })).toHaveAttribute('aria-pressed', 'true');
});

test('French, and the desktop layout', async ({ page }) => {
  await open(page, '?ads=preview&pace=every', 11, 'fr');
  await finishStop(page);
  await expect(panel(page)).toContainText('Publicités entre les étapes ?', { timeout: 60_000 });
  await clear(page);
  await page.screenshot({ path: `${SHOTS}/question-fr.png` });
  await page.setViewportSize(DESKTOP);
  await clear(page);
  await page.screenshot({ path: `${SHOTS}/question-desktop.png` });
  await panel(page).getByRole('button', { name: 'Autoriser' }).click();
  await consent(page).getByRole('button', { name: 'Accepter' }).click();
  await expect(panel(page)).toContainText('Publicités activées.');
  await page.setViewportSize({ width: 375, height: 690 });
  await nextStop(page, 14);
  await expect(panel(page)).toContainText('Pause publicitaire', { timeout: 60_000 });
  await clear(page);
  await page.screenshot({ path: `${SHOTS}/offer-fr.png` });
});
