/**
 * Runs one part of the browser tests, the parts sized by how long each test takes:
 *   node scripts/browser-tests.ts <gate|all> <part>/<parts>
 * `gate` is what a pull request and a deployment need; `all` adds every other browser test and the whole campaign.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { durations, share } from './test-durations.ts';

const GATE = [
  'breaks', 'breaks-panel', 'continuation', 'drag', 'funnel-payoff', 'gold-trail', 'input-regressions', 'jar', 'loop-departure',
  'relay', 'render-hygiene', 'switch', 'win-clock', 'win-sheet',
].map((name) => `tests/e2e/${name}.spec.ts`);
// The viewport sweep loads every level twice in one test and outlasts a job. The frame timings are a project of their own and need a machine alone.
const LOCAL_ONLY = ['--grep-invert', 'keep targets and controls inside'];
const OUT = 'output/current/browser-tests';

const [suite, split] = process.argv.slice(2), [part, parts] = (split ?? '').split('/').map(Number);
if ((suite !== 'gate' && suite !== 'all') || !part || !parts || part > parts) throw new Error('Usage: node scripts/browser-tests.ts <gate|all> <part>/<parts>');

const playwright = (args: string[], env = {}) => spawnSync('npx', ['playwright', 'test', ...args], { encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['inherit', 'pipe', 'inherit'], env: { ...process.env, ...env } });
const listing = playwright([...(suite === 'gate' ? GATE : []), '--project', 'game', ...LOCAL_ONLY, '--list', '--reporter', 'list']);
const found = listing.stdout.split('\n').filter((line) => line.startsWith('  [game] › ')).map((line) => line.trim());
if (listing.status !== 0 || !found.length) throw new Error(`Could not list the browser tests:\n${listing.stdout}`);

/** `[game] › jar.spec.ts:21:1 › title` without the place in the file, which moves with every edit. */
const nameOf = (line: string): string => line.replace(/^\[game\] › (\S+?):\d+:\d+ › /, '$1 › ');
const mine = share(found, nameOf, durations().browser, parts)[part - 1]!;
mkdirSync(OUT, { recursive: true });
writeFileSync(`${OUT}/list.txt`, `${mine.join('\n')}\n`);
console.log(`${mine.length} of ${found.length} browser tests, part ${part} of ${parts}`);

const { status } = spawnSync('npx', ['playwright', 'test', '--project', 'game', '--test-list', `${OUT}/list.txt`, '--fully-parallel', '--workers', process.env.BROWSER_WORKERS ?? '2', '--reporter', 'list,json'],
  { stdio: 'inherit', env: { ...process.env, PLAYWRIGHT_JSON_OUTPUT_FILE: `${OUT}/report.json` } });

type Suite = { title: string; file: string; specs: { title: string; tests: { results: { duration: number; status: string }[] }[] }[]; suites?: Suite[] };
const ran: Record<string, number> = {};
const read = (suite: Suite, above: string[]): void => {
  for (const spec of suite.specs) ran[[...above, spec.title].join(' › ')] = Math.round(spec.tests[0]!.results.reduce((sum, result) => sum + result.duration, 0) / 100) / 10;
  for (const inner of suite.suites ?? []) read(inner, [...above, inner.title]);
};
for (const file of (JSON.parse(readFileSync(`${OUT}/report.json`, 'utf8')) as { suites: Suite[] }).suites) read(file, [file.title]);
writeFileSync(`${OUT}/seconds.json`, JSON.stringify({ browser: ran }));
// A name the list and the runner read differently would otherwise be a test that quietly never runs.
const missing = mine.map(nameOf).filter((name) => !(name in ran));
if (missing.length) throw new Error(`These tests were listed but did not run:\n${missing.join('\n')}`);
process.exit(status ?? 1);
