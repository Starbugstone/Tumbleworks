import type { Page } from '@playwright/test';
import type { App } from '../../src/view/App';
import { LOOP_WITNESSES } from '../witnesses';
import { expect, test } from '../fixtures/undrawn';

type GameWindow = Window & { tumbleworks: { app: App } };
interface Seen { key: string; lane: number; z: number; y: number }
interface View { trucks: Map<string, { group: { visible: boolean; position: { x: number; y: number; z: number } } }> }

test.use({ viewport: { width: 375, height: 690 }, deviceScaleFactor: 1 });

const LEVEL = 'loop-92';
const taps = [...LOOP_WITNESSES[LEVEL]!].map((letter) => letter.charCodeAt(0) - 65);

async function open(page: Page): Promise<void> {
  await page.goto(`/?try=${LEVEL}`);
  await page.waitForFunction(() => Boolean((window as unknown as Partial<GameWindow>).tumbleworks?.app?.runtime));
  await page.evaluate(() => { (window as unknown as GameWindow).tumbleworks.app.manualClock = true; });
}
/** Plays the authored win until a full lorry sets off, and answers with its lane. */
const untilDeparture = (page: Page): Promise<number> => page.evaluate((order) => {
  const { app } = (window as unknown as GameWindow).tumbleworks;
  let next = 0;
  for (let tick = 0; tick < 6000; tick++) {
    const state = app.debugState() as { busy: boolean; settling: boolean; trucks: { lane: number; departing: boolean }[] };
    const leaving = state.trucks.find((truck) => truck.departing);
    if (leaving) return leaving.lane;
    if (!state.busy && !state.settling) app['activate'](`lane${order[next++]}`);
    app.advance(1 / 60, false);
  }
  return -1;
}, taps);
const lorries = (page: Page, ticks: number): Promise<Seen[]> => page.evaluate((count) => {
  const { app } = (window as unknown as GameWindow).tumbleworks;
  for (let i = 0; i < count; i++) app.advance(1 / 60, false);
  app.runtime.render(1, 0);
  const { trucks } = (app.runtime as unknown as { view: View }).view;
  return [...trucks].filter(([, lorry]) => lorry.group.visible).map(([key, { group }]) => ({ key, lane: Number(key.split(':')[0]), z: group.position.z, y: group.position.y }));
}, ticks);

test('a full lorry drives off cab first with the next one behind it, and the board takes taps throughout', async ({ page }) => {
  await open(page);
  const lane = await untilDeparture(page);
  expect(lane).toBeGreaterThanOrEqual(0);
  const first = (await lorries(page, 0)).find((lorry) => lorry.lane === lane)!;
  let last = first.z, together = 0;
  for (let i = 0; i < 26; i++) {
    const inLane = (await lorries(page, 2)).filter((lorry) => lorry.lane === lane);
    const old = inLane.find((lorry) => lorry.key === first.key), next = inLane.find((lorry) => lorry.key !== first.key);
    if (old) { expect(old.z).toBeGreaterThanOrEqual(last - 0.08); last = old.z; }
    if (old && next) { together++; expect(old.z - next.z, `step ${i}`).toBeGreaterThan(4.5); }
  }
  expect(last).toBeGreaterThan(first.z + 8);
  expect(together).toBeGreaterThan(3);
  const settled = (await lorries(page, 60)).filter((lorry) => lorry.lane === lane);
  expect(settled).toHaveLength(1);
  expect(settled[0]!.y).toBeCloseTo(first.y, 2);

  // The very next tick after it sets off, a tap on the lorry that is still rolling in is accepted.
  await page.evaluate(() => document.getElementById('restart')!.click());
  const again = await untilDeparture(page);
  const accepted = await page.evaluate((index) => {
    const { app } = (window as unknown as GameWindow).tumbleworks;
    app['activate'](`lane${index}`);
    return (app.debugState() as { unloading: (string | null)[] }).unloading[index];
  }, again);
  expect(accepted).toBe('pouring');
});

test('Undo in the middle of a departure leaves one settled lorry in every bay', async ({ page }) => {
  await open(page);
  const lane = await untilDeparture(page);
  const parked = (await lorries(page, 0)).find((lorry) => lorry.lane === lane)!;
  await lorries(page, 18);
  await page.locator('#undo').click();
  const after = (await lorries(page, 0)).filter((lorry) => lorry.lane === lane);
  expect(after).toHaveLength(1);
  expect(after[0]!.z).toBeCloseTo(parked.z, 1);
  expect(after[0]!.y).toBeCloseTo(parked.y, 5);
});

test('Undo puts every lorry card back at once, so a tap finds the lorry it shows', async ({ page }) => {
  await open(page);
  const lane = await untilDeparture(page);
  // The next card rolls up into the empty place, in the browser's own time.
  await page.locator(`.lr-card.now[data-lane="${lane}"]:not(.leaving)`).evaluate((card) => Promise.all(card.getAnimations().map((animation) => animation.finished)));
  const astray = await page.evaluate(() => {
    (window as unknown as GameWindow).tumbleworks.app['undo']();
    const row = document.querySelector<HTMLElement>('.lr-card')!.offsetParent!.getBoundingClientRect().left;
    return [...document.querySelectorAll<HTMLElement>('.lr-card')].filter((card) => Math.abs(card.getBoundingClientRect().left - row - parseFloat(card.style.left)) > 1).length;
  });
  expect(astray).toBe(0);
});

test.describe('with reduced motion', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' } });
  test('the bay changes hands without either lorry travelling', async ({ page }) => {
    await open(page);
    const lane = await untilDeparture(page);
    const start = (await lorries(page, 0)).find((lorry) => lorry.lane === lane)!;
    for (let i = 0; i < 12; i++) {
      const inLane = (await lorries(page, 4)).filter((lorry) => lorry.lane === lane);
      expect(inLane.length).toBeLessThanOrEqual(1);
      for (const lorry of inLane) { expect(lorry.z).toBeCloseTo(start.z, 5); expect(lorry.y).toBeCloseTo(start.y, 5); }
    }
    expect((await lorries(page, 0)).find((lorry) => lorry.lane === lane)!.key).not.toBe(start.key);
  });
});
