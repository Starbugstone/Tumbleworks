import { readFileSync } from 'node:fs';

/**
 * Seconds each test last took on GitHub's machines, rewritten by `npm run test:timings`: Vitest by file, with the slowest
 * test in it, and Playwright by test.
 */
export type Durations = { unit: Record<string, { all: number; slowest: number }>; browser: Record<string, number> };
export const DURATIONS = new URL('../tests/durations.json', import.meta.url);
export const durations = (): Durations => JSON.parse(readFileSync(DURATIONS, 'utf8')) as Durations;

/**
 * Files that stay out of the everyday run, `npm run test:quick`: long ones, and those with one long calculation, which
 * goes past Vitest's five seconds a test when the computer is busy with something else.
 */
export const heavyFiles = (unit: Durations['unit']): string[] => Object.keys(unit).filter((file) => unit[file]!.all > 5 || unit[file]!.slowest > 1);

/**
 * Splits the work so that every part takes about as long: the longest first, each onto the part with least to do.
 * A test nobody has timed yet counts as the average one. Every item lands in exactly one part.
 */
export function share<T>(items: readonly T[], name: (item: T) => string, seconds: Record<string, number>, parts: number): T[][] {
  const known = items.flatMap((item) => seconds[name(item)] ?? []);
  const average = known.length ? known.reduce((sum, each) => sum + each, 0) / known.length : 1;
  const cost = (item: T): number => seconds[name(item)] ?? average;
  const shares = Array.from({ length: parts }, () => ({ load: 0, items: [] as T[] }));
  for (const item of [...items].sort((a, b) => cost(b) - cost(a) || (name(a) < name(b) ? -1 : 1))) {
    const lightest = shares.reduce((least, each) => each.load < least.load ? each : least);
    lightest.items.push(item);
    lightest.load += cost(item);
  }
  return shares.map((each) => each.items);
}
