import { mkdirSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { CAMPAIGN } from '../../src/campaign';
import { SWITCH_BOARDS } from '../../src/switch/boards';
import { FORKS, nextSetting, type SwitchDef } from '../../src/switch/rules';
import type { App } from '../../src/view/App';
import { PHONE } from '../fixtures/viewports';

/** The Marble Switch Machine on trial (docs/switch-machine.md): every step here is a finger on the phone's screen. */
type GameWindow = Window & { tumbleworks: { app: App } };
interface State { levelId: string; screen: string; phase: string; program: string; runs: number; sorted: number; status: string; mark: { fork: number; group: number } | null }
const PROGRESS = 'tumbleworks.progress.v1', output = 'output/current/switch/e2e';
mkdirSync(output, { recursive: true });
const board = (id: string): SwitchDef => SWITCH_BOARDS.find((each) => each.id === id)!;

const state = (page: Page) => page.evaluate(() => (window as unknown as GameWindow).tumbleworks.app.debugState()) as unknown as Promise<State>;
const progress = (page: Page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? '{}') as { completed?: string[]; best?: Record<string, number>; current?: string }, PROGRESS);
/** Simulation ticks, drawn once at the end. */
const advance = (page: Page, ticks: number) => page.evaluate((count) => { for (let i = 0; i < count; i++) (window as unknown as GameWindow).tumbleworks.app.advance(1 / 60, i === count - 1); }, ticks);

async function ready(page: Page, id: string): Promise<void> {
  await expect(page.locator('#boot')).toBeHidden({ timeout: 120_000 });
  await expect(page.locator('body')).toHaveAttribute('data-screen', 'game');
  await expect(page.locator('#journey-transition')).toBeHidden();
  expect((await state(page)).levelId).toBe(id);
  await page.evaluate(() => { const { app } = (window as unknown as GameWindow).tumbleworks; app.manualClock = true; app.advance(1 / 60); });
}
async function open(page: Page, id: string, guide = false): Promise<void> {
  if (!guide) await page.addInitScript(() => { if (!localStorage.getItem('tumbleworks.preferences.v1')) localStorage.setItem('tumbleworks.preferences.v1', JSON.stringify({ locale: 'en', guides: ['switch-basics'] })); });
  await page.goto(`/?workshop=${id}`);
  await ready(page, id);
}
async function tap(page: Page, target: string): Promise<void> {
  const point = await page.evaluate((key) => (window as unknown as GameWindow).tumbleworks.app.debugTargets()[key], target);
  if (!point) throw new Error(`No target ${target}`);
  expect(point.y).toBeGreaterThan(40);
  expect(point.y).toBeLessThan(PHONE.height);
  await page.touchscreen.tap(point.x, point.y);
}
async function solve(page: Page, id: string): Promise<void> {
  const { solution } = board(id);
  for (const fork of FORKS) while ((await state(page)).program[fork] !== solution[fork]) {
    const before = (await state(page)).program[fork];
    await tap(page, `fork${fork}`);
    expect((await state(page)).program[fork], 'one tap is one step').toBe(nextSetting(before as 'L'));
  }
}
async function win(page: Page, id: string): Promise<void> {
  await solve(page, id);
  await tap(page, 'plunger');
  await advance(page, 420);
  expect(await state(page)).toMatchObject({ status: 'won', sorted: 8 });
  await expect(page.locator('#win-next')).toBeVisible();
}

test('opens from its address with an empty save, teaches with a hand, and leads through all three to the Workshop', async ({ page }) => {
  const asked: string[] = [];
  page.on('request', (request) => asked.push(request.url()));
  await open(page, 'switch-1', true);
  await expect(page.locator('#guide-pointer')).toBeVisible();
  await tap(page, 'fork0');
  await advance(page, 2);
  const button = await page.evaluate(() => (window as unknown as GameWindow).tumbleworks.app.debugTargets()['plunger']!);
  const hand = await page.locator('#guide-pointer').evaluate((element) => [parseFloat((element as HTMLElement).style.left), parseFloat((element as HTMLElement).style.top)]);
  expect(Math.hypot(hand[0]! - button.x, hand[1]! - button.y), 'the hand moves on to the button').toBeLessThan(2);
  await win(page, 'switch-1');
  for (const next of ['switch-2', 'switch-3']) {
    await page.locator('#win-next').tap();
    await ready(page, next);
    await win(page, next);
  }
  await page.locator('#win-next').tap();
  await expect(page.locator('body')).toHaveAttribute('data-screen', 'workshop');
  await expect(page.locator('.trials')).toContainText('prototype');
  await expect(page.locator('[data-trial][data-status="completed"]')).toHaveCount(3);
  await page.locator('.trials').scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${output}/workshop.png` });
  await page.locator('[data-trial="switch-2"]').tap();
  await ready(page, 'switch-2');
  const { host } = new URL(page.url());
  expect(asked.filter((url) => !/^(data|blob):/.test(url) && new URL(url).host !== host), 'nothing is asked of another site').toEqual([]);
});

test('a wrong run stops at the fork that lost the group, and the next tap already answers', async ({ page }) => {
  await open(page, 'switch-2');
  await tap(page, 'plunger');
  await advance(page, 30);
  expect((await state(page)).phase).toBe('run');
  await tap(page, 'fork2');
  expect((await state(page)).program, 'forks are locked while marbles roll').toBe(board('switch-2').start.join(''));
  await advance(page, 90);
  expect(await state(page)).toMatchObject({ phase: 'stop', runs: 1, mark: { fork: 3, group: 0 } });
  await page.screenshot({ path: `${output}/wrong.png` });
  // No wait: the tap that corrects the fork puts the run away.
  await tap(page, 'fork3');
  expect(await state(page)).toMatchObject({ phase: 'set', mark: null, program: 'LRLl' });
  await tap(page, 'plunger');
  await advance(page, 6);
  expect((await state(page)).phase).toBe('run');
  await tap(page, 'plunger');
  await advance(page, 40);
  expect(await state(page), 'the button stops a run too').toMatchObject({ phase: 'set', runs: 2, program: 'LRLl' });
});

test('undo, restart, hint and reload', async ({ page }) => {
  await open(page, 'switch-3');
  const start = board('switch-3').start.join('');
  await tap(page, 'fork1');
  await tap(page, 'plunger');
  await advance(page, 150);
  await page.locator('#undo').tap();
  expect(await state(page), 'undo reaches back over a run').toMatchObject({ program: start, runs: 1, phase: 'set' });
  await expect(page.locator('#undo')).toBeDisabled();
  await page.locator('#hint').tap();
  expect((await state(page)).program).toBe('rLLL');
  await tap(page, 'fork0');
  expect((await state(page)).program, 'a hinted fork is pinned').toBe('rLLL');
  await page.locator('#restart').tap();
  await ready(page, 'switch-3');
  expect(await state(page)).toMatchObject({ program: start, runs: 0 });
  await win(page, 'switch-3');
  expect((await progress(page)).best).toEqual({ 'switch-3': 3 });
  await page.reload();
  await ready(page, 'switch-3');
  expect((await progress(page)).completed).toEqual(['switch-3']);
});

test('keyboard and mouse play it as well', async ({ page }) => {
  await open(page, 'switch-1');
  for (const key of ['ArrowRight', 'Enter']) await page.keyboard.press(key);
  expect((await state(page)).program).toBe('lLrL');
  for (const key of ['ArrowRight', 'ArrowRight', 'ArrowRight', 'Enter']) await page.keyboard.press(key);
  expect((await state(page)).program).toBe('lLrl');
  const button = await page.evaluate(() => (window as unknown as GameWindow).tumbleworks.app.debugTargets()['plunger']!);
  await page.mouse.click(button.x, button.y);
  await page.keyboard.down('g');
  await page.evaluate(() => { const { app } = (window as unknown as GameWindow).tumbleworks; for (let i = 0; i < 90; i++) app.advance(1 / 60, false); app.advance(1 / 60); });
  await page.keyboard.up('g');
  expect((await state(page)).status, 'held ×5 brings the run home in a fifth of the time').toBe('won');
});

test('with reduced motion groups step from fork to fork, a mistake is still marked, and the win arrives', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page, 'switch-2');
  await tap(page, 'plunger');
  await advance(page, 110);
  expect((await state(page)).mark).toMatchObject({ fork: 3 });
  await page.screenshot({ path: `${output}/reduced-wrong.png` });
  await win(page, 'switch-2');
});

test('an existing save keeps its village, its gold and its place', async ({ page }) => {
  const completed = CAMPAIGN.slice(0, 33).map((level) => level.id);
  const save = { completed, muted: true, current: CAMPAIGN[33]!.id, best: { [completed[0]!]: 3 }, poured: 35 };
  await page.addInitScript(({ key, save }) => { if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(save)); }, { key: PROGRESS, save });
  await open(page, 'switch-2');
  await win(page, 'switch-2');
  expect(await progress(page)).toEqual({ ...save, completed: [...completed, 'switch-2'], best: { ...save.best, 'switch-2': 3 } });
  await page.goto('/');
  await expect(page.locator('#boot')).toBeHidden({ timeout: 120_000 });
  const place = await page.evaluate(() => (window as unknown as GameWindow).tumbleworks.app['worldProgress']().frontier);
  expect(place).toBe(11);
});
