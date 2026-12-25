/**
 * The third gold marble's target for every campaign level.
 *   npx tsx scripts/gold-par.ts play <shard> <shards> <dir> [board|loop|tube]   plays the levels of one shard, a minute or two with 40 shards
 *   npx tsx scripts/gold-par.ts emit <dir>   writes src/rewards/pars.ts and tests/rewards/burst-runs.json
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { CAMPAIGN } from '../src/campaign';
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
import { loadOf } from '../src/rewards/gold';
import { FUNNEL_WITNESSES, LOOP_WITNESSES } from '../tests/witnesses';

/** A recorded win that bursts about one turn in four and stays within par. */
export interface BurstRun { readonly steps: number; readonly taps: readonly (readonly [step: number, at: number])[] }
export interface ParRow { readonly id: string; readonly par: number; readonly witness: number; readonly capacity: number | null; readonly burst: BurstRun | null }

const LIMIT_TICKS = 60 * 200;
/** Two taps this close are one burst: the second lands inside the first pour. */
export const BURST_TICKS = 12;
export const PAR_IDS = [...CAMPAIGN, ...WORKSHOP_LEVELS].map((level) => level.id);
const funnels = [...BOARDS, ...FUNNEL_VARIETY_BOARDS], loops = [...LOOP_BOARDS, ...LOOP_VARIETY_BOARDS], tubes = [...TUBE_BOARDS, ...TUBE_VARIETY_BOARDS];

/** `bursts` holds the taps that follow the one before within a fifth of a second; every other tap waits for the board to settle. */
export function playOrder(id: string, bursts: ReadonlySet<number> = new Set(), giveUpAt = Infinity): { status: string; peak: number; run: BurstRun } {
  const funnel = funnels.find((board) => board.id === id);
  const loop = loops.find((board) => board.id === id);
  const machine = funnel ? new Machine(funnel) : new LoopMachine(loop!);
  const taps = [...(funnel ? FUNNEL_WITNESSES : LOOP_WITNESSES)[id]!].map((letter) => letter.charCodeAt(0) - 65);
  const load = (): number => machine instanceof Machine ? loadOf(machine.rules.occupancy, funnel!.beltCapacity, machine.rules.funnelCount)
    : loadOf(machine.rules.occupancy, loop!.loopCapacity, machine.rules.pending);
  let next = 0, peak = load(), last = -Infinity;
  for (let tick = 0; tick < LIMIT_TICKS; tick++) {
    machine.step();
    peak = Math.max(peak, load());
    if (machine.rules.status !== 'playing' || peak >= giveUpAt) break;
    const tap = taps[next];
    if (tap === undefined) continue;
    const clear = machine instanceof Machine ? machine.rules.funnelCount === 0 : machine.rules.pending === 0 && !machine.rules.canDrain();
    const due = bursts.has(next) ? tick - last >= BURST_TICKS - 1 : clear && tick % 10 === 0;
    if (due && machine.tap(tap).ok) { next += 1; last = tick; }
  }
  const run = { steps: machine.steps, taps: machine.actions.flatMap((action) => action.type === 'tap' ? [[action.step, action.at] as const] : []) };
  const status = machine.rules.status;
  if (machine instanceof Machine) machine.world.free();
  return { status, peak, run };
}

/** Taps that landed inside the pour before them. */
export const burstsIn = (run: BurstRun): number => run.taps.filter(([step], index) => index > 0 && step - run.taps[index - 1]![0] <= BURST_TICKS).length;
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

/** A tenth of the belt over the authored win, short of full wherever that win stays short of full. Many boards are cut so tight that it cannot. */
export function formulaPar(witness: number, capacity: number): number {
  const par = witness + Math.ceil(0.1 * capacity);
  return witness < capacity ? Math.min(capacity - 1, par) : par;
}

export function parRow(id: string): ParRow {
  const tube = tubes.find((board) => board.id === id);
  if (tube) {
    const shortest = solveTube(tube, new TubeRules(tube).state)?.length ?? tube.solution.length;
    const known = Math.min(shortest, tube.solution.length);
    return { id, par: known + Math.max(1, Math.round(0.15 * known)), witness: tube.solution.length, capacity: null, burst: null };
  }
  const capacity = funnels.find((board) => board.id === id)?.beltCapacity ?? loops.find((board) => board.id === id)!.loopCapacity;
  const witness = playOrder(id);
  if (witness.status !== 'won') throw new Error(`${id}: the authored order ended ${witness.status}`);
  let par = formulaPar(witness.peak, capacity);
  let calmest: { peak: number; run: BurstRun } | null = null;
  const taps = witness.run.taps.length, quarter = Math.max(1, Math.round(taps / 4));
  // A lorry that is still pouring or filling makes the next tap on it wait, so only some taps of a Loop Sort order can burst.
  const positions = Array.from({ length: taps - 1 }, (_, index) => index + 1)
    .filter((at) => id.startsWith('board') || burstsIn(playOrder(id, new Set([at])).run) > 0);
  // A wider search where the first eight fail, then fewer bursts: a few orders cannot survive a full quarter.
  const rounds: [count: number, tries: number][] = [[quarter, 8], ...Array.from({ length: quarter }, (_, less): [number, number] => [quarter - less, 48])];
  for (const [count, tries] of rounds) {
    if (calmest) break;
    for (const picked of burstChoices(positions, count, tries)) {
      const played = playOrder(id, new Set(picked), calmest?.peak);
      if (played.status !== 'won' || burstsIn(played.run) < count || (calmest && played.peak >= calmest.peak)) continue;
      calmest = played;
      if (played.peak <= par) break;
    }
  }
  // The same for players who tap ahead about one turn in four: their calmest win must be good enough.
  if (calmest) par = Math.max(par, calmest.peak);
  return { id, par, witness: witness.peak, capacity, burst: calmest?.run ?? null };
}

/** `board-31 15 17 16`: the first ID of a run, then the targets of the IDs that follow it one by one. */
export function encodePars(rows: readonly Pick<ParRow, 'id' | 'par'>[]): string {
  const parts = rows.map((row) => ({ ...row, kind: row.id.split('-')[0]!, number: Number(row.id.split('-')[1]) }))
    .sort((a, b) => a.kind.localeCompare(b.kind) || a.number - b.number);
  return parts.map((row, index) => {
    const before = parts[index - 1];
    return before?.kind === row.kind && before.number + 1 === row.number ? ` ${row.par}` : `${index ? '\n' : ''}${row.id} ${row.par}`;
  }).join('');
}

const [command, ...rest] = process.argv[1]?.endsWith('gold-par.ts') ? process.argv.slice(2) : [];
if (command === 'play') {
  const [shard, shards, dir, kind = ''] = [Number(rest[0]), Number(rest[1]), rest[2]!, rest[3]];
  await initPhysics();
  mkdirSync(dir, { recursive: true });
  for (const [index, id] of PAR_IDS.filter((id) => id.startsWith(kind)).entries()) {
    if (index % shards !== shard) continue;
    const row = parRow(id);
    writeFileSync(`${dir}/${id}.json`, JSON.stringify(row));
    console.log(id, row.par, 'witness', row.witness, 'capacity', row.capacity, row.capacity && !row.burst ? 'NO BURST' : '');
  }
} else if (command === 'emit') {
  const rows = readdirSync(rest[0]!).filter((name) => name.endsWith('.json')).map((name) => JSON.parse(readFileSync(`${rest[0]}/${name}`, 'utf8')) as ParRow);
  const missing = PAR_IDS.filter((id) => !rows.some((row) => row.id === id));
  if (missing.length) throw new Error(`No par for ${missing.join(', ')}: run every shard first`);
  writeFileSync('src/rewards/pars.ts', `/** Written by scripts/gold-par.ts. A run's first ID, then the targets of the IDs that follow it one by one. */\nexport const PARS = \`${encodePars(rows)}\`;\n`);
  const bursts = Object.fromEntries(PAR_IDS.flatMap((id) => { const burst = rows.find((row) => row.id === id)!.burst; return burst ? [[id, burst]] : []; }));
  writeFileSync('tests/rewards/burst-runs.json', `{\n${Object.entries(bursts).map(([id, run]) => `${JSON.stringify(id)}: ${JSON.stringify(run)}`).join(',\n')}\n}\n`);
}
