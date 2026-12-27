import { describe, expect, it } from 'vitest';
import { RELAY_BOARDS } from '../../src/relay/boards';
import { closed, machineBoard, moveRack, rackBoard, SEARCH_LIMIT, solveRelay, startRack } from '../../src/relay/rules';
import { MachineRules } from '../../src/sim/rules';
import { explore, winRate, type Graph } from './graph';
import { OLD, read, WINS } from './lines';

const measured = RELAY_BOARDS.map((def) => {
  const graph = explore(def);
  return { def, graph, atOnce: winRate(graph, { tips: 'at once', lapses: 0 }), reader: winRate(graph, { tips: 'when wanted', lapses: 0 }),
    readerSlips: winRate(graph, { tips: 'when wanted', lapses: 0.15 }), carelessSlips: winRate(graph, { tips: 'whenever', lapses: 0.15 }) };
});

/** Positions with something left to do and no way to win. Whatever the reason, the game has not said so. */
const silentlyLost = ({ nodes, win }: Graph): number[] => nodes.flatMap((node, index) => (win[index]! < 0 && !node.jammed && node.next.length ? [index] : []));

describe.each(measured)('$def.id', ({ def, graph, atOnce, reader }) => {
  const { nodes, win, careful } = graph;
  it('can be won from every position, by tipping only what a front box wants, until the game says it is over', () => {
    expect(silentlyLost(graph)).toEqual([]);
    nodes.forEach((node, index) => { if (!node.jammed && node.next.length) expect(careful[index]!, `position ${index}`).toBeGreaterThan(0); });
    // What is left is a jam or a rack without a legal move. The machine calls out both, and each has its last action to take back.
    expect(nodes.some((node) => node.jammed), 'the machine can be lost').toBe(true);
  });
  it('jams on a tip, never on a move between tubes', () => {
    for (const node of nodes) node.next.forEach((to, index) => { if (nodes[to]!.jammed) expect(node.actions[index]!.type).toBe('tip'); });
  });
  it('asks the player to hold: tipping at once loses, reading the front boxes wins', () => {
    expect(atOnce).toBeLessThanOrEqual(0.5);
    expect(reader).toBeGreaterThanOrEqual(0.95);
  });
  if (def.id !== 'relay-1') it('cannot be sorted first and tipped afterwards', () => {
    const reached = new Set([0]);
    for (const at of reached) nodes[at]!.next.forEach((to, index) => { if (nodes[at]!.actions[index]!.type === 'move') reached.add(to); });
    for (const at of reached) expect(nodes[at]!.rack.tubes.every((held, tube) => !held.length || closed(nodes[at]!.rack, tube)), `position ${at}`).toBe(false);
  });
  it('can be won in thirty actions, and the hint knows how', () => {
    const { line } = solveRelay(rackBoard(def), startRack(def), new MachineRules(machineBoard(def)));
    expect(line!.length).toBe(careful[0]);
    expect(win[0]).toBeLessThanOrEqual(line!.length);
    expect(line!.length).toBeLessThanOrEqual(30);
    expect(line).toEqual(read(WINS[def.id]).map((order) => 'tube' in order ? { type: 'tip', tube: order.tube } : { type: 'move', ...order }));
    expect(nodes.length).toBeLessThanOrEqual(SEARCH_LIMIT);
  });
});

it.each(OLD)('finds what was wrong with the first $def.id: lost after $lost, and not a word', ({ def, lost, count }) => {
  const graph = explore(def), hidden = silentlyLost(graph);
  expect(hidden).toHaveLength(count);
  // Racks that differ only in the order of their tubes share a position, so follow the colours, not the numbers.
  const rack = startRack(def), board = rackBoard(def);
  for (const order of read(lost)) if ('from' in order) moveRack(board, rack, order.from, order.to);
  expect(hidden).toContain(graph.find(rack, graph.nodes[0]!.machine));
});

it('rewards reading over luck when both slip', () => {
  expect(Math.max(...measured.map(({ readerSlips, carelessSlips }) => readerSlips - carelessSlips))).toBeGreaterThanOrEqual(0.25);
});

if (process.env['RELAY_TABLE']) it('prints what it measured', () => {
  console.table(measured.map(({ def, graph, ...rates }) => ({ id: def.id, states: graph.nodes.length, win: graph.win[0], ...rates })));
});
