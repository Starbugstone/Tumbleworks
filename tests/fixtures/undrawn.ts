import { test as base } from '@playwright/test';

export { expect } from '@playwright/test';

/** What a page with this fixture offers. `canvasDrawn` fills the canvas as the game draws, for a test of the fixture itself. */
export type Undrawn = Window & { canvasDrawn: boolean; paintLastFrame(): void };

/**
 * The game without the pixels nobody reads. GitHub's machines and Playwright's browser have no graphics card, so
 * filling the canvas took most of a browser test's time and slowed the game itself: a map at a few frames a
 * second advances in slow motion. Everything else still runs, on every frame: the scene, the poses, the shaders,
 * the draw calls Three.js counts, the shadow maps and the light. Only what would land on the visible canvas is
 * left out, and noted down instead.
 *
 * `page.screenshot` replays those notes: the last frame the game drew by itself, command for command. It never asks
 * the game for one. A change the game forgot to draw is therefore as missing from the picture as from a player's screen.
 *
 * Use Playwright's own `test` where the pixels, or the time they take, are what is checked.
 */
export const test = base.extend<{ undrawn: void }>({
  undrawn: [async ({ context }, use) => {
    await context.addInitScript(leaveCanvasUndrawn);
    await use();
  }, { auto: true }],
  page: async ({ page }, use, testInfo) => {
    const shoot = page.screenshot.bind(page);
    page.screenshot = async (options) => {
      // A frame that cannot be replayed is an empty canvas in the picture, not a missing picture.
      await page.evaluate(() => (window as unknown as Undrawn).paintLastFrame()).catch((error: unknown) => console.warn(`The canvas stays empty in this picture: ${String(error)}`));
      return shoot(options);
    };
    await use(page);
    // Playwright's own picture of a failure has an empty canvas.
    if (testInfo.status !== testInfo.expectedStatus) await page.screenshot({ path: testInfo.outputPath('last-frame.png'), timeout: 15_000 }).catch(() => undefined);
  },
});

/** Runs in the page, before the game. */
function leaveCanvasUndrawn(): void {
  type Context = WebGL2RenderingContext;
  type Call = { run: (...args: unknown[]) => void; args: unknown[]; /** The program a uniform belongs to, or the unit a texture is bound to. */ within?: Call | undefined };
  type Canvas = {
    target: WebGLFramebuffer | null;
    /** The call that last set each piece of drawing state: Three.js repeats none that would change nothing. */
    state: Map<unknown, Call>;
    /** The last frame: every call since it began, and the state each piece had before the first of them changed it. */
    frame: { time: unknown; before: Map<unknown, Call | undefined>; calls: Call[] } | null;
  };
  const page = window as unknown as Undrawn, gl = WebGL2RenderingContext.prototype;
  const methods = gl as unknown as Record<string, Call['run']>;
  const canvases = new WeakMap<object, Canvas>();
  const canvasOf = (context: Context): Canvas => {
    let canvas = canvases.get(context.canvas);
    if (!canvas) canvases.set(context.canvas, canvas = { target: null, state: new Map(), frame: null });
    return canvas;
  };
  page.canvasDrawn = false;

  const { enable, disable, bindFramebuffer: bind } = gl;
  gl.bindFramebuffer = function (target, buffer) {
    if (target !== this.READ_FRAMEBUFFER) canvasOf(this).target = buffer;
    bind.call(this, target, buffer);
  };

  const keep = (value: unknown): unknown => ArrayBuffer.isView(value) ? (value as Float32Array).slice() : Array.isArray(value) ? [...value as unknown[]] : value;
  const note = (name: string, key: (args: unknown[], canvas: Canvas) => unknown, within?: string): void => {
    const run = methods[name]!;
    methods[name] = function (this: Context, ...args: unknown[]) {
      const canvas = canvasOf(this), { state, frame } = canvas, piece = key(args, canvas);
      const call: Call = { run, args: args.map(keep), within: within === undefined ? undefined : state.get(within) };
      if (frame) {
        if (!frame.before.has(piece)) frame.before.set(piece, state.get(piece));
        frame.calls.push(call);
      }
      state.set(piece, call);
      run.apply(this, args);
    };
  };
  for (const [piece, names] of Object.entries({
    blendFunc: ['blendFunc', 'blendFuncSeparate'], blendEquation: ['blendEquation', 'blendEquationSeparate'], blendColor: ['blendColor'],
    clearColor: ['clearColor'], clearDepth: ['clearDepth'], clearStencil: ['clearStencil'],
    colorMask: ['colorMask'], depthMask: ['depthMask'], stencilMask: ['stencilMask'], depthFunc: ['depthFunc'], stencilFunc: ['stencilFunc'], stencilOp: ['stencilOp'],
    cullFace: ['cullFace'], frontFace: ['frontFace'], lineWidth: ['lineWidth'], polygonOffset: ['polygonOffset'], scissor: ['scissor'], viewport: ['viewport'],
    program: ['useProgram'], vertexArray: ['bindVertexArray'], unit: ['activeTexture'],
  })) for (const name of names) note(name, () => piece);
  for (const name of ['enable', 'disable']) note(name, ([capability]) => `capability ${String(capability)}`);
  note('bindTexture', ([target], { state }) => `texture ${String(state.get('unit')?.args[0])} ${String(target)}`, 'unit');
  note('bindBufferBase', ([target, index]) => `buffer ${String(target)} ${String(index)}`);
  for (const name of Object.getOwnPropertyNames(gl)) {
    if (/^uniform(\d|Matrix)/.test(name)) note(name, ([location]) => location, 'program');
    if (/^vertexAttribI?\d/.test(name)) note(name, ([index]) => `attribute ${String(index)}`);
  }

  for (const name of ['clear', 'drawArrays', 'drawArraysInstanced', 'drawElements', 'drawElementsInstanced']) {
    const run = methods[name]!;
    methods[name] = function (this: Context, ...args: unknown[]) {
      const canvas = canvasOf(this);
      if (!canvas.target) {
        // The browser empties the canvas between frames, and a full clear covers what this one drew before.
        const time = document.timeline.currentTime, whole = name === 'clear' && (Number(args[0]) & this.COLOR_BUFFER_BIT) !== 0 && canvas.state.get(`capability ${this.SCISSOR_TEST}`)?.run !== enable;
        if (!canvas.frame || canvas.frame.time !== time || whole) canvas.frame = { time, before: new Map(), calls: [] };
        canvas.frame.calls.push({ run, args });
        if (!page.canvasDrawn) return;
      }
      run.apply(this, args);
    };
  }

  // A canvas given a size is empty until the game draws again.
  for (const side of ['width', 'height'] as const) {
    const property = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, side)!;
    Object.defineProperty(HTMLCanvasElement.prototype, side, { ...property, set(this: HTMLCanvasElement, value: number) {
      const canvas = canvases.get(this);
      if (canvas) canvas.frame = null;
      property.set!.call(this, value);
    } });
  }

  page.paintLastFrame = () => {
    for (const element of document.querySelectorAll('canvas')) {
      const canvas = canvases.get(element), context = canvas?.frame && element.getContext('webgl2');
      if (!canvas?.frame || !context) continue;
      const { target, state, frame: { before, calls } } = canvas, again = ({ run, args }: Call): void => run.apply(context, args);
      bind.call(context, context.FRAMEBUFFER, null);
      for (const [piece, call] of before) {
        if (call?.within) again(call.within);
        if (call) again(call);
        else if (typeof piece === 'string' && piece.startsWith('capability ')) disable.call(context, Number(piece.slice(11)));
      }
      for (const piece of ['program', 'unit']) { const call = before.get(piece) ?? state.get(piece); if (call) again(call); }
      calls.forEach(again);
      bind.call(context, context.FRAMEBUFFER, target);
    }
  };
}
