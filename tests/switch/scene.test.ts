import { Matrix4, Vector3 } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SWITCH_BOARDS } from '../../src/switch/boards';
import { BUTTON } from '../../src/switch/machine';
import { nextSetting, programOf } from '../../src/switch/rules';
import { BEAM } from '../../src/view/switch-layout';
import { TRAIL } from '../../src/view/switch-parts';
import { openSwitch, type SwitchProbe } from '../fixtures/switch-stage';

afterEach(() => vi.unstubAllGlobals());

const open = openSwitch;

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

/** Every different place a marble is drawn at, and every different tilt of a beam, through a whole run. */
function poses(view: SwitchProbe, seen: { places: Set<string>[]; tilts: Set<string>[] }): void {
  const matrix = new Matrix4(), at = new Vector3();
  for (let id = 0; id < view.crowd.mesh.count; id++) { view.crowd.mesh.getMatrixAt(id, matrix); at.setFromMatrixPosition(matrix); (seen.places[id] ??= new Set()).add(`${at.x.toFixed(3)},${at.y.toFixed(3)}`); }
  view.forks.forEach(({ beam }, fork) => (seen.tilts[fork] ??= new Set()).add(beam.rotation.z.toFixed(4)));
}

describe('reduced motion', () => {
  it.each(SWITCH_BOARDS.map((board) => board.id))('%s only ever steps: five places at most for a marble and two tilts for a beam', (id) => {
    for (const reduced of [true, false]) {
      const { runtime, view, solve } = open(id, reduced), seen = { places: [] as Set<string>[], tilts: [] as Set<string>[] };
      solve();
      for (let i = 0; i < 150; i++) runtime.step();
      runtime.activate('plunger');
      while (runtime.status === 'playing') { runtime.step(); runtime.render(0, 1 / 60); poses(view, seen); }
      const most = Math.max(...seen.places.map((each) => each.size)), tilts = Math.max(...seen.tilts.map((each) => each.size));
      if (reduced) { expect(most).toBeLessThanOrEqual(5); expect(tilts).toBe(2); expect([...seen.tilts[0]!].every((tilt) => Math.abs(Number(tilt)) === Number(BEAM.tilt.toFixed(4)))).toBe(true); }
      else { expect(most, 'the same measure tells rolling from stepping').toBeGreaterThan(50); expect(tilts).toBeGreaterThan(8); }
      runtime.dispose();
    }
  });
});

describe.each([false, true])('the way a lost group came, with reduced motion %s', (reduced) => {
  it.each(['LRLL', 'LLLL', 'rLlL', 'RRRR', 'LlLl', 'lLRr'])('is laid from its cup to where it stopped after %s, then leaves after the first change', (program) => {
    const { runtime, view, run, set } = open('switch-2', reduced), { trail } = view;
    set(programOf(program));
    run(150);
    expect(trail.visible).toBe(false);
    runtime.activate('plunger');
    while (runtime.machine.phase === 'run') { expect(trail.visible).toBe(false); run(1); }
    const { group } = runtime.machine.mark!, stop = runtime.machine.clock;
    run(12);
    const { plan } = runtime.machine, at = trail.geometry.getAttribute('position'), paint = trail.geometry.getAttribute('color'), across = 6, points = trail.geometry.drawRange.count / 18 + 1;
    const centre = (i: number) => ({ x: (at.getX(i * across) + at.getX(i * across + 5)) / 2, y: (at.getY(i * across) + at.getY(i * across + 5)) / 2 });
    expect(plan.failure!.tick).toBeLessThan(stop);
    expect(points).toBeLessThan(TRAIL.points);
    expect(centre(0).x).toBeCloseTo((group - 3.5) * 1.16, 0);
    expect(centre(0).y).toBeGreaterThan(5);
    // It runs past every fork the group met, and past no other.
    for (const [fork, [x, y]] of ([[0, 3.55], [-2.57, 0.8], [2.57, 0.8], [0, -1.95]] as const).entries()) {
      const near = Math.min(...Array.from({ length: points }, (_, i) => Math.hypot(centre(i).x - x, centre(i).y - y)));
      if (fork === plan.failure!.fork) expect(near, 'it ends at the ring').toBeLessThan(1);
      else if (plan.routes[group]!.passes.some((pass) => pass.fork === fork && pass.tick < stop)) expect(near).toBeLessThan(0.6);
      else expect(near).toBeGreaterThan(1);
    }
    for (let i = 1; i < points; i++) expect(paint.getW(i * across)).toBeGreaterThanOrEqual(paint.getW((i - 1) * across));
    run(200);
    expect(runtime.machine.phase).toBe('set');
    expect(trail.visible, 'it stays while the player looks').toBe(true);
    expect(trail.material.opacity).toBe(1);
    expect(runtime.still).toBe(true);
    runtime.activate('fork0');
    run(60);
    expect(trail.visible, 'and while the player starts to change forks').toBe(true);
    run(90);
    expect(trail.visible).toBe(false);
    expect(runtime.still).toBe(true);
    runtime.dispose();
  });

  it('is gone at once when the next run starts', () => {
    const { runtime, view, run } = open('switch-2', reduced);
    runtime.activate('plunger');
    run(runtime.machine.plan.end + 20);
    expect(view.trail.visible).toBe(true);
    runtime.activate('plunger');
    run(1);
    expect(view.trail.visible).toBe(false);
  });
});

describe('the button', () => {
  it('means what it shows: the triangle always starts a run, the square stops one', () => {
    for (const after of [0, 20, 60]) {
      const { runtime, run } = open('switch-2'), label = () => runtime.targets()['plunger']!.label;
      expect(label()).toBe('Start the marbles');
      runtime.activate('plunger');
      run(10);
      expect(label()).toBe('Stop');
      run(runtime.machine.plan.end - 10 + after);
      expect(['stop', 'back']).toContain(runtime.machine.phase);
      expect(label()).toBe('Start the marbles');
      expect(runtime.activate('plunger')).toEqual([{ type: 'move' }]);
      expect(runtime.machine).toMatchObject({ phase: 'run', clock: 0, mark: null });
      expect(label()).toBe('Stop');
    }
  });
});

describe('a picture left standing', () => {
  it('is the last one, also when several ticks pass between two frames', () => {
    const { runtime, view, run } = open('switch-2'), matrix = new Matrix4(), place = () => { view.crowd.mesh.getMatrixAt(0, matrix); return new Vector3().setFromMatrixPosition(matrix).toArray(); };
    run(1);
    const cup = place();
    runtime.activate('plunger');
    // Held ×5: the app draws once in five ticks, and not at all once the board is still.
    for (let frame = 0; frame < 60; frame++) { for (let i = 0; i < 5; i++) runtime.step(); if (!runtime.still) runtime.render(0, 1 / 60); }
    expect(runtime.still).toBe(true);
    expect(place().slice(0, 2)).toEqual(cup.slice(0, 2));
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
