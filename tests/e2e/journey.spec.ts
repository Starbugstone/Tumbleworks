import { PHONE, DESKTOP } from '../fixtures/viewports';
import type { Page } from '@playwright/test';
import { TUBE_BOARDS } from '../../src/puzzles/levels';
import { availableTubeMoves, TubeRules } from '../../src/puzzles/rules';
import type { App } from '../../src/view/App';
import { CAMPAIGN } from '../../src/campaign';
import { worldProgress } from '../../src/world/progression';
import { FUNNEL_WITNESSES, LOOP_JAMS, LOOP_WITNESSES } from '../witnesses';
import { chooseLevel, enterGame } from '../fixtures/picker';
import { expect, test } from '../fixtures/undrawn';

type GameWindow = Window & { tumbleworks: { app: App } };
const state = (page: Page) => page.evaluate(() => (window as unknown as GameWindow).tumbleworks.app.debugState());

async function ready(page: Page, mode: 'picker' | 'map' = 'picker'): Promise<void> {
  await page.waitForFunction(() => Boolean((window as unknown as Partial<GameWindow>).tumbleworks?.app?.runtime), undefined, { timeout: 60000 });
  await page.evaluate(() => { (window as unknown as GameWindow).tumbleworks.app.manualClock = true; });
  if (mode === 'picker') await enterGame(page);
  else {
    await expect(page.locator('#boot')).toBeHidden({ timeout: 90_000 });
    await expect(page.locator('body')).toHaveAttribute('data-screen', 'map');
  }
}

/** Real game ticks with rendering only at the end; this is functional verification, not an FPS benchmark. */
async function settle(page: Page): Promise<void> {
  await page.evaluate(() => {
    const app = (window as unknown as GameWindow).tumbleworks.app;
    for (let tick = 0; tick < 60 * 90; tick++) {
      // The full state also measures every lorry card on the page, far dearer than a tick: read it once the runtime is not busy.
      if (!app.runtime.busy && !app.debugState()['settling']) { app.advance(0); return; }
      app.advance(1 / 60, false);
    }
    throw new Error(`Level did not settle: ${JSON.stringify(app.debugState())}`);
  });
}

async function tap(page: Page, target: string): Promise<void> {
  const point = await page.evaluate((id) => (window as unknown as GameWindow).tumbleworks.app.debugTargets()[id], target);
  if (!point) throw new Error(`No target ${target}`);
  const size = page.viewportSize();
  expect(point.x, `${target} inside viewport`).toBeGreaterThan(0);
  expect(point.x).toBeLessThan(size?.width ?? 0);
  expect(point.y).toBeGreaterThan(0);
  expect(point.y).toBeLessThan(size?.height ?? 0);
  // Under a loaded machine a synthetic touch can fail to register; retry only when the board did not react at all.
  const reaction = (snapshot: Record<string, unknown>) => JSON.stringify([snapshot['busy'], snapshot['status'], snapshot['pending'], snapshot['occupancy'], snapshot['moves'], snapshot['selected']]);
  for (let attempt = 0; attempt < 3; attempt++) {
    const before = reaction(await state(page));
    await page.touchscreen.tap(point.x, point.y);
    if (reaction(await state(page)) !== before) break;
    const why = await page.evaluate(({ x, y, id }) => {
      const app = (window as unknown as GameWindow).tumbleworks.app;
      const under = document.elementFromPoint(x, y);
      return JSON.stringify({ picked: app.runtime.pick(x, y), under: under ? `${under.tagName}#${under.id}` : null, target: app.debugTargets()[id], state: app.debugState() });
    }, { x: point.x, y: point.y, id: target });
    console.log(`tap on ${target} did not register (attempt ${attempt + 1}): ${why}`);
  }
  await settle(page);
}

const levelIndex = (id: string): number => {
  const index = CAMPAIGN.findIndex((level) => level.id === id);
  if (index < 0) throw new Error(`No campaign level ${id}`);
  return index;
};

async function select(page: Page, index: number): Promise<void> {
  await chooseLevel(page, index);
  await settle(page);
  expect((await state(page)).levelIndex).toBe(index);
}

async function solve(page: Page, index: number): Promise<void> {
  const level = CAMPAIGN[index];
  if (!level) throw new Error(`No level ${index}`);
  const bank = (ids: readonly { id: string }[]) => ids.findIndex((board) => board.id === level.id);
  switch (level.kind) {
    case 'conveyor':
      for (const letter of FUNNEL_WITNESSES[level.id] ?? '') await tap(page, `supply${letter.charCodeAt(0) - 65}`);
      break;
    case 'loop':
      for (const letter of LOOP_WITNESSES[level.id] ?? '') await tap(page, `lane${letter.charCodeAt(0) - 65}`);
      break;
    case 'tube':
      for (const move of TUBE_BOARDS[bank(TUBE_BOARDS)]?.solution ?? []) {
        await tap(page, `tube${move.from}`);
        await tap(page, `tube${move.to}`);
      }
      break;
    default: throw new Error(`No solver for ${level.kind}`);
  }
  expect(await state(page)).toMatchObject({ status: 'won', busy: false });
}

/**
 * The campaign is played in slices that run in parallel. A slice has a fixed number of levels, not the
 * campaign a fixed number of slices: three slices of forty levels took about eleven minutes each alone
 * but outran their limit beside the rest of the suite, and the campaign keeps growing.
 */
const LEVELS_PER_SLICE = 15;
const SLICES = Math.ceil(CAMPAIGN.length / LEVELS_PER_SLICE);
const sliceBounds = (slice: number): [number, number] => {
  const size = Math.ceil(CAMPAIGN.length / SLICES);
  return [slice * size, Math.min(CAMPAIGN.length, (slice + 1) * size)];
};

test('a completed forty-round save continues into the new campaign', async ({ page }) => {
  const completed = CAMPAIGN.slice(0, 120).map(level => level.id);
  // A player may also retain completion from the original thirty-round release.
  for (const prefix of ['board', 'loop', 'tube']) {
    for (let id = 1; id <= 30; id++) completed.push(`${prefix}-${id}`);
  }
  await page.addInitScript(({ completed, current }) => {
    if (!localStorage.getItem('tumbleworks.progress.v1')) {
      localStorage.setItem('tumbleworks.progress.v1', JSON.stringify({ completed, current, muted: true }));
    }
  }, { completed: [...new Set(completed)], current: 'tube-74' });
  await page.goto('/');
  await ready(page);
  // The map starts at the next unfinished round; entering resumes its first unfinished puzzle.
  expect((await state(page)).levelIndex).toBe(120);
  await select(page, 119);
  expect((await state(page)).levelIndex).toBe(119);
  await solve(page, 119);
  // This stop was built long ago, so there is nothing to build again.
  await page.getByRole('button', { name: 'Back to village', exact: true }).click();
  await expect(page.locator('body')).toHaveAttribute('data-screen', 'map');
  // The map's row stands where that button was, and ignores the second half of a double tap (src/view/second-tap.ts).
  await page.waitForTimeout(450);
  await page.getByRole('button', { name: 'Next location', exact: true }).click();
  await page.locator('.map-stop[data-round="40"]').click();
  expect((await state(page)).levelIndex).toBe(120);
  await page.reload();
  await ready(page);
  expect((await state(page)).levelIndex).toBe(120);
  await page.locator('#levels-toggle').click();
  const chips = await page.locator('.chip').allTextContents();
  expect(chips).toHaveLength(3);
  await expect(page.locator('.chip.completed')).toHaveCount(0);
  const savedCompleted = await page.evaluate(() => JSON.parse(localStorage.getItem('tumbleworks.progress.v1')!).completed);
  expect(savedCompleted).toEqual([...new Set(completed)]);
});

async function seedCampaignPrefix(page: Page, first: number): Promise<void> {
  const completed = CAMPAIGN.slice(0, first).map(level => level.id);
  const progress = worldProgress(CAMPAIGN, new Set(completed));
  const seen = progress.chapters.filter(chapter => chapter.complete).map(chapter => chapter.key);
  const chapter = progress.stops[progress.frontier]!.chapter;
  await page.addInitScript(({ completed, seen, chapter }) => {
    if (localStorage.getItem('tumbleworks.progress.v1') === null) {
      localStorage.setItem('tumbleworks.progress.v1', JSON.stringify({ completed, muted: true }));
    }
    if (localStorage.getItem('tumbleworks.valley.v1') === null) {
      localStorage.setItem('tumbleworks.valley.v1', JSON.stringify({ seen, chapter }));
    }
  }, { completed, seen, chapter });
}

async function enterNextStop(page: Page): Promise<void> {
  await expect(page.locator('body')).toHaveAttribute('data-screen', 'map');
  await expect(page.locator('#journey-transition')).toBeHidden();
  await page.getByRole('button', { name: '▶ Play next level', exact: true }).tap();
}

test('a campaign prefix makes the final Gardens stop playable from the map', async ({ page }) => {
  await seedCampaignPrefix(page, 57);
  await page.goto('/');
  await ready(page, 'map');
  const filmProgress = await page.evaluate(() => JSON.parse(localStorage.getItem('tumbleworks.valley.v1')!));
  const chapters = worldProgress(CAMPAIGN, new Set(CAMPAIGN.slice(0, 57).map(level => level.id))).chapters;
  expect(filmProgress.seen).toEqual([chapters[0]!.key]);
  await expect(page.locator('.map-stop[aria-current="step"]')).toHaveAttribute('data-round', '19');
  await enterNextStop(page);
  expect((await state(page)).levelIndex).toBe(57);
  const savedCompleted = await page.evaluate(() => JSON.parse(localStorage.getItem('tumbleworks.progress.v1')!).completed);
  expect(savedCompleted).toEqual(CAMPAIGN.slice(0, 57).map(level => level.id));
});

test.describe('the whole campaign completes through real touch input', () => {
  test.use({ viewport: PHONE, deviceScaleFactor: 1 });
  test.describe.configure({ mode: 'parallel' });
  for (let slice = 0; slice < SLICES; slice++) {
    const [first, last] = sliceBounds(slice);
    test(`levels ${first + 1} to ${last} complete and record their progress`, async ({ page }) => {
      test.setTimeout(1_500_000);
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.clock.install();
      await seedCampaignPrefix(page, first);
      await page.goto('/');
      await ready(page, 'map');
      await page.locator('#levels-toggle').click();
      await expect(page.locator('.chip')).toHaveCount(3);
      await page.locator('#levels-toggle').click();
      await enterNextStop(page);
      for (let index = first; index < last; index++) {
        expect((await state(page)).levelIndex).toBe(index);
        // A level may start with trucks loading from the ring or marbles settling: let it come to rest before the first tap.
        await settle(page);
        // The board before still fades out over this one.
        await expect(page.locator('#journey-transition')).toBeHidden();
        await page.screenshot({ path: `output/current/campaign-level${index + 1}.png` });
        await solve(page, index);
        const levelId = CAMPAIGN[index]!.id;
        const saved = await page.evaluate(id => JSON.parse(localStorage.getItem('tumbleworks.progress.v1')!).completed.includes(id), levelId);
        expect(saved, `${levelId} saved after settling the win`).toBe(true);
        // Give the real win callback its browser time, as settle does for simulation ticks.
        await page.clock.fastForward(1_250);
        await expect(page.locator('#win')).toBeVisible();
        if ((index + 1) % 3 === 0) {
          await page.getByRole('button', { name: 'Build', exact: true }).click();
          await expect.poll(async () => (await state(page)).screen).not.toBe('game');
          if ((await state(page)).screen === 'film') await page.locator('#film-skip').click();
          if (index + 1 < last) {
            // The map's Play stands where Build was, and ignores the second half of a double tap (src/view/second-tap.ts).
            await page.clock.fastForward(450);
            await enterNextStop(page);
          }
        } else if (index + 1 < last) await page.getByRole('button', { name: 'Play next', exact: true }).click();
      }
      if (last === CAMPAIGN.length) await expect(page.locator('body')).toHaveAttribute('data-screen', 'map');
      await page.reload();
      await ready(page, 'map');
      await page.locator('#levels-toggle').click();
      await expect(page.locator('.chip')).toHaveCount(3);
      const savedCompleted = await page.evaluate(() => JSON.parse(localStorage.getItem('tumbleworks.progress.v1')!).completed);
      expect(savedCompleted).toEqual(CAMPAIGN.slice(0, last).map(level => level.id));
      expect(errors).toEqual([]);
    });
  }
});

test('each ruleset recovers from a real jam through the shared undo button', async ({ page }) => {
  await page.goto('/');
  await ready(page);
  await tap(page, 'supply0');
  await tap(page, 'supply1');
  expect((await state(page)).status).toBe('jammed');
  await expect(page.locator('#card')).toBeVisible();
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  expect((await state(page)).status).toBe('playing');
  await expect(page.locator('#card')).toBeHidden();

  const jammable = CAMPAIGN.find((level) => level.kind === 'loop' && LOOP_JAMS[level.id]);
  if (!jammable) throw new Error('No Loop Sort level in the campaign has a losing order');
  await select(page, levelIndex(jammable.id));
  for (const letter of LOOP_JAMS[jammable.id] ?? '') await tap(page, `lane${letter.charCodeAt(0) - 65}`);
  expect((await state(page)).status).toBe('jammed');
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  expect((await state(page)).status).toBe('playing');

  // The first Tube Sort board that can be jammed in one move, found from the rules rather than hard-coded.
  const trap = TUBE_BOARDS.filter((board) => CAMPAIGN.some((level) => level.id === board.id)).flatMap((board) => availableTubeMoves(board, new TubeRules(board).state)
    .filter((move) => { const rules = new TubeRules(board); return rules.move(move.from, move.to).ok && rules.status === 'jammed'; })
    .map((move) => ({ id: board.id, move })))[0];
  if (!trap) throw new Error('No Tube Sort board jams in one move');
  await select(page, levelIndex(trap.id));
  await tap(page, `tube${trap.move.from}`);
  await tap(page, `tube${trap.move.to}`);
  expect((await state(page)).status).toBe('jammed');
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  expect(await state(page)).toMatchObject({ status: 'playing', moves: 0 });
});

test('hints explain current board actions without playing them; restart resets the board', async ({ page }) => {
  await page.goto('/');
  await ready(page);
  for (const id of ['board-1', 'loop-1', 'tube-1']) {
    await select(page, levelIndex(id));
    const before = await state(page);
    await page.getByRole('button', { name: 'Hint', exact: true }).click();
    await expect(page.locator('#message')).toBeVisible();
    await expect(page.locator('#focus-ring')).toBeVisible();
    expect(await state(page)).toEqual(before);
  }
  await select(page, levelIndex('tube-1'));
  await tap(page, 'tube0');
  await tap(page, 'tube3');
  expect((await state(page)).moves).toBe(1);
  await page.getByRole('button', { name: 'Restart', exact: true }).click();
  expect(await state(page)).toMatchObject({ moves: 0, selected: null });
  await page.getByRole('button', { name: 'Sound', exact: true }).click();
  await page.reload();
  await ready(page);
  expect((await state(page)).levelId).toBe('tube-1');
  await expect(page.getByRole('button', { name: 'Sound', exact: true })).toHaveClass(/muted/);
});

test('desktop and reference-phone boards keep targets and controls inside the viewport', async ({ page }) => {
  // Two viewports, every level: about half a minute a level on the software renderer.
  test.setTimeout(120_000 + 30_000 * CAMPAIGN.length);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await ready(page);
  for (const viewport of [DESKTOP, PHONE]) {
    await page.setViewportSize(viewport);
    for (const { id } of CAMPAIGN) {
      const index = levelIndex(id);
      await select(page, index);
      const targets = await page.evaluate(() => (window as unknown as GameWindow).tumbleworks.app.debugTargets());
      for (const [key, point] of Object.entries(targets)) {
        if (key === 'card') continue;
        expect(point.x, `${index} ${key}`).toBeGreaterThan(0);
        expect(point.x).toBeLessThan(viewport.width);
        expect(point.y).toBeGreaterThan(0);
        expect(point.y).toBeLessThan(viewport.height);
      }
      await page.screenshot({ path: `output/current/${viewport.width}-level${index + 1}.png` });
    }
    await select(page, levelIndex('tube-1'));
    await solve(page, levelIndex('tube-1'));
  }
  expect(errors).toEqual([]);
});

test('storage write failure still records completion and keeps round boundaries in the session', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(Storage.prototype, 'setItem', { value() { throw new DOMException('Quota exceeded', 'QuotaExceededError'); } });
  });
  await page.goto('/');
  await ready(page);
  const tube = levelIndex('tube-1');
  await select(page, tube);
  await solve(page, tube);
  await expect(page.locator(`.chip[data-level="${tube}"]`)).toHaveClass(/completed/);
  // The earlier two games are unfinished, so completing this Tube Sort resumes the first missing game of its own stop.
  await page.getByRole('button', { name: 'Play next', exact: true }).click();
  expect((await state(page)).levelId).toBe(CAMPAIGN[tube - 2]?.id);
  await expect(page.locator(`.chip[data-level="${tube}"]`)).toHaveClass(/completed/);
});

test('keyboard board selection works after clicking the level navigator', async ({ page }) => {
  await page.goto('/');
  await ready(page);
  await select(page, levelIndex('tube-1'));
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  expect((await state(page)).selected).toBe(0);
  for (let i=0;i<3;i++) await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await settle(page);
  expect(await state(page)).toMatchObject({ moves: 1, selected: null });
  await page.keyboard.press('u');
  expect((await state(page)).moves).toBe(0);
  await page.keyboard.press('h');
  await expect(page.locator('#message')).toBeVisible();
});
