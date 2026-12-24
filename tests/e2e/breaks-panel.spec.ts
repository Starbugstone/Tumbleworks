import { expect, test, type Page } from '@playwright/test';
import type { breakPanel, CONSENT_KEY, pretendBreaks } from '../fixtures/break-panel';

type Panel = ReturnType<typeof breakPanel>;
type PanelWindow = Window & { panel: Panel; fixture: { breakPanel: typeof breakPanel; pretendBreaks: typeof pretendBreaks; CONSENT_KEY: typeof CONSENT_KEY } };

// The bar without the game, on a small file of the same site, with replies timed by the test.
test.beforeEach(async ({ page }) => {
  // After an edit, Vite tells the first page that connects to reload, which would wipe the bar mid-test.
  await page.routeWebSocket(/.*/, () => undefined);
  await page.goto('/village-themes.json');
  await page.evaluate(() => document.body.replaceChildren());
  await page.evaluate(async () => {
    const path = '/tests/fixtures/break-panel.ts', probe = window as unknown as PanelWindow;
    probe.fixture = await import(/* @vite-ignore */ path) as PanelWindow['fixture'];
    probe.panel = probe.fixture.breakPanel();
  });
});
const bar = (page: Page) => page.locator('.stop-break');
const seen = (page: Page) => page.evaluate(() => {
  const { panel } = window as unknown as PanelWindow, request = panel.breaks.requests[0];
  return { on: panel.choice.on, asked: panel.breaks.requests.length, shows: request?.shows, ended: request?.signal.aborted, covers: panel.covers };
});
/** Allowed, offered and asked for: the ad host now owes an answer. */
async function asking(page: Page): Promise<void> {
  await page.evaluate(async () => { const { panel } = window as unknown as PanelWindow; await panel.choice.allow(); panel.stop.stopBuilt(3); });
  await bar(page).getByRole('button', { name: 'Show ad' }).click();
  await expect.poll(async () => (await seen(page)).asked).toBe(1);
}
const fill = (page: Page) => page.evaluate(async () => {
  (window as unknown as PanelWindow).panel.breaks.requests[0]!.fill();
  await new Promise(resolve => setTimeout(resolve, 50));
});

test('an ad in time shows once, covers the game and gives it back', async ({ page }) => {
  await asking(page);
  await fill(page);
  expect(await seen(page)).toMatchObject({ shows: 1, covers: [true] });
  await page.evaluate(() => (window as unknown as PanelWindow).panel.breaks.requests[0]!.close());
  await expect(bar(page)).toHaveCount(0);
  expect((await seen(page)).covers).toEqual([true, false]);
});

for (const [name, leave] of [
  ['the player went on', panel => panel.stop.leave()],
  ['the tab was hidden', panel => panel.stop.hidden()],
  ['the player touched the map', panel => panel.stop.touched(document.body)],
  ['ads were turned off', panel => { panel.choice.refuse(); panel.stop.check(); }],
] satisfies [string, (panel: Panel) => void][]) {
  test(`an ad that arrives after ${name} is never shown`, async ({ page }) => {
    await asking(page);
    await page.evaluate(`(${leave.toString()})(window.panel)`);
    await expect(bar(page)).toHaveCount(0);
    expect((await seen(page)).ended).toBe(true);
    await fill(page);
    expect(await seen(page)).toMatchObject({ shows: 0, covers: [] });
    await expect(bar(page)).toHaveCount(0);
  });
}

test('an ad that takes too long is never shown', async ({ page }) => {
  await asking(page);
  // As after a reload, when the platform has not been asked yet: being slow is not a no.
  await page.evaluate(() => { (window as unknown as PanelWindow).panel.breaks.consent = 'none'; });
  await expect(bar(page)).toContainText('No ad this time.', { timeout: 6000 });
  await fill(page);
  expect(await seen(page)).toMatchObject({ on: true, shows: 0, covers: [] });
  await expect(bar(page)).toHaveCount(0, { timeout: 4000 });
});

test('a consent the platform has lost turns ads off', async ({ page }) => {
  await asking(page);
  await page.evaluate(() => { const { panel } = window as unknown as PanelWindow; panel.breaks.consent = 'refused'; panel.breaks.requests[0]!.none(); });
  await expect(bar(page)).toContainText('No ad this time.');
  expect((await seen(page)).on).toBe(false);
});

test('"Keep off" beats a consent window still open in another tab', async ({ page }) => {
  await page.evaluate(() => { (window as unknown as PanelWindow).panel.stop.stopBuilt(3); });
  const settled = await page.evaluateHandle(() => {
    const other = (window as unknown as PanelWindow).fixture.breakPanel();
    other.breaks.reply = null;
    return { other, allowed: other.choice.allow() };
  });
  await bar(page).getByRole('button', { name: 'Keep off' }).click();
  await expect(bar(page)).toContainText('Ads stay off.');
  expect(await settled.evaluate(({ other, allowed }) => { other.breaks.answer('granted'); return allowed; })).toBe(false);
  expect((await seen(page)).on).toBe(false);
});

test('every word is announced by one status that was there first', async ({ page }) => {
  const status = page.locator('p[role=status]');
  await expect(status).toBeEmpty();
  const heard = await status.evaluateHandle(element => {
    const words: string[] = [];
    new MutationObserver(() => { if (element.textContent) words.push(element.textContent); }).observe(element, { childList: true });
    return words;
  });
  await page.evaluate(() => { (window as unknown as PanelWindow).panel.stop.stopBuilt(3); });
  await expect(page.getByRole('region', { name: 'Allow ads between stops?' })).toBeVisible();
  await bar(page).getByRole('button', { name: 'Keep off' }).click();
  await expect(page.getByRole('region', { name: /^Ads stay off/ })).toBeVisible();
  expect(await heard.jsonValue()).toEqual(['Allow ads between stops?', 'Ads stay off. You can change this in Settings.']);
  await expect(bar(page)).toHaveCount(0, { timeout: 5000 });
  await expect(status).toBeEmpty();
});

test('the pretend platform admits what the browser did not keep or clear', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const { pretendBreaks, CONSENT_KEY } = (window as unknown as PanelWindow).fixture;
    const items = new Map<string, string>(); let writes = true, removes = true, reads = true;
    const storage = { getItem: (key: string) => { if (!reads) throw new Error('blocked'); return items.get(key) ?? null; }, setItem: (key: string, value: string) => { if (writes) items.set(key, value); }, removeItem: (key: string) => { if (removes) items.delete(key); } };
    const breaks = pretendBreaks(storage, 'fill', () => 'mine', () => undefined);
    const accept = (): Promise<string> => { const answer = breaks.confirm(); document.querySelectorAll<HTMLButtonElement>('#pretend-consent button')[1]!.click(); return answer; };
    writes = false; const dropped = await accept();
    writes = true; const kept = await accept();
    const ask = (): Promise<unknown> => breaks.request({ signal: new AbortController().signal });
    const ad = await ask() !== null;
    const waiting = ask(); items.delete(CONSENT_KEY); const lost = await waiting, after = breaks.consent;
    await accept();
    reads = false; removes = false; const blocked = await breaks.forget();
    reads = true; const stuck = await breaks.forget();
    removes = true; const cleared = await breaks.forget();
    return { dropped, kept, ad, lost, after, blocked, stuck, cleared, left: items.has(CONSENT_KEY) };
  });
  expect(result).toEqual({ dropped: 'none', kept: 'granted', ad: true, lost: null, after: 'none', blocked: false, stuck: false, cleared: true, left: false });
});
