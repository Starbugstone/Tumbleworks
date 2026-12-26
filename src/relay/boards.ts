import type { Color } from '../sim/types';

export type RelayId = 'relay-1' | 'relay-2' | 'relay-3';
export interface RelayDef {
  readonly id: RelayId;
  /** Tubes of six from left to right, each from its gate up to its mouth. */
  readonly tubes: readonly (readonly Color[])[];
  /** One queue of boxes per dock, front box first. Dock 0 is on the right, where the belt comes past first. */
  readonly docks: readonly (readonly Color[])[];
  /** Box finishes in one chain that earn the third gold marble. */
  readonly target: number;
}

const CODE: Readonly<Record<string, Color>> = { r: 'red', b: 'blue', g: 'green', y: 'yellow', o: 'orange' };
const read = (...rows: string[]): Color[][] => rows.map((row) => [...row].map((letter) => CODE[letter]!));

export const RELAY_BOARDS: readonly RelayDef[] = [
  { id: 'relay-1', target: 3, tubes: read('rrgbbr', 'yrbygb', 'bgbggr', 'ygryyy', '', ''), docks: read('ybbr', 'gyrg') },
  { id: 'relay-2', target: 3, tubes: read('bgogrb', 'yyybor', 'ryrgog', 'orbyob', 'yborgg', ''), docks: read('ogrgy', 'obyrb') },
  { id: 'relay-3', target: 4, tubes: read('ygrgbb', 'ygrrgb', 'goorby', 'royrog', 'oyyobb', ''), docks: read('gorry', 'gboby') },
];
