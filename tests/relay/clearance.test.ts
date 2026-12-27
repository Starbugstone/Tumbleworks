import { appendFileSync } from 'node:fs';
import * as THREE from 'three';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { RELAY_BOARDS, type RelayId } from '../../src/relay/boards';
import { FIRST, STEP, tubeX } from '../../src/relay/layout';
import type { ReplayAction } from '../../src/engine/replay';
import { initPhysics, RelayMachine } from '../../src/relay/machine';
import { RACK } from '../../src/view/relay-parts';
import { relayActions } from '../../src/relay/rules';
import { measure, measureBoxes, newPicture, openRelay, PARTS, rooms, type Part, type Rooms } from '../fixtures/relay-stage';
import { MEDDLES, sweep, type Meddle, type Sweep } from '../fixtures/relay-sweep';
import { CHAINS, DEPARTURES, JAMS, OLD, play, REFILL, WINS } from './lines';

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

  it.each((['undo', 'tip', 'move', 'hint', 'refuse', 'choose', 'drag', 'astray', 'up', 'down', 'sideways', 'back', 'ten', 'late', 'second', 'refill'] as const).map((meddle, index) => [meddle, RELAY_BOARDS[index % 3]!.id, index % 4 === 3] as const))('stays clear when a player keeps coming in with: %s', (meddle, id, reduced) => {
    clean({ id, line: WINS[id], pace: 8, reduced, meddle, every: 40, phase: 17, alphas: [0.5], upTo: 520 });
  });

  it('stays clear when a tip is taken back after the boxes it filled have left', () => {
    clean({ id: 'relay-1', line: DEPARTURES, pace: 9, meddle: 'late', every: 40, phase: 31, alphas: [0, 0.99] });
  });

  it('puts the receiving boxes back where they were when Undo comes while they change places', () => {
    clean({ id: 'relay-3', line: JAMS['relay-3'], pace: 7, meddle: 'ten', every: 40, phase: 7, alphas: [0.5], upTo: 285 });
    clean({ id: 'relay-3', line: JAMS['relay-3'], pace: 7, meddle: 'second', every: 40, phase: 30, alphas: [0], upTo: 325 });
  });

  it('stays clear when a group that stood up goes down its gate with its crate', () => {
    clean({ id: 'relay-1', line: WINS['relay-1'], pace: 7, meddle: 'choose', every: 40, phase: 0, alphas: [0.5, 0.99], upTo: 162 });
  });

  it('stays clear when a tube is filled again before its crate has left it', () => {
    for (const reduced of [false, true]) clean({ id: 'relay-1', line: REFILL, pace: 7, reduced, alphas: [0, 0.5, 0.99] });
  });

  it('drops a marble from the spout onto one that still lies against the wall, and neither enters the other', () => {
    clean({ id: 'relay-2', line: CHAINS['relay-2'], pace: 20, alphas: [0] });
    clean({ id: 'relay-1', line: WINS['relay-1'], pace: 7, meddle: 'move', every: 40, phase: 12, alphas: [0] });
  });

  it('stays clear when marbles in one another\'s way change places at once, whatever comes in the middle of it', () => {
    // The change found in a jam played at twelve orders a second, or with `RUSH=<seed>/<games>` all those of so many random games.
    const blinks = (game: RelayMachine): boolean => !!(game as unknown as { upper: { blink: object | null } }).upper.blink;
    const found: { id: RelayId; actions: readonly ReplayAction[]; step: number }[] = [], [seed, games] = (process.env['RUSH'] ?? '0/0').split('/').map(Number) as [number, number];
    let x = (seed * 7919 + 13) >>> 0, was = false;
    const dice = (): number => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 2 ** 32; };
    const watch = (game: RelayMachine): void => { if (blinks(game) && !was) found.push({ id: game.def.id as RelayId, actions: [...game.actions], step: game.steps }); was = blinks(game); };
    if (!games) { const game = new RelayMachine(RELAY_BOARDS[2]!); play(game, JAMS['relay-3'], 5, () => { watch(game); }); game.dispose(); }
    for (let round = 0; round < games; round++) {
      const game = new RelayMachine(RELAY_BOARDS[round % 3]!), haste = [1, 2, 3][Math.floor(round / 3) % 3]!;
      for (let turn = 0; turn < 160 && game.status === 'playing'; turn++) {
        const all = relayActions(game.rackDef, game.rack), tips = all.filter(({ type }) => type === 'tip'), pool = tips.length && dice() < 0.15 ? tips : all, action = pool[Math.floor(dice() * pool.length)];
        if (dice() < 0.05 && game.canUndo) game.undo(); else if (action?.type === 'tip') game.tip(action.tube); else if (action) game.move(action.from, action.to);
        for (let tick = Math.ceil(dice() * 2 * haste); tick > 0; tick--) { game.step(); watch(game); }
      }
      game.dispose();
    }
    expect(found.length).toBeGreaterThan(0);
    const room = rooms();
    let frames = 0;
    for (const { id, actions, step } of found) for (const [which, act] of (['none', 'undo', 'move', 'tip', 'hint', 'hold'] as const).entries()) for (let when = 0; when < (act === 'none' ? 1 : 12); when += games ? 5 : 3) {
      const { runtime, view, game } = openRelay(id, when % 11 === 10);
      const look = (): void => { for (const alpha of [0, 0.5, 0.99]) { runtime.render(alpha, 0); frames++; if (newPicture(view)) { const where = (): string => `${id} ${act} ${when} after ${step}, tick ${game.steps} a${alpha}`; measure(view, room, where); measureBoxes(view, room, where); } } };
      let next = 0;
      for (; next < actions.length || game.steps < step; runtime.step()) for (; actions[next]?.step === game.steps; next++) {
        const action = actions[next]!;
        // As the machine got them, from tapped tubes.
        if (action.type === 'undo') runtime.undo(); else if (action.type === 'tap') runtime.activate(`tube${action.at}`); else { runtime.activate(`tube${action.from}`); runtime.activate(`tube${action.to}`); }
      }
      expect(blinks(game)).toBe(true);
      for (let tick = 0; tick < 70; tick++) {
        look();
        if (tick === (when + which) % 12 && runtime.status === 'playing') {
          const all = relayActions(game.rackDef, game.rack), one = all.filter(({ type }) => type === act)[when % 3];
          if (act === 'undo') runtime.undo(); else if (act === 'hint') runtime.hint();
          else if (act === 'hold') { for (let tube = 0; tube < 6; tube++) if (runtime.drag.start(`tube${tube}`, runtime.targets()[`tube${tube}`]!)) break; } else if (one?.type === 'tip') runtime.activate(`tube${one.tube}`); else if (one?.type === 'move') { runtime.activate(`tube${one.from}`); runtime.activate(`tube${one.to}`); }
          look();
        }
        if (tick === 40) { runtime.drag.cancel(); look(); }
        runtime.step();
      }
      runtime.dispose();
    }
    if (games) process.stdout.write(`rush ${seed}: ${found.length} changes of place, ${frames} frames\n`);
    expect(tight(room)).toEqual([]);
  }, process.env['RUSH'] ? 1_800_000 : 60_000);

  it('stays clear in the hands of somebody who plays without looking', () => {
    const [seed, games] = (process.env['RUSH'] ? [Number(process.env['RUSH'].split('/')[0]), 9] : [5, 1]) as [number, number];
    let x = (seed * 104_729 + 13) >>> 0;
    const dice = (): number => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 2 ** 32; };
    for (let round = 0; round < games; round++) {
      const { runtime, view, game } = openRelay(RELAY_BOARDS[(round + seed) % 3]!.id, round % 9 === 8), room = rooms(), haste = [2, 4, 7][Math.floor(round / 3)]!;
      const look = (): void => { for (const alpha of [0, 0.5, 0.99]) { runtime.render(alpha, 0); if (newPicture(view)) { const where = (): string => `careless ${seed} game ${round} tick ${game.steps} a${alpha}`; measure(view, room, where); measureBoxes(view, room, where); } } };
      for (let turn = 1; turn < 90 && runtime.status === 'playing'; turn++) {
        const all = relayActions(game.rackDef, game.rack), tips = all.filter(({ type }) => type === 'tip'), pool = tips.length && dice() < 0.15 ? tips : all, action = pool[Math.floor(dice() * pool.length)];
        if (dice() < 0.05 && runtime.canUndo) runtime.undo();
        else if (action?.type === 'tip') runtime.activate(`tube${action.tube}`);
        // One order in three is a drag, from whatever tube it comes to mind.
        else if (action && dice() < 0.33) {
          const at = runtime.targets(), a = at[`tube${action.from}`]!, b = at[`tube${action.to}`]!, over = 1 + Math.floor(dice() * 20);
          runtime.press(`tube${action.from}`);
          expect(runtime.drag.start(`tube${action.from}`, a)).toBe(true);
          for (let step = 1; step <= over && runtime.status === 'playing'; step++) { runtime.drag.move({ x: a.x + (b.x - a.x) * step / over, y: a.y + 40 * (step / over - 1) * step / over }, null); runtime.step(); look(); }
          if (dice() < 0.2) runtime.drag.cancel(); else runtime.drag.end(`tube${action.to}`);
        }
        else if (action) { const { selected } = runtime.inspect() as { selected: number | null }; if (selected !== null) runtime.activate(`tube${selected}`); runtime.activate(`tube${action.from}`); runtime.activate(`tube${action.to}`); }
        look();
        for (let tick = turn % 14 ? Math.ceil(dice() * 2 * haste) : 110; tick > 0; tick--) { runtime.step(); look(); }
      }
      expect(tight(room)).toEqual([]);
      expect(game.machine.recoveries).toEqual({ nudges: 0, teleports: 0, bounces: 0 });
      runtime.dispose();
    }
  }, process.env['RUSH'] ? 1_800_000 : 60_000);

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
const all = RELAY_BOARDS.flatMap(({ id }) => MEDDLES.filter((meddle) => !kinds || kinds.includes(meddle)).flatMap((meddle) => [false, true].flatMap((reduced) => [WINS, JAMS].map((lines) => ({ id: id as RelayId, meddle, reduced, line: lines[id], ends: lines === WINS ? 'win' : 'jam' })))))
  // The line whose boxes had left by the time it was taken back, and the one that fills a tube again before its crate has left.
  .concat(([[DEPARTURES, 'departures'], [REFILL, 'refill']] as const).flatMap(([line, ends]) => MEDDLES.filter((meddle) => !kinds || kinds.includes(meddle)).flatMap((meddle) => [false, true].map((reduced) => ({ id: 'relay-1' as RelayId, meddle, reduced, line, ends })))));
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
