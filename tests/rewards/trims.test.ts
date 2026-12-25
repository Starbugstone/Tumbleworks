import { afterEach, expect, it } from 'vitest';
import { dressMachine, nextTrim, TRIMS, trimFor } from '../../src/rewards/trims';
import { jarFill } from '../../src/rewards/jar';
import { chooseTrim, chosenTrim, goldTotal, markCompleted } from '../../src/progress';
import { PLAY_ORDER } from '../../src/campaign';
import { ARCADE } from '../../src/view/arcade';
import { dust } from '../../src/engine/sparks';
import { COLORS } from '../../src/view/art';

afterEach(() => { chooseTrim('brass'); dressMachine(0); });

it('opens one trim after another, and the last short of a perfect registered campaign', () => {
  expect(TRIMS[0]!.at).toBe(0);
  for (let index = 1; index < TRIMS.length; index++) expect(TRIMS[index]!.at).toBeGreaterThan(TRIMS[index - 1]!.at);
  // Every level solved with two marbles and a few with three opens them all: a perfect campaign is not asked for.
  expect(TRIMS.at(-1)!.at).toBeLessThanOrEqual(0.9 * 3 * Object.values(PLAY_ORDER).flat().length);
  expect(new Set(TRIMS.map((trim) => trim.id)).size).toBe(TRIMS.length);
  expect(nextTrim(14)!.id).toBe('copper');
  expect(nextTrim(15)!.id).toBe('silver');
  expect(nextTrim(TRIMS.at(-1)!.at)).toBeUndefined();
});

it('dresses the machine only in a trim the jar has opened', () => {
  chooseTrim('silver');
  expect(trimFor(39).id).toBe('copper');
  expect(trimFor(40).id).toBe('silver');
  expect(trimFor(720, 'no-such-trim').id).toBe('midnight');
  expect([0, 14, 15, 40].map((gold) => trimFor(gold, null).id)).toEqual(['brass', 'brass', 'copper', 'silver']);
  const { deck, edge, track, shell } = ARCADE;
  dressMachine(40);
  const silver = TRIMS.find((trim) => trim.id === 'silver')!;
  expect(ARCADE.rim).toBe(silver.rim);
  expect(dust.gold).toBe(silver.dust);
  expect({ deck: ARCADE.deck, edge: ARCADE.edge, track: ARCADE.track, shell: ARCADE.shell }).toEqual({ deck, edge, track, shell });
});

it('keeps the chosen trim through a later win', () => {
  chooseTrim('copper');
  markCompleted('board-1', 3);
  expect(chosenTrim()).toBe('copper');
  expect(goldTotal(['board-1'])).toBe(3);
});

const channels = (hex: number): number[] => [16, 8, 0].map((shift) => (hex >> shift & 255) / 255).map((value) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
const luminance = (hex: number): number => { const [r, g, b] = channels(hex); return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!; };

it('keeps every rim paler than any coloured marble, so a rim never reads as cargo without its hue', () => {
  const cargo = Object.entries(COLORS).filter(([name]) => name !== 'white').map(([, { base }]) => luminance(parseInt(base.slice(1), 16)));
  const brightest = Math.max(...cargo);
  for (const trim of TRIMS) expect(luminance(trim.rim), trim.id).toBeGreaterThan(brightest + 0.05);
});

it('never empties the jar when a trim opens', () => {
  expect(jarFill(0)).toBe(0);
  for (let gold = 1; gold <= TRIMS.at(-1)!.at; gold++) expect(jarFill(gold), String(gold)).toBeGreaterThan(jarFill(gold - 1));
  expect(jarFill(720)).toBe(1);
});
