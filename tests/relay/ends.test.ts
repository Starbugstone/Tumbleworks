import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { RELAY_BOARDS, type RelayDef } from '../../src/relay/boards';
import { initPhysics, RelayMachine } from '../../src/relay/machine';
import { relayActions, solveRelay, type RelayAction } from '../../src/relay/rules';
import { openRelay } from '../fixtures/relay-stage';
import { give, JAMS, OLD, read, type Order } from './lines';

/**
 * How a game ends. Once a jam is certain nothing the player does can hold it up or hide it: the machine takes orders until
 * the belt has jammed, then none; it comes to rest in bounded time; and one Undo, at any moment on the way, goes back to
 * just before the tip that made it certain, where the game can be won.
 */
beforeAll(initPhysics);
afterEach(() => vi.unstubAllGlobals());

/** One tick in five, or with `ENDS=1/6` every one, in six shares. */
const [share, EVERY] = (process.env['ENDS'] ?? '1/5').split('/').map(Number) as [number, number];
/** The longest a jam may take from the tip that makes it certain to the card. */
const TO_THE_CARD = 700;
const winnable = (game: RelayMachine): boolean => solveRelay(game.rackDef, game.rack, game.machine.rules).line !== null;
const act = (game: RelayMachine, action: RelayAction): void => { expect(action.type === 'move' ? game.move(action.from, action.to).ok : game.tip(action.tube)).toBe(action.type === 'move' ? true : 'tipped'); };
const rested = (game: RelayMachine): number => { let ticks = 0; while (!game.halted && ticks < 2 * TO_THE_CARD) { game.step(); ticks++; } return ticks; };
/** Everything up to the last tip, which is the one too many. */
function onTheEdge(def: RelayDef, line: string): { game: RelayMachine; last: Order } {
  const game = new RelayMachine(def), orders = read(line), last = orders.pop()!;
  for (const order of orders) { give(game, order); for (let tick = 0; tick < 16; tick++) game.step(); }
  return { game, last };
}

const RAPID = '34 03 10 15 14 23 25 21 25 02 05 12 10 14 !2 30 !0 35 34 !5', [FIRST] = OLD;

it.each([RAPID, `${RAPID} !4`, `${RAPID} 10`, `${RAPID} !4 10`])('comes to rest and can be taken back whatever is tapped after the tip too many: %s', (line) => {
  const { runtime, game } = openRelay(FIRST!.def), step = (ticks: number) => { for (let tick = 0; tick < ticks; tick++) runtime.step(); };
  for (const order of read(line)) {
    if ('tube' in order) runtime.activate(`tube${order.tube}`); else { runtime.activate(`tube${order.from}`); runtime.activate(`tube${order.to}`); }
    step(16);
  }
  let ticks = 0;
  while ((runtime.status === 'playing' || runtime.busy) && ticks < TO_THE_CARD) { step(1); ticks++; }
  expect([runtime.status, runtime.busy], 'the card opens').toEqual(['jammed', false]);
  expect(runtime.undo()).toBe(true);
  expect(game.doomed).toBe(false);
  step(600);
  expect(runtime.status, 'and it does not jam again by itself').toBe('playing');
  expect(winnable(game)).toBe(true);
});

describe.each([...RELAY_BOARDS.map((def) => ({ def, line: JAMS[def.id] })), { def: FIRST!.def, line: RAPID }])('$def.id, $line', ({ def, line }) => {
  it('goes back to the same moment from every tick of the way to the jam, whatever was done since', () => {
    const { game, last } = onTheEdge(def, line), before = game.fingerprint();
    expect(game.doomed).toBe(false);
    give(game, last);
    expect(game.doomed, 'the rules know at once').toBe(true);
    const end = rested(game);
    expect(end).toBeLessThan(TO_THE_CARD);
    expect(game.undo()).toBe('tip');
    expect(game.fingerprint()).toBe(before);
    let tried = 0;
    for (let at = share - 1; at <= end; at += EVERY) {
      // The first moves and tips on offer in turn, one or two of them, with a few ticks between.
      for (const more of [0, 1, 2]) {
        give(game, last);
        for (let tick = 0; tick < at; tick++) game.step();
        for (let extra = 0; extra < more && game.status === 'playing'; extra++) {
          const all = relayActions(game.rackDef, game.rack), tips = all.filter(({ type }) => type === 'tip'), pool = (at + extra) % 2 && tips.length ? tips : all;
          if (pool.length) act(game, pool[(at * 5 + extra) % pool.length]!);
          for (let tick = 0; tick < at % 7; tick++) game.step();
          tried++;
        }
        if (more && at % 24 < EVERY) expect(rested(game), `tick ${at}, ${more} more`).toBeLessThan(TO_THE_CARD);
        expect(game.undo(), `tick ${at}, ${more} more`).not.toBeNull();
        expect(game.fingerprint(), `tick ${at}, ${more} more`).toBe(before);
      }
    }
    expect(tried).toBeGreaterThan(end / EVERY);
    expect(winnable(game)).toBe(true);
    game.dispose();
  }, process.env['ENDS'] ? 600_000 : 60_000);
});

it('takes back one action while the game can still be won', () => {
  const { game } = onTheEdge(RELAY_BOARDS[0]!, JAMS['relay-1']), last = [...game.actions].reverse();
  for (const action of last) {
    const held = game.rack.tubes.flat().length;
    expect(game.undo()).toBe(action.type === 'tap' ? 'tip' : 'move');
    expect(game.rack.tubes.flat().length - held).toBe(action.type === 'tap' ? 6 : 0);
  }
  expect(game.canUndo).toBe(false);
});

describe('a finger still down when the game ends', () => {
  /** A jam on its way with an open tube at rest, and a tube that would take its marbles. */
  const ending = () => {
    const opened = openRelay('relay-2'), { runtime, game } = opened;
    for (const order of read(JAMS['relay-2'])) { if ('tube' in order) runtime.activate(`tube${order.tube}`); else { runtime.activate(`tube${order.from}`); runtime.activate(`tube${order.to}`); } for (let tick = 0; tick < 16; tick++) runtime.step(); }
    for (let tick = 0; tick < 30; tick++) runtime.step();
    expect([runtime.status, game.doomed]).toEqual(['playing', true]);
    return { ...opened, move: relayActions(game.rackDef, game.rack).find((each) => each.type === 'move' && !game.busy(each.from)) as { from: number; to: number } };
  };
  it('lets go of its marbles, moves nothing and lets the game rest', () => {
    const { runtime, game, move } = ending(), from = runtime.targets()[`tube${move.from}`]!, over = { x: from.x, y: from.y - 60 };
    expect(runtime.drag.start(`tube${move.from}`, over)).toBe(true);
    for (let ticks = 0; ticks < TO_THE_CARD && (runtime.status === 'playing' || runtime.busy); ticks++) { runtime.drag.move(over, null); runtime.step(); runtime.render(0, 1 / 60); }
    expect(runtime.status).toBe('jammed');
    const rack = JSON.stringify(game.rack);
    runtime.drag.move(over, `tube${move.to}`);
    expect(runtime.drag.end(`tube${move.to}`)).toEqual([]);
    expect(JSON.stringify(game.rack)).toBe(rack);
    for (let ticks = 0; ticks < 60; ticks++) { runtime.step(); runtime.render(0, 1 / 60); }
    expect([runtime.busy, runtime.still]).toEqual([false, true]);
  });
  it('is refused by the machine itself', () => {
    const { runtime, game, move } = ending();
    while (game.status === 'playing') runtime.step();
    const before = JSON.stringify(game.rack), crate = game.rack.spent.indexOf(true);
    expect(game.move(move.from, move.to)).toEqual({ ok: false, reason: 'finished' });
    if (crate >= 0) expect(game.tip(crate)).toBe('finished');
    expect(JSON.stringify(game.rack)).toBe(before);
  });
});
