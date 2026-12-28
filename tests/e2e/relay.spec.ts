import { mkdirSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { CAMPAIGN } from '../../src/campaign';
import type { RelayId } from '../../src/relay/boards';
import type { App } from '../../src/view/App';
import { PHONE } from '../fixtures/viewports';
import { DISH, SEATS } from '../fixtures/relay-seats';
import { JAMS, read, WINS, type Order } from '../relay/lines';
import { expect, test } from '../fixtures/undrawn';

/** Relay on trial (docs/relay.md): every step here is a finger on the phone's screen. */
type GameWindow = Window & { tumbleworks: { app: App } };
interface State { levelId: string; screen: string; status: string; rack: string[][]; belt: number; funnel: number; boxes: number[]; selected: number | null; recoveries: Record<string, number>; clock: number }
const PROGRESS = 'tumbleworks.progress.v1', output = 'output/current/relay/e2e';
mkdirSync(output, { recursive: true });

const state = (page: Page) => page.evaluate(() => (window as unknown as GameWindow).tumbleworks.app.debugState()) as unknown as Promise<State>;
const progress = (page: Page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? '{}') as { completed?: string[]; best?: Record<string, number> }, PROGRESS);
/** Puzzle 1 with every crate kept until all are sorted; the first one tipped is one a front box wants. */
const LESSON = '14 15 14 15 21 24 25 24 21 02 01 02 35 34 31 23 !3 !4 !5 !1';
/**
 * Simulation ticks, and one picture after them if asked. Drawing in software is what these tests spend their time on, so
 * they ask for a picture where they look at one; tests/relay reads the pictures of every tick.
 */
const advance = (page: Page, ticks: number, picture = false) => page.evaluate(([count, picture]) => { for (let i = 1; i <= count; i++) (window as unknown as GameWindow).tumbleworks.app.advance(1 / 60, picture && i === count); }, [ticks, picture] as const);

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
async function give(page: Page, order: Order, ticks = 14, picture = false): Promise<void> {
  if ('tube' in order) await tap(page, order.tube); else { await tap(page, order.from); expect((await state(page)).selected).toBe(order.from); await tap(page, order.to); }
  await advance(page, ticks, picture);
}
/** The win sheet, twenty seconds of play from the last order at most. */
async function sheet(page: Page): Promise<void> {
  const next = page.locator('#win-next');
  for (let ticks = 0; ticks < 1200 && !await next.isVisible(); ticks += 60) await advance(page, 60);
  await advance(page, 1, true);
  await expect(next).toBeVisible();
}
async function win(page: Page, id: RelayId): Promise<void> {
  for (const [index, order] of read(WINS[id]).entries()) await give(page, order, 14, index % 6 === 5);
  await sheet(page);
  expect(await state(page)).toMatchObject({ status: 'won', recoveries: { nudges: 0, teleports: 0, bounces: 0 } });
}

/** Notes every address the page asks for; the answer checks that all of them are the game's own. */
function watched(page: Page): () => void {
  const asked: string[] = [];
  page.on('request', (request) => asked.push(request.url()));
  return () => { const { host } = new URL(page.url()); expect(asked.filter((url) => !/^(data|blob):/.test(url) && new URL(url).host !== host), 'nothing is asked of another site').toEqual([]); };
}

/** One journey, from an empty save: about 25 seconds on GitHub. */
test('opens from its address with an empty save, teaches with a hand, and leads through all three to the Workshop, where each can be played again', async ({ page }) => {
  const home = watched(page);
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
    await give(page, order, 'tube' in order ? 60 : 14, 'tube' in order);
  }
  await sheet(page);
  await page.locator('#win-next').tap();
  await ready(page, 'relay-2');
  expect((await progress(page)).completed).toEqual(['relay-1']);
  await win(page, 'relay-2');
  await page.locator('#win-next').tap();
  await ready(page, 'relay-3');
  await win(page, 'relay-3');
  await page.locator('#win-next').tap();
  await expect(page.locator('body')).toHaveAttribute('data-screen', 'workshop');
  await expect(page.locator('.trials')).toHaveCount(2);
  await expect(page.locator('[data-trial^="relay"][data-status="completed"]')).toHaveCount(3);
  await expect(page.locator('[data-trial^="switch"][data-status="available"]')).toHaveCount(3);
  await page.locator('.trials').last().scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${output}/workshop.png` });
  await page.locator('[data-trial="relay-2"]').tap();
  await ready(page, 'relay-2');
  home();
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
  await give(page, orders[tip]!, 40, true);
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
  await advance(page, 700, true);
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
  await advance(page, 1, true);
  expect(await state(page)).toMatchObject({ status: 'playing', rack: before.rack, belt: before.belt });
});

test('dragging a group, dropping it nowhere, and a refused tube', async ({ page }) => {
  await open(page, 'relay-2');
  const client = await page.context().newCDPSession(page), finger = (type: 'touchStart' | 'touchMove' | 'touchEnd', at?: { x: number; y: number }) => client.send('Input.dispatchTouchEvent', { type, touchPoints: at ? [at] : [] });
  const drag = async (from: number, end: { x: number; y: number }, picture = false, after = 30) => {
    const start = await place(page, from);
    await finger('touchStart', start);
    for (let i = 1; i <= 4; i++) { await finger('touchMove', { x: start.x + (end.x - start.x) * i / 4, y: start.y + (end.y - start.y) * i / 4 }); await advance(page, 4, picture && i % 2 === 0); }
    if (picture) await page.screenshot({ path: `${output}/drag.png` });
    await finger('touchEnd');
    await advance(page, after, true);
  };
  const start = (await state(page)).rack;
  await drag(1, await place(page, 4), true);
  expect((await state(page)).rack.map((tube) => tube.length)).toEqual([6, 5, 6, 6, 5, 2]);
  await page.locator('#undo').tap();
  await advance(page, 40);
  expect((await state(page)).rack).toEqual(start);
  await drag(1, { x: 187, y: 420 });
  await drag(1, await place(page, 0));
  expect((await state(page)).rack, 'neither of these is a move').toEqual(start);
  // The next group of the same tube, while the first is still on its way.
  await drag(1, await place(page, 4), false, 6);
  await drag(1, await place(page, 5));
  expect((await state(page)).rack.map((tube) => tube.length)).toEqual([6, 2, 6, 6, 5, 5]);
});

test('a hint asked for while a group is in the hand goes with the drop, with a tap, with Undo and with Restart', async ({ page }) => {
  await open(page, 'relay-1');
  // Drawing can outlast the hint's own six seconds, which would hide the ring whatever the drop did.
  await page.evaluate(() => { window.setTimeout = (() => 0) as unknown as typeof window.setTimeout; });
  const ring = page.locator('#focus-ring'), message = page.locator('#message'), client = await page.context().newCDPSession(page);
  const finger = (type: 'touchStart' | 'touchMove' | 'touchEnd', at?: { x: number; y: number }) => client.send('Input.dispatchTouchEvent', { type, touchPoints: at ? [at] : [] });
  const ask = async () => { await page.keyboard.press('h'); await expect(ring).toBeVisible(); }, gone = async () => { await advance(page, 1, true); await expect(ring).toBeHidden(); await expect(message).toBeHidden(); };
  for (const order of read('04 20 12 15 21 25 12 15 35 !5 25 21 35 !5 31')) await give(page, order, 40);
  await advance(page, 450);
  const start = await place(page, 0), end = await place(page, 1);
  await finger('touchStart', start);
  for (let i = 1; i <= 4; i++) await finger('touchMove', { x: start.x + (end.x - start.x) * i / 4, y: start.y + (end.y - start.y) * i / 4 });
  await advance(page, 18);
  await ask();
  await finger('touchEnd');
  // That group made tube 1 a crate no box wants: a ring left on it asked for the tap that jams.
  expect((await state(page)).rack[1]).toEqual(Array(6).fill('yellow'));
  await gone();
  await page.locator('#undo').tap();
  await advance(page, 60);
  await ask();
  const { selected } = await state(page);
  if (selected !== null) await tap(page, selected);
  await gone();
  await ask();
  await page.locator('#undo').tap();
  await gone();
  await ask();
  await page.locator('#restart').tap();
  await ready(page, 'relay-1');
  await gone();
});

test('a hint asked for under the finger goes when a wobble only chooses another tube', async ({ page }) => {
  await open(page, 'relay-3');
  await page.evaluate(() => { window.setTimeout = (() => 0) as unknown as typeof window.setTimeout; });
  for (const order of read('04')) await give(page, order, 40);
  const ring = page.locator('#focus-ring'), client = await page.context().newCDPSession(page), { x, y } = await place(page, 2);
  const finger = (type: 'touchStart' | 'touchMove' | 'touchEnd', at?: { x: number; y: number }) => client.send('Input.dispatchTouchEvent', { type, touchPoints: at ? [at] : [] });
  await finger('touchStart', { x, y });
  await finger('touchMove', { x: x + 10, y });
  await advance(page, 18);
  await page.keyboard.press('h');
  await expect(ring).toBeVisible();
  expect((await state(page)).selected, 'the hint moves tube 1').toBe(1);
  await advance(page, 12);
  await finger('touchEnd');
  // Tube 2 is chosen now: with the ring still on tube 0, the tap it asks for leaves no marble that can move.
  expect((await state(page)).selected).toBe(2);
  await advance(page, 1, true);
  await expect(ring).toBeHidden();
});

test('the keys take a hint over: its ring becomes their own cursor, which stays', async ({ page }) => {
  await open(page, 'relay-3');
  // Every timer the page asks for from now on, to be run by hand.
  await page.evaluate(() => {
    const timers = new Map<number, () => void>(); let last = 1e6;
    Object.assign(window, {
      setTimeout: (run: () => void) => { timers.set(++last, run); return last; }, clearTimeout: (id: number) => { timers.delete(id); },
      late: () => { for (const [id, run] of [...timers]) { timers.delete(id); run(); } },
    });
  });
  const ring = page.locator('#focus-ring'), late = () => page.evaluate(() => (window as unknown as { late: () => void }).late());
  for (const order of read('04')) await give(page, order, 40);
  await page.keyboard.press('h');
  await expect(ring).not.toHaveClass(/keys/);
  await late();
  await expect(ring, 'a hint leaves by itself').toBeHidden();
  await page.keyboard.press('h');
  for (const key of ['ArrowRight', 'ArrowLeft']) await page.keyboard.press(key);
  await late();
  await expect(ring).toBeVisible();
  await expect(ring).toHaveClass(/keys/);
  const before = (await state(page)).rack.map((tube) => tube.length);
  await page.keyboard.press('h');
  await page.keyboard.press('Enter');
  expect((await state(page)).rack.map((tube) => tube.length), 'Enter plays the hint').not.toEqual(before);
  await expect(ring, 'and what stays is no hint').toHaveClass(/keys/);
});

test('tabbing to a tube puts the ring on that tube, also on a board at rest', async ({ page }) => {
  await open(page, 'relay-1');
  await page.locator('#restart').focus();
  await page.keyboard.press('h');
  // No frame is drawn between the focus and the look at the ring: nothing else may put it right.
  const seen = await page.evaluate(() => {
    const ring = document.querySelector<HTMLElement>('#focus-ring')!, targets = Object.values((window as unknown as GameWindow).tumbleworks.app.runtime.targets());
    return [...document.querySelectorAll<HTMLElement>('#board-controls button')].map((control, index) => {
      control.focus();
      return Math.hypot(parseFloat(ring.style.left) - targets[index]!.x, parseFloat(ring.style.top) - targets[index]!.y);
    });
  });
  expect(seen.length).toBeGreaterThan(3);
  expect(Math.max(...seen)).toBeLessThan(1);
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
  // That the phone's setting reaches the game: a few pictures of one move and one tip. tests/relay/scene.test.ts reads every
  // picture of all three puzzles.
  const watch = (moments: number, apart: number) => page.evaluate(({ moments, apart, seats, dish }) => {
    const { app } = (window as unknown as GameWindow).tumbleworks, { mesh } = (app as unknown as { runtime: { view: { crowd: { mesh: { count: number; instanceMatrix: { array: Float32Array } } } } } }).runtime.view.crowd;
    let between = 0;
    for (let tick = 1; tick <= moments * apart; tick++) {
      app.advance(1 / 60, tick % apart === 0);
      if (tick % apart) continue;
      const { array } = mesh.instanceMatrix;
      for (let i = 0; i < mesh.count; i++) { const [x, y, z] = [array[i * 16 + 12]!, array[i * 16 + 13]!, array[i * 16 + 14]!]; if (y > dish && !seats.some((seat) => Math.hypot(seat.x - x, seat.y - y, seat.z - z) < 0.02)) between++; }
    }
    return between;
  }, { moments, apart, seats: SEATS, dish: DISH });
  const orders = read(WINS['relay-1']), tip = orders.findIndex((order) => 'tube' in order);
  let moved = 0, tipped = 0;
  for (const [index, order] of orders.entries()) {
    await give(page, order, 0);
    if (index === 0) moved = await watch(5, 5); else if (index === tip) tipped = await watch(5, 7); else await advance(page, 40);
  }
  if (reduced) expect([moved, tipped]).toEqual([0, 0]); else for (const seen of [moved, tipped]) expect(seen).toBeGreaterThan(2);
  await sheet(page);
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
