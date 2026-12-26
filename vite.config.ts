import { defineConfig } from 'vitest/config';
import { dropTubeSolutions } from './scripts/drop-tube-solutions';
import { noShippedResearch } from './scripts/no-shipped-research';
import { rapierInlineGzip } from './scripts/rapier-inline-gzip';
import { registeredBoards } from './scripts/registered-boards';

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
const research = process.env.TW_VILLAGE_RESEARCH === '1';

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
    include: research ? ['tests/world/**/*.test.ts'] : [
      'tests/rules/**/*.test.ts', 'tests/loop/**/*.test.ts', 'tests/machine/**/*.test.ts',
      'tests/puzzles/**/*.test.ts', 'tests/switch/**/*.test.ts', 'tests/relay/**/*.test.ts', 'tests/breaks/**/*.test.ts', 'tests/engine/**/*.test.ts', 'tests/levelling/**/*.test.ts', 'tests/rewards/**/*.test.ts',
      ...shippingWorldTests,
    ],
    exclude: research ? shippingWorldTests : [],
    setupFiles: research ? ['src/view/village-research-kit.ts'] : [],
    maxWorkers: 2,
  },
});
