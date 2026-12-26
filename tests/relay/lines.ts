import type { RelayId } from '../../src/relay/boards';
import type { RelayMachine } from '../../src/relay/machine';

/** A shortest win for each board, and a careless game that jams. `34` moves tube 3 onto tube 4, `!4` tips tube 4. */
export const WINS: Readonly<Record<RelayId, string>> = {
  'relay-1': '34 03 10 15 14 23 25 21 25 02 05 12 !2 10 14 30 !0 35 34 !4 !5',
  'relay-2': '25 45 14 12 01 04 05 20 25 31 42 04 05 !5 10 35 31 30 23 12 45 40 !0 24 32 35 !5 !2 !4',
  'relay-3': '05 15 10 30 45 34 31 23 25 !5 21 42 34 32 13 01 03 !3 01 40 24 12 !2 !4 01 !1',
};

/** Wins that fill three boxes in one chain whatever the pace: the crates are kept and tipped in the boxes' order. */
export const CHAINS: Readonly<Record<RelayId, string>> = {
  'relay-1': '34 23 03 10 25 15 14 21 25 02 05 30 12 35 10 14 34 !4 !5 !0 !2',
  'relay-2': '45 14 25 21 25 42 14 31 01 02 05 04 05 10 !5 45 35 31 43 30 23 41 21 !0 32 35 !5 !2 !1',
  'relay-3': '05 15 10 30 45 34 31 23 25 21 42 34 32 13 01 03 10 41 24 02 !2 !5 !4 !3 01 !1',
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
