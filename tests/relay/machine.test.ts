import { beforeAll, describe, expect, it, vi } from 'vitest';
import { replayLog, replayOnto } from '../../src/engine/replay';
import { RELAY_BOARDS } from '../../src/relay/boards';
import { initPhysics, RelayMachine } from '../../src/relay/machine';
import { copyRules, machineBoard, moveRack, openCrate, rackBoard, relayActions, startRack } from '../../src/relay/rules';
import { funnelStateKey, MachineRules } from '../../src/sim/rules';
import { settle } from '../../src/sim/solver';
import { CHAIN_SECONDS, Combo } from '../../src/rewards/combo';
import { CHAINS, give, JAMS, play, read, WINS } from './lines';

beforeAll(initPhysics);
// Whole games, seconds each: longer on a busy machine.
vi.setConfig({ testTimeout: 60_000 });
const CALM = { nudges: 0, teleports: 0, bounces: 0 };

describe.each(RELAY_BOARDS)('$id on the real machine', (def) => {
  it.each([5, 14, 40, 'settled'] as const)('wins and jams the same way with %s ticks between taps', (pace) => {
    for (const [line, end] of [[WINS[def.id], 'won'], [JAMS[def.id], 'jammed']] as const) {
      const game = new RelayMachine(def);
      play(game, line, pace);
      expect(game.status).toBe(end);
      expect(game.machine.recoveries).toEqual(CALM);
      if (end === 'jammed') { game.step(); while (!game.halted) game.step(); expect(game.moving).toBe(false); }
      game.dispose();
    }
  });

  it.each([17, 24, 30, 42, 55, 80])('has a third gold marble that good play earns at any pace: %s ticks between orders', (pace) => {
    const game = new RelayMachine(def), combo = new Combo(CHAIN_SECONDS.funnel), step = game.step.bind(game);
    let longest = 0;
    game.step = () => { const events = step(); for (const event of events) if (event.type === 'captured' && event.fill === 3) longest = Math.max(longest, combo.finish(game.steps / 60) + 1); return events; };
    play(game, CHAINS[def.id], pace);
    expect(game.status).toBe('won');
    expect(longest).toBeGreaterThanOrEqual(def.target);
    game.dispose();
  });

  it('takes a tip back exactly, also in the middle of the pour and after a jam', () => {
    const game = new RelayMachine(def), orders = read(JAMS[def.id]);
    for (const order of orders) {
      const before = game.fingerprint();
      give(game, order);
      if (!('tube' in order)) { for (let tick = 0; tick < 7; tick++) game.step(); continue; }
      for (let tick = 0; tick < 47; tick++) game.step();
      expect(game.undo()).toBe('tip');
      expect(game.fingerprint()).toBe(before);
      give(game, order);
      for (let tick = 0; tick < 47; tick++) game.step();
    }
    while (!game.halted) game.step();
    expect(game.status).toBe('jammed');
    expect(game.undo()).toBe('tip');
    expect(game.status).toBe('playing');
    // The way out is in the rules too: from here the crate can wait for its box.
    expect(game.hint()).not.toBe('undo');
    game.dispose();
  });

  it('walks all the way back to the start, every marble in its own place', () => {
    const game = new RelayMachine(def), start = JSON.stringify([game.rack.tubes, def.tubes.map((_, tube) => game.held(tube))]);
    for (const order of read(WINS[def.id]).slice(0, -1)) { give(game, order); for (let tick = 0; tick < 9; tick++) game.step(); }
    while (game.canUndo) { game.undo(); game.step(); }
    while (game.moving) game.step();
    expect(JSON.stringify([game.rack.tubes, def.tubes.map((_, tube) => game.held(tube))])).toBe(start);
    game.dispose();
  });

  it('replays a copied log with moves, tips and undos to the same state', () => {
    const game = new RelayMachine(def);
    read(WINS[def.id]).forEach((order, index) => {
      give(game, order);
      for (let tick = 0; tick < 5 + index * 7 % 23; tick++) game.step();
      if (index % 4 === 2) { game.undo(); for (let tick = 0; tick < 6; tick++) game.step(); give(game, order); }
    });
    for (let tick = 0; tick < 200; tick++) game.step();
    const log = JSON.parse(JSON.stringify(replayLog(def.id, game))) as ReturnType<typeof replayLog>, again = new RelayMachine(def);
    replayOnto(again, log);
    expect(again.fingerprint()).toBe(log.fingerprint);
    for (const each of [game, again]) each.dispose();
  });

  it('comes to rest where the rules say, however fast a random player taps', () => {
    let seed = 9001 + def.id.charCodeAt(6);
    const dice = (): number => { seed = Math.imul(seed ^ (seed >>> 15), 0x2c1b3c6d) >>> 0; seed = (seed + 0x9e3779b9) >>> 0; return seed / 2 ** 32; };
    for (let round = 0; round < 6; round++) {
      const game = new RelayMachine(def), board = rackBoard(def), rack = startRack(def), pace = [3, 9, 20][round % 3]!;
      let rules = new MachineRules(machineBoard(def));
      for (let turn = 0; turn < 90 && rules.status === 'playing' && game.status === 'playing'; turn++) {
        const actions = relayActions(board, rack), tips = actions.filter(({ type }) => type === 'tip');
        if (!actions.length) break;
        const pool = tips.length && dice() < 0.4 ? tips : actions, action = pool[Math.floor(dice() * pool.length)]!;
        if (action.type === 'move') { moveRack(board, rack, action.from, action.to); give(game, action); }
        else { rules = copyRules(rules); rules.release(game.colors.indexOf(openCrate(rack, action.tube))); settle(rules); give(game, action); }
        for (let tick = 0; tick < pace * 2 * dice(); tick++) game.step();
      }
      for (let quiet = 0; quiet < 260 && game.steps < 9000; quiet++) if (game.step().length || game.moving) quiet = 0;
      expect(game.machine.recoveries).toEqual(CALM);
      expect(game.machine.rules.status).toBe(rules.status);
      if (rules.status !== 'jammed') expect(funnelStateKey(game.machine.rules)).toBe(funnelStateKey(rules));
      game.dispose();
    }
  });
});

it('answers at once: a tapped crate is under way within a tenth of a second and its tube takes marbles meanwhile', () => {
  const game = new RelayMachine(RELAY_BOARDS[0]!), orders = read(WINS['relay-1']), first = orders.findIndex((order) => 'tube' in order);
  for (const order of orders.slice(0, first)) { give(game, order); for (let tick = 0; tick < 60; tick++) game.step(); }
  const { tube } = orders[first] as { tube: number }, ids = [...game.held(tube)], from = { x: 0, y: 0, z: 0 }, to = { x: 0, y: 0, z: 0 };
  expect(game.closed(tube)).toBe(true);
  expect(game.lid(tube)).toBe(1);
  game.above(ids[0]!, game.clock, from);
  give(game, orders[first]!);
  expect(game.rack.tubes[tube]).toEqual([]);
  for (let tick = 0; tick < 6; tick++) game.step();
  game.above(ids[0]!, game.clock, to);
  expect(from.y - to.y).toBeGreaterThan(0.01);
  const other = game.rack.tubes.findIndex((each, index) => index !== tube && each.length > 0 && !game.closed(index));
  expect(game.move(other, tube).ok).toBe(true);
  game.dispose();
});

it('points at undo from a lost position', () => {
  const def = RELAY_BOARDS[1]!, game = new RelayMachine(def);
  play(game, JAMS[def.id], 10);
  expect(game.hint()).toBe('undo');
  game.dispose();
});
