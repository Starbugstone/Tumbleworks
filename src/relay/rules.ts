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
export interface Search {
  readonly line: readonly RelayAction[] | null;
  readonly states: number;
  readonly exhaustive: boolean;
  /** The line starts with a crate that a front box will want, once the marbles now on their way are home. */
  readonly soon?: boolean;
}

/** What the player can read off the machine: the colour of each dock's front box, which is the first that still has room. */
export const wantedColors = (rules: MachineRules): Color[] => rules.board.docks.flatMap((_, dock) => rules.dockColor(dock) ?? []);

/** The machine after everything released has come to rest, with its key. A tip is only as good as where it settles. */
function rest(machine: MachineRules): { machine: MachineRules; key: string } {
  settle(machine);
  return { machine, key: funnelStateKey(machine) };
}

/**
 * The shortest win that tips only crates a front box wants, which is what the first puzzle's guide teaches. Where there is
 * none, a win that tips as few others as it can. Both come from one walk that meets every position at most once: tips
 * nobody wants are put aside until the positions reached without them run out.
 */
export function solveRelay(board: TubeDef, rack: TubeState, rules: MachineRules, limit = SEARCH_LIMIT): Search {
  const start = rest(copyRules(rules)), column = new Map(rules.board.supplies.map((supply, index) => [supply[0]!.color, index])), now = wantedColors(rules);
  // The settled machine follows from the one before it and the colour tipped, so each pair is played once.
  const tipped = new Map<string, ReturnType<typeof rest>>();
  const tip = (from: Position, color: Color): ReturnType<typeof rest> => {
    const name = `${from.key}+${color}`;
    let after = tipped.get(name);
    if (!after) { const machine = copyRules(from.machine); machine.release(column.get(color)!); tipped.set(name, after = rest(machine)); }
    return after;
  };
  type Step = Position & { readonly parent: number; readonly action: RelayAction | null };
  const nodes: Step[] = [{ rack, ...start, parent: -1, action: null }], seen = new Set([`${tubeKey(board, rack)}|${start.key}`]);
  const add = (step: Step): boolean => {
    const key = `${tubeKey(board, step.rack)}|${step.key}`;
    if (seen.has(key)) return true;
    if (seen.size >= limit) return false;
    seen.add(key);
    nodes.push(step);
    return true;
  };
  /** A crate whose box is not at the front yet, though it will be once the marbles on their way are home. */
  const early = (action: RelayAction | undefined): boolean => {
    const color = action?.type === 'tip' ? rack.tubes[action.tube]![0]! : null;
    return color !== null && !now.includes(color) && wantedColors(start.machine).includes(color);
  };
  let aside: { readonly parent: number; readonly tube: number }[] = [];
  const pour = (parent: number, tube: number): boolean => {
    const next = cloneTubeState(nodes[parent]!.rack), after = tip(nodes[parent]!, openCrate(next, tube));
    return add({ rack: next, ...after, parent, action: { type: 'tip', tube } });
  };
  for (let head = 0; head < nodes.length; head++) {
    const node = nodes[head]!;
    if (node.machine.status === 'won') {
      const line: RelayAction[] = [];
      for (let at = head; nodes[at]!.action; at = nodes[at]!.parent) line.unshift(nodes[at]!.action!);
      return { line, states: seen.size, exhaustive: true, soon: early(line[0]) };
    }
    if (node.machine.status !== 'jammed') {
      const wanted = wantedColors(node.machine), actions = relayActions(board, node.rack);
      // Of two equally short wins, the one that can start at once.
      if (head === 0) actions.sort((a, b) => Number(early(a)) - Number(early(b)));
      for (const action of actions) {
        if (action.type === 'move') {
          const next = cloneTubeState(node.rack);
          moveRack(board, next, action.from, action.to);
          if (!add({ rack: next, machine: node.machine, key: node.key, parent: head, action })) return { line: null, states: seen.size, exhaustive: false };
        } else if (!wanted.includes(node.rack.tubes[action.tube]![0]!)) aside.push({ parent: head, tube: action.tube });
        else if (!pour(head, action.tube)) return { line: null, states: seen.size, exhaustive: false };
      }
    }
    if (head === nodes.length - 1) {
      const put = aside;
      aside = [];
      for (const { parent, tube } of put) if (!pour(parent, tube)) return { line: null, states: seen.size, exhaustive: false };
    }
  }
  return { line: null, states: seen.size, exhaustive: true };
}
