/**
 * Rewrites tests/durations.json from a run on GitHub, so the parts stay even and the everyday lane stays quick:
 *   gh run download <full run> --pattern 'timings-*' --dir output/timings && npm run test:timings output/timings
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DURATIONS, type Durations } from './test-durations.ts';

type VitestReport = { testResults: { name: string; startTime: number; endTime: number; assertionResults: { duration?: number | null }[] }[] };
const dir = process.argv[2];
if (!dir) throw new Error('Usage: npm run test:timings <directory with the downloaded timings>');

const tenths = (milliseconds: number): number => Math.round(milliseconds / 100) / 10;
const all: Durations = { unit: {}, browser: {} };
for (const path of readdirSync(dir, { recursive: true, encoding: 'utf8' }).filter((name) => name.endsWith('.json'))) {
  const report = JSON.parse(readFileSync(join(dir, path), 'utf8')) as Partial<Durations & VitestReport>;
  Object.assign(all.browser, report.browser);
  for (const { name, startTime, endTime, assertionResults } of report.testResults ?? []) {
    all.unit[name.slice(name.indexOf('/tests/') + 1)] = { all: tenths(endTime - startTime), slowest: tenths(Math.max(0, ...assertionResults.map((test) => test.duration ?? 0))) };
  }
}
if (!Object.keys(all.unit).length || !Object.keys(all.browser).length) throw new Error('Take a full run: this one lacks the unit or the browser timings');
const sorted = <T>(times: Record<string, T>) => Object.fromEntries(Object.entries(times).sort(([a], [b]) => (a < b ? -1 : 1)));
writeFileSync(DURATIONS, `${JSON.stringify({ unit: sorted(all.unit), browser: sorted(all.browser) }, null, 1).replace(/\{\s+("all": [\d.]+),\s+("slowest": [\d.]+)\s+\}/g, '{ $1, $2 }')}\n`);
console.log(`${Object.keys(all.unit).length} unit files and ${Object.keys(all.browser).length} browser tests timed`);
