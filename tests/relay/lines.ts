import type { RelayId } from '../../src/relay/boards';
import type { RelayMachine } from '../../src/relay/machine';

/** The win the hint finds for each board, and a careless game that jams. `34` moves tube 3 onto tube 4, `!4` tips tube 4. */
export const WINS: Readonly<Record<RelayId, string>> = {
  'relay-1': '34 03 10 15 14 23 25 21 25 02 05 12 10 14 30 35 !5 34 !4 !0 !2',
  'relay-2': '25 45 14 12 01 04 05 20 25 42 04 05 01 40 14 34 30 31 !5 35 23 12 45 24 32 03 !3 !2 !4 !5',
  'relay-3': '05 15 10 30 45 34 31 23 25 21 42 34 32 13 01 03 01 40 24 12 !2 !4 !3 !5 01 !1',
};

/** How many crates no front box wants every win has to tip: puzzle 2 cannot be won by waiting alone. */
export const UNASKED: Readonly<Record<RelayId, number>> = { 'relay-1': 0, 'relay-2': 1, 'relay-3': 0 };

/** Wins that reach the third gold marble's chain whatever the pace: the crates are kept and tipped in the boxes' order. */
export const CHAINS: Readonly<Record<RelayId, string>> = {
  'relay-1': '34 03 10 23 15 25 14 21 25 02 12 31 30 05 10 31 14 !2 !5 !4 !0',
  'relay-2': '25 45 14 21 25 42 14 31 01 02 05 03 05 10 !5 35 45 40 34 41 30 23 !0 21 32 53 !3 !1 !2',
  'relay-3': '05 15 45 30 10 43 24 25 21 32 31 34 32 13 01 03 10 !5 41 24 02 10 !2 !3 !4 !0',
};

export type Order = { readonly from: number; readonly to: number } | { readonly tube: number };
export const read = (line: string): Order[] => line.split(' ').map((word) => (word[0] === '!' ? { tube: Number(word[1]) } : { from: Number(word[0]), to: Number(word[1]) }));
export function give(game: RelayMachine, order: Order): void {
  if ('tube' in order ? game.tip(order.tube) !== 'tipped' : !game.move(order.from, order.to).ok) throw new Error(`${game.def.id} refused ${JSON.stringify(order)} at ${game.steps}`);
}

export const JAMS: Readonly<Record<RelayId, string>> = {
  'relay-1': '34 03 10 15 14 23 25 21 25 02 05 12 !2 10 30 !0 35 !5',
  'relay-2': '25 45 14 12 01 04 05 20 25 31 42 04 05 !5 10 25 12 31 32 30 41 40 !0 24 !4',
  'relay-3': '05 15 10 30 45 34 13 01 30 23 25 !5 35 34 03 23 !3 42 43 24 !4',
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
