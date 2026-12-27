import { beforeAll, describe, expect, it } from 'vitest';
import { RELAY_BOARDS } from '../../src/relay/boards';
import { FIRST, rackPoint, STEP, tubeX } from '../../src/relay/layout';
import { initPhysics, RelayMachine } from '../../src/relay/machine';
import { relayActions, type RelayAction } from '../../src/relay/rules';
import { give, play, read, WINS } from './lines';

beforeAll(initPhysics);

/** However fast the orders came: ticks from the last of them until every marble it was about is home, unless a crate it waits for has yet to go. */
const HOME = 180;
/** From the tip that made a jam certain to the card. */
const TO_THE_CARD = 700;
const act = (game: RelayMachine, action: RelayAction): void => give(game, action.type === 'tip' ? { tube: action.tube } : action);
const changing = (game: RelayMachine): boolean => !!(game as unknown as { upper: { blink: object | null } }).upper.blink;
/** A crate that was tipped still stands in its tube until it is its turn at the neck. */
const queued = (game: RelayMachine): boolean => game.rack.tubes.some((_, tube) => game.tipped(tube) !== null);
/** Every marble the rack has is at its own place in it. */
const home = (game: RelayMachine): boolean => game.rack.tubes.every((_, tube) => game.held(tube).every((id, slot) => {
  const { x, y, z } = rackPoint(tubeX(tube), FIRST + slot * STEP, 0), at = game.above(id, game.clock, { x: 0, y: 0, z: 0 })!;
  return Math.hypot(at.x - x, at.y - y, at.z - z) < 1e-6;
}));
/** And has the rack's colour. */
function seated(game: RelayMachine): void {
  game.rack.tubes.forEach((colors, tube) => {
    expect(game.held(tube).map((id) => game.machine.marbleColor(id))).toEqual(colors);
  });
}

it('comes to its end in time after a pair was sent to and fro twenty times', () => {
  const game = new RelayMachine(RELAY_BOARDS[0]!);
  let sure = 0;
  for (const order of read(`14 15 14 15 21 24 25 24 21 02 01 02 35 34 ${'10 01 '.repeat(20)}31 23 !1 !5 !4 !3`)) { give(game, order); if (!sure && game.doomed) sure = game.steps; for (let tick = 0; tick < 8; tick++) game.step(); }
  while (!game.halted && game.steps < 5000) game.step();
  expect(game.halted).toBe(true);
  expect(sure).toBeGreaterThan(0);
  expect(game.steps - sure).toBeLessThan(TO_THE_CARD);
  game.dispose();
});

describe.each(RELAY_BOARDS)('$id', (def) => {
  let seed = 77 + def.id.charCodeAt(6);
  const dice = (): number => { seed ^= seed << 13; seed >>>= 0; seed ^= seed >>> 17; seed ^= seed << 5; seed >>>= 0; return seed / 2 ** 32; };
  it.each([1, 3, 8, 14])('has every marble home in time whatever was ordered every %i ticks', (haste) => {
    let looked = 0, longest = 0;
    for (let round = 0; round < 5; round++) {
      const game = new RelayMachine(def), shuttle = round / 4;
      let back: RelayAction | null = null;
      for (let turn = 0; turn < 140 && game.status === 'playing'; turn++) {
        const all = relayActions(game.rackDef, game.rack), moves = all.filter(({ type }) => type === 'move'), tips = all.filter(({ type }) => type === 'tip'), again = back as { from: number; to: number } | null;
        const pool = tips.length && dice() < 0.2 || !moves.length ? tips : moves, action = again && dice() < shuttle && moves.find((move) => move.type === 'move' && move.from === again.to && move.to === again.from) || pool[Math.floor(dice() * pool.length)];
        if (!action) break;
        if (dice() < 0.08 && game.canUndo) { game.undo(); back = null; } else { act(game, action); back = action.type === 'move' ? action : null; }
        if (turn % 9 < 8) { for (let tick = 0; tick < haste; tick++) game.step(); continue; }
        // Now and then the player stops to look.
        let ticks = 0, since = 0;
        for (; !home(game) && ticks < 3000 && game.status === 'playing'; ticks++) { since = queued(game) ? 0 : since + 1; expect(since, `step ${game.steps}`).toBeLessThanOrEqual(HOME); game.step(); }
        longest = Math.max(longest, since);
        if (home(game)) { looked++; seated(game); }
      }
      expect(game.machine.recoveries).toEqual({ nudges: 0, teleports: 0, bounces: 0 });
      game.dispose();
    }
    expect(looked).toBeGreaterThan(4);
    expect(longest).toBeGreaterThan(20);
  });

  it('shows every move of an ordinary game one by one: nobody changes places at once', () => {
    for (const pace of [9, 16, 30]) {
      const game = new RelayMachine(def);
      let changes = 0;
      play(game, WINS[def.id], pace, () => { if (changing(game)) changes++; });
      expect(game.status).toBe('won');
      expect(changes).toBe(0);
      game.dispose();
    }
  });

  it('forgets a move that is taken back before its marbles set off', () => {
    const game = new RelayMachine(def), [first] = read(WINS[def.id]), before = JSON.stringify([game.held(0), game.held(1), game.held(2), game.held(3), game.held(4), game.held(5)]);
    give(game, first!);
    expect(game.undo()).toBe('move');
    expect(game.runs).toEqual([]);
    expect(JSON.stringify([0, 1, 2, 3, 4, 5].map((tube) => game.held(tube)))).toBe(before);
    game.dispose();
  });
});
