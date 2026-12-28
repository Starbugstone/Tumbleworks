import type { Page } from '@playwright/test';
import { CAMPAIGN } from '../../src/campaign';
import themes from '../../src/world/village-themes.json' with { type: 'json' };
import { expect, test } from '../fixtures/undrawn';

const KEY = 'tumbleworks.progress.v1';
const NAMES = themes.flatMap((theme) => theme.name);
interface Saved { completed: string[]; trim?: string; poured?: number }

/** The map after sixteen wins that never beat one gold marble each. */
async function map(page: Page): Promise<void> {
  await page.addInitScript(({ key, completed }) => { if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ completed, muted: true })); },
    { key: KEY, completed: CAMPAIGN.slice(0, 16).map((level) => level.id) });
  await page.goto('/');
  await expect(page.locator('#boot')).toBeHidden({ timeout: 90_000 });
  await expect(page.locator('#journey-transition')).toBeHidden();
  await expect(page.locator('body')).toHaveAttribute('data-screen', 'map');
}
const saved = (page: Page): Promise<Saved> => page.evaluate((key) => JSON.parse(localStorage.getItem(key)!) as Saved, KEY);

test('the jar opens a finish by touch, refuses one that is not earned, and keeps the choice', async ({ page }) => {
  await map(page);
  const jar = page.locator('.jar'), sheet = page.locator('.jar-sheet');
  await expect(jar).toContainText('16');
  const box = (await jar.boundingBox())!;
  expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
  await jar.tap();
  await expect(sheet).toBeVisible();
  await expect(sheet.locator('[data-trim]')).toHaveCount(12);
  await expect(sheet.locator('[aria-disabled=false]')).toHaveCount(2);
  await sheet.evaluate((element) => Promise.all(element.getAnimations().map((animation) => animation.finished))); // it slides up
  const inside = (await sheet.boundingBox())!, viewport = page.viewportSize()!;
  expect(inside.y).toBeGreaterThanOrEqual(0);
  expect(inside.y + inside.height).toBeLessThanOrEqual(viewport.height);
  // Marked as disabled for a screen reader, yet a finger can still land on it.
  await sheet.locator('[data-trim=silver]').tap({ force: true });
  expect((await saved(page)).trim).toBeUndefined();
  await expect(sheet.locator('[data-trim=brass]')).toHaveAttribute('aria-pressed', 'false');
  await sheet.locator('[data-trim=brass]').tap();
  await expect(sheet.locator('[data-trim=brass]')).toHaveAttribute('aria-pressed', 'true');
  expect((await saved(page)).trim).toBe('brass');
  await sheet.getByRole('button', { name: 'Close' }).tap();
  await expect(sheet).toBeHidden();
  await page.reload();
  await expect(page.locator('body')).toHaveAttribute('data-screen', 'map', { timeout: 90_000 });
  await expect(page.locator('#journey-transition')).toBeHidden();
  await jar.tap();
  await expect(sheet.locator('[data-trim=brass]')).toHaveAttribute('aria-pressed', 'true');
});

test('the jar leaves with the map and covers none of its controls', async ({ page }) => {
  await map(page);
  const covered = await page.evaluate((names) => {
    const jar = document.querySelector('.jar')!.getBoundingClientRect();
    const under = (box: DOMRect): boolean => box.width > 0 && box.left < jar.right && box.right > jar.left && box.top < jar.bottom && box.bottom > jar.top;
    const buttons = [...document.querySelectorAll<HTMLElement>('#world button')].filter((other) => !other.closest('.jar, .jar-sheet') && under(other.getBoundingClientRect())).map((other) => other.className);
    // The heading's box spans the screen; only its letters matter, for every village in both languages.
    const title = document.querySelector('.wv-heading h1')!, letters = document.createRange();
    return [...buttons, ...names.filter((name) => { title.textContent = name; letters.selectNodeContents(title); return under(letters.getBoundingClientRect()); })];
  }, NAMES);
  expect(covered).toEqual([]);
  await page.getByRole('button', { name: 'Islands', exact: true }).click();
  await expect(page.locator('.jar')).toBeHidden();
});

test('marbles the jar has not shown yet pour in once, also after another screen cut them off', async ({ page }) => {
  // What the save says at the moment the loading screen goes: nothing may have poured behind it.
  await page.addInitScript(() => addEventListener('DOMContentLoaded', () => {
    const boot = document.getElementById('boot')!;
    new MutationObserver((_, observer) => {
      if (!boot.hidden) return;
      observer.disconnect();
      Object.assign(window, { pouredBehindBoot: JSON.parse(localStorage.getItem('tumbleworks.progress.v1')!).poured ?? 0 });
    }).observe(boot, { attributes: true, attributeFilter: ['hidden'] });
  }));
  await map(page);
  await expect.poll(async () => (await saved(page)).poured, { timeout: 30_000 }).toBe(16);
  expect(await page.evaluate(() => (window as unknown as { pouredBehindBoot: number }).pouredBehindBoot)).toBe(0);
  const flight = await page.evaluate(() => {
    const { jar } = (window as unknown as { tumbleworks: { app: { world: { jar: { show(gold: number, most: number): void; hide(): void } } } } }).tumbleworks.app.world;
    const flying = () => document.querySelectorAll('.jar-marble').length;
    jar.show(20, 900); const first = flying(); jar.hide(); // a film takes over the map
    jar.show(20, 900); const again = flying(); jar.hide();
    jar.show(16, 900);
    return { first, again, none: flying() };
  });
  expect(flight).toEqual({ first: 4, again: 4, none: 0 });
  expect((await saved(page)).poured).toBe(16);
});

test('a new finish glows until the jar is opened, which also puts the marbles still in the air inside', async ({ page }) => {
  await map(page);
  await expect.poll(async () => (await saved(page)).poured, { timeout: 30_000 }).toBe(16);
  const seen = await page.evaluate(() => {
    const { jar } = (window as unknown as { tumbleworks: { app: { world: { jar: { show(gold: number, most: number): void; hide(): void } } } } }).tumbleworks.app.world;
    const button = document.querySelector<HTMLElement>('.jar')!, glow = () => button.classList.contains('opened');
    const flying = () => document.querySelectorAll('.jar-marble').length;
    const first = glow(); // copper, never looked at
    jar.hide(); jar.show(16, 900); const again = glow();
    jar.show(20, 900); const before = [flying(), button.textContent];
    button.click();
    return { first, again, before, after: [flying(), button.textContent, glow()] };
  });
  expect(seen).toEqual({ first: true, again: true, before: [4, '16'], after: [0, '20', false] });
  expect((await saved(page)).poured).toBe(20);
  const sheet = page.locator('.jar-sheet');
  await expect(sheet).toContainText('20 / ');
  await page.touchscreen.tap(20, 200); // open water, away from the sheet
  await expect(sheet).toBeHidden();
  // The jar itself opens and closes it: the tap that closes must not open it again.
  await page.locator('.jar').tap();
  await expect(sheet).toBeVisible();
  await page.locator('.jar').tap();
  await expect(sheet).toBeHidden();

  // Another tab has earned, poured and looked at more since this map was drawn: nothing goes back, and nothing glows for a finish already seen.
  const stale = await page.evaluate((key) => {
    const button = document.querySelector<HTMLElement>('.jar')!;
    localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key)!), poured: 45, looked: 45 }));
    button.click();
    const { poured, looked } = JSON.parse(localStorage.getItem(key)!);
    return { poured, looked, glow: button.classList.contains('opened') };
  }, KEY);
  expect(stale).toEqual({ poured: 45, looked: 45, glow: false });
  // Nor does a marble that lands here after the other tab has moved on.
  await page.evaluate((key) => {
    const { jar } = (window as unknown as { tumbleworks: { app: { world: { jar: { show(gold: number, most: number): void } } } } }).tumbleworks.app.world;
    const write = (poured: number): void => localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key)!), poured }));
    write(16); jar.show(18, 900); write(45);
  }, KEY);
  await expect(page.locator('.jar')).toContainText('18');
  await expect(page.locator('.jar-marble')).toHaveCount(0);
  expect((await saved(page)).poured).toBe(45);
});
