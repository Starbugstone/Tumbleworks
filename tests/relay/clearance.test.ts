import { appendFileSync } from 'node:fs';
import * as THREE from 'three';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { RELAY_BOARDS, type RelayId } from '../../src/relay/boards';
import { FIRST, STEP, tubeX } from '../../src/relay/layout';
import { initPhysics } from '../../src/relay/machine';
import { RACK } from '../../src/view/relay-parts';
import { measure, openRelay, PARTS, rooms, type Part, type Rooms } from '../fixtures/relay-stage';
import { MEDDLES, sweep, type Meddle, type Sweep } from '../fixtures/relay-sweep';
import { CHAINS, JAMS, OLD, WINS } from './lines';

beforeAll(initPhysics);
afterEach(() => vi.unstubAllGlobals());
vi.setConfig({ testTimeout: 60_000 });

/**
 * Nothing touches anything, but for a marble that rolls on the belt, whose drawn plates its facets dip into by less than a
 * hundredth. The dish is drawn far enough outside the walls its marbles lean on to stay clear of them.
 */
const ALLOWED: Readonly<Partial<Record<Part, number>>> = { belt: -0.01 };
const tight = (room: Rooms): string[] => PARTS.filter((part) => room[part].gap < (ALLOWED[part] ?? 0) || (part === 'crates' || part === 'cabinet') && room[part].gap < 1).map((part) => `${part} ${room[part].gap.toFixed(3)} ${room[part].where}`);
const clean = (only: Sweep): Rooms => { const room = rooms(), { recoveries } = sweep(only, room); expect(tight(room)).toEqual([]); expect(recoveries).toBe(0); return room; };

describe('the drawn machine', () => {
  it.each([['relay-1', 9, false], ['relay-2', 6, false], ['relay-3', 7, false], ['relay-3', 7, true]] as const)('%s keeps every marble out of every part, an order every %i ticks, reduced motion %s', (id, pace, reduced) => {
    clean({ id, line: reduced ? JAMS[id] : WINS[id], pace, reduced, alphas: [0.5] });
  });

  it.each((['undo', 'tip', 'move', 'hint', 'refuse', 'choose', 'drag', 'astray', 'up', 'down', 'sideways', 'back'] as const).map((meddle, index) => [meddle, RELAY_BOARDS[index % 3]!.id, index % 4 === 3] as const))('stays clear when a player keeps coming in with: %s', (meddle, id, reduced) => {
    clean({ id, line: WINS[id], pace: 8, reduced, meddle, every: 40, phase: 17, alphas: [0.5], upTo: 520 });
  });

  it('drops a marble from the spout onto one that still lies against the wall, and neither enters the other', () => {
    clean({ id: 'relay-2', line: CHAINS['relay-2'], pace: 20, alphas: [0] });
    clean({ id: 'relay-1', line: WINS['relay-1'], pace: 7, meddle: 'move', every: 40, phase: 12, alphas: [0] });
  });

  it('leads a group out past its mouth before it goes to the finger, also straight up', () => {
    const { runtime, view, game } = openRelay(OLD[0]!.def), room = rooms(), look = (): void => { for (const alpha of [0, 0.25, 0.5, 0.75, 0.99]) { runtime.render(alpha, 0); measure(view, room, () => `tick ${game.steps} a${alpha}`); } };
    const tick = (count: number): void => { for (let i = 0; i < count; i++) { runtime.step(); look(); } };
    const from = runtime.pick(208.93, 205.31)!;
    expect(from).toBe('tube3');
    tick(2);
    runtime.press(from);
    expect(runtime.drag.start(from, { x: 208.93, y: 205.31 })).toBe(true);
    tick(4);
    runtime.drag.move({ x: 208.93, y: 150.31 }, null);
    tick(20);
    runtime.drag.cancel();
    runtime.dispose();
    expect(tight(room)).toEqual([]);
  });

  it('is measured by a check that sees a marble in a part', () => {
    const { runtime, view } = openRelay('relay-2'), matrix = new THREE.Matrix4(), at = new THREE.Vector3();
    runtime.step(); runtime.render(0, 0);
    const [first, second] = view.crowd.drawn as readonly number[];
    expect(first).toBeDefined(); expect(second).toBeDefined();
    view.crowd.mesh.getMatrixAt(1, matrix);
    const beside = new THREE.Vector3().setFromMatrixPosition(matrix);
    for (const [part, spot] of [
      ['marble', beside.clone().add(new THREE.Vector3(0.3, 0, 0))],
      ['gate', new THREE.Vector3(tubeX(0), FIRST - 0.2, 0).applyMatrix4(RACK)],
      ['glass', new THREE.Vector3(tubeX(0) + 0.3, FIRST + STEP, 0).applyMatrix4(RACK)],
      ['belt', new THREE.Vector3(2, 1.3, 0.5)],
      ['box', new THREE.Vector3(1.55, 1.05, 2.52)],
    ] as const) {
      const room = rooms();
      view.crowd.mesh.getMatrixAt(0, matrix);
      at.setFromMatrixPosition(matrix);
      view.crowd.mesh.setMatrixAt(0, new THREE.Matrix4().setPosition(spot));
      measure(view, room, () => 'moved');
      view.crowd.mesh.setMatrixAt(0, matrix.setPosition(at));
      expect(room[part].gap, part).toBeLessThan(-0.05);
    }
    runtime.dispose();
  });
});

/** `SWEEP=1/4 [KINDS=undo,tip]` comes in at every tick, in every way, on a win and a jam of every board, and takes the first of four shares: minutes each. */
const [share, shares] = (process.env['SWEEP'] ?? '0/1').split('/').map(Number) as [number, number], EVERY = 40;
const kinds = process.env['KINDS']?.split(',') as Meddle[] | undefined;
const all = RELAY_BOARDS.flatMap(({ id }) => MEDDLES.filter((meddle) => !kinds || kinds.includes(meddle)).flatMap((meddle) => [false, true].flatMap((reduced) => [WINS, JAMS].map((lines) => ({ id: id as RelayId, meddle, reduced, line: lines[id], ends: lines === WINS ? 'win' : 'jam' })))));
describe.runIf(share > 0)('the whole sweep', () => {
  it.each(all.filter((_, index) => index % shares === share - 1))('$id $ends, $meddle at every tick, reduced motion $reduced', ({ id, line, meddle, reduced, ends }) => {
    const room = rooms(), told: string[] = [];
    let measured = 0, meddles = 0, frames = 0;
    for (let phase = 0; phase < (meddle === 'none' ? 1 : EVERY); phase++) for (const pace of meddle === 'none' ? [6, 12, 25] : [7]) {
      const one = sweep({ id, line, pace, reduced, meddle, every: EVERY, phase }, room);
      measured += one.measured; meddles += one.meddles; frames += one.frames;
      if (one.recoveries) told.push(`${one.recoveries} recoveries at phase ${phase}`);
    }
    if (process.env['OUT']) appendFileSync(process.env['OUT'], `${id} ${ends} ${meddle}${reduced ? ' reduced' : ''}: ${frames} frames, ${measured} pictures, ${meddles} interruptions\n${PARTS.map((part) => `  ${part} ${room[part].gap.toFixed(3)} ${room[part].where}`).join('\n')}\n`);
    expect([...tight(room), ...told]).toEqual([]);
  }, 1_800_000);
});
