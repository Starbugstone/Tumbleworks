import { t } from '../i18n';
import { chosenTrim } from '../progress';
import { dust } from '../engine/sparks';
import { ARCADE } from '../view/arcade';

/**
 * Metal for the machine's rims and joints, and the colour of its dust, earned with gold marbles.
 * Trims never touch cargo, wells, patterns or rules, and stay pale or metallic so no rim can pass for a marble.
 */
export interface Trim {
  readonly id: string;
  /** Gold marbles that open it. */
  readonly at: number;
  readonly name: string;
  readonly rim: number;
  readonly gold: number;
  readonly trim: number;
  readonly dust: number;
}
const trim = (id: string, at: number, en: string, fr: string, rim: number, gold: number, joint: number, dustColor: number): Trim =>
  ({ id, at, get name() { return t(en, fr); }, rim, gold, trim: joint, dust: dustColor });

/** The first is every machine's own finish; the order and the counts are what the jar shows. */
export const TRIMS: readonly Trim[] = [
  trim('brass', 0, 'Brass', 'Laiton', 0xffebc2, 0xe0a02c, 0xd1902a, 0xffd76a),
  trim('copper', 15, 'Copper', 'Cuivre', 0xffe1ce, 0xc8703f, 0xa9562c, 0xffb487),
  trim('silver', 40, 'Silver', 'Argent', 0xeef3f6, 0xa9b7c2, 0x8294a2, 0xdcebf5),
  trim('rose', 75, 'Rose gold', 'Or rose', 0xffdfd9, 0xd98f86, 0xb86f68, 0xffc2b8),
  trim('sea-glass', 120, 'Sea glass', 'Verre de mer', 0xd6f4ea, 0x7fc4b4, 0x5a9f92, 0xb4f3e0),
  trim('violet-steel', 180, 'Violet steel', 'Acier violet', 0xeae3fc, 0x9a86d0, 0x7a66b2, 0xd2c0ff),
  trim('champagne', 250, 'Champagne', 'Champagne', 0xfff2d8, 0xd8bd86, 0xb89a60, 0xffeab8),
  trim('blue-steel', 330, 'Blue steel', 'Acier bleu', 0xdbe8f4, 0x7f9cba, 0x5b7a9a, 0xbfe0ff),
  trim('candy', 420, 'Candy pink', 'Rose bonbon', 0xffdded, 0xe087b4, 0xc0648f, 0xffb3da),
  trim('bronze', 490, 'Old bronze', 'Vieux bronze', 0xf4e5ca, 0x9c6b34, 0x7a4f24, 0xe8b96f),
  trim('pearl', 555, 'Pearl', 'Nacre', 0xfbf5ff, 0xd9c7e6, 0xb7a0cc, 0xf8e8ff),
  trim('midnight', 620, 'Midnight gold', 'Or de minuit', 0xffe7a8, 0xffbe2e, 0x3a3160, 0xffe27a),
];

/** The trim in use: the player's choice while the jar covers it, otherwise the newest one opened, so a new trim shows without a visit to the jar. */
export function trimFor(gold: number, chosen: string | null = chosenTrim()): Trim {
  return TRIMS.find((entry) => entry.id === chosen && entry.at <= gold) ?? TRIMS.filter((entry) => entry.at <= gold).at(-1)!;
}
export const nextTrim = (gold: number): Trim | undefined => TRIMS.find((entry) => entry.at > gold);

/** Boards read these colours while they are built, so a new trim shows from the next board on. */
export function dressMachine(gold: number): void {
  const { rim, gold: metal, trim: joint, dust: dustColor } = trimFor(gold);
  Object.assign(ARCADE, { rim, gold: metal, trim: joint });
  dust.gold = dustColor;
}
