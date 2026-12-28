import { openMenuSettings } from '../fixtures/picker';
import type { Page } from '@playwright/test';
import type { App } from '../../src/view/App';
import { expect, test } from '../fixtures/undrawn';
import { resizeHeld } from '../fixtures/viewports';
type GameWindow = Window & { tumbleworks: { app: App } };

const tap = async (page: Page, id: string) => {
  const at = await page.evaluate((key) => (window as unknown as GameWindow).tumbleworks.app.debugTargets()[key], id);
  await page.touchscreen.tap(at!.x, at!.y);
};
const advance = async (page: Page, ticks: number) => page.evaluate((count) => {
  const app = (window as unknown as GameWindow).tumbleworks.app;
  for (let tick = 0; tick < count; tick++) app.advance(1 / 60, false);
  app.advance(0);
}, ticks);
const state = async (page: Page) => page.evaluate(() => (window as unknown as GameWindow).tumbleworks.app.debugState());

test.use({ viewport: { width: 375, height: 690 }, deviceScaleFactor: 1 });
for (const id of [200, 201, 202]) test(`Loop Sort feature ${id}: phone input, undo and readable cards`, async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(`/?try=loop-${id}`);
  await page.waitForFunction(() => Boolean((window as unknown as Partial<GameWindow>).tumbleworks?.app?.runtime));
  await page.evaluate(() => { (window as unknown as GameWindow).tumbleworks.app.manualClock = true; });
  await advance(page, 1);
  const numbers = await page.locator('.lr-number').evaluateAll((els) => els.map((el) => ({ font: parseFloat(getComputedStyle(el).fontSize), clipped: el.scrollWidth > el.clientWidth + 1 })));
  expect(numbers.length).toBeGreaterThan(4);
  expect(numbers.every((number) => number.font >= 12 && !number.clipped)).toBe(true);
  // A latch or link chip stands beside the bed's dark rail; a strip of rail behind it read as free room.
  const chips = await page.locator('.lr-card:not(.leaving):has(.lr-latch, .lr-link)').evaluateAll((cards) => cards.map((card) => {
    const chip = card.querySelector('.lr-latch, .lr-link')!.getBoundingClientRect(), rail = card.querySelector('.lr-rail')!;
    const last = rail.lastElementChild!.getBoundingClientRect().right, end = rail.getBoundingClientRect().right;
    return { overlap: Math.max(0, end - chip.left), spare: end - last };
  }));
  expect(chips.length).toBe([1, 0, 2][id - 200]);
  for (const chip of chips) { expect(chip.overlap).toBeLessThan(2); expect(Math.abs(chip.spare - 2)).toBeLessThan(1); }
  if (id === 200) {
    const before = await state(page);
    await tap(page, 'lane0');
    expect((await state(page)).pending).toBe(before.pending);
    await expect(page.locator('#message')).toContainText('lane 2 first');
    expect(await page.locator('.lr-latch').count()).toBe(1);
    await expect(page.locator('.lr-latch b')).toHaveText('2');
    await tap(page, 'lane1'); await advance(page, 300);
    await tap(page, 'lane1'); await advance(page, 360);
    expect(await page.locator('.lr-latch').count()).toBe(0);
    await tap(page, 'undo');
    expect(await page.locator('.lr-latch').count()).toBe(1);
    await page.locator('#levels-toggle').click();
    await openMenuSettings(page);
    await page.locator('#language-fr').click();
    await page.locator('#levels-toggle').click();
    await tap(page, 'lane0');
    await expect(page.locator('#message')).toContainText('Terminez d’abord');
  } else if (id === 201) {
    await expect(page.locator('.lr-card.now:not(.leaving)[data-lane="0"] .lr-number').first()).toContainText('67');
    await tap(page, 'lane0'); await advance(page, 180);
    await tap(page, 'lane0'); await advance(page, 360);
    await expect(page.locator('.lr-card.now:not(.leaving)[data-lane="0"]')).toHaveAttribute('data-truck', '1');
    await tap(page, 'undo');
    await expect(page.locator('.lr-card.now:not(.leaving)[data-lane="0"]')).toHaveAttribute('data-truck', '0');
  } else {
    await advance(page, 240);
    await tap(page, 'hint');
    await expect(page.locator('#message')).toContainText('trucks 1 and 2');
    await tap(page, 'lane1');
    const first = await state(page);
    expect(first.pending).toBeGreaterThanOrEqual(12);
    expect(first.unloading).toEqual(['pouring', 'pouring', null]);
    await tap(page, 'lane0');
    expect((await state(page)).pending).toBe(first.pending);
    await tap(page, 'undo');
    expect((await state(page)).pending).toBe(0);
    await tap(page, 'lane0');
    expect((await state(page)).pending).toBe(first.pending);
  }
  await resizeHeld(page, { width: 1280, height: 800 });
  await advance(page, 1);
  const desktop = await page.locator('.lr-number').evaluateAll((els) => els.map((el) => ({ font: parseFloat(getComputedStyle(el).fontSize), clipped: el.scrollWidth > el.clientWidth + 1 })));
  expect(desktop.every((number) => number.font >= 12 && !number.clipped)).toBe(true);
  expect(errors).toEqual([]);
});

// Boards whose card grows on its way to the dock: with a link badge, plain, and beside the toy on a wide screen.
for (const { id, lanes, size, linked } of [
  { id: 'loop-131', lanes: [2, 2, 0, 2], size: { width: 375, height: 690 }, linked: true },
  { id: 'loop-55', lanes: [0, 1, 1], size: { width: 375, height: 690 }, linked: false },
  { id: 'loop-76', lanes: [1, 1], size: { width: 1280, height: 800 }, linked: false },
]) test(`${id}: a lorry keeps its cargo and numbers readable while its card grows into the dock`, async ({ page }) => {
  await page.setViewportSize(size);
  await page.goto(`/?try=${id}`);
  await page.waitForFunction(() => Boolean((window as unknown as Partial<GameWindow>).tumbleworks?.app?.runtime));
  await page.evaluate(() => { (window as unknown as GameWindow).tumbleworks.app.manualClock = true; });
  await advance(page, 1);
  // Each move settles unseen, then one draw starts the cards' transitions, stopped here at fixed moments.
  const cards = await page.evaluate(({ lanes, linked }) => {
    const app = (window as unknown as GameWindow).tumbleworks.app;
    const found: { width: number; spare: number; gap: number; pattern: number }[][] = [];
    for (const lane of lanes) {
      const waiting = [...document.querySelectorAll<HTMLElement>(`.lr-card.waiting${linked ? ':has(.lr-link)' : ''}`)];
      document.body.getBoundingClientRect();
      app['activate'](`lane${lane}`);
      for (let tick = 0; tick < 5400; tick++) { app.advance(1 / 60, false); const now = app.debugState() as { busy: boolean; settling: boolean }; if (tick > 30 && !now.busy && !now.settling) break; }
      app.advance(0);
      for (const card of waiting.filter((entry) => entry.classList.contains('now'))) {
        const running = card.getAnimations({ subtree: true });
        for (const animation of running) animation.pause();
        const rail = card.querySelector('.lr-rail')!, link = card.querySelector('.lr-link');
        found.push([0, 30, 60, 85, 120, 180, 260, 340, 400].map((time) => {
          for (const animation of running) animation.currentTime = time;
          // The printed text itself: a number wider than its box spills over its neighbour.
          const text = [...card.querySelectorAll('.lr-number')].map((number) => { const range = document.createRange(); range.selectNodeContents(number); return range.getBoundingClientRect(); });
          const next = [...text.slice(1).map((box) => box.left), link ? link.getBoundingClientRect().left : Infinity];
          return {
            width: card.getBoundingClientRect().width,
            spare: rail.getBoundingClientRect().right - rail.lastElementChild!.getBoundingClientRect().right,
            gap: Math.min(1e6, ...text.map((box, index) => next[index]! - box.right)),
            pattern: Math.min(...[...rail.children].map((fill) => fill.getBoundingClientRect().width)),
          };
        }));
        for (const animation of running) animation.finish();
      }
    }
    return found;
  }, { lanes, linked });
  expect(cards.some((moments) => moments.at(-1)!.width > moments[0]!.width + 5)).toBe(true);
  for (const moments of cards) {
    const rest = Math.min(moments[0]!.pattern, moments.at(-1)!.pattern);
    for (const moment of moments) {
      expect(Math.abs(moment.spare - 2)).toBeLessThan(1);
      expect(moment.gap).toBeGreaterThan(-0.5);
      expect(moment.pattern).toBeGreaterThan(rest - 1);
    }
  }
});

test('a lorry poured while its card still grows keeps its cargo inside the rail', async ({ page }) => {
  await page.goto('/?try=loop-55');
  await page.waitForFunction(() => Boolean((window as unknown as Partial<GameWindow>).tumbleworks?.app?.runtime));
  await page.evaluate(() => { (window as unknown as GameWindow).tumbleworks.app.manualClock = true; });
  await advance(page, 1);
  const moments = await page.evaluate(() => {
    const app = (window as unknown as GameWindow).tumbleworks.app;
    for (const lane of [0, 1, 1]) {
      document.body.getBoundingClientRect();
      app['activate'](`lane${lane}`);
      for (let tick = 0; tick < 5400; tick++) { app.advance(1 / 60, false); const now = app.debugState() as { busy: boolean; settling: boolean }; if (tick > 30 && !now.busy && !now.settling) break; }
      app.advance(0);
    }
    const card = document.querySelector<HTMLElement>('.lr-card.now:not(.leaving)[data-lane="1"]')!;
    const growth = card.getAnimations().find((animation) => (animation as CSSTransition).transitionProperty === 'width')!;
    growth.pause(); growth.currentTime = 50;
    app['activate']('lane1');
    for (let tick = 0; tick < 3; tick++) app.advance(1 / 60, false);
    app.advance(0);
    const numbers = [...card.querySelectorAll('.lr-number')], rail = card.querySelector('.lr-rail')!;
    return [50, 67, 100, 150, 250, 400].map((time) => {
      growth.currentTime = time;
      const text = numbers.map((number) => { const range = document.createRange(); range.selectNodeContents(number); return range.getBoundingClientRect(); });
      return { time, numbers: numbers.length, spare: rail.getBoundingClientRect().right - rail.lastElementChild!.getBoundingClientRect().right, gap: Math.min(...text.slice(1).map((box, index) => box.left - text[index]!.right)) };
    });
  });
  // A third number has no room before the card has grown; it must be clear by a quarter of a second.
  for (const { time, numbers, spare, gap } of moments) { expect(numbers, 'the pour opened free room').toBe(3); expect(Math.abs(spare - 2)).toBeLessThan(1); if (time >= 250) expect(gap).toBeGreaterThan(-0.5); }
});
