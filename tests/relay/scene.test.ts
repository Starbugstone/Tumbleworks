import { Matrix4, Vector3 } from 'three';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { RELAY_BOARDS } from '../../src/relay/boards';
import { setLocale } from '../../src/preferences';
import { initPhysics } from '../../src/relay/machine';
import { DISH, SEATS } from '../fixtures/relay-seats';
import { openRelay } from '../fixtures/relay-stage';
import { JAMS, read, WINS, type Order } from './lines';

beforeAll(initPhysics);
afterEach(() => vi.unstubAllGlobals());
// Whole games in every picture: seconds each, and longer on a busy machine.
vi.setConfig({ testTimeout: 60_000 });

function open(id: string, reduced = false) {
  const opened = openRelay(id, reduced), { runtime, view, game } = opened, matrix = new Matrix4();
  const run = (ticks: number) => { const events = []; for (let i = 0; i < ticks; i++) { events.push(...runtime.step()); if (!runtime.still) runtime.render(0, 1 / 60); } return events; };
  const give = (order: Order) => { if ('tube' in order) runtime.activate(`tube${order.tube}`); else { runtime.activate(`tube${order.from}`); runtime.activate(`tube${order.to}`); } };
  const play = (line: string, pace = 12) => { for (const order of read(line)) { give(order); run(pace); } };
  const place = (id: number): Vector3 | null => { const at = view.crowd.drawn.indexOf(id); if (at < 0) return null; view.crowd.mesh.getMatrixAt(at, matrix); return new Vector3().setFromMatrixPosition(matrix); };
  return { ...opened, run, give, play, place, game };
}

describe.each([false, true])('with reduced motion %s', (reduced) => {
  it.each(RELAY_BOARDS.map(({ id }) => id))('%s plays from rest to a win and comes to rest again', (id) => {
    const { runtime, run, play, game, view } = open(id, reduced);
    run(3);
    expect(runtime.still, 'a board nobody touches is not drawn again').toBe(true);
    let finishes = 0;
    const step = runtime.step.bind(runtime);
    runtime.step = () => { const events = step(); finishes += events.filter((event) => event.type === 'landing' && event.arrival === 3).length; return events; };
    play(WINS[id]);
    run(1500);
    expect(runtime.status).toBe('won');
    expect(finishes, 'every full box counts once toward the chain').toBe(runtime.board.docks.flat().length);
    expect(game.machine.recoveries).toEqual({ nudges: 0, teleports: 0, bounces: 0 });
    runtime.celebrate(1); runtime.advanceCelebration(1); runtime.finishCelebration(); runtime.render(0, 0);
    expect(runtime.still).toBe(true);
    expect(view.boxes.shells.count, 'no box is left standing').toBe(0);
    runtime.dispose();
  });

  it('stops drawing after a jam, with the ring laid on the belt, and lifts it on undo', () => {
    const { runtime, run, play, view } = open('relay-2', reduced);
    play(JAMS['relay-2']);
    run(900);
    expect(runtime.status).toBe('jammed');
    expect(view.jam.visible).toBe(true);
    expect(runtime.still).toBe(true);
    expect(runtime.undo()).toBe(true);
    run(1);
    expect(runtime.status).toBe('playing');
    expect(view.jam.visible).toBe(false);
  });
});

it('a tap answers in the same tick: the group stands up, the crate opens', () => {
  const { runtime, run, play, place, game } = open('relay-2');
  run(2);
  const top = game.held(2).at(-1)!, before = place(top)!.clone();
  expect(runtime.activate('tube2')).toEqual([{ type: 'tap' }]);
  run(1);
  expect(place(top)!.distanceTo(before)).toBeGreaterThan(0.1);
  runtime.activate('tube2');
  play('14 35 15');
  run(60);
  expect(game.closed(5)).toBe(true);
  const lowest = game.held(5)[0]!, shut = place(lowest)!.clone(), closed = game.lid(5);
  expect(runtime.activate('tube5')).toEqual([{ type: 'move' }]);
  run(1);
  expect(game.lid(5), 'the lid is coming off in the next picture').toBeLessThan(closed);
  run(5);
  expect(game.lid(5), 'and is gone in a tenth of a second').toBeLessThan(0.02);
  expect(place(lowest)!.distanceTo(shut), 'with the first marble already on its way').toBeGreaterThan(0.01);
  run(6);
  expect(place(lowest)!.distanceTo(shut)).toBeGreaterThan(0.15);
  expect(game.rack.tubes[5], 'and the tube can be used again').toEqual([]);
});

it.each(RELAY_BOARDS.map(({ id }) => id))('%s with reduced motion shows no marble between two tubes or on the way to the dish, and otherwise shows them there', (id) => {
  for (const reduced of [true, false]) {
    const { runtime, view, give } = open(id, reduced), at = new Matrix4(), point = new Vector3();
    const between = { move: 0, tip: 0 };
    let pictures = 0;
    const watch = (kind: 'move' | 'tip', ticks: number) => {
      for (let i = 0; i < ticks; i++) {
        runtime.step();
        for (const alpha of [0, 0.5]) {
          runtime.render(alpha, 1 / 60);
          pictures++;
          view.crowd.drawn.forEach((_, i) => { view.crowd.mesh.getMatrixAt(i, at); point.setFromMatrixPosition(at); if (point.y > DISH && !SEATS.some((seat) => Math.hypot(seat.x - point.x, seat.y - point.y, seat.z - point.z) < 0.02)) between[kind]++; });
        }
      }
    };
    // Every order runs out before the next, so that what is seen belongs to it.
    for (const order of read(WINS[id])) {
      if ('tube' in order) { give(order); watch('tip', 100); continue; }
      runtime.activate(`tube${order.from}`); watch('move', 4);
      runtime.activate(`tube${order.to}`); watch('move', 40);
    }
    expect(pictures).toBeGreaterThan(1000);
    if (reduced) expect(between).toEqual({ move: 0, tip: 0 }); else for (const seen of Object.values(between)) expect(seen).toBeGreaterThan(100);
    runtime.dispose();
  }
});

describe('touch', () => {
  it('gives every tube its whole column, 44 px wide or more, clear of the counters and the buttons', () => {
    const { runtime } = open('relay-3'), at = Object.values(runtime.targets());
    expect(at).toHaveLength(6);
    const columns = new Map<string, number>();
    for (let x = 0; x < 375; x++) { const tube = runtime.pick(x, at[0]!.y); if (tube) columns.set(tube, (columns.get(tube) ?? 0) + 1); }
    expect([...columns.keys()]).toEqual(['tube0', 'tube1', 'tube2', 'tube3', 'tube4', 'tube5']);
    expect(Math.min(...columns.values())).toBeGreaterThanOrEqual(44);
    at.forEach((point, tube) => {
      expect(point.y).toBeGreaterThan(90); expect(point.y).toBeLessThan(560);
      for (const [dx, dy] of [[0, 0], [20, 0], [-20, 0], [0, 70], [0, -70]] as const) expect(runtime.pick(point.x + dx, point.y + dy)).toBe(`tube${tube}`);
    });
    expect(runtime.pick(187, 450), 'the machine below is not a tube').toBeNull();
  });

  it('refuses a move no tube takes, chooses the refused tube instead, and changes nothing', () => {
    const { runtime, game } = open('relay-3'), before = JSON.stringify(game.rack);
    runtime.activate('tube0');
    expect(runtime.activate('tube1')).toEqual([{ type: 'blocked' }]);
    expect(runtime.inspect()['selected']).toBe(1);
    expect(JSON.stringify(game.rack)).toBe(before);
    expect(runtime.canUndo).toBe(false);
  });

  it('names what is in a tube and calls a closed one a crate', () => {
    const { runtime, play } = open('relay-2');
    play('14 35 15');
    expect(runtime.targets()['tube5']!.label).toBe('Crate 6: Ring (red)');
    expect(runtime.targets()['tube0']!.label).toMatch(/^Tube 1: .+ on top$/);
  });
});

it('a hint lifts a group and rings where it goes, and from a lost position points at Undo', () => {
  const { runtime, play, run } = open('relay-2'), first = read(WINS['relay-2'])[0] as { from: number; to: number };
  expect(runtime.hint()).toEqual([{ type: 'tap', target: `tube${first.to}` }]);
  expect(runtime.inspect()['selected']).toBe(first.from);
  runtime.activate(`tube${first.from}`);
  // Everything of the jam but its last tip: whatever comes now, the belt fills up or a way on is shown.
  play(JAMS['relay-2'].split(' ').slice(0, -1).join(' '));
  run(200);
  const told = runtime.hint();
  expect(told.length).toBe(1);
  expect(runtime.deadEnd).toBe(told[0]!.type === 'message');
});

it('teaches with a hand over the opening, then over the first crate a front box wants, and never over another', () => {
  const { runtime, play, run, game } = open('relay-1'), aim = () => runtime.guide().target;
  expect(aim()).toBe('tube1');
  runtime.activate('tube1');
  expect(aim()).toBe('tube4');
  runtime.activate('tube1');
  // A blue crate closes first here, while the front boxes are green and red.
  play('14 15 14 15 21 24 25 35');
  expect(game.closed(5)).toBe(true);
  expect(aim()).toBeUndefined();
  while (runtime.undo()) run(1);
  run(200);
  play('14 15 14 31 34 23 24 21 24');
  expect(aim()).toBe('tube4');
  runtime.activate('tube4');
  expect(runtime.guide().done).toBe(true);
});

it('says what the front boxes want, in both languages, from the first look to the win', () => {
  const { runtime, give, run, game } = open('relay-2'), said = new Set<string>(), names = { red: ['Ring', 'Anneau'], blue: ['Diamond', 'Losange'], green: ['Triangle', 'Triangle'], yellow: ['Star', 'Étoile'], orange: ['Cross', 'Croix'] } as Record<string, [string, string]>;
  const reads = () => {
    // Dock 0 is on the right, so the names come in the order the boxes stand.
    const { dockNext } = game.machine.rules.state, front = [1, 0].flatMap((dock) => game.def.docks[dock]![dockNext[dock]!] ?? []).filter((color, index, all) => all.indexOf(color) === index);
    const [english, french] = [0, 1].map((language) => front.map((color) => names[color]![language]!));
    expect(runtime.readout).toBe(front.length ? `The boxes want ${english!.join(' and ')}.` : '');
    setLocale('fr');
    expect(runtime.readout).toBe(front.length ? `Les boîtes demandent ${french!.join(' et ')}.` : '');
    setLocale('en');
    said.add(runtime.readout);
  };
  reads();
  for (const order of read(WINS['relay-2'])) { give(order); reads(); for (let tick = 0; tick < 24; tick++) { run(1); reads(); } }
  while (runtime.status === 'playing') { run(1); reads(); }
  expect(runtime.status).toBe('won');
  expect([...said]).toEqual(expect.arrayContaining(['The boxes want Ring and Triangle.', 'The boxes want Diamond and Triangle.', '']));
});

it('says on the card what is always true, in both languages', () => {
  try {
    for (const [locale, id, line, card, reason] of [
      ['en', 'relay-1', '14 15 14 15 21 24 25 24 21 02 01 02 35 34 31 23 !1 !5 !4', 'Belt full. Undo, and keep that crate for later.', 'No box can take the marbles on the belt: undo, and keep that crate for later.'],
      ['fr', 'relay-1', '14 15 14 15 21 24 25 24 21 02 01 02 35 34 31 23 !1 !5 !4', 'Tapis plein. Annulez, et gardez cette caisse pour plus tard.', 'Aucune boîte ne peut prendre les billes du tapis : annulez, et gardez cette caisse pour plus tard.'],
      ['en', 'relay-3', '04 20', 'No marble can move. Undo.', 'No marble can move. Undo.'],
      ['fr', 'relay-3', '04 20', 'Aucune bille ne peut bouger. Annulez.', 'Aucune bille ne peut bouger. Annulez.'],
    ] as const) {
      setLocale(locale);
      const { runtime, play, run } = open(id);
      play(line);
      run(900);
      expect([runtime.status, runtime.jamSummary, runtime.jamReason]).toEqual(['jammed', card, reason]);
      runtime.dispose();
    }
  } finally { setLocale('en'); }
});

it('says nothing over the card of a jam', () => {
  const { runtime, play, run } = open('relay-2');
  play(JAMS['relay-2']);
  run(700);
  expect(runtime.status).toBe('jammed');
  expect(runtime.readout).toBe('');
  runtime.undo();
  expect(runtime.readout).toBe('The boxes want Ring and Triangle.');
});
