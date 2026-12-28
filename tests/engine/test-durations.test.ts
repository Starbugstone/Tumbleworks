import { expect, it } from 'vitest';
import { durations, heavyFiles, share } from '../../scripts/test-durations';

const seconds: Record<string, number> = { film: 90, belt: 60, jar: 30, drag: 30, hint: 5 };

it('puts every test in exactly one part, also the ones nobody has timed', () => {
  const names = [...Object.keys(seconds), 'new-1', 'new-2'];
  for (const parts of [1, 2, 3, 10]) {
    const split = share(names, (name) => name, seconds, parts);
    expect(split).toHaveLength(parts);
    expect(split.flat().sort()).toEqual([...names].sort());
    // Each machine works its own part out, so the answer may not depend on the order the tests were found in.
    expect(share([...names].reverse(), (name) => name, seconds, parts)).toEqual(split);
  }
});

it('evens the parts out by time, not by number', () => {
  const split = share(['belt', 'drag', 'film', 'jar'], (name) => name, { film: 120, belt: 60, jar: 30, drag: 30 }, 2);
  expect(split).toEqual([['film'], ['belt', 'drag', 'jar']]);
});

it('keeps long files and long calculations out of the everyday run', () => {
  expect(heavyFiles({ 'long.test.ts': { all: 9, slowest: 0.4 }, 'one-sweep.test.ts': { all: 2, slowest: 1.8 }, 'light.test.ts': { all: 2, slowest: 0.4 } })).toEqual(['long.test.ts', 'one-sweep.test.ts']);
  const { unit } = durations(), heavy = heavyFiles(unit);
  expect(Object.keys(unit).filter((file) => !heavy.includes(file)).reduce((sum, file) => sum + unit[file]!.all, 0), 'seconds of work left for the everyday run').toBeLessThan(120);
});
