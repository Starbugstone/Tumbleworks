import { availableTubeMoves, cloneTubeState, moveTubeState, tubeKey } from '../puzzles/rules';
import type { TubeDef, TubeMoveResult, TubeState } from '../puzzles/types';
import { funnelStateKey, MachineRules } from '../sim/rules';
import { settle } from '../sim/solver';
import { COLORS, type BoardDef, type Color } from '../sim/types';
import type { RelayDef } from './boards';

/**
 * Relay joins two games that already exist and adds one rule between them: a tube filled with one colour closes and is
 * a crate until the player tips it into the machine, which empties the tube. Tube Sort's own `spent` flag marks a closed
 * tube, and to the machine every colour is a column with one crate.
 */
export const CAPACITY = 6, BELT = 14;
/** A hint gives up here. Tube Sort's gives up at the same number. */
export const SEARCH_LIMIT = 12_000;

export type RelayAction = { readonly type: 'move'; readonly from: number; readonly to: number } | { readonly type: 'tip'; readonly tube: number };

export const relayColors = (def: RelayDef): Color[] => COLORS.filter((color) => def.tubes.some((tube) => tube.includes(color)));

/** Naming the containers makes the tube rules ask about `spent`; without them they take every tube for an open one. */
export function rackBoard(def: RelayDef): TubeDef {
  return { kind: 'tube', id: def.id, title: def.id, capacity: CAPACITY, tubes: def.tubes, solution: [], containers: def.tubes.map(() => ({ role: 'ordinary', capacity: CAPACITY })) };
}
export function machineBoard(def: RelayDef): BoardDef {
  return { id: def.id, title: def.id, beltCapacity: BELT, boxSize: 3, supplies: relayColors(def).map((color) => [{ color, count: CAPACITY }]), docks: def.docks };
}

export function startRack(def: RelayDef): TubeState {
  const shut = def.tubes.map(() => false);
  return { tubes: def.tubes.map((tube) => [...tube]), opened: [...shut], spent: shut, moves: 0, status: 'playing' };
}

/** Tube Sort's move, and the tube closes when it is full of one colour. Whether the game goes on is not the rack's to say. */
export function moveRack(board: TubeDef, rack: TubeState, from: number, to: number): TubeMoveResult {
  const result = moveTubeState(board, rack, from, to);
  if (!result.ok) return result;
  if (result.completedTube) rack.spent[to] = true;
  rack.status = 'playing';
  return result;
}

export const closed = (rack: TubeState, tube: number): boolean => rack.spent[tube] === true;

/** Opens a crate: the tube is empty, and in use again, from this moment. */
export function openCrate(rack: TubeState, tube: number): Color {
  const color = rack.tubes[tube]![0]!;
  rack.tubes[tube] = [];
  rack.spent[tube] = false;
  return color;
}

export function relayActions(board: TubeDef, rack: TubeState): RelayAction[] {
  return [
    ...rack.tubes.flatMap((_, tube): RelayAction[] => closed(rack, tube) ? [{ type: 'tip', tube }] : []),
    ...availableTubeMoves(board, rack).map((move): RelayAction => ({ type: 'move', ...move })),
  ];
}

export function copyRules(rules: MachineRules): MachineRules {
  const copy = new MachineRules(rules.board);
  copy.restore(rules.snapshot());
  return copy;
}

/** A rack and a machine at rest. Many racks share one machine, which only a tip replaces. */
interface Position { readonly rack: TubeState; readonly machine: MachineRules; readonly key: string }
export interface Search { readonly line: readonly RelayAction[] | null; readonly states: number; readonly exhaustive: boolean }

/** The machine after everything released has come to rest, with its key. A tip is only as good as where it settles. */
function rest(machine: MachineRules): { machine: MachineRules; key: string } {
  settle(machine);
  return { machine, key: funnelStateKey(machine) };
}

/** The shortest win from here: every action counts one. */
export function solveRelay(board: TubeDef, rack: TubeState, rules: MachineRules, limit = SEARCH_LIMIT): Search {
  const start = rest(copyRules(rules)), column = new Map(rules.board.supplies.map((supply, index) => [supply[0]!.color, index]));
  // The settled machine follows from the one before it and the colour tipped, so each pair is played once.
  const tipped = new Map<string, ReturnType<typeof rest>>();
  const tip = (from: Position, color: Color): ReturnType<typeof rest> => {
    const name = `${from.key}+${color}`;
    let after = tipped.get(name);
    if (!after) { const machine = copyRules(from.machine); machine.release(column.get(color)!); tipped.set(name, after = rest(machine)); }
    return after;
  };
  const nodes: (Position & { readonly parent: number; readonly action: RelayAction | null })[] = [{ rack, ...start, parent: -1, action: null }];
  const seen = new Set([`${tubeKey(board, rack)}|${start.key}`]);
  for (let head = 0; head < nodes.length; head++) {
    const node = nodes[head]!;
    if (node.machine.status === 'won') {
      const line: RelayAction[] = [];
      for (let at = head; nodes[at]!.action; at = nodes[at]!.parent) line.unshift(nodes[at]!.action!);
      return { line, states: seen.size, exhaustive: true };
    }
    if (node.machine.status === 'jammed') continue;
    for (const action of relayActions(board, node.rack)) {
      const next = cloneTubeState(node.rack);
      let after: { machine: MachineRules; key: string } = node;
      if (action.type === 'move') moveRack(board, next, action.from, action.to); else after = tip(node, openCrate(next, action.tube));
      const key = `${tubeKey(board, next)}|${after.key}`;
      if (seen.has(key)) continue;
      if (seen.size >= limit) return { line: null, states: seen.size, exhaustive: false };
      seen.add(key);
      nodes.push({ rack: next, machine: after.machine, key: after.key, parent: head, action });
    }
  }
  return { line: null, states: seen.size, exhaustive: true };
}
