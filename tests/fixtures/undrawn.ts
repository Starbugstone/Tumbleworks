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
 * The notes point at the game's textures, meshes and shaders; once any of those has changed and no new frame followed,
 * the old one cannot be shown any more, and the screenshot fails and says so.
 *
 * The first frame of a scene, or at a new size, is simply drawn. So is every frame with the finishing pass, which shows the scene through a
 * texture, and every frame after a lost context.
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
    const paint = () => page.evaluate(() => (window as unknown as Undrawn).paintLastFrame());
    page.screenshot = async (options) => { await paint(); return shoot(options); };
    await use(page);
    // Playwright's own picture of a failure has an empty canvas, or an old frame on it. So has this one if the last frame cannot be shown.
    if (testInfo.status !== testInfo.expectedStatus) {
      await paint().catch((error: unknown) => console.warn(`last-frame.png does not show the last frame: ${String(error)}`));
      await shoot({ path: testInfo.outputPath('last-frame.png'), timeout: 15_000 }).catch(() => undefined);
    }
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
    frame: { before: Map<unknown, Call | undefined>; calls: Call[]; /** Whether anything but a clear is on it yet. */ used: boolean; /** The first call since that changed something it may have been drawn from. */ changed?: string } | null;
    /** From here on the canvas is drawn like any other, and nothing is noted. */
    real: boolean;
    /** When the last frame began, and whether the next is the first of a new scene, which comes with a shadow map of its own, or of a new size: that one rewrites textures between its draws, and is drawn. */
    time: unknown; fresh: boolean;
    /** How often the canvas was drawn on, and how often it had been when each texture, buffer and the like was made. */
    draws: number; made: WeakMap<object, number>;
  };
  const page = window as unknown as Undrawn, gl = WebGL2RenderingContext.prototype;
  const methods = gl as unknown as Record<string, Call['run']>;
  const canvases = new WeakMap<object, Canvas>();
  const canvasOf = (context: Context): Canvas => {
    let canvas = canvases.get(context.canvas);
    if (!canvas) {
      const fresh: Canvas = canvas = { target: null, state: new Map(), frame: null, time: null, real: false, fresh: true, draws: 0, made: new WeakMap() };
      canvases.set(context.canvas, fresh);
      // Everything noted belongs to the context that is gone, and so does what was on the canvas.
      context.canvas.addEventListener('webglcontextlost', () => { fresh.real = true; fresh.frame = null; });
    }
    return canvas;
  };
  page.canvasDrawn = false;

  const { enable, disable, bindFramebuffer: bind } = gl;
  gl.bindFramebuffer = function (target, buffer) {
    if (target !== this.READ_FRAMEBUFFER) canvasOf(this).target = buffer;
    bind.call(this, target, buffer);
  };

  // One object for each uniform, however often it is looked up: it is what its last value is noted under.
  const uniforms = new WeakMap<WebGLProgram, Map<string, WebGLUniformLocation | null>>(), { getUniformLocation: locate } = gl;
  gl.getUniformLocation = function (program, name) {
    const known = uniforms.get(program) ?? new Map<string, WebGLUniformLocation | null>(), plain = name.replace(/\[0\]$/, '');
    uniforms.set(program, known);
    if (!known.has(plain)) known.set(plain, locate.call(this, program, name));
    return known.get(plain)!;
  };

  const keep = (value: unknown): unknown => ArrayBuffer.isView(value) ? (value as Float32Array).slice() : Array.isArray(value) ? [...value as unknown[]] : value;
  const note = (name: string, key: (args: unknown[], canvas: Canvas) => unknown, within?: string): void => {
    const run = methods[name]!;
    methods[name] = function (this: Context, ...args: unknown[]) {
      const canvas = canvasOf(this);
      if (canvas.real) return run.apply(this, args);
      const { state, frame } = canvas, piece = key(args, canvas);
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

  /** What a call is about to change. Something made since the canvas was last drawn on cannot be part of the picture. */
  const change = (context: Context, name: string, thing: unknown): void => {
    const canvas = canvasOf(context);
    if (!canvas.frame?.used || (thing && canvas.made.get(thing) === canvas.draws)) return;
    canvas.frame.changed ??= name;
  };
  const changes = (names: string[], thing: (context: Context, args: unknown[]) => unknown): void => {
    for (const name of names) {
      const run = methods[name]!;
      methods[name] = function (this: Context, ...args: unknown[]) { change(this, name, thing(this, args)); run.apply(this, args); };
    }
  };
  for (const name of ['createTexture', 'createBuffer', 'createVertexArray', 'createProgram', 'createFramebuffer']) {
    const make = methods[name] as unknown as (this: Context) => object;
    methods[name] = function (this: Context) { const thing = make.call(this), canvas = canvasOf(this); canvas.made.set(thing, canvas.draws); canvas.fresh ||= name === 'createFramebuffer'; return thing; };
  }
  const { TEXTURE_2D, TEXTURE_3D, TEXTURE_2D_ARRAY, TEXTURE_BINDING_2D, TEXTURE_BINDING_3D, TEXTURE_BINDING_2D_ARRAY, TEXTURE_BINDING_CUBE_MAP } = gl;
  const textures = new Map<unknown, number>([[TEXTURE_2D, TEXTURE_BINDING_2D], [TEXTURE_3D, TEXTURE_BINDING_3D], [TEXTURE_2D_ARRAY, TEXTURE_BINDING_2D_ARRAY]]);
  const buffers = new Map<unknown, number>([[gl.ARRAY_BUFFER, gl.ARRAY_BUFFER_BINDING], [gl.ELEMENT_ARRAY_BUFFER, gl.ELEMENT_ARRAY_BUFFER_BINDING]]);
  const all = (start: RegExp): string[] => Object.getOwnPropertyNames(gl).filter((name) => start.test(name));
  changes(all(/^(tex|copyTex|compressedTex|generateMipmap)/), (context, [target]) => context.getParameter(textures.get(target) ?? TEXTURE_BINDING_CUBE_MAP));
  changes(['bufferData', 'bufferSubData', 'copyBufferSubData'], (context, [target]) => buffers.has(target) && context.getParameter(buffers.get(target)!));
  changes(all(/^(vertexAttribI?Pointer|vertexAttribDivisor|(en|dis)ableVertexAttribArray)$/), (context) => context.getParameter(context.VERTEX_ARRAY_BINDING));
  changes(['linkProgram', 'uniformBlockBinding'], (_, [program]) => program);
  changes(['deleteTexture', 'deleteBuffer', 'deleteVertexArray', 'deleteProgram'], () => null);
  const { bindBuffer, linkProgram } = gl;
  gl.linkProgram = function (program) { uniforms.delete(program); linkProgram.call(this, program); };
  gl.bindBuffer = function (target, buffer) {
    if (target === this.ELEMENT_ARRAY_BUFFER) change(this, 'bindBuffer', this.getParameter(this.VERTEX_ARRAY_BINDING));
    bindBuffer.call(this, target, buffer);
  };
  // A target made just now may still be given an older texture to fill.
  for (const name of ['framebufferTexture2D', 'framebufferTextureLayer']) {
    const run = methods[name]!;
    methods[name] = function (this: Context, ...args: unknown[]) {
      const canvas = canvasOf(this), texture = args[name === 'framebufferTexture2D' ? 3 : 2] as WebGLTexture | null;
      if (texture && canvas.target && canvas.made.get(texture) !== canvas.draws) canvas.made.delete(canvas.target);
      run.apply(this, args);
    };
  }
  // Only the finishing pass copies one target into another; the canvas then shows a picture of the scene, not the scene.
  for (const name of all(/^(blitFramebuffer|clearBuffer|drawRangeElements)/)) {
    const run = methods[name]!;
    methods[name] = function (this: Context, ...args: unknown[]) {
      const canvas = canvasOf(this);
      change(this, name, null);
      canvas.real = true;
      run.apply(this, args);
    };
  }

  for (const name of ['clear', 'drawArrays', 'drawArraysInstanced', 'drawElements', 'drawElementsInstanced']) {
    const run = methods[name]!;
    methods[name] = function (this: Context, ...args: unknown[]) {
      const canvas = canvasOf(this);
      if (canvas.target) change(this, `${name} into a texture`, canvas.target);
      else {
        // The browser empties the canvas between frames, and a full clear covers what this one drew before.
        const time = document.timeline.currentTime, whole = name === 'clear' && (Number(args[0]) & this.COLOR_BUFFER_BIT) !== 0 && canvas.state.get(`capability ${this.SCISSOR_TEST}`)?.run !== enable;
        if (canvas.time !== time || whole) {
          canvas.frame = canvas.real || canvas.fresh ? null : { before: new Map(), calls: [], used: false };
          canvas.time = time; canvas.fresh = false;
        }
        canvas.draws++;
        if (canvas.frame) { canvas.frame.calls.push({ run, args }); canvas.frame.used ||= name !== 'clear'; }
        if (canvas.frame && !page.canvasDrawn) return;
      }
      run.apply(this, args);
    };
  }

  // A canvas given a size is empty until the game draws again.
  for (const side of ['width', 'height'] as const) {
    const property = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, side)!;
    Object.defineProperty(HTMLCanvasElement.prototype, side, { ...property, set(this: HTMLCanvasElement, value: number) {
      const canvas = canvases.get(this);
      if (canvas) { canvas.frame = null; canvas.fresh = true; }
      property.set!.call(this, value);
    } });
  }

  page.paintLastFrame = () => {
    for (const element of document.querySelectorAll('canvas')) {
      const canvas = canvases.get(element), context = canvas?.frame && element.getContext('webgl2');
      if (!canvas?.frame || !context) continue;
      if (canvas.frame.changed) throw new Error(`The game has changed what its last frame was drawn from (${canvas.frame.changed}) and has not drawn another: there is no picture of what the player sees. Wait for the next frame, or use Playwright's own test.`);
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
