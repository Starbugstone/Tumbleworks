import { existsSync } from 'node:fs';
import { relative } from 'node:path';
import { defineConfig } from 'vitest/config';
import { BaseSequencer, type TestSpecification } from 'vitest/node';
import { dropTubeSolutions } from './scripts/drop-tube-solutions';
import { noShippedResearch } from './scripts/no-shipped-research';
import { rapierInlineGzip } from './scripts/rapier-inline-gzip';
import { registeredBoards } from './scripts/registered-boards';
import { durations, heavyFiles, share } from './scripts/test-durations';

// Films ship with authored motion. The earlier mechanical certificates remain
// runnable research, including fixtures that require local archived receipts.
const shippingWorldTests = [
  'harbour-shoreline', 'inland-settlements', 'island-hoists', 'tropical-island', 'village-orbit', 'app-film-clock', 'assets', 'asset-surfaces', 'cooperative-diagnostics',
  'film-lifecycle', 'film-progress', 'house-surfaces', 'overview-layout',
  'painted-land', 'painted-land-oracle', 'painted-land-resource',
  'gold-trail', 'progression', 'project-rewards', 'render-lifecycle', 'scene-3d',
  'startup-lifecycle', 'valley-overview', 'village-flat-land',
  'village-identity', 'village-terrain', 'workshop-building',
  'workshop-marker', 'workshop-projects', 'workshop-site',
  'village-cinematic', 'village-cinematic-camera', 'village-cinematic-hardware',
  'village-cinematic-scene', 'village-cinematic-visibility', 'windward-ridge', 'starwatch-terrace',
].map(name => `tests/world/${name}.test.ts`);
// Vitest takes a listed file that is gone for a pattern without a match, and would leave a renamed one out without a word.
const goneTests = process.env.VITEST ? shippingWorldTests.filter(path => !existsSync(path)) : [];
if (goneTests.length) throw new Error(`Listed in vite.config.ts, but not a test any more: ${goneTests.join(', ')}`);
const research = process.env.TW_VILLAGE_RESEARCH === '1';

// `npm run test:quick` leaves out the few files that take most of the time; `npm run test:heavy` runs only those. CI runs both.
const lane = process.env.TW_TESTS;
const measured = durations().unit;
const heavy = heavyFiles(measured);
const seconds = Object.fromEntries(Object.entries(measured).map(([file, { all }]) => [file, all]));

/** Parts and order by how long each file takes: by default a part is a number of files, whatever they cost. */
class ByDuration extends BaseSequencer {
  private readonly name = (file: TestSpecification): string => relative(this.ctx.config.root, file.moduleId);
  override async shard(files: TestSpecification[]): Promise<TestSpecification[]> {
    const { index, count } = this.ctx.config.shard!;
    return share(files, this.name, seconds, count)[index - 1]!;
  }
  /** A machine that has run the tests before knows its own times, and what failed last. */
  override async sort(files: TestSpecification[]): Promise<TestSpecification[]> {
    return process.env.CI ? share(files, this.name, seconds, 1)[0]! : super.sort(files);
  }
}

export default defineConfig({
  plugins: [rapierInlineGzip(), noShippedResearch(), registeredBoards(), dropTubeSolutions(), {
    name: 'demo-landing-page',
    enforce: 'post',
    configureServer(server) {
      server.middlewares.use((request, _response, next) => {
        if (request.url?.split('?')[0] === '/demo.html') request.url = request.url.replace('/demo.html', '/index.html');
        next();
      });
    },
    generateBundle: {
      order: 'post',
      handler(_options, bundle) {
        const page = bundle['index.html'];
        if (page?.type === 'asset') this.emitFile({ type: 'asset', fileName: 'demo.html', source: page.source });
      },
    },
  }],
  server: {
    watch: { ignored: ['**/output/**'] },
    host: true,
    port: 5180,
    strictPort: true,
    allowedHosts: ['game-server'],
  },
  preview: {
    allowedHosts: ['game-server'],
  },
  optimizeDeps: {
    // Listed so the first page load doesn't stall while the dev server discovers them.
    include: [
      'three',
      'three/examples/jsm/utils/BufferGeometryUtils.js',
      'three/examples/jsm/geometries/RoundedBoxGeometry.js',
      '@dimforge/rapier3d-compat',
      'playgama-consent',
      'playgama-consent/pretend',
    ],
  },
  test: {
    include: research ? ['tests/world/**/*.test.ts'] : lane === 'heavy' ? heavy : [
      'tests/rules/**/*.test.ts', 'tests/loop/**/*.test.ts', 'tests/machine/**/*.test.ts',
      'tests/puzzles/**/*.test.ts', 'tests/switch/**/*.test.ts', 'tests/relay/**/*.test.ts', 'tests/breaks/**/*.test.ts', 'tests/engine/**/*.test.ts', 'tests/levelling/**/*.test.ts', 'tests/rewards/**/*.test.ts',
      ...shippingWorldTests,
    ],
    exclude: research ? shippingWorldTests : lane === 'quick' ? heavy : [],
    setupFiles: research ? ['src/view/village-research-kit.ts'] : [],
    // GitHub's machines have four cores to themselves; a developer's is shared.
    maxWorkers: process.env.CI ? 4 : 2,
    sequence: { sequencer: ByDuration },
  },
});
