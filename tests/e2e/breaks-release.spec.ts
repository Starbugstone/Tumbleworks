import { chromium, expect, test, type Page } from '@playwright/test';
import { CAMPAIGN } from '../../src/campaign';
import { solveTube, TubeRules } from '../../src/puzzles/rules';
import { TUBE_BOARDS } from '../../src/puzzles/levels';
import { PHONE } from '../fixtures/viewports';

/**
 * The hosting build under its two real names, which is what separates a player from a tester. site-test.sh points both
 * names at its own Apache; nothing here reaches the real hosts. Not for the dev server, where every host may preview.
 */
const SITE = process.env.BREAKS_RELEASE_SITE;
test.skip(!SITE, 'needs the hosting build: tests/o2switch/site-test.sh');
test.describe.configure({ mode: 'serial' });

const GAME = 'tumbleworks.starbugstone.com', PREPROD = `preprod.${GAME}`;
const STOP = 11;
const board = CAMPAIGN[STOP]!;

const launch = () => chromium.launch({ args: [
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist',
  `--host-resolver-rules=MAP ${GAME} ${SITE}, MAP ${PREPROD} ${SITE}, MAP * ~NOTFOUND, EXCLUDE ${SITE}`,
] });

/** Wins the fourth stop's last puzzle through the page's own controls. Returns every address asked for. */
async function finishStop(host: string, check: (page: Page) => Promise<void>): Promise<string[]> {
  const browser = await launch();
  try {
    // The host's proxy sets this header; without it .htaccess sends the browser to HTTPS.
    const page = await browser.newPage({ viewport: PHONE, hasTouch: true, isMobile: true, locale: 'en-GB', extraHTTPHeaders: { 'X-Forwarded-Proto': 'https' } });
    const asked: string[] = [];
    page.on('request', request => { if (!/^(data|blob):/.test(request.url())) asked.push(request.url()); });
    await page.addInitScript(ids => {
      if (!localStorage.getItem('tumbleworks.progress.v1')) localStorage.setItem('tumbleworks.progress.v1', JSON.stringify({ completed: ids, muted: true, current: null }));
    }, CAMPAIGN.slice(0, STOP).map(level => level.id));
    await page.goto(`http://${host}/?ads=preview`);
    await expect(page.locator('#boot')).toBeHidden({ timeout: 120_000 });
    await expect(page.locator('canvas[data-world-scene="ready"]')).toBeVisible({ timeout: 120_000 });
    await page.locator('#world .wv-play').tap();
    await expect(page.locator('body')).toHaveAttribute('data-screen', 'game');
    await expect(page.locator('#journey-transition')).toBeHidden();
    const tubes = TUBE_BOARDS.find(each => each.id === board.id)!, controls = page.locator('#board-controls button');
    await expect(controls).toHaveCount(tubes.tubes.length);
    for (const move of solveTube(tubes, new TubeRules(tubes).snapshot())!) {
      await controls.nth(move.from).dispatchEvent('click');
      await controls.nth(move.to).dispatchEvent('click');
    }
    await page.locator('#win-next').tap({ timeout: 60_000 });
    await expect(page.locator('body')).toHaveAttribute('data-screen', 'map', { timeout: 60_000 });
    await check(page);
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('tumbleworks.progress.v1')!) as { completed: string[] });
    expect(saved.completed).toEqual(CAMPAIGN.slice(0, STOP + 1).map(level => level.id));
    expect(asked.filter(url => new URL(url).host !== host), 'every request goes to the game itself').toEqual([]);
    return asked;
  } finally { await browser.close(); }
}

test('a player on the production name never gets the preview, even by asking', async () => {
  const asked = await finishStop(GAME, async page => {
    await page.waitForTimeout(8000);
    await expect(page.locator('.stop-break')).toHaveCount(0);
    await expect(page.locator('#break-setting')).toHaveCount(0);
    expect(await page.evaluate(() => Object.keys(localStorage).filter(key => key.includes('breaks')))).toEqual([]);
  });
  expect(asked.filter(url => /\/(breaks|trials|relay-trial|trial-cards)-/.test(url))).toEqual([]);
});

test('a tester on the preprod name gets the question, and pretend windows only', async () => {
  const asked = await finishStop(PREPROD, async page => {
    await page.locator('.stop-break button', { hasText: 'Allow' }).tap({ timeout: 60_000 });
    await page.locator('#pretend-consent button', { hasText: 'Accept' }).tap();
    await expect(page.locator('.stop-break')).toContainText('Ads are on.');
  });
  expect(asked.filter(url => /\/breaks-.*\.js/.test(url))).toHaveLength(1);
});

/** docs/switch-machine.md and docs/relay.md: the puzzles on trial, asked for by their address with an empty save. */
for (const [level, name] of [['switch-2', 'Switch Machine'], ['relay-2', 'Relay']] as const) for (const [host, screen, files] of [[GAME, 'map', 0], [PREPROD, 'game', 1]] as const) {
  test(`${host} ${files ? 'opens' : 'does not know'} ${level} on trial`, async () => {
    const browser = await launch();
    try {
      const page = await browser.newPage({ viewport: PHONE, hasTouch: true, isMobile: true, extraHTTPHeaders: { 'X-Forwarded-Proto': 'https' } });
      const asked: string[] = [];
      page.on('request', request => asked.push(request.url()));
      await page.goto(`http://${host}/?workshop=${level}`);
      await expect(page.locator('#boot')).toBeHidden({ timeout: 120_000 });
      await expect(page.locator('body')).toHaveAttribute('data-screen', screen);
      if (files) await expect(page.locator('#level-name')).toHaveText(`2 · ${name}`);
      else { await page.locator('#world-workshop').tap({ timeout: 120_000 }); await expect(page.locator('.wv-experiments')).toBeVisible(); await expect(page.locator('.trials')).toHaveCount(0); }
      for (const file of [/\/trials-.*\.js/, /\/relay-trial-.*\.js/, /\/trial-cards-.*\.js/]) expect(asked.filter(url => file.test(url))).toHaveLength(files);
    } finally { await browser.close(); }
  });
}
