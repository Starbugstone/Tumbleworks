import { test as base } from '@playwright/test';
import type { App } from '../../src/view/App';

export { expect } from '@playwright/test';

type Undrawn = Window & { tumbleworks?: { app: App }; canvasDrawn: boolean };

/**
 * The game without the pixels nobody reads. GitHub's machines and Playwright's browser have no graphics card, so
 * filling the canvas took most of a browser test's time and slowed the game itself: a map at a few frames a
 * second advances in slow motion. Everything else still runs, on every frame: the scene, the poses, the shaders,
 * the draw calls Three.js counts, the shadow maps and the light. Only what would land on the visible canvas is
 * left out. `page.screenshot` draws the moment it is taken at, without letting time pass.
 *
 * Use Playwright's own `test` where the pixels, or the time they take, are what is checked.
 */
export const test = base.extend<{ undrawn: void }>({
  undrawn: [async ({ context }, use) => {
    await context.addInitScript(() => {
      const page = window as unknown as Undrawn, gl = WebGL2RenderingContext.prototype;
      const offscreen = new WeakSet<WebGL2RenderingContext>();
      page.canvasDrawn = false;
      const bind = gl.bindFramebuffer;
      gl.bindFramebuffer = function (target, buffer) {
        if (target !== this.READ_FRAMEBUFFER) { if (buffer) offscreen.add(this); else offscreen.delete(this); }
        bind.call(this, target, buffer);
      };
      for (const name of ['clear', 'drawArrays', 'drawArraysInstanced', 'drawElements', 'drawElementsInstanced'] as const) {
        const draw = gl[name] as (...args: unknown[]) => void;
        (gl as unknown as Record<string, unknown>)[name] = function (this: WebGL2RenderingContext, ...args: unknown[]) {
          if (page.canvasDrawn || offscreen.has(this)) draw.apply(this, args);
        };
      }
    });
    await use();
  }, { auto: true }],
  page: async ({ page }, use) => {
    const shoot = page.screenshot.bind(page);
    page.screenshot = async (options) => {
      await page.evaluate(() => {
        const view = window as unknown as Undrawn, app = view.tumbleworks?.app;
        view.canvasDrawn = true;
        if (!app) return;
        app['redraw'] = app['world']['dirty'] = true;
        app.advance(0);
      });
      try { return await shoot(options); }
      finally { await page.evaluate(() => { (window as unknown as Undrawn).canvasDrawn = false; }); }
    };
    await use(page);
  },
});
