import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { GameServices } from '../../src/engine/contracts';
import { SwitchRuntime } from '../../src/gameplays/switch';
import { SWITCH_BOARDS } from '../../src/switch/boards';
import { BUTTON } from '../../src/switch/machine';
import { FORKS, nextSetting } from '../../src/switch/rules';
import { browser } from '../fixtures/tube-stage';

afterEach(() => vi.unstubAllGlobals());

/** The real runtime and view on a stage that draws nothing. */
function open(id: string, reduced = false) {
  for (const [name, value] of Object.entries(browser(reduced))) vi.stubGlobal(name, value);
  const canvas = { clientWidth: 375, clientHeight: 690 };
  const renderer = new Proxy({}, { get: (_, key) => key === 'getClearColor' ? (into: THREE.Color) => into : key === 'domElement' ? canvas : () => 0 });
  const stage = { canvas, renderer, rect: { left: 0, top: 0, width: 375, height: 690 }, createScene: () => new THREE.Scene(), disposeScene: () => undefined, lightFrom: () => undefined, fitShadows: () => undefined, draw: () => undefined };
  const runtime = new SwitchRuntime(SWITCH_BOARDS.find((board) => board.id === id)!, { stage } as unknown as GameServices);
  const run = (ticks: number) => Array.from({ length: ticks }, () => { const events = runtime.step(); runtime.render(0, 1 / 60); return events; }).flat();
  const solve = () => { for (const fork of FORKS) for (let tries = 0; runtime.machine.program[fork] !== runtime.board.solution[fork] && tries < 4; tries++) runtime.activate(`fork${fork}`); };
  return { runtime, run, solve };
}

describe.each([false, true])('with reduced motion %s', (reduced) => {
  it.each(SWITCH_BOARDS.map((board) => board.id))('%s plays from rest to a win and comes to rest again', (id) => {
    const { runtime, run, solve } = open(id, reduced);
    run(2);
    expect(runtime.still).toBe(true);
    solve();
    run(150);
    expect(runtime.still, 'the swing after a tap dies away').toBe(true);
    runtime.activate('plunger');
    expect(runtime.still).toBe(false);
    const events = run(runtime.machine.plan.end + 5);
    expect(runtime.status).toBe('won');
    expect(events.filter((event) => event.type === 'match')).toHaveLength(4);
    expect(events.filter((event) => event.type === 'deliver')).toHaveLength(4);
    runtime.celebrate(1); runtime.advanceCelebration(1); runtime.finishCelebration();
    expect(runtime.still).toBe(true);
    runtime.dispose();
  });

  it('shows a wrong run, goes back and rests with the mistake still marked', () => {
    const { runtime, run } = open('switch-2', reduced);
    runtime.activate('plunger');
    const events = run(260);
    expect(events.some((event) => event.type === 'blocked')).toBe(true);
    expect(runtime.machine.mark).not.toBeNull();
    expect(runtime.machine.phase).toBe('set');
    expect(runtime.still).toBe(true);
  });

  it('answers a fork at once while the mistake is shown', () => {
    const { runtime, run } = open('switch-2', reduced);
    runtime.activate('plunger');
    run(runtime.machine.plan.end + 3);
    expect(runtime.machine.phase).toBe('stop');
    const before = runtime.machine.program[3];
    runtime.activate('fork3');
    expect(runtime.machine.program[3]).toBe(nextSetting(before));
    expect(runtime.machine.phase).toBe('set');
    expect(runtime.machine.mark).toBeNull();
  });
});

describe('touch', () => {
  it('gives every control a thumb of room, inside the space between the counters and the buttons', () => {
    const { runtime } = open('switch-2'), at = Object.entries(runtime.targets());
    expect(at.map(([id]) => id)).toEqual(['fork0', 'fork1', 'fork2', 'fork3', 'plunger']);
    for (const [id, point] of at) {
      expect(point.y).toBeGreaterThan(90);
      expect(point.y).toBeLessThan(560);
      for (const [dx, dy] of [[0, 0], [30, 0], [-30, 0], [0, 30], [0, -30]] as const) expect(runtime.pick(point.x + dx, point.y + dy), `${id} ${dx},${dy}`).toBe(id);
    }
    expect(runtime.pick(8, 640)).toBeNull();
  });

  it('refuses a locked fork and a fork under rolling marbles, and says so', () => {
    const { runtime, run } = open('switch-1');
    expect(runtime.activate('fork1')).toEqual([{ type: 'blocked' }]);
    runtime.activate('plunger');
    run(10);
    expect(runtime.activate('fork0')).toEqual([{ type: 'blocked' }]);
    expect(runtime.machine.actions.filter((action) => action.type === 'tap' && action.at !== BUTTON)).toEqual([]);
  });

  it('a hint sets one fork, pins it and names it', () => {
    const { runtime } = open('switch-2');
    expect(runtime.hint()).toEqual([{ type: 'move', target: 'fork0' }]);
    expect(runtime.machine.pinned(0)).toBe(true);
    expect(runtime.undo()).toBe(true);
    expect(runtime.machine.pinned(0)).toBe(false);
  });
});
