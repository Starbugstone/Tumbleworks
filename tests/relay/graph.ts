import { cloneTubeState, tubeKey } from '../../src/puzzles/rules';
import type { TubeState } from '../../src/puzzles/types';
import type { RelayDef } from '../../src/relay/boards';
import { closed, copyRules, machineBoard, moveRack, openCrate, rackBoard, relayActions, startRack, type RelayAction } from '../../src/relay/rules';
import { funnelStateKey, MachineRules } from '../../src/sim/rules';
import { settle } from '../../src/sim/solver';
import type { Color } from '../../src/sim/types';

export interface Node { readonly rack: TubeState; readonly machine: MachineRules; readonly actions: RelayAction[]; readonly next: number[]; readonly won: boolean; readonly jammed: boolean }
export interface Graph {
  readonly nodes: Node[];
  /** The node for a rack and a machine at rest. Racks that differ only in the order of their tubes share one. */
  find(rack: TubeState, machine: MachineRules): number;
  /** Steps to a win, and to a rack that is empty whatever the machine does. -1 where there is no way. */
  readonly win: Int32Array;
  readonly sorted: Int32Array;
  /** Steps to a win in which every crate tipped is one a front box wants, and the fewest others any win has to tip. */
  readonly careful: Int32Array;
  readonly spare: Int32Array;
}

/** Every position a player can reach, the machine at rest in each. */
export function explore(def: RelayDef): Graph {
  const board = rackBoard(def), funnel = machineBoard(def), first = new MachineRules(funnel);
  settle(first);
  const nodes: Node[] = [], ids = new Map<string, number>(), machines = new Map<string, MachineRules>();
  const add = (rack: TubeState, machine: MachineRules): number => {
    const key = `${tubeKey(board, rack)}|${funnelStateKey(machine)}`, known = ids.get(key);
    if (known !== undefined) return known;
    ids.set(key, nodes.length);
    nodes.push({ rack, machine, actions: [], next: [], won: machine.status === 'won', jammed: machine.status === 'jammed' });
    return nodes.length - 1;
  };
  add(startRack(def), first);
  for (const node of nodes) {
    if (node.won || node.jammed) continue;
    for (const action of relayActions(board, node.rack)) {
      const rack = cloneTubeState(node.rack);
      let { machine } = node;
      if (action.type === 'move') moveRack(board, rack, action.from, action.to);
      else {
        const color = openCrate(rack, action.tube), name = `${funnelStateKey(machine)}+${color}`, known = machines.get(name);
        machine = known ?? copyRules(machine);
        if (!known) { machine.release(funnel.supplies.findIndex((supply) => supply[0]!.color === color)); settle(machine); machines.set(name, machine); }
      }
      node.actions.push(action);
      node.next.push(add(rack, machine));
    }
  }
  const asked = (node: Node, index: number): boolean => { const action = node.actions[index]!; return action.type === 'move' || wanted(node.machine).includes(node.rack.tubes[action.tube]![0]!); };
  const to = (goal: (node: Node) => boolean, along: (node: Node, index: number) => boolean): Int32Array => {
    const back: number[][] = nodes.map(() => []), far = new Int32Array(nodes.length).fill(-1), queue: number[] = [];
    nodes.forEach((node, index) => { node.next.forEach((next, way) => { if (along(node, way)) back[next]!.push(index); }); if (goal(node)) { far[index] = 0; queue.push(index); } });
    for (const at of queue) for (const before of back[at]!) if (far[before] === -1) { far[before] = far[at]! + 1; queue.push(before); }
    return far;
  };
  // Backwards from the wins, one more unasked crate at a time.
  const spare = new Int32Array(nodes.length).fill(-1), into: { before: number; asked: boolean }[][] = nodes.map(() => []);
  nodes.forEach((node, index) => node.next.forEach((next, way) => into[next]!.push({ before: index, asked: asked(node, way) })));
  for (let count = 0, layer = nodes.flatMap((node, index) => node.won ? [index] : []); layer.length; count++) {
    const dearer: number[] = [];
    for (const at of layer) {
      if (spare[at] !== -1) continue;
      spare[at] = count;
      for (const each of into[at]!) if (spare[each.before] === -1) (each.asked ? layer : dearer).push(each.before);
    }
    layer = dearer;
  }
  // The rack alone: whether its tubes can still be sorted has nothing to do with the machine, so a jam does not stop this count.
  return { nodes, find: (rack, machine) => ids.get(`${tubeKey(board, rack)}|${funnelStateKey(machine)}`)!, win: to((node) => node.won, () => true), careful: to((node) => node.won, asked), spare, sorted: rackDistance(def, nodes) };
}

/** Tube Sort by itself: the moves and tips until the rack is empty, with a machine that takes everything. */
function rackDistance(def: RelayDef, nodes: readonly Node[]): Int32Array {
  const board = rackBoard(def), racks: TubeState[] = [startRack(def)], ids = new Map([[tubeKey(board, racks[0]!), 0]]), back: number[][] = [[]];
  for (let at = 0; at < racks.length; at++) for (const action of relayActions(board, racks[at]!)) {
    const rack = cloneTubeState(racks[at]!);
    if (action.type === 'move') moveRack(board, rack, action.from, action.to); else openCrate(rack, action.tube);
    const key = tubeKey(board, rack);
    let id = ids.get(key);
    if (id === undefined) { ids.set(key, id = racks.length); racks.push(rack); back.push([]); }
    back[id]!.push(at);
  }
  const far = new Int32Array(racks.length).fill(-1), queue = racks.flatMap((rack, id) => rack.tubes.every((tube) => !tube.length) ? [id] : []);
  for (const id of queue) far[id] = 0;
  for (const at of queue) for (const before of back[at]!) if (far[before] === -1) { far[before] = far[at]! + 1; queue.push(before); }
  return Int32Array.from(nodes, (node) => far[ids.get(tubeKey(board, node.rack))!]!);
}

export const wanted = (machine: MachineRules): Color[] => machine.board.docks.flatMap((_, dock) => machine.dockColor(dock) ?? []);

function random(seed: number): () => number {
  let x = seed;
  return () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; };
}
export interface Player {
  /** Tips the moment a tube closes, tips when sorting gives no better move, or never tips what no front box wants. */
  readonly tips: 'at once' | 'whenever' | 'when wanted';
  /** The share of moves made at random. */
  readonly lapses: number;
}
/** The share of games this player wins without undo or hint. Its Tube Sort is perfect between lapses. */
export function winRate({ nodes, sorted }: Graph, { tips, lapses }: Player, games = 2000): number {
  const dice = random(12345);
  let wins = 0;
  for (let game = 0; game < games; game++) {
    let at = 0;
    for (let step = 0; step < 400 && nodes[at]!.next.length; step++) {
      const node = nodes[at]!, all = node.next.map((to, index) => ({ to, action: node.actions[index]! }));
      let pool = all.filter(({ to }) => sorted[to]! >= 0 && sorted[to]! < sorted[at]!);
      if (!pool.length || (lapses > 0 && dice() < lapses)) pool = all;
      if (tips === 'at once') { const now = all.filter(({ action }) => action.type === 'tip'); if (now.length) pool = now; }
      if (tips === 'when wanted') {
        const colors = wanted(node.machine), good = pool.filter(({ action }) => action.type === 'move' || (closed(node.rack, action.tube) && colors.includes(node.rack.tubes[action.tube]![0]!)));
        if (good.length) pool = good;
      }
      at = pool[Math.floor(dice() * pool.length)]!.to;
    }
    if (nodes[at]!.won) wins++;
  }
  return wins / games;
}
