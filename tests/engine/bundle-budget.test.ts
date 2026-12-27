import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

const script = resolve(__dirname, '../../scripts/check-bundle-budget.mjs');
const made: string[] = [];
afterAll(() => made.forEach((path) => rmSync(path, { recursive: true, force: true })));

/** Random bytes do not compress, so these sizes are close to the gzipped sizes. */
function site(files: Record<string, number>, page = '<script src="/assets/index.js"></script>'): string {
  const root = mkdtempSync(join(tmpdir(), 'tumbleworks-budget-'));
  made.push(root);
  mkdirSync(join(root, 'assets'));
  writeFileSync(join(root, 'village-shell.js'), '');
  writeFileSync(join(root, 'village-themes.json'), '[{}]');
  writeFileSync(join(root, 'index.html'), page);
  for (const [name, size] of Object.entries(files)) writeFileSync(join(root, 'assets', name), randomBytes(size));
  return root;
}
const check = (root: string, budget = '100000') => spawnSync(process.execPath, [script, root], { encoding: 'utf8', env: { ...process.env, TUMBLEWORKS_BUDGET_BYTES: budget } });

describe('the first-download budget', () => {
  it('accepts a page under its ceiling', () => {
    const run = check(site({ 'index.js': 80_000 }));
    expect(run.status, run.stderr).toBe(0);
  });
  it('rejects a script over it', () => {
    const run = check(site({ 'index.js': 120_000 }));
    expect(run.status).toBe(1);
    expect(run.stderr).toContain('over budget');
  });
  it('counts the Latin font but not the ones the game never shows', () => {
    expect(check(site({ 'index.js': 60_000, 'fredoka-latin-500-normal-abc.woff2': 60_000 })).status).toBe(1);
    expect(check(site({ 'index.js': 60_000, 'fredoka-hebrew-500-normal-abc.woff2': 60_000, 'fredoka-latin-ext-500-normal-abc.woff2': 60_000 })).status).toBe(0);
  });
  it('counts the game bundle deferred by the cold demo menu', () => {
    expect(check(site({ 'index.js': 10_000, 'main-dynamic.js': 95_000 })).status).toBe(1);
  });
  it('leaves out the ad preview no player downloads, up to its own ceiling', () => {
    expect(check(site({ 'index.js': 95_000, 'breaks-AbCd1234.js': 5_000 }), '101000').status).toBe(0);
    expect(check(site({ 'index.js': 95_000, 'breaks-AbCd1234.js': 7_000 }), '200000').stderr).toContain('Ad preview over budget');
    expect(check(site({ 'index.js': 10_000, 'breaks-AbCd1234.js': 5_000 }, '<script src="/assets/index.js"></script><script src="/assets/breaks-AbCd1234.js"></script>')).status).toBe(1);
  });
  it('leaves out the puzzles on trial no player downloads, up to their own ceiling', () => {
    expect(check(site({ 'index.js': 95_000, 'trials-AbCd1234.js': 9_000, 'trials-AbCd1235.css': 500 }), '101000').status).toBe(0);
    expect(check(site({ 'index.js': 95_000, 'trials-AbCd1234.js': 17_000 }), '200000').stderr).toContain('Puzzles on trial over budget');
    expect(check(site({ 'index.js': 10_000, 'trials-AbCd1234.js': 5_000 }, '<script src="/assets/index.js"></script><script src="/assets/trials-AbCd1234.js"></script>')).status).toBe(1);
  });
  it('leaves out Relay in the same way, and neither trial pays for the other', () => {
    expect(check(site({ 'index.js': 95_000, 'relay-trial-AbCd1234.js': 20_000 }), '101000').status).toBe(0);
    expect(check(site({ 'index.js': 95_000, 'relay-trial-AbCd1234.js': 23_000 }), '200000').stderr).toContain('Relay over budget');
    expect(check(site({ 'index.js': 95_000, 'trials-AbCd1234.js': 15_000, 'relay-trial-AbCd1234.js': 20_000 }), '101000').status).toBe(0);
    expect(check(site({ 'index.js': 10_000, 'relay-trial-AbCd1234.js': 5_000 }, '<script src="/assets/index.js"></script><script src="/assets/relay-trial-AbCd1234.js"></script>')).status).toBe(1);
  });
  it('holds the Workshop cards both trials share to a ceiling of their own', () => {
    expect(check(site({ 'index.js': 95_000, 'trial-cards-AbCd1234.js': 900, 'trial-cards-AbCd1235.css': 400 }), '95500').status).toBe(0);
    expect(check(site({ 'index.js': 95_000, 'trial-cards-AbCd1234.js': 3_000 }), '200000').stderr).toContain('Workshop cards of the trials over budget');
  });
  it('counts the chosen island poster and its launcher thumbnails once', () => {
    const root = site({ 'index.js': 40_000 });
    writeFileSync(join(root, 'poster.webp'), randomBytes(30_000));
    writeFileSync(join(root, 'tile.webp'), randomBytes(35_000));
    writeFileSync(join(root, 'village-themes.json'), JSON.stringify([
      { print: 'poster.webp', demo: [{ image: 'tile.webp' }, { image: 'tile.webp' }] },
      { print: 'poster.webp' },
    ]));
    expect(check(root).status).toBe(1);
    expect(check(root, '115000').status).toBe(0);
  });
  it('counts any WASM file', () => {
    expect(check(site({ 'index.js': 60_000, 'physics.wasm': 60_000 })).status).toBe(1);
  });
  it('counts compressed sound bytes even when loaded after the first gesture', () => {
    expect(check(site({ 'index.js': 80_000, 'win.mp3': 30_000 })).status).toBe(1);
    expect(check(site({ 'index.js': 60_000, 'win.mp3': 30_000 })).status).toBe(0);
  });
  it('caps the sound bank independently so it cannot quietly grow inside spare bundle space', () => {
    expect(check(site({ 'index.js': 10_000, 'sound.mp3': 150_000 }), '200000').status).toBe(0);
    const run = check(site({ 'index.js': 10_000, 'sound.mp3': 150_001 }), '200000');
    expect(run.status).toBe(1);
    expect(run.stderr).toContain('Audio over budget');
  });
  it('counts every worker and rejects uncounted worker dependencies', () => {
    const large = site({ 'index.js': 60_000 });
    writeFileSync(join(large, 'assets/audio-music.worker-fixture.js'), randomBytes(60_000));
    expect(check(large).status).toBe(1);
    for (const code of ['import "./uncounted.js";', 'import dependency from "./uncounted.js";', 'import * as dependency from "./uncounted.js";', 'export { dependency } from "./uncounted.js";']) {
      const external = site({ 'index.js': 10 });
      writeFileSync(join(external, 'assets/audio-music.worker-fixture.js'), code);
      expect(check(external).stderr).toContain('self-contained');
    }
  });
  it('refuses a page it cannot read a script from, rather than passing it', () => {
    expect(check(site({ 'index.js': 10 }, '<p>nothing linked</p>')).status).not.toBe(0);
  });
});
