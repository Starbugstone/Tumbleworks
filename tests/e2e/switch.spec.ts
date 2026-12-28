import { mkdirSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { CAMPAIGN } from '../../src/campaign';
import { SWITCH_BOARDS } from '../../src/switch/boards';
import { FORKS, nextSetting, type SwitchDef } from '../../src/switch/rules';
import type { App } from '../../src/view/App';
import { PHONE } from '../fixtures/viewports';
import { expect, picture, test } from '../fixtures/undrawn';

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
  const cards = page.locator('.trials', { has: page.locator('[data-trial="switch-1"]') });
  await expect(cards).toContainText('prototype');
  await expect(cards.locator('[data-trial][data-status="completed"]')).toHaveCount(3);
  await cards.scrollIntoViewIfNeeded();
  await picture(page, { path: `${output}/workshop.png` });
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
  await picture(page, { path: `${output}/wrong.png` });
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

for (const { locale, before, running, wrong } of [
  { locale: 'fr', before: 'Réglez les aiguillages, puis lancez les billes.', running: 'Chaque groupe doit atteindre le bocal à son motif.', wrong: 'Perdu ici : l’erreur est à cet aiguillage ou plus haut sur la ligne blanche.' },
  { locale: 'en', before: 'Set the forks, then start the marbles.', running: 'Each group must reach the jar with its pattern.', wrong: 'Lost here: the mistake is at this fork or further up the white line.' },
]) test(`the ${locale} readout is the machine's own, never the guide of the level loaded before it`, async ({ page }) => {
  // An empty save: the first Funnel Sort level and its guide load before the address opens the puzzle.
  await page.addInitScript((locale) => { if (!localStorage.getItem('tumbleworks.preferences.v1')) localStorage.setItem('tumbleworks.preferences.v1', JSON.stringify({ locale, guides: [] })); }, locale);
  await open(page, 'switch-2', true);
  const readout = page.locator('#guide-text'), toast = page.locator('#message');
  await expect(readout).toHaveText(before);
  await tap(page, 'plunger');
  await advance(page, 30);
  await expect(readout).toHaveText(running);
  await expect(toast).toBeHidden();
  await advance(page, 90);
  await expect(readout).toHaveText(`${locale === 'fr' ? 'Groupe Cœur, aiguillage du bas.' : 'Heart group, bottom fork.'} ${wrong}`);
  await expect(toast).toBeVisible();
  await expect(toast).toHaveText(wrong);
  await expect(toast, 'one voice says it').toHaveAttribute('aria-hidden', 'true');
  await picture(page, { path: `${output}/readout-${locale}.png` });
  await tap(page, 'fork2');
  await advance(page, 1);
  await expect(readout).toHaveText(before);
  await expect(toast).toBeHidden();
  // The same sentence is not put on screen twice.
  await tap(page, 'plunger');
  await advance(page, 130);
  expect((await state(page)).mark?.fork).toBe(3);
  await expect(readout).toContainText(wrong);
  await expect(toast).toBeHidden();
  await page.evaluate(() => (window as unknown as GameWindow).tumbleworks.app['showWorkshop']());
  await expect(page.locator('body')).toHaveAttribute('data-screen', 'workshop');
  await expect(readout, 'nothing is left of it off the board').toBeEmpty();
});

test('a skipped guide hands over to the readout at once, on a board that rests', async ({ page }) => {
  await open(page, 'switch-1', true);
  await advance(page, 60);
  await expect(page.locator('#guide-text')).toHaveText('Tap a fork to change where it sends the marbles.');
  await page.locator('#guide-skip').tap();
  await expect(page.locator('#guide-text')).toHaveText('Set the forks, then start the marbles.');
});

test('one press on the triangle runs again, also while a mistake is on show or running back', async ({ page }) => {
  await open(page, 'switch-2');
  await tap(page, 'plunger');
  for (const after of [110, 160]) {
    await advance(page, after);
    expect(['stop', 'back']).toContain((await state(page)).phase);
    await tap(page, 'plunger');
    expect(await state(page)).toMatchObject({ phase: 'run', mark: null, runs: 1 });
  }
});

test('the picker and the counter give a puzzle on trial the same number', async ({ page }) => {
  await open(page, 'switch-3');
  await expect(page.locator('#level-name')).toHaveText('3 · Switch Machine');
  await page.locator('#level-name').tap();
  const chip = page.locator('#chips .chip');
  await expect(chip).toHaveCount(1);
  await expect(chip.locator('.level-number')).toHaveText('3');
  await expect(chip).toHaveAttribute('aria-label', /^Level 3: /);
  await chip.tap();
  await expect(page.locator('#levels')).toBeHidden();
  expect((await state(page)).levelId).toBe('switch-3');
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
  await picture(page, { path: `${output}/reduced-wrong.png` });
  await solve(page, 'switch-2');
  await tap(page, 'plunger');
  // Counted from the instances the renderer is given: rolling marbles would be somewhere new in every picture. One tick in twelve
  // is drawn, tests/switch/scene.test.ts reads them all: software drawing lags behind, and what is left of it holds up the next test.
  const seen = await page.evaluate(() => {
    const { app } = (window as unknown as GameWindow).tumbleworks, places = new Map<number, Set<string>>(), tilts = new Map<number, Set<string>>();
    const note = (into: Map<number, Set<string>>, id: number, value: string) => { if (!into.has(id)) into.set(id, new Set()); into.get(id)!.add(value); };
    const { view } = app.runtime as unknown as { view: { crowd: { mesh: { count: number; instanceMatrix: { array: Float32Array } } }; forks: { beam: { rotation: { z: number } } }[] } };
    let pictures = 0;
    for (let tick = 0; tick < 420 && app.debugState()['status'] !== 'won'; tick++) {
      app.advance(1 / 60, tick % 12 === 0);
      if (tick % 12) continue;
      pictures++;
      const { count, instanceMatrix: { array } } = view.crowd.mesh;
      for (let id = 0; id < count; id++) note(places, id, `${array[id * 16 + 12]!.toFixed(2)},${array[id * 16 + 13]!.toFixed(2)}`);
      view.forks.forEach(({ beam }, fork) => note(tilts, fork, beam.rotation.z.toFixed(3)));
    }
    return { pictures, marbles: places.size, places: Math.max(...[...places.values()].map((each) => each.size)), tilts: Math.max(...[...tilts.values()].map((each) => each.size)) };
  });
  expect(seen.pictures).toBeGreaterThan(12);
  expect(seen.marbles).toBe(24);
  expect(seen.places, 'cup, forks, shaft and jar, and nothing between').toBeLessThanOrEqual(5);
  expect(seen.tilts, 'a beam is on one side or the other').toBeLessThanOrEqual(2);
  await expect(page.locator('#win-next')).toBeVisible();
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

test('the win sheet counts runs, in both languages', async ({ page }) => {
  await open(page, 'switch-1');
  await win(page, 'switch-1');
  const sheet = page.locator('#win');
  await expect(sheet).toHaveAttribute('aria-label', /\. Runs: 1, target 3\./);
  await expect(sheet).not.toHaveAttribute('aria-label', /Moves/);
  await page.evaluate(async () => (await import(/* @vite-ignore */ '/src/preferences.ts' as string) as typeof import('../../src/preferences')).setLocale('fr'));
  await expect(sheet).toHaveAttribute('aria-label', /\. Essais : 1, objectif 3\./);
  await expect(sheet).not.toHaveAttribute('aria-label', /Déplacements/);
});
