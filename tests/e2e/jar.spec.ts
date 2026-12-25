import { expect, test, type Page } from '@playwright/test';
import { CAMPAIGN } from '../../src/campaign';

const KEY = 'tumbleworks.progress.v1';
interface Saved { completed: string[]; trim?: string }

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
  const inside = (await sheet.boundingBox())!, viewport = page.viewportSize()!;
  expect(inside.y).toBeGreaterThanOrEqual(0);
  expect(inside.y + inside.height).toBeLessThanOrEqual(viewport.height);
  await sheet.locator('[data-trim=silver]').tap();
  expect((await saved(page)).trim).toBeUndefined();
  await expect(sheet.locator('[data-trim=brass]')).toHaveAttribute('aria-pressed', 'true');
  await sheet.locator('[data-trim=copper]').tap();
  await expect(sheet.locator('[data-trim=copper]')).toHaveAttribute('aria-pressed', 'true');
  expect((await saved(page)).trim).toBe('copper');
  await sheet.getByRole('button', { name: 'Close' }).tap();
  await expect(sheet).toBeHidden();
  await page.reload();
  await expect(page.locator('body')).toHaveAttribute('data-screen', 'map', { timeout: 90_000 });
  await expect(page.locator('#journey-transition')).toBeHidden();
  await jar.tap();
  await expect(sheet.locator('[data-trim=copper]')).toHaveAttribute('aria-pressed', 'true');
});

test('the jar leaves with the map and covers none of its controls', async ({ page }) => {
  await map(page);
  const covered = await page.evaluate(() => {
    const jar = document.querySelector('.jar')!.getBoundingClientRect();
    return [...document.querySelectorAll<HTMLElement>('#world button, #world h1')].filter((other) => !other.closest('.jar, .jar-sheet') && other.offsetParent).filter((other) => {
      const box = other.getBoundingClientRect();
      return box.width > 0 && box.left < jar.right && box.right > jar.left && box.top < jar.bottom && box.bottom > jar.top;
    }).map((other) => other.className || other.textContent);
  });
  expect(covered).toEqual([]);
  await page.getByRole('button', { name: 'Islands', exact: true }).click();
  await expect(page.locator('.jar')).toBeHidden();
});
