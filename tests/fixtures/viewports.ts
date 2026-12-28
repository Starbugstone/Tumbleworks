import type { Page } from '@playwright/test';

/** Reference upright phone with browser bars visible; small and landscape phones are unsupported. */
export const PHONE = { width: 375, height: 690 } as const;
export const DESKTOP = { width: 1365, height: 900 } as const;

/**
 * Another window size, once the game has heard of it: until then its labels stand where they were. For a game whose clock the
 * test holds there is more: the browser announces the size a moment later, which empties
 * the canvas: a frame drawn before that is lost, and with the clock held no other follows.
 */
export async function resizeHeld(page: Page, size: { readonly width: number; readonly height: number }): Promise<void> {
  await page.setViewportSize(size);
  await page.waitForFunction(({ width, height }) => {
    const canvas = document.querySelector<HTMLCanvasElement>('#scene')!;
    return innerWidth === width && Math.abs(canvas.width / canvas.height - width / height) < 0.01;
  }, size);
}
