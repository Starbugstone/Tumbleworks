import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { replayLog, replayOnto } from '../../src/engine/replay';
import { RELAY_BOARDS } from '../../src/relay/boards';
import { initPhysics, RelayMachine } from '../../src/relay/machine';
import { relayActions, solveRelay } from '../../src/relay/rules';
import { openRelay } from '../fixtures/relay-stage';
import { OLD } from './lines';

beforeAll(initPhysics);
afterEach(() => vi.unstubAllGlobals());

/** Two games a board, or with `SOAK=<seed>/<games>` as many as asked for. */
const [seed, games] = (process.env['SOAK'] ?? '1/2').split('/').map(Number) as [number, number];
/**
 * The longest it may take to rest once the last move ordered has landed, a crate of marbles and a full lap included. A move
 * waits for the one before it in the same tubes, so whoever sends a pair to and fro ten times a second has a queue to watch.
 */
const TO_REST = 1500;

it.each([...RELAY_BOARDS, OLD[0]!.def].map((def, index) => ({ def, index, sound: index < RELAY_BOARDS.length })))('ends, rests and can be taken back whatever a player does and when: board $index', ({ def, index, sound }) => {
  let x = (seed * 7919 + index * 104_729 + 13) >>> 0;
  const dice = (): number => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4_294_967_296; }, any = <T>(all: readonly T[]): T => all[Math.floor(dice() * all.length)]!;
  const told = { jams: 0, won: 0, stuck: 0, actions: 0, drags: 0, undos: 0, hints: 0, held: 0, longest: 0, queue: 0 };
  for (let round = 0; round < games; round++) {
    const { runtime, game } = openRelay(def, round % 4 === 3), at = runtime.targets(), haste = any([2, 5, 12, 30]), reckless = any([0.1, 0.35, 0.7]);
    let finger = -1;
    const where = (): string => `seed ${seed} board ${index} game ${round} tick ${game.steps}`;
    const winnable = (): boolean => solveRelay(game.rackDef, game.rack, game.machine.rules).line !== null;
    const point = (tube: number) => { const { x, y } = at[`tube${tube}`]!; return { x: x + 60 * (dice() - 0.5), y: y + 260 * (dice() - 0.5) }; };
    /** One Undo from any kind of end, or from a jam on its way, leaves a game that can be won. */
    const back = (): void => { const lost = game.doomed || game.stuck; if (!runtime.undo()) return; told.undos++; expect(game.doomed, where()).toBe(false); expect(runtime.status, where()).toBe('playing'); if (lost && sound) expect(winnable(), where()).toBe(true); };
    const act = (): void => {
      told.actions++;
      const legal = relayActions(game.rackDef, game.rack), tips = legal.filter(({ type }) => type === 'tip'), roll = dice();
      if (finger >= 0) {
        if (roll < 0.6) runtime.drag.move(point(any([0, 1, 2, 3, 4, 5])), any([null, 'tube0', `tube${finger}`]));
        else if (roll < 0.7) { runtime.drag.cancel(); finger = -1; } else { runtime.drag.end(any([null, 'tube0', 'tube1', 'tube2', 'tube3', 'tube4', 'tube5'])); finger = -1; }
        // A second finger may still tap a crate.
        if (dice() > 0.8 && tips.length) { const tip = any(tips); if (tip.type === 'tip') runtime.activate(`tube${tip.tube}`); }
      } else if (roll < 0.07) back();
      else if (roll < 0.1) { runtime.hint(); told.hints++; } else if (roll < 0.25) { const tube = any([0, 1, 2, 3, 4, 5]); if (runtime.drag.start(`tube${tube}`, point(tube))) { finger = tube; told.drags++; } } else if (roll < 0.35) runtime.activate(`tube${any([0, 1, 2, 3, 4, 5])}`);
      else {
        const next = legal.length ? any(tips.length && dice() < reckless ? tips : legal) : null;
        if (next?.type === 'tip') runtime.activate(`tube${next.tube}`);
        else if (next) { const { selected } = runtime.inspect() as { selected: number | null }; if (selected !== null) runtime.activate(`tube${selected}`); runtime.activate(`tube${next.from}`); runtime.activate(`tube${next.to}`); }
      }
    };
    for (let turn = 0; turn < 260 && runtime.status !== 'won'; turn++) {
      if (runtime.status === 'jammed') {
        if (finger >= 0) told.held++;
        const rack = JSON.stringify(game.rack);
        let ticks = 0;
        // Whoever still taps and drags changes nothing and holds up nothing.
        while (runtime.busy && ticks++ < TO_REST) { runtime.step(); if (dice() < 0.1) { runtime.activate(`tube${any([0, 1, 2, 3, 4, 5])}`); runtime.drag.end('tube1'); } }
        finger = -1;
        expect(runtime.busy, `the card opens: ${where()}`).toBe(false);
        expect(JSON.stringify(game.rack), where()).toBe(rack);
        told.longest = Math.max(told.longest, ticks);
        if (game.stuck) told.stuck++; else told.jams++;
        back();
      }
      act();
      for (let wait = Math.floor(dice() * haste * 2); wait > 0; wait--) { runtime.step(); if (dice() < 0.05) runtime.render(dice(), 1 / 60); }
    }
    runtime.drag.cancel();
    // A belt that carries marbles no box wants yet goes round for good, and so does its picture.
    let ticks = 0;
    const { runs } = (game as unknown as { upper: { runs: readonly { start: number; ticks: number }[] } }).upper, limit = TO_REST + Math.max(0, ...runs.map(({ start, ticks: long }) => start + long - game.steps));
    told.queue = Math.max(told.queue, limit - TO_REST);
    while (ticks++ < limit && (runtime.busy || (runtime.status === 'playing' && !game.carrying && !runtime.still))) { runtime.step(); runtime.render(0, 1 / 60); }
    expect(ticks, `rests: ${where()}`).toBeLessThan(limit);
    expect(game.machine.recoveries, where()).toEqual({ nudges: 0, teleports: 0, bounces: 0 });
    if (runtime.status === 'won') told.won++; else if (sound && runtime.status === 'playing' && !game.doomed) expect(winnable(), where()).toBe(true);
    const log = JSON.parse(JSON.stringify(replayLog(def.id, game))) as ReturnType<typeof replayLog>, again = new RelayMachine(def);
    replayOnto(again, log);
    expect(again.fingerprint(), `replays: ${where()}`).toBe(log.fingerprint);
    again.dispose(); runtime.dispose();
  }
  if (process.env['SOAK']) process.stdout.write(`board ${index} ${JSON.stringify(told)}\n`);
}, 1_800_000);
