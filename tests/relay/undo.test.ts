import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { RELAY_BOARDS } from '../../src/relay/boards';
import { initPhysics } from '../../src/relay/machine';
import { solveRelay, wantedColors } from '../../src/relay/rules';
import { freshView, measureBoxes, openRelay, picture, rooms } from '../fixtures/relay-stage';
import { CHAINS, DEPARTURES, JAMS, read, WINS } from './lines';

beforeAll(initPhysics);
afterEach(() => vi.unstubAllGlobals());
vi.setConfig({ testTimeout: process.env['UNDOS'] ? 600_000 : 30_000 });

/**
 * What the player sees after Undo comes from the restored machine and from nothing else: it is the picture a second view draws
 * that has just been opened on the same machine, at once, between ticks, and as both go on.
 */
const LEFT = DEPARTURES.split(' ').slice(0, -2).join(' ');
type Opened = ReturnType<typeof openRelay>;
const give = ({ runtime }: Opened, line: string, pace: number, each: () => void = () => undefined): void => { for (const order of read(line)) {
  if ('tube' in order) runtime.activate(`tube${order.tube}`); else { runtime.activate(`tube${order.from}`); runtime.activate(`tube${order.to}`); }
  for (let tick = 0; tick < pace; tick++) { runtime.step(); each(); }
} };
/** Compares both views now and for so many ticks. */
function same({ view, game, stage }: Opened, ticks: number, where: string, but: string | null = null): void {
  const fresh = freshView(stage, game);
  for (let tick = 0; tick <= ticks; tick++) {
    for (const alpha of tick < 2 ? [0, 0.5, 0.99, 1] : [0.5]) {
      const seen = picture(view, alpha), wanted = picture(fresh, alpha);
      for (const [part, look] of Object.entries(wanted)) if (part !== but) expect(seen[part], `${part} ${where}, ${tick} ticks later, between ticks ${alpha}`).toEqual(look);
      if (tick > 1) continue;
      const room = rooms();
      measureBoxes(view, room, () => where);
      expect([room.crates.gap, room.cabinet.gap].map((gap) => gap >= 1), `${room.crates.where} ${room.cabinet.where}`).toEqual([true, true]);
    }
    view.aboutToStep(); fresh.aboutToStep();
    const events = game.step();
    view.step(events); fresh.step(events);
  }
}

describe.each([false, true])('with reduced motion %s', (reduced) => {
  it('puts every box back in its own place after two departures', () => {
    const opened = openRelay('relay-1', reduced), { runtime, view } = opened;
    give(opened, LEFT, 40);
    for (let tick = 0; tick < 600; tick++) runtime.step();
    expect(runtime.undo()).toBe(true);
    runtime.render(0, 0);
    const places = view.boxes.boxes.filter(({ group }) => group.visible).map(({ group }) => group.position.toArray().map((v) => v.toFixed(2)).join());
    expect(new Set(places).size).toBe(places.length);
    same(opened, 40, 'after the departures');
    runtime.dispose();
  });

  it.each(RELAY_BOARDS.map(({ id }, board) => [id, board] as const))('%s: is what a new view of the same machine shows, whenever a tip is taken back', (id, board) => {
    // Taken back so long after the tip: lids on their way up, marbles in the air, boxes leaping and docking, the belt full and
    // jammed. Three of them on each board, or all with `UNDOS=1`.
    for (const [index, after] of [1, 4, 9, 33, 75, 130, 190, 260, 420, 700, 2, 6, 13, 24, 48, 60, 90, 110, 150, 170, 220, 300, 350, 500].entries()) {
      if (!process.env['UNDOS'] && (index + board) % 8) continue;
      const opened = openRelay(id, reduced), { runtime, game } = opened, orders = [WINS, JAMS, CHAINS][index % 3]![id].split(' ');
      const tips = orders.flatMap((word, at) => (word[0] === '!' ? [at] : [])), last = tips[index % tips.length]!;
      give(opened, orders.slice(0, last).join(' '), [6, 11, 24][index % 3]!, () => { if (game.steps % 7 === 0) runtime.render(0.5, 1 / 60); });
      give(opened, orders[last]!, after);
      if (game.status === 'won') { runtime.dispose(); continue; }
      // In the middle of something else.
      const open = [0, 1, 2, 3, 4, 5].find((tube) => game.rack.tubes[tube]!.length && !game.closed(tube) && !game.busy(tube));
      if (index % 3 === 0 && open !== undefined) runtime.activate(`tube${open}`);
      if (index % 3 === 1 && open !== undefined) { runtime.drag.start(`tube${open}`, runtime.targets()[`tube${open}`]!); for (let tick = 0; tick < 12; tick++) runtime.step(); }
      if (index % 3 === 2) runtime.hint();
      expect(runtime.undo()).toBe(true);
      expect(runtime.inspect()['selected']).toBeNull();
      same(opened, 24, `${id} ${after} ticks after the tip`);
      runtime.dispose();
    }
  });

  it('shows a lid that is still going up in the colour of its own crate, also when that tube was tipped again since', () => {
    const opened = openRelay('relay-1', reduced), { runtime, game } = opened;
    give(opened, LEFT.split(' ').slice(0, -2).join(' '), 30);
    const shut = game.rack.spent.flatMap((closed, tube) => (closed ? [tube] : []));
    expect(shut.length).toBeGreaterThan(1);
    runtime.activate(`tube${shut[0]}`);
    for (let tick = 0; tick < 2; tick++) runtime.step();
    runtime.activate(`tube${shut[1]}`);
    for (let tick = 0; tick < 200; tick++) runtime.step();
    runtime.undo();
    expect(game.lid(shut[0]!)).toBeGreaterThan(0);
    same(opened, 12, 'with a lid on its way');
    runtime.dispose();
  });

  it.each(RELAY_BOARDS.map(({ id }) => id))('%s: moves taken back in a hurry end in the same picture too', (id) => {
    const opened = openRelay(id, reduced), { runtime, game } = opened;
    give(opened, WINS[id].split(' ').filter((_, index) => index < 5).join(' '), 5);
    for (let count = 0; game.canUndo; count++) { runtime.undo(); for (let tick = 0; tick < [0, 1, 4, 12][count % 4]!; tick++) { runtime.step(); runtime.render(0.5, 1 / 60); } }
    for (let tick = 0; tick < 240; tick++) { runtime.step(); runtime.render(0, 1 / 60); }
    expect(runtime.still).toBe(true);
    // Where a belt that carries nothing stands is nobody's to say.
    same(opened, 1, 'at rest', 'belt');
    runtime.dispose();
  });
});

it.each([false, true])('opens a restarted board like a new one, whatever it was in the middle of: reduced motion %s', (reduced) => {
  const look = ({ view }: Opened): unknown => [0, 0.5, 1].map((alpha) => picture(view, alpha)), first = openRelay('relay-1', reduced), wanted = look(first);
  first.runtime.dispose();
  for (const wait of [3, 40, 170]) {
    const opened = openRelay('relay-1', reduced), { runtime, game } = opened;
    give(opened, LEFT, 11);
    for (let tick = 0; tick < wait; tick++) runtime.step();
    const open = [0, 1, 2, 3, 4, 5].find((tube) => game.rack.tubes[tube]!.length && !game.closed(tube) && !game.busy(tube));
    if (open !== undefined) { runtime.drag.start(`tube${open}`, runtime.targets()[`tube${open}`]!); runtime.step(); }
    runtime.dispose();
    const again = openRelay('relay-1', reduced);
    expect(look(again)).toEqual(wanted);
    again.runtime.dispose();
  }
});

it.each([
  ['relay-1', '14 15 14 15 21 24 25 24 21 02 01 02 35 34 31 23 !1 !5', '!4', 'jammed'],
  ['relay-3', '04 20', '', 'stuck'],
] as const)('points at a winning step after the Undo a card asks for: %s %s %s', (id, line, last, kind) => {
  const opened = openRelay(id), { runtime, game } = opened;
  give(opened, line, 12);
  if (last) {
    // A front box wants this crate, and it is still the one too many.
    expect(wantedColors(game.machine.rules)).toContain(game.rack.tubes[Number(last[1])]![0]);
    give(opened, last, 12);
  }
  for (let tick = 0; tick < 900 && (runtime.status === 'playing' || runtime.busy); tick++) runtime.step();
  expect([runtime.status, game.stuck]).toEqual(['jammed', kind === 'stuck']);
  expect(runtime.undo()).toBe(true);
  // Following the hints from there wins.
  for (let asked = 0; asked < 80 && runtime.status === 'playing'; asked++) {
    expect(solveRelay(game.rackDef, game.rack, game.machine.rules).line).not.toBeNull();
    const [told] = runtime.hint();
    // Everything has been tipped: what is left does itself.
    if (!told) { expect(game.rack.tubes.flat()).toEqual([]); break; }
    expect(runtime.deadEnd).toBe(false);
    if (told.type === 'tap') runtime.activate(told.target!);
    for (let tick = 0; tick < 40; tick++) runtime.step();
  }
  for (let tick = 0; tick < 900 && runtime.status === 'playing'; tick++) runtime.step();
  expect(runtime.status).toBe('won');
  runtime.dispose();
});
