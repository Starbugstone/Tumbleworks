import { expect, test } from '@playwright/test';
import type { App } from '../../src/view/App';

/**
 * Clear plastic must not repaint the cargo behind it. The same frozen frame is drawn with the panes hidden and
 * shown, and only pixels a marble covers are compared. The older panes added pale blue light over the whole
 * marble: yellow faded to white in the funnel and red turned pink in the tubes.
 */
for (const board of [
  { id: 'board-89', pours: ['supply0', 'supply0', 'supply0', 'supply2', 'supply2'], ticks: 45 },
  { id: 'tube-32', pours: [], ticks: 5 },
]) {
  test(`${board.id}: marbles keep their colour behind the glass`, async ({ page }) => {
    test.setTimeout(180_000);
    await page.setViewportSize({ width: 375, height: 690 });
    await page.goto(`/?try=${board.id}&fx=0`);
    await page.waitForFunction(() => Boolean((window as unknown as { tumbleworks?: { app?: App } }).tumbleworks?.app?.runtime), undefined, { polling: 100 });
    const result = await page.evaluate(({ pours, ticks }) => {
      type Material = { name: string; clearcoat?: number; transparent: boolean };
      type Node = { visible: boolean; material?: Material; traverse(fn: (node: Node) => void): void };
      const { app } = (window as unknown as { tumbleworks: { app: App } }).tumbleworks;
      app.manualClock = true;
      app.advance(1 / 60, false);
      for (const target of pours) { app['activate'](target); for (let tick = 0; tick < ticks; tick++) app.advance(1 / 60, false); }
      const scene = (app.runtime as unknown as { view: { scene: Node } }).view.scene;
      const glass: Node[] = [], marbles: Node[] = [];
      scene.traverse((node) => {
        if (node.material?.name === 'clear-plastic') glass.push(node);
        if (node.material?.clearcoat) marbles.push(node);
      });
      const gl = app.stage.renderer.getContext();
      const width = gl.drawingBufferWidth, height = gl.drawingBufferHeight;
      const shot = (panes: boolean, cargo: boolean): Uint8Array => {
        for (const node of glass) node.visible = panes;
        for (const node of marbles) node.visible = cargo;
        app.runtime.render(1, 0);
        const pixels = new Uint8Array(width * height * 4);
        gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
        return pixels;
      };
      const empty = shot(false, false), bare = shot(false, true), seen = shot(true, true);
      const linear = (v: number): number => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
      const lab = (data: Uint8Array, at: number): [number, number, number] => {
        const r = linear(data[at]!), g = linear(data[at + 1]!), b = linear(data[at + 2]!);
        const f = (t: number): number => t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
        const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.9505), y = f(0.2126 * r + 0.7152 * g + 0.0722 * b), z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.089);
        return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
      };
      // Vivid marble pixels the panes touch at all, by hue: chroma left, and how far the colour moved.
      const groups: Record<string, { kept: number[]; moved: number[] }> = {};
      for (let at = 0; at < bare.length; at += 4) {
        const hidden = Math.abs(bare[at]! - empty[at]!) + Math.abs(bare[at + 1]! - empty[at + 1]!) + Math.abs(bare[at + 2]! - empty[at + 2]!);
        const touched = bare[at] !== seen[at] || bare[at + 1] !== seen[at + 1] || bare[at + 2] !== seen[at + 2];
        if (hidden < 40 || !touched) continue;
        const a = lab(bare, at), b = lab(seen, at);
        const chroma = Math.hypot(a[1], a[2]);
        if (chroma < 30) continue;
        const hue = (Math.atan2(a[2], a[1]) * 180 / Math.PI + 360) % 360;
        const name = hue < 50 ? 'red' : hue < 78 ? 'orange' : hue < 110 ? 'yellow' : hue < 230 ? 'green' : 'blue';
        const group = groups[name] ??= { kept: [], moved: [] };
        group.kept.push(Math.hypot(b[1], b[2]) / chroma);
        group.moved.push(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]));
      }
      const pick = (values: number[], share: number): number => values.sort((a, b) => a - b)[Math.floor(values.length * share)]!;
      return { panes: glass.length, groups: Object.fromEntries(Object.entries(groups).filter(([, g]) => g.kept.length > 60)
        .map(([name, g]) => [name, { pixels: g.kept.length, kept: pick(g.kept, 0.5), poorest: pick(g.kept, 0.1), moved: pick(g.moved, 0.5) }])) };
    }, board);
    console.log(board.id, JSON.stringify(result));
    expect(result.panes).toBeGreaterThan(0);
    expect(Object.keys(result.groups).length, 'colours seen through the glass').toBeGreaterThan(1);
    for (const [name, group] of Object.entries(result.groups)) {
      expect(group.kept, `${name}: typical chroma left behind the glass`).toBeGreaterThan(0.93);
      expect(group.poorest, `${name}: chroma left in the most covered tenth`).toBeGreaterThan(0.72);
      expect(group.moved, `${name}: typical colour shift (Lab)`).toBeLessThan(6);
    }
  });
}
