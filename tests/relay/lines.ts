import type { RelayDef, RelayId } from '../../src/relay/boards';
import type { RelayMachine } from '../../src/relay/machine';

/** The win the hint finds for each board, and a careless game that jams. `34` moves tube 3 onto tube 4, `!4` tips tube 4. */
export const WINS: Readonly<Record<RelayId, string>> = {
  'relay-1': '14 15 14 15 21 24 25 24 21 02 01 02 35 34 !4 31 23 !3 !1 !5',
  'relay-2': '14 15 35 !5 05 41 04 20 25 24 02 32 30 35 13 40 43 !3 !2 45 !5 !0',
  'relay-3': '04 10 14 15 41 !1 01 04 03 05 21 24 23 24 32 31 43 41 34 23 52 35 !5 !1 !2 !4',
};

/** Wins that reach the third gold marble's chain whatever the pace: the crates are kept and tipped in the boxes' order. */
export const CHAINS: Readonly<Record<RelayId, string>> = {
  'relay-1': '14 35 34 15 23 14 15 31 03 24 01 03 25 24 21 !4 32 !1 !2 !5',
  'relay-2': '35 14 15 41 !5 45 41 04 05 20 24 30 35 34 31 25 02 05 !1 !4 !2 !5',
  'relay-3': '04 10 14 15 41 !1 21 24 01 04 23 24 03 32 31 50 52 43 41 34 23 20 !4 !3 !0 !1',
};

/** Two boxes leave after its third last tip, and two more after the next: what an Undo there has to put back. */
export const DEPARTURES = '14 15 14 15 21 24 25 24 21 02 01 02 35 34 31 23 !3 !5 !4 !1';
/** Two crates tipped and the tube of the second filled again while it still stands there; tipping the new one is one too many. */
export const REFILL = '14 15 14 15 21 24 25 24 21 02 01 02 35 34 !5 !4 14 34 !4';

export type Order = { readonly from: number; readonly to: number } | { readonly tube: number };
export const read = (line: string): Order[] => line.split(' ').map((word) => (word[0] === '!' ? { tube: Number(word[1]) } : { from: Number(word[0]), to: Number(word[1]) }));
export function give(game: RelayMachine, order: Order): void {
  if ('tube' in order ? game.tip(order.tube) !== 'tipped' : !game.move(order.from, order.to).ok) throw new Error(`${game.def.id} refused ${JSON.stringify(order)} at ${game.steps}`);
}

export const JAMS: Readonly<Record<RelayId, string>> = {
  'relay-1': '34 15 35 14 15 14 23 25 31 03 24 !4 25 20 01 !5 !1',
  'relay-2': '14 35 15 !5 05 41 04 20 25 24 32 02 40 !2 30 !0',
  'relay-3': '04 10 14 15 41 !1 21 01 42 20 23 02 30 41 31 23 34 !1 !4',
};
/** Plays a line with this many ticks between two orders, or each one once everything has come to rest, until the game ends. */
export function play(game: RelayMachine, line: string, pace: number | 'settled', watch: () => void = () => undefined): void {
  const orders = read(line);
  let next = 0, last = -Infinity;
  while (game.steps < 60 * 90 && (game.status === 'playing' || game.moving)) {
    const order = orders[next];
    if (order && (pace === 'settled' ? !game.moving : game.steps - last >= pace)) { give(game, order); next++; last = game.steps; }
    game.step();
    watch();
  }
}

/**
 * The first three boards, kept for what was wrong with them: after these moves no win was left, and nothing said so. The first
 * is also where the jams that never ended were found.
 */
const old = (id: RelayId, tubes: string, docks: string): RelayDef => {
  const colors = { r: 'red', b: 'blue', g: 'green', y: 'yellow', o: 'orange' } as const, of = (rows: string) => rows.split(' ').map((row) => [...row].filter((each) => each !== '-').map((each) => colors[each as 'r']));
  return { id, target: 3, tubes: of(tubes), docks: of(docks) };
};
export const OLD: readonly { readonly def: RelayDef; readonly lost: string; readonly count: number }[] = [
  { def: old('relay-1', 'rrgbbr yrbygb bgbggr ygryyy - -', 'ybbr gyrg'), lost: '14 15', count: 2 },
  { def: old('relay-2', 'bgogrb yyybor ryrgog orbyob yborgg -', 'ogrgy obyrb'), lost: '05 10 35 13 51 05 20', count: 43 },
  { def: old('relay-3', 'ygrgbb ygrrgb goorby royrog oyyobb -', 'gorry gboby'), lost: '25', count: 19 },
];
