/**
 * The third gold marble's target for every campaign level and Workshop project: a chain of finishes, or in Tube Sort the most moves.
 *   npx tsx scripts/gold-targets.ts play <shard> <shards> <dir> [board|loop|tube|new]   plays the levels of one shard, a minute or two with 40 shards
 *   Pass `new` as the last word to play only the levels that have no target yet.
 *   npx tsx scripts/gold-targets.ts emit <dir>   writes src/rewards/targets.ts and tests/rewards/chain-runs.json; a level not played again keeps its own
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { CAMPAIGN } from '../src/campaign';
import { FIXED_SECONDS } from '../src/engine/physics';
import { WORKSHOP_LEVELS } from '../src/workshop';
import { LOOP_BOARDS } from '../src/loop/boards';
import { LoopMachine } from '../src/loop/machine';
import { LOOP_VARIETY_BOARDS } from '../src/loop/variety-boards';
import { initPhysics, Machine } from '../src/machine/machine';
import { TUBE_BOARDS } from '../src/puzzles/levels';
import { solveTube, TubeRules } from '../src/puzzles/rules';
import { TUBE_VARIETY_BOARDS } from '../src/puzzles/variety-boards';
import { BOARDS } from '../src/sim/boards';
import { FUNNEL_VARIETY_BOARDS } from '../src/sim/variety-boards';
import { targetFor } from '../src/rewards/gold';
import { CHAIN_SECONDS, Combo } from '../src/rewards/combo';
import { FAST_WITNESSES, FUNNEL_WITNESSES, LOOP_WITNESSES } from '../tests/witnesses';

/** A recorded win, up to the tick on which the last marble has landed. */
export interface Run { readonly steps: number; readonly taps: readonly (readonly [step: number, at: number])[] }
/** `finishes` holds the tick of every completed box or lorry, so a new chain window needs only a new `emit`. */
export interface Played { readonly status: string; readonly finishes: readonly number[]; readonly run: Run }
/** What one shard measured: a Tube Sort target, or every win of a conveyor level. */
type Row = { readonly id: string; readonly moves: number } | { readonly id: string; readonly wins: readonly Played[] };

const LIMIT_TICKS = 60 * 200;
/** Two taps this close are one burst: the second lands inside the first pour. */
const BURST_TICKS = 12;
export const TARGET_IDS = [...CAMPAIGN, ...WORKSHOP_LEVELS].map((level) => level.id);
const funnels = [...BOARDS, ...FUNNEL_VARIETY_BOARDS], loops = [...LOOP_BOARDS, ...LOOP_VARIETY_BOARDS], tubes = [...TUBE_BOARDS, ...TUBE_VARIETY_BOARDS];

/** Plays until the board is won and at rest, or lost, noting each finish the game would chain. */
function play(id: string, tapNow: (machine: Machine | LoopMachine, tick: number) => void): Played {
  const funnel = funnels.find((board) => board.id === id);
  const machine = funnel ? new Machine(funnel) : new LoopMachine(loops.find((board) => board.id === id)!);
  const finishes: number[] = [];
  for (let tick = 0; tick < LIMIT_TICKS; tick++) {
    for (const event of machine.step()) {
      if (event.type === 'complete' || (event.type === 'captured' && event.fill === funnel!.boxSize)) finishes.push(machine.steps);
    }
    if (machine.rules.status !== 'playing' && !machine.transferring) break;
    if (machine.rules.status === 'playing') tapNow(machine, tick);
  }
  const run = { steps: machine.steps, taps: machine.actions.flatMap((action) => action.type === 'tap' ? [[action.step, action.at] as const] : []) };
  const { status } = machine.rules;
  if (machine instanceof Machine) machine.world.free();
  return { status, finishes, run };
}

/** The longest chain in these finishes, counted as the game counts it. */
export function longestChain(finishes: readonly number[], window: number): number {
  const combo = new Combo(window);
  return Math.max(0, ...finishes.map((tick) => combo.finish(tick * FIXED_SECONDS) + 1));
}
export const windowOf = (id: string): number => id.startsWith('board') ? CHAIN_SECONDS.funnel : CHAIN_SECONDS.loop;

/** The authored order. `bursts` holds the taps that follow the one before within a fifth of a second; every other tap waits for the board to settle. */
export function playOrder(id: string, bursts: ReadonlySet<number> = new Set()): Played {
  const taps = [...(FUNNEL_WITNESSES[id] ?? LOOP_WITNESSES[id]!)].map((letter) => letter.charCodeAt(0) - 65);
  let next = 0, last = -Infinity;
  return play(id, (machine, tick) => {
    const tap = taps[next];
    if (tap === undefined) return;
    const clear = machine instanceof Machine ? machine.rules.funnelCount === 0 : machine.rules.pending === 0 && !machine.rules.canDrain();
    const due = bursts.has(next) ? tick - last >= BURST_TICKS - 1 : clear && tick % 10 === 0;
    if (due && machine.tap(tap).ok) { next += 1; last = tick; }
  });
}

/** A recorded run, tap for tap. */
export function playRun(id: string, run: Run): Played {
  let next = 0;
  const replay = (machine: Machine | LoopMachine): void => {
    for (; run.taps[next]?.[0] === machine.steps; next++) if (!machine.tap(run.taps[next]![1]).ok) throw new Error(`${id}: tap ${next + 1} was refused`);
  };
  return play(id, replay);
}

/** Which taps burst: `count` of these positions, in a fixed spread of at most `tries` places. */
export function burstChoices(positions: readonly number[], count: number, tries: number): number[][] {
  const all: number[][] = [];
  const pick = (picked: number[], from: number): void => {
    if (picked.length === count) all.push(picked);
    else for (let at = from; at <= positions.length - (count - picked.length); at++) pick([...picked, positions[at]!], at + 1);
  };
  pick([], 0);
  return Array.from({ length: Math.min(tries, all.length) }, (_, index) => all[Math.floor((index + 0.5) * all.length / Math.min(tries, all.length))]!);
}

/**
 * The chain to ask for, from the best chain of every recorded win: one less than the longest, from 2 to 6, or the longest
 * itself where every win reaches that one. At least `reached` different wins get there, even if that makes it automatic.
 */
export function chainTarget(chains: readonly number[], reached: number): number {
  const sorted = [...chains].sort((a, b) => b - a), longest = sorted[0]!, calmest = sorted.at(-1)!;
  const less = Math.min(6, Math.max(2, longest - 1));
  return Math.max(1, Math.min(calmest >= less ? 6 : less, sorted[Math.min(reached, sorted.length) - 1]!));
}
/** Funnel Sort needs two pacings that reach a target. Loop Sort chains are so short that the best one may stand alone. */
export const winsNeeded = (id: string): number => id.startsWith('board') ? 2 : 1;

function measure(id: string): Row {
  const tube = tubes.find((board) => board.id === id);
  if (tube) {
    const known = Math.min(solveTube(tube, new TubeRules(tube).state)?.length ?? Infinity, tube.solution.length);
    return { id, moves: known + Math.max(1, Math.round(0.15 * known)) };
  }
  const settled = playOrder(id);
  if (settled.status !== 'won') throw new Error(`${id}: the authored order ended ${settled.status}`);
  const taps = settled.run.taps.length, positions = Array.from({ length: taps - 1 }, (_, index) => index + 1);
  const some = (share: number, tries: number): number[][] => burstChoices(positions, Math.max(1, Math.round(taps * share)), tries);
  const orders = [...some(1 / 4, 4), ...some(1 / 2, 3), positions].map((picked) => playOrder(id, new Set(picked)));
  const fast = FAST_WITNESSES[id];
  return { id, wins: [settled, ...(fast ? [playRun(id, fast)] : []), ...orders].filter((played) => played.status === 'won') };
}

/** `board-31 2 3 2`: the first ID of a run, then the targets of the IDs that follow it one by one. */
export function encodeTargets(rows: readonly { readonly id: string; readonly target: number }[]): string {
  const parts = rows.map((row) => ({ ...row, kind: row.id.split('-')[0]!, number: Number(row.id.split('-')[1]) }))
    .sort((a, b) => a.kind.localeCompare(b.kind) || a.number - b.number);
  return parts.map((row, index) => {
    const before = parts[index - 1];
    return before?.kind === row.kind && before.number + 1 === row.number ? ` ${row.target}` : `${index ? '\n' : ''}${row.id} ${row.target}`;
  }).join('');
}

const [command, ...rest] = process.argv[1]?.endsWith('gold-targets.ts') ? process.argv.slice(2) : [];
if (command === 'play') {
  const [shard, shards, dir, kind = ''] = [Number(rest[0]), Number(rest[1]), rest[2]!, rest[3]];
  await initPhysics();
  mkdirSync(dir, { recursive: true });
  for (const [index, id] of TARGET_IDS.filter((id) => kind === 'new' ? targetFor(id) === undefined : id.startsWith(kind)).entries()) {
    if (index % shards !== shard) continue;
    const row = measure(id);
    writeFileSync(`${dir}/${id}.json`, JSON.stringify(row));
    console.log(id, 'wins' in row ? `chains ${row.wins.map(({ finishes }) => longestChain(finishes, windowOf(id))).join(' ')}` : `${row.moves} moves`);
  }
} else if (command === 'emit') {
  const rows = readdirSync(rest[0]!).filter((name) => name.endsWith('.json')).map((name) => JSON.parse(readFileSync(`${rest[0]}/${name}`, 'utf8')) as Row);
  const kept = TARGET_IDS.filter((id) => !rows.some((row) => row.id === id)), missing = kept.filter((id) => targetFor(id) === undefined);
  const runs = JSON.parse(readFileSync('tests/rewards/chain-runs.json', 'utf8')) as Record<string, readonly Run[]>;
  if (missing.length) throw new Error(`No target for ${missing.join(', ')}: run every shard first`);
  const lines: string[] = [], targets: { id: string; target: number }[] = [];
  const spread: Record<string, Record<number, number>> = { board: {}, loop: {} }, automatic: string[] = [];
  for (const id of TARGET_IDS) {
    const row = rows.find((candidate) => candidate.id === id);
    if (!row) {
      targets.push({ id, target: targetFor(id)! });
      if (runs[id]) lines.push(`${JSON.stringify(id)}: ${JSON.stringify(runs[id])}`);
      continue;
    }
    if ('moves' in row) { targets.push({ id: row.id, target: row.moves }); continue; }
    const wins = [...new Map(row.wins.map((played) => [JSON.stringify(played.run), { ...played, chain: longestChain(played.finishes, windowOf(row.id)) }])).values()].sort((a, b) => b.chain - a.chain);
    const needed = winsNeeded(row.id), target = chainTarget(wins.map((win) => win.chain), needed);
    targets.push({ id: row.id, target });
    // The wins that reach it, then the calmest.
    const shown = new Set([...wins.slice(0, needed), wins.at(-1)!]);
    lines.push(`${JSON.stringify(row.id)}: ${JSON.stringify([...shown].map((win) => win.run))}`);
    const counts = spread[row.id.split('-')[0]!]!;
    if (TARGET_IDS.indexOf(row.id) < CAMPAIGN.length) counts[target] = (counts[target] ?? 0) + 1;
    if (wins.at(-1)!.chain >= target) automatic.push(`${row.id} (${wins.map((win) => win.chain).join(' ')})`);
  }
  writeFileSync('src/rewards/targets.ts', `/** Written by scripts/gold-targets.ts. A run's first ID, then the targets of the IDs that follow it one by one. */\nexport const TARGETS = \`${encodeTargets(targets)}\`;\n`);
  writeFileSync('tests/rewards/chain-runs.json', `{\n${lines.join(',\n')}\n}\n`);
  console.log('Campaign levels per target:', JSON.stringify(spread));
  console.log(`Every recorded win reaches the target on ${automatic.length} levels: ${automatic.join(', ')}`);
}
