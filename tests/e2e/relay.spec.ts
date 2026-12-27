import { mkdirSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { CAMPAIGN } from '../../src/campaign';
import type { RelayId } from '../../src/relay/boards';
import { FIRST, LIFT, rackPoint, STEP, tubeX } from '../../src/relay/layout';
import type { App } from '../../src/view/App';
import { PHONE } from '../fixtures/viewports';
import { JAMS, read, WINS, type Order } from '../relay/lines';

/** Relay on trial (docs/relay.md): every step here is a finger on the phone's screen. */
type GameWindow = Window & { tumbleworks: { app: App } };
interface State { levelId: string; screen: string; status: string; rack: string[][]; belt: number; funnel: number; boxes: number[]; selected: number | null; recoveries: Record<string, number>; clock: number }
const PROGRESS = 'tumbleworks.progress.v1', output = 'output/current/relay/e2e';
mkdirSync(output, { recursive: true });

const state = (page: Page) => page.evaluate(() => (window as unknown as GameWindow).tumbleworks.app.debugState()) as unknown as Promise<State>;
const progress = (page: Page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? '{}') as { completed?: string[]; best?: Record<string, number> }, PROGRESS);
/** Puzzle 1 with every crate kept until all are sorted; the first one tipped is one a front box wants. */
const LESSON = '14 15 14 15 21 24 25 24 21 02 01 02 35 34 31 23 !3 !4 !5 !1';
/** Simulation ticks, drawn once at the end. */
const advance = (page: Page, ticks: number) => page.evaluate((count) => { for (let i = 0; i < count; i++) (window as unknown as GameWindow).tumbleworks.app.advance(1 / 60, i === count - 1); }, ticks);

async function ready(page: Page, id: string): Promise<void> {
  await expect(page.locator('#boot')).toBeHidden({ timeout: 120_000 });
  await expect(page.locator('body')).toHaveAttribute('data-screen', 'game');
  await expect(page.locator('#journey-transition')).toBeHidden();
  expect((await state(page)).levelId).toBe(id);
  await page.evaluate(() => { const { app } = (window as unknown as GameWindow).tumbleworks; app.manualClock = true; app.advance(1 / 60); });
}
async function open(page: Page, id: string, guide = false, locale = 'en'): Promise<void> {
  if (!guide) await page.addInitScript((locale) => { if (!localStorage.getItem('tumbleworks.preferences.v1')) localStorage.setItem('tumbleworks.preferences.v1', JSON.stringify({ locale, guides: ['relay-basics'] })); }, locale);
  await page.goto(`/?workshop=${id}`);
  await ready(page, id);
}
const place = async (page: Page, tube: number) => {
  const point = await page.evaluate((key) => (window as unknown as GameWindow).tumbleworks.app.debugTargets()[key], `tube${tube}`);
  if (!point) throw new Error(`No tube ${tube}`);
  expect(point.y).toBeGreaterThan(60);
  expect(point.y).toBeLessThan(PHONE.height);
  return point;
};
async function tap(page: Page, tube: number): Promise<void> { const { x, y } = await place(page, tube); await page.touchscreen.tap(x, y); }
async function give(page: Page, order: Order, ticks = 14): Promise<void> {
  if ('tube' in order) await tap(page, order.tube); else { await tap(page, order.from); expect((await state(page)).selected).toBe(order.from); await tap(page, order.to); }
  await advance(page, ticks);
}
async function win(page: Page, id: RelayId): Promise<void> {
  for (const order of read(WINS[id])) await give(page, order);
  await advance(page, 1200);
  expect(await state(page)).toMatchObject({ status: 'won', recoveries: { nudges: 0, teleports: 0, bounces: 0 } });
  await expect(page.locator('#win-next')).toBeVisible();
}

test('opens from its address with an empty save, teaches with a hand, and leads through all three to the Workshop', async ({ page }) => {
  const asked: string[] = [];
  page.on('request', (request) => asked.push(request.url()));
  await open(page, 'relay-1', true);
  const hand = page.locator('#guide-pointer'), over = async (tube: number) => {
    const point = await place(page, tube), at = await hand.evaluate((element) => [parseFloat((element as HTMLElement).style.left), parseFloat((element as HTMLElement).style.top)]);
    expect(Math.hypot(at[0]! - point.x, at[1]! - point.y), `the hand is on tube ${tube}`).toBeLessThan(3);
  };
  await expect(hand).toBeVisible();
  const [first, ...others] = read(LESSON) as [{ from: number; to: number }, ...Order[]];
  await over(first.from);
  await tap(page, first.from);
  await advance(page, 2);
  await over(first.to);
  await tap(page, first.to);
  await advance(page, 14);
  await expect(hand).toBeHidden();
  let tipped = false;
  for (const order of others) {
    if ('tube' in order && !tipped) { tipped = true; await expect(hand).toBeVisible(); await over(order.tube); }
    await give(page, order, 'tube' in order ? 60 : 14);
  }
  await advance(page, 1200);
  await expect(page.locator('#win-next')).toBeVisible();
  for (const next of ['relay-2', 'relay-3'] as const) { await page.locator('#win-next').tap(); await ready(page, next); await win(page, next); }
  await page.locator('#win-next').tap();
  await expect(page.locator('body')).toHaveAttribute('data-screen', 'workshop');
  await expect(page.locator('.trials')).toHaveCount(2);
  await expect(page.locator('[data-trial^="relay"][data-status="completed"]')).toHaveCount(3);
  await expect(page.locator('[data-trial^="switch"][data-status="available"]')).toHaveCount(3);
  await page.locator('.trials').last().scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${output}/workshop.png` });
  await page.locator('[data-trial="relay-2"]').tap();
  await ready(page, 'relay-2');
  const { host } = new URL(page.url());
  expect(asked.filter((url) => !/^(data|blob):/.test(url) && new URL(url).host !== host), 'nothing is asked of another site').toEqual([]);
});

for (const { locale, before, after, back } of [
  { locale: 'fr', before: 'Les boîtes demandent Anneau et Triangle.', after: 'Les boîtes demandent Losange et Triangle.', back: 'Annuler' },
  { locale: 'en', before: 'The boxes want Ring and Triangle.', after: 'The boxes want Diamond and Triangle.', back: 'Undo' },
]) test(`the ${locale} readout keeps up with the front boxes before, during and after a tip`, async ({ page }) => {
  await open(page, 'relay-2', false, locale);
  const readout = page.locator('#guide-text'), orders = read(WINS['relay-2']);
  await expect(readout).toHaveText(before);
  const tip = orders.findIndex((order) => 'tube' in order);
  for (const order of orders.slice(0, tip)) await give(page, order);
  await advance(page, 100);
  await expect(readout, 'sorting asks nothing of the boxes').toHaveText(before);
  await give(page, orders[tip]!, 40);
  await expect(readout, 'the marbles are on their way').toHaveText(before);
  await page.screenshot({ path: `${output}/readout-${locale}.png` });
  await advance(page, 400);
  expect((await state(page)).boxes).toEqual([0, 1]);
  await expect(readout).toHaveText(after);
  await page.getByRole('button', { name: back, exact: true }).tap();
  await advance(page, 1);
  await expect(readout, 'Undo brings the old boxes back').toHaveText(before);
  await page.evaluate(() => (window as unknown as GameWindow).tumbleworks.app['showWorkshop']());
  await expect(readout, 'nothing is left of it off the board').toBeEmpty();
});

test('the guide hands over to the readout', async ({ page }) => {
  await open(page, 'relay-1', true);
  await expect(page.locator('#guide-text')).toHaveText('Tap a tube, then the one to move its marbles to.');
  await page.locator('#guide-skip').tap();
  await expect(page.locator('#guide-text')).toHaveText('The boxes want Triangle and Ring.');
});

for (const [locale, end, id, line, words] of [
  ['en', 'full', 'relay-2', JAMS['relay-2'], 'Belt full. Undo, and keep that crate for later.'], ['fr', 'full', 'relay-2', JAMS['relay-2'], 'Tapis plein. Annulez, et gardez cette caisse pour plus tard.'],
  ['en', 'stuck', 'relay-3', '04 20', 'No marble can move. Undo.'], ['fr', 'stuck', 'relay-3', '04 20', 'Aucune bille ne peut bouger. Annulez.'],
] as const) test(`the card of a lost game says what to do, and one undo mends it: ${end} ${locale}`, async ({ page }) => {
  await open(page, id, false, locale);
  const orders = read(line);
  for (const order of orders.slice(0, -1)) await give(page, order);
  await advance(page, 200);
  const before = await state(page);
  await give(page, orders.at(-1)!);
  await advance(page, 700);
  expect((await state(page)).status).toBe('jammed');
  await expect(page.locator('#card')).toBeVisible();
  const title = page.locator('#card-title');
  await expect(title).toHaveText(words);
  const [text, card] = [await title.boundingBox(), await page.locator('#card').boundingBox()];
  expect(text!.x + text!.width, 'the whole line is on the card').toBeLessThanOrEqual(card!.x + card!.width);
  expect(await title.evaluate((element) => element.scrollWidth <= element.clientWidth && element.scrollHeight <= element.clientHeight + 1)).toBe(true);
  for (const button of ['#card-restart', '#card-action']) expect(await page.locator(button).evaluate((element) => element.scrollWidth <= element.clientWidth), `${button} holds its word`).toBe(true);
  await page.locator('#card').evaluate((element) => { for (const animation of element.getAnimations({ subtree: true })) animation.finish(); });
  await page.screenshot({ path: `${output}/jam-${end}-${locale}.png` });
  await page.locator('#card-action').tap();
  await advance(page, 1);
  expect(await state(page)).toMatchObject({ status: 'playing', rack: before.rack, belt: before.belt });
});

test('dragging a group, dropping it nowhere, and a refused tube', async ({ page }) => {
  await open(page, 'relay-2');
  const client = await page.context().newCDPSession(page), finger = (type: 'touchStart' | 'touchMove' | 'touchEnd', at?: { x: number; y: number }) => client.send('Input.dispatchTouchEvent', { type, touchPoints: at ? [at] : [] });
  const drag = async (from: number, end: { x: number; y: number }) => {
    const start = await place(page, from);
    await finger('touchStart', start);
    for (let i = 1; i <= 8; i++) { await finger('touchMove', { x: start.x + (end.x - start.x) * i / 8, y: start.y + (end.y - start.y) * i / 8 }); await advance(page, 2); }
    await page.screenshot({ path: `${output}/drag.png` });
    await finger('touchEnd');
    await advance(page, 30);
  };
  const start = (await state(page)).rack;
  await drag(1, await place(page, 4));
  expect((await state(page)).rack.map((tube) => tube.length)).toEqual([6, 5, 6, 6, 5, 2]);
  await page.locator('#undo').tap();
  await advance(page, 40);
  expect((await state(page)).rack).toEqual(start);
  await drag(1, { x: 187, y: 420 });
  await drag(1, await place(page, 0));
  expect((await state(page)).rack, 'neither of these is a move').toEqual(start);
});

test('undo, restart, hint, reload and the same number everywhere', async ({ page }) => {
  await open(page, 'relay-3');
  await expect(page.locator('#level-name')).toHaveText('3 · Relay');
  const start = (await state(page)).rack;
  await page.locator('#hint').tap();
  const [first] = read(WINS['relay-3']) as [{ from: number; to: number }];
  expect((await state(page)).selected, 'a hint lifts the group to move').toBe(first.from);
  await tap(page, first.to);
  await advance(page, 40);
  expect((await state(page)).rack).not.toEqual(start);
  await page.locator('#undo').tap();
  await advance(page, 40);
  expect((await state(page)).rack).toEqual(start);
  await give(page, first);
  await page.locator('#restart').tap();
  await ready(page, 'relay-3');
  expect((await state(page)).rack).toEqual(start);
  await win(page, 'relay-3');
  const saved = await progress(page);
  expect(saved.completed).toEqual(['relay-3']);
  await page.reload();
  await ready(page, 'relay-3');
  expect(await progress(page)).toEqual(saved);
});

for (const reduced of [true, false]) test(`${reduced ? 'with reduced motion no marble is seen' : 'otherwise marbles are seen'} between two tubes or on the way from a crate to the dish`, async ({ page }) => {
  if (reduced) await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page, 'relay-1');
  // Every place a marble can rest in the rack, chosen or not. The dish begins well below the lowest.
  const seats = [0, 1, 2, 3, 4, 5].flatMap((tube) => [0, 1, 2, 3, 4, 5].flatMap((slot) => [0, LIFT].map((up) => rackPoint(tubeX(tube), FIRST + slot * STEP + up, 0))));
  let between = 0, pictures = 0;
  const watch = async (ticks: number) => {
    const found = await page.evaluate(({ ticks, seats }) => {
      const { app } = (window as unknown as GameWindow).tumbleworks, { mesh } = (app as unknown as { runtime: { view: { crowd: { mesh: { count: number; instanceMatrix: { array: Float32Array } } } } } }).runtime.view.crowd;
      let between = 0;
      for (let tick = 0; tick < ticks; tick++) {
        // Every other tick is drawn: a flight takes fifteen or more.
        app.advance(1 / 60, tick % 2 === 1);
        if (tick % 2 === 0) continue;
        const { array } = mesh.instanceMatrix;
        for (let i = 0; i < mesh.count; i++) { const [x, y, z] = [array[i * 16 + 12]!, array[i * 16 + 13]!, array[i * 16 + 14]!]; if (y > 4.6 && !seats.some((seat) => Math.hypot(seat.x - x, seat.y - y, seat.z - z) < 0.02)) between++; }
      }
      return between;
    }, { ticks, seats });
    between += found; pictures += ticks / 2;
  };
  // Four moves and a tip are watched; the way there and the rest are played.
  const orders = read(WINS['relay-1']), tip = orders.findIndex((order) => 'tube' in order);
  for (const [index, order] of orders.entries()) {
    const seen = index < 4 || index === tip;
    if ('tube' in order) await tap(page, order.tube); else { await tap(page, order.from); if (seen) await watch(4); await tap(page, order.to); }
    if (seen) await watch('tube' in order ? 100 : 40); else await advance(page, 40);
  }
  expect(pictures).toBeGreaterThan(130);
  if (reduced) expect(between).toBe(0); else expect(between).toBeGreaterThan(100);
  await advance(page, 1200);
  await expect(page.locator('#win-next')).toBeVisible();
});

for (const { missing, left } of [{ missing: 'trials', left: 'relay-1' }, { missing: 'relay-trial', left: 'switch-1' }]) test(`the other game stays when ${missing} cannot be loaded`, async ({ page }) => {
  await page.route(`**/src/${missing}.ts*`, (route) => route.abort());
  await open(page, left);
  await page.evaluate(() => (window as unknown as GameWindow).tumbleworks.app['showWorkshop']());
  await expect(page.locator('.trials')).toHaveCount(1);
  await expect(page.locator(`.trials [data-trial="${left}"]`)).toBeVisible();
});

test('an existing save keeps its village, its gold and its place', async ({ page }) => {
  const completed = CAMPAIGN.slice(0, 33).map((level) => level.id);
  const save = { completed, muted: true, current: CAMPAIGN[33]!.id, best: { [completed[0]!]: 3 }, poured: 35 };
  await page.addInitScript(({ key, save }) => { if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(save)); }, { key: PROGRESS, save });
  await open(page, 'relay-1');
  await win(page, 'relay-1');
  const after = await progress(page), won = after.best!['relay-1']!;
  expect(won).toBeGreaterThanOrEqual(2);
  expect(after).toEqual({ ...save, completed: [...completed, 'relay-1'], best: { ...save.best, 'relay-1': won } });
  await page.goto('/');
  await expect(page.locator('#boot')).toBeHidden({ timeout: 120_000 });
  expect(await page.evaluate(() => (window as unknown as GameWindow).tumbleworks.app['worldProgress']().frontier)).toBe(11);
});
