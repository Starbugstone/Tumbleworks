import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { CAMPAIGN } from '../../src/campaign';
import { targetFor } from '../../src/rewards/gold';
import type { App } from '../../src/view/App';
import { FUNNEL_WITNESSES, LOOP_WITNESSES } from '../witnesses';
import { expect, test } from '../fixtures/undrawn';

type GameWindow = Window & { tumbleworks: { app: App } };
const KEY = 'tumbleworks.progress.v1';

/** Opens a campaign level with its clock in the test's hands. */
async function open(page: Page, id: string, completed: readonly string[] = []): Promise<void> {
  await page.addInitScript(({ key, completed }) => { if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ completed, muted: true })); }, { key: KEY, completed });
  await page.goto(`/?try=${id}`);
  await page.waitForFunction(() => document.getElementById('boot')?.hidden && document.getElementById('journey-transition')?.hidden, undefined, { timeout: 90_000 });
  await page.evaluate(() => { const { app } = (window as unknown as GameWindow).tumbleworks; app.manualClock = true; document.getElementById('guide-skip')?.click(); });
}

/** Plays the authored order to the winning tick and stops the wall-clock deadline, so only `after` moves the sheet. */
async function win(page: Page, id: string): Promise<void> {
  await page.evaluate((lanes) => {
    const { app } = (window as unknown as GameWindow).tumbleworks;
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
    clearTimeout(app['winTimer']);
  }, [...LOOP_WITNESSES[id]!].map((letter) => letter.charCodeAt(0) - 65));
}
const after = (page: Page, seconds: number): Promise<void> => page.evaluate((seconds) => {
  const { app } = (window as unknown as GameWindow).tumbleworks;
  app.advance(seconds - app['winElapsed']);
}, seconds);
const saved = (page: Page): Promise<{ completed: string[]; best?: Record<string, number> }> => page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), KEY);

test('the sheet rises, seats three marbles in turn, and Play next works from its first frame', async ({ page }) => {
  await open(page, 'loop-1', ['board-1']);
  await win(page, 'loop-1');
  const seated = page.locator('#win .socket.in');
  await after(page, 0.88); // the last lorry is still being shown
  await expect(page.locator('#win')).toBeHidden();
  for (const [seconds, count] of [[0.91, 0], [1.07, 1], [1.25, 2], [1.43, 3]] as const) {
    await after(page, seconds);
    await expect(page.locator('#win')).toBeVisible();
    await expect(seated).toHaveCount(count);
  }
  expect((await saved(page)).best).toEqual({ 'loop-1': 3 });
  const box = (await page.locator('#win').boundingBox())!;
  expect(box.width).toBe(page.viewportSize()!.width - 24);
  await page.evaluate(() => (window as unknown as GameWindow).tumbleworks.app['loadBoard'](1));
  await win(page, 'loop-1');
  await after(page, 0.91);
  await expect(seated).toHaveCount(0);
  await page.getByRole('button', { name: 'Play next', exact: true }).tap();
  expect(await page.evaluate(() => (window as unknown as GameWindow).tumbleworks.app.debugState()['levelId'])).toBe('tube-1');
  await expect(page.locator('#win')).toBeHidden();
});

test('the three target dots are all lit only when the target was reached', async ({ page }) => {
  await open(page, 'loop-1');
  const lit = await page.evaluate(async () => {
    const { WinSheet } = await import(/* @vite-ignore */ '/src/rewards/win-sheet.ts' as string) as typeof import('../../src/rewards/win-sheet');
    const sheet = new WinSheet();
    return ([[1, 5], [2, 5], [4, 5], [5, 5], [1, 2], [2, 2], [3, undefined]] as const).map(([best, target]) => {
      sheet.fill({ gold: 2, seats: [0, 1], hinted: false, best, target, moves: false, place: '', pips: [], action: '', build: false });
      return Number(sheet.element.style.getPropertyValue('--won'));
    });
  });
  expect(lit).toEqual([1, 2, 2, 3, 1, 3, 3]);
});

for (const surface of ['sheet', 'toy'] as const) test(`a tap on the ${surface} skips to the end state`, async ({ page }) => {
  await open(page, 'loop-1');
  await win(page, 'loop-1');
  await after(page, surface === 'sheet' ? 0.91 : 0.2);
  if (surface === 'sheet') await page.locator('#win .win-stop').tap(); else await page.touchscreen.tap(187, 250);
  await expect(page.locator('#win')).toHaveClass(/settled/);
  await expect(page.locator('#win .socket.in')).toHaveCount(3);
  await expect(page.locator('#win .fresh.done')).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Play next', exact: true })).toBeFocused();
});

test('a hint costs one marble, a replay without it wins it back, and the best result stays', async ({ page }) => {
  await open(page, 'loop-1');
  await page.locator('#hint').tap();
  await win(page, 'loop-1');
  await page.touchscreen.tap(187, 250);
  await expect(page.getByRole('region', { name: /2 of 3 gold marbles\. Hint used\. Best chain: \d+, target \d+/ })).toBeVisible();
  await expect(page.locator('#win .strike')).toBeVisible();
  await expect(page.locator('#win .win-hint .socket')).not.toHaveClass(/\bin\b/);
  await expect(page.locator('#win .socket.in')).toHaveCount(2);
  expect((await saved(page)).best).toEqual({ 'loop-1': 2 });
  await page.getByRole('button', { name: 'Play this level again', exact: true }).tap();
  await expect(page.locator('#win')).toBeHidden();
  await win(page, 'loop-1');
  await page.touchscreen.tap(187, 250);
  await expect(page.locator('#win .socket.in')).toHaveCount(3);
  await page.locator('#win-replay').tap();
  await page.locator('#hint').tap();
  await win(page, 'loop-1');
  await page.touchscreen.tap(187, 250);
  await expect(page.locator('#win .socket.in')).toHaveCount(2);
  expect(await saved(page)).toMatchObject({ completed: ['loop-1'], best: { 'loop-1': 3 } });
  await page.locator('#levels-toggle').tap();
  await expect(page.getByRole('button', { name: 'Level 2: Loop Sort, completed, 3 of 3 gold marbles' }).locator('.on')).toHaveCount(3);
});

test('finishing a stop waits on Build, which survives a replay and then constructs on the map', async ({ page }) => {
  await open(page, 'loop-1', [CAMPAIGN[0]!.id, CAMPAIGN[2]!.id]);
  const construct = page.evaluate(() => new Promise<boolean>((resolve) => {
    const { world } = (window as unknown as { tumbleworks: { app: { world: { show(...args: unknown[]): void } } } }).tumbleworks.app;
    const show = world.show.bind(world);
    world.show = (...args) => { resolve(args[2] === true); show(...args); };
  }));
  await win(page, 'loop-1');
  await page.touchscreen.tap(187, 250);
  await expect(page.locator('#win-pips .done')).toHaveCount(3);
  await page.locator('#win-replay').tap();
  await win(page, 'loop-1');
  await page.touchscreen.tap(187, 250);
  await expect(page.locator('body')).toHaveAttribute('data-screen', 'game');
  await page.getByRole('button', { name: 'Build', exact: true }).tap();
  await expect(page.locator('body')).toHaveAttribute('data-screen', 'map');
  await expect(page.locator('.map-stop[data-round="0"]')).toHaveAttribute('data-status', 'built');
  expect(await construct).toBe(true);
});

test('reduced motion waits for the full hold and shows a still sheet', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page, 'loop-1');
  await win(page, 'loop-1');
  await after(page, 1.2);
  await expect(page.locator('#win')).toBeHidden();
  await page.evaluate(() => (window as unknown as GameWindow).tumbleworks.app['finishWin']('timeout'));
  await expect(page.locator('#win')).toHaveClass(/settled/);
  expect(await page.locator('#win').evaluate((element) => element.getAnimations({ subtree: true }).length)).toBe(0);
});

test('a win in a hidden tab is already at rest when the player comes back, however soon', async ({ page }) => {
  await open(page, 'loop-1');
  await win(page, 'loop-1');
  await after(page, 0.25);
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(page.locator('#win')).toHaveClass(/settled/);
  await expect(page.locator('#win .socket.in')).toHaveCount(3);
});

for (const id of ['board-46', 'loop-41'] as const) test(`${id}: one log earns the same chain at normal speed, held at ×5 and on a slow phone`, async ({ page }) => {
  test.setTimeout(120_000);
  await open(page, id);
  const log = (JSON.parse(readFileSync('tests/rewards/chain-runs.json', 'utf8')) as Record<string, { steps: number; taps: [number, number][] }[]>)[id]![0]!;
  /** Frames of up to `ticks` simulation ticks, each cut short only where the log taps. */
  const play = (speed: number, ticks: number): Promise<{ best: number; status: string }> => page.evaluate(({ log, speed, ticks }) => {
    const { app } = (window as unknown as GameWindow).tumbleworks;
    app['loadBoard'](app['boardIndex']);
    document.getElementById('guide-skip')?.click();
    const game = app.runtime.game as unknown as { steps: number; tap(at: number): { ok: boolean } };
    if (speed > 1) app['holdSpeed']('test', speed, true);
    const until = (step: number): void => { while (game.steps < step) app.advance((Math.min(ticks, step - game.steps) + 1e-6) / 60 / app['speed'], false); };
    for (const [step, at] of log.taps) { until(step); if (!game.tap(at).ok) throw new Error(`The tap at ${step} was refused`); }
    until(log.steps);
    clearTimeout(app['winTimer']);
    return { best: app['attempt'].best, status: app.runtime.status };
  }, { log, speed, ticks });
  const normal = await play(1, 1);
  expect(normal).toEqual({ best: expect.any(Number), status: 'won' });
  expect(normal.best).toBeGreaterThanOrEqual(targetFor(id)!);
  expect(await play(5, 5)).toEqual(normal);
  expect(await play(1, 8)).toEqual(normal);
});

test('close finishes build a combo in the counter pill, which drains, and undo clears it', async ({ page }) => {
  await open(page, 'loop-1');
  const load = page.locator('#load');
  const finish = (): Promise<void> => page.evaluate(() => { const { app } = (window as unknown as GameWindow).tumbleworks; app['feedback']([{ type: 'match' }]); app['refresh'](); });
  const run = (ticks: number): Promise<void> => page.evaluate((ticks) => { const { app } = (window as unknown as GameWindow).tumbleworks; for (let i = 0; i < ticks; i++) app.advance(1 / 60, false); }, ticks);
  const text = await load.textContent();
  await expect(load).not.toHaveAttribute('data-combo');
  await page.evaluate(() => { Object.assign((window as unknown as GameWindow).tumbleworks.app['attempt'], { target: 3 }); });
  await finish();
  await expect(load).toHaveAttribute('data-combo', '1/3');
  await run(120); await finish();
  await expect(load).toHaveAttribute('data-combo', '2/3');
  await run(60);
  expect(Number(await load.evaluate((element) => element.style.getPropertyValue('--combo-left')))).toBeCloseTo(0.75, 1);
  // A chain that runs out short of the target fades to the dim dots, and the pill keeps its width.
  const laidOut = (): Promise<number> => load.evaluate((element) => (element as HTMLElement).offsetWidth); // without the pop's scale
  const width = await laidOut();
  await run(200);
  await expect(load).toHaveAttribute('data-ended', 'aim');
  expect(await laidOut()).toBe(width);
  await finish();
  await expect(load).toHaveAttribute('data-combo', '1/3');
  await expect(load).not.toHaveAttribute('data-ended');
  for (let link = 0; link < 5; link++) await finish();
  await expect(load).toHaveAttribute('data-more', 'x6');
  expect(await load.textContent()).toBe(text);
  const pill = (await load.boundingBox())!, level = (await page.locator('#levels-toggle').boundingBox())!;
  expect(pill.x).toBeGreaterThan(level.x + level.width);
  // Past the target the last count fades away with its place in the pill.
  await run(245);
  await expect(load).toHaveAttribute('data-ended', 'gone');
  await finish();
  await expect(load).toHaveAttribute('data-more', 'x6');
  await run(50);
  await expect(load).not.toHaveAttribute('data-combo');
  // The lone finish above still holds its window open, so two more make three.
  await finish(); await finish();
  await expect(load).toHaveAttribute('data-combo', '3/3');
  await page.evaluate(() => { const { app } = (window as unknown as GameWindow).tumbleworks; app['activate']('lane0'); app['undo'](); });
  await expect(load).not.toHaveAttribute('data-combo');
});

test('a win is saved before its last marbles land, the open menu keeps the focus, and a finished stop is built first after a replay', async ({ page }) => {
  await open(page, 'tube-1', ['board-1', 'loop-1']);
  // The rules have the win on the last tap; the marbles are still in the air.
  const early = await page.evaluate((key) => {
    const { app } = (window as unknown as GameWindow).tumbleworks;
    const { board } = app.runtime as unknown as { board: { solution: readonly { from: number; to: number }[] } };
    for (const [index, { from, to }] of board.solution.entries()) {
      app['activate'](`tube${from}`); app['activate'](`tube${to}`);
      if (index < board.solution.length - 1) for (let tick = 0; tick < 90; tick++) app.advance(1 / 60, false);
    }
    return { status: app.runtime.status, busy: app.runtime.busy, ending: app['ending'], completed: JSON.parse(localStorage.getItem(key)!).completed as string[] };
  }, KEY);
  expect(early).toEqual({ status: 'won', busy: true, ending: 'none', completed: ['board-1', 'loop-1', 'tube-1'] });
  await page.evaluate(() => {
    const { app } = (window as unknown as GameWindow).tumbleworks;
    for (let tick = 0; tick < 300 && app['ending'] !== 'won'; tick++) app.advance(1 / 60, false);
    clearTimeout(app['winTimer']);
    document.getElementById('levels-toggle')!.click();
    app['finishWin']('skip');
  });
  expect(await page.evaluate(() => document.activeElement!.closest('#levels') !== null)).toBe(true);
  await page.locator('#levels .chip[data-kind="loop"]').tap();
  await win(page, 'loop-1');
  await after(page, 1.5);
  await expect(page.locator('#win-action')).toHaveText('Build');
  await page.locator('#win-next').tap();
  await expect(page.locator('body')).toHaveAttribute('data-screen', 'map');
});

for (const id of ['board-1', 'loop-1'] as const) test(`${id} ends with every place empty, also when the exit is skipped`, async ({ page }) => {
  await open(page, id);
  const seen = await page.evaluate(({ order, target }) => {
    const { app } = (window as unknown as GameWindow).tumbleworks;
    type View = { boxes?: Map<string, { group: { visible: boolean } }>; trucks?: Map<string, { group: { visible: boolean } }>; dispatch: { visible: boolean; children: { visible: boolean; scale: { x: number } }[] } };
    const play = (until: number | 'skip') => {
      document.getElementById('restart')!.click();
      const { rules } = app.runtime.game as unknown as { rules: { funnelCount?: number; pending?: number; canDrain(): boolean } }, view = (app.runtime as unknown as { view: View }).view;
      let next = 0;
      for (let tick = 0; tick < 12_000 && app['ending'] !== 'won'; tick++) {
        app.advance(1 / 60, false);
        if (next < order.length && tick % 10 === 0 && (rules.funnelCount ?? (rules.pending! + Number(rules.canDrain()))) === 0) {
          const before = app.runtime.game.actions.length;
          app['activate'](`${target}${order[next]}`);
          if (app.runtime.game.actions.length > before) next++;
        }
      }
      clearTimeout(app['winTimer']);
      const pieces = () => { app.runtime.render(0, 0); return [...(view.boxes ?? view.trucks)!.values()].filter(({ group }) => group.visible).length; };
      const standing = pieces();
      if (until === 'skip') { app.advance(0.1); app['finishWin']('skip'); } else app.advance(until - app['winElapsed']);
      return { ending: app['ending'], standing, left: pieces(), plates: view.dispatch.visible && view.dispatch.children.every(({ visible, scale }) => visible && Math.abs(scale.x - 1) < 0.01) };
    };
    return [play(1.9), play('skip')];
  }, { order: [...(FUNNEL_WITNESSES[id] ?? LOOP_WITNESSES[id])!].map((letter) => letter.charCodeAt(0) - 65), target: id === 'board-1' ? 'supply' : 'lane' });
  for (const { ending, standing, left, plates } of seen) {
    expect(ending).toBe('won');
    expect(standing, 'the last piece is there to be shown').toBeGreaterThan(0);
    expect({ left, plates }).toEqual({ left: 0, plates: true });
  }
});

test('skipping to the result leaves no Funnel Sort box in the air', async ({ page }) => {
  await open(page, 'board-2', ['board-1']);
  const flying = await page.evaluate((order) => {
    const { app } = (window as unknown as GameWindow).tumbleworks;
    // The belt ran while the page loaded: from tick 0 the last box always leaves at the same moment.
    document.getElementById('restart')!.click();
    const { rules } = app.runtime.game as unknown as { rules: { funnelCount: number } };
    const { boxes } = (app.runtime as unknown as { view: { boxes: Map<string, { leap: number; group: { visible: boolean } }> } }).view;
    const leaping = () => [...boxes.values()].filter(({ leap, group }) => leap >= 0 && group.visible).length;
    let next = 0;
    for (let tick = 0; tick < 12_000 && app['ending'] !== 'won'; tick++) {
      app.advance(1 / 60, false);
      if (next < order.length && rules.funnelCount === 0 && tick % 10 === 0) {
        const before = app.runtime.game.actions.length;
        app['activate'](`supply${order[next]}`);
        if (app.runtime.game.actions.length > before) next++;
      }
    }
    clearTimeout(app['winTimer']);
    app.runtime.render(0, 0);
    const before = leaping();
    app['finishWin']('skip');
    return { ending: app['ending'], before, after: leaping(), still: app.runtime.still };
  }, [...FUNNEL_WITNESSES['board-2']!].map((letter) => letter.charCodeAt(0) - 65));
  expect(flying).toMatchObject({ ending: 'won', after: 0, still: true });
  expect(flying.before, 'the case needs a box still leaping at the win').toBeGreaterThan(0);
});

test('Tube Sort counts moves against its target in the pill, and a hint costs only its own marble', async ({ page }) => {
  await open(page, 'tube-1', ['board-1', 'loop-1']);
  const load = page.locator('#load'), target = targetFor('tube-1')!;
  await expect(load).toHaveAttribute('data-moves', `0/${target}`);
  await page.locator('#hint').tap();
  await page.evaluate(() => {
    const { app } = (window as unknown as GameWindow).tumbleworks;
    const { solution } = (app.runtime as unknown as { board: { solution: readonly { from: number; to: number }[] } }).board;
    app['activate'](`tube${solution[0]!.from}`); app['activate'](`tube${solution[0]!.to}`); app.advance(1 / 60, false); app['refresh']();
  });
  await expect(load).toHaveAttribute('data-moves', `1/${target}`);
  await expect(load).not.toHaveAttribute('data-combo');
  await page.locator('#undo').tap();
  await expect(load).toHaveAttribute('data-moves', `0/${target}`);
  await page.evaluate(() => {
    const { app } = (window as unknown as GameWindow).tumbleworks;
    for (const { from, to } of (app.runtime as unknown as { board: { solution: readonly { from: number; to: number }[] } }).board.solution) {
      app['activate'](`tube${from}`); app['activate'](`tube${to}`);
      for (let tick = 0; tick < 90; tick++) app.advance(1 / 60, false);
    }
    for (let tick = 0; tick < 300 && app['ending'] !== 'won'; tick++) app.advance(1 / 60, false);
    app['finishWin']('skip');
  });
  expect(await page.locator('#win .socket').evaluateAll((sockets) => sockets.map((socket) => socket.classList.contains('in')))).toEqual([true, false, true]);
  expect((await saved(page)).best).toEqual({ 'tube-1': 2 });
});

test('a chain that grows while the last lorry leaves is saved at once, and undo clears the leaving card', async ({ page }) => {
  await open(page, 'loop-1', ['board-1']);
  const result = await page.evaluate(([key, lanes]) => {
    const { app } = (window as unknown as GameWindow).tumbleworks;
    const rules = (app.runtime.game as unknown as { rules: { pending: number; canDrain(): boolean } }).rules;
    const leaving = () => document.querySelectorAll('.lr-card.leaving').length;
    let next = 0, cards: number[] | undefined;
    for (let tick = 0; tick < 12_000 && app.runtime.status !== 'won'; tick++) {
      app.advance(1 / 60, false);
      if (!cards && leaving()) { app['undo'](); cards = [leaving()]; next = app.runtime.game.actions.filter((action) => action.type !== 'undo').length - 1; }
      if (next < lanes.length && rules.pending === 0 && !rules.canDrain()) {
        const before = app.runtime.game.actions.length;
        app['activate'](`lane${lanes[next]}`);
        if (app.runtime.game.actions.length > before) next++;
      }
    }
    const ending = app['ending'];
    Object.assign(app['attempt'], { target: 9 }); app['gold'] = 2;
    app['attempt'].best = 9;
    app.advance(1 / 60, false);
    return { cards, ending, best: JSON.parse(localStorage.getItem(key)!).best as Record<string, number> };
  }, [KEY, [...LOOP_WITNESSES['loop-1']!].map((letter) => letter.charCodeAt(0) - 65)] as const);
  expect(result).toEqual({ cards: [0], ending: 'none', best: { 'loop-1': 3 } });
});

test('a double tap on Build shows the building rise instead of starting the next stop', async ({ page }) => {
  await open(page, 'loop-1', ['board-1', 'tube-1']);
  await win(page, 'loop-1');
  await after(page, 1.5);
  await page.locator('#win-next').click({ trial: true }); // the sheet has stopped rising
  const button = (await page.locator('#win-next').boundingBox())!, at = [button.x + button.width / 2, button.y + button.height / 2] as const;
  const other = await page.evaluate(([x, y]) => {
    let other = 0;
    window.addEventListener('pointerup', (event) => { if (event.pointerId === 7) other++; });
    // Both taps inside one task: how fast a finger is does not depend on this machine. The second lands a little higher, on the
    // map's own Play button. The cover between the two screens may still be over it, but how long that lasts does depend on it.
    const tap = (target: Element, clientY: number): void => {
      const options = { bubbles: true, cancelable: true, clientX: x, clientY, detail: 1 };
      target.dispatchEvent(new PointerEvent('pointerdown', options)); target.dispatchEvent(new PointerEvent('pointerup', options)); target.dispatchEvent(new MouseEvent('click', options));
    };
    tap(document.elementFromPoint(x, y)!, y);
    const play = document.querySelector('#world .wv-play')!, higher = play.getBoundingClientRect().bottom - 5;
    if (Math.abs(higher - y) > 20) throw new Error('Play is no longer where the finger was');
    tap(play, higher);
    // Another finger, pressed elsewhere while the second tap is still down, keeps its own tap.
    const far = { bubbles: true, cancelable: true, clientX: x, clientY: 5, pointerId: 7 }, near = { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId: 8 };
    document.body.dispatchEvent(new PointerEvent('pointerdown', far)); document.body.dispatchEvent(new PointerEvent('pointerdown', near));
    document.body.dispatchEvent(new PointerEvent('pointerup', far)); document.body.dispatchEvent(new PointerEvent('pointerup', near));
    return other;
  }, at);
  expect(other).toBe(1);
  await expect(page.locator('body')).toHaveAttribute('data-screen', 'map');
  await page.waitForTimeout(500);
  await expect(page.locator('body')).toHaveAttribute('data-screen', 'map');
  // The guard is over: the same place answers again.
  await page.locator('#world .wv-play').tap();
  await expect(page.locator('body')).toHaveAttribute('data-screen', 'game');
});
