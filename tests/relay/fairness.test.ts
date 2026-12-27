import { describe, expect, it } from 'vitest';
import { RELAY_BOARDS } from '../../src/relay/boards';
import { machineBoard, rackBoard, SEARCH_LIMIT, solveRelay, startRack } from '../../src/relay/rules';
import { MachineRules } from '../../src/sim/rules';
import { explore, winRate } from './graph';
import { read, UNASKED, WINS } from './lines';

const measured = RELAY_BOARDS.map((def) => {
  const graph = explore(def);
  return { def, graph, atOnce: winRate(graph, { tips: 'at once', lapses: 0 }), reader: winRate(graph, { tips: 'when wanted', lapses: 0 }),
    readerSlips: winRate(graph, { tips: 'when wanted', lapses: 0.15 }), carelessSlips: winRate(graph, { tips: 'whenever', lapses: 0.15 }) };
});

describe.each(measured)('$def.id', ({ def, graph: { nodes, win, sorted, spare }, atOnce, reader }) => {
  it('never lets the machine lose a game in secret', () => {
    // Lost, and neither jammed in plain sight nor lost by the tubes alone: only the machine could have done that.
    const hidden = nodes.filter((node, index) => win[index]! < 0 && !node.jammed && sorted[index]! >= 0);
    expect(hidden).toEqual([]);
    expect(nodes.some((node) => node.jammed), 'the machine can be lost').toBe(true);
  });
  it('jams on a tip, never on a move between tubes', () => {
    for (const node of nodes) node.next.forEach((to, index) => { if (nodes[to]!.jammed) expect(node.actions[index]!.type).toBe('tip'); });
  });
  it('asks the player to hold: tipping at once loses, reading the front boxes wins', () => {
    expect(atOnce).toBeLessThanOrEqual(0.5);
    expect(reader).toBeGreaterThanOrEqual(0.95);
  });
  it('can be won in thirty actions, and the hint knows how', () => {
    const { line } = solveRelay(rackBoard(def), startRack(def), new MachineRules(machineBoard(def)));
    expect(win[0]).toBeLessThanOrEqual(line!.length);
    expect(line!.length).toBeLessThanOrEqual(30);
    expect(line).toEqual(read(WINS[def.id]).map((order) => 'tube' in order ? { type: 'tip', tube: order.tube } : { type: 'move', ...order }));
    expect(spare[0]).toBe(UNASKED[def.id]);
    expect(nodes.length).toBeLessThanOrEqual(SEARCH_LIMIT);
  });
});

it('rewards reading over luck when both slip', () => {
  expect(Math.max(...measured.map(({ readerSlips, carelessSlips }) => readerSlips - carelessSlips))).toBeGreaterThanOrEqual(0.25);
});

if (process.env['RELAY_TABLE']) it('prints what it measured', () => {
  console.table(measured.map(({ def, graph, ...rates }) => ({ id: def.id, states: graph.nodes.length, win: graph.win[0], ...rates })));
});
