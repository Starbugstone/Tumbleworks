#!/usr/bin/env node
// Fails the build when the first download grows past its ceiling. Counts what a player's phone fetches
// before the first frame, gzipped: the page, the scripts and styles it links, the Latin font files
// those styles use, any WASM, and the sound bank even though it loads on the first gesture.
// Fredoka's Hebrew and Latin-extended files only load for text the game never shows.
// The authorized Blender-world increase is recorded in docs/performance/world-3d-baseline.json.
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

export const FIRST_DOWNLOAD_BUDGET = Number(process.env.TUMBLEWORKS_BUDGET_BYTES ?? 2_125_000);
const AUDIO_BUDGET = 150_000;
// The ad preview: only a tester on preprod downloads it (docs/breaks.md), so it is held to its own ceiling and left out
// of the first download. tests/e2e/breaks-release.spec.ts proves that a player's browser never asks for it.
const BREAKS_BUDGET = 6_000;
// Puzzles on trial: main.ts asks for this file on a tester's host only (docs/switch-machine.md), so the same rule holds.
const TRIALS_BUDGET = 16_000;
// Relay, the second prototype on trial (docs/relay.md), is a file of its own under the same rule.
const RELAY_BUDGET = 22_000;
// What both share: how a trial's cards look in the Workshop.
const TRIAL_CARDS_BUDGET = 2_000;
const WORLD_GEOMETRY_BUDGET = 120_000;
const WORLD_PREVIEW_BUDGET = 100_000;
const repository = fileURLToPath(new URL('../', import.meta.url));

// Geometry is already embedded in the linked JavaScript. This independent guard must not
// add it to first-download bytes a second time. Preview PNGs are optional transfers.
export function checkWorldAssets(worldAssetDirectory) {
  let geometryBytes = 0;
  for (const name of ['terrain-runtime.json', 'kit-runtime.json']) {
    const path = join(worldAssetDirectory, name);
    let bytes;
    try { bytes = readFileSync(path); }
    catch { throw new Error(`Missing required world runtime asset: ${path}`); }
    geometryBytes += gzipSync(bytes, { level: 9 }).length;
  }
  if (geometryBytes > WORLD_GEOMETRY_BUDGET) throw new Error(`World geometry over budget: ${geometryBytes} bytes of ${WORLD_GEOMETRY_BUDGET}`);
  const previews = resolve(worldAssetDirectory, '../../public/models/projects');
  function pngBytes(directory) {
    let entries;
    try { entries = readdirSync(directory, { withFileTypes: true }); }
    catch (error) { if (error.code === 'ENOENT') return 0; throw error; }
    return entries.reduce((sum, entry) => sum + (entry.isDirectory()
      ? pngBytes(join(directory, entry.name))
      : /\.png$/i.test(entry.name) ? readFileSync(join(directory, entry.name)).length : 0), 0);
  }
  const previewBytes = pngBytes(previews);
  if (previewBytes > WORLD_PREVIEW_BUDGET) throw new Error(`World previews over budget: ${previewBytes} bytes of ${WORLD_PREVIEW_BUDGET}`);
  console.log(`World assets: geometry ${geometryBytes}/${WORLD_GEOMETRY_BUDGET} gzip bytes; previews ${previewBytes}/${WORLD_PREVIEW_BUDGET} bytes`);
}

try {
  checkWorldAssets(process.env.TUMBLEWORKS_WORLD_ASSET_DIRECTORY ?? join(repository, 'assets/world-3d'));
} catch (error) {
  console.error(error.message);
  process.exit(1);
}

const directory = process.argv[2] ?? 'dist';
const page = readFileSync(join(directory, 'index.html'));
const linked = [...page.toString().matchAll(/(?:href|src)="\/?(assets\/[^"]+\.(?:js|css))"/g)].map((match) => match[1]);
if (!linked.some((file) => file.endsWith('.js'))) throw new Error(`${directory}/index.html links no script: the budget would measure nothing`);
const fonts = readdirSync(join(directory, 'assets')).filter((file) => /-latin-\d+-normal-[^.]+\.woff2$/.test(file) || file.endsWith('.wasm')).map((file) => `assets/${file}`);
// Every emitted script is counted below, workers included; a worker must carry its whole closure for that to hold.
for (const file of readdirSync(join(directory, 'assets')).filter((file) => /\.worker-[\w-]+\.js$/.test(file))) {
  if (/\bimport\s*(?:[({'"*]|[\w$]+\s*(?:,|from\b))|\bimportScripts\s*\(|\bexport\s*(?:\*[^;]*|\{[^}]*\})\s*from\s*['"]/.test(readFileSync(join(directory, 'assets', file), 'utf8'))) throw new Error(`${file} must be self-contained so the budget counts its whole closure`);
}
const sounds = readdirSync(join(directory, 'assets')).filter((file) => /\.(mp3|ogg|opus|wav|m4a|aac)$/i.test(file)).map((file) => `assets/${file}`);
// Media is already compressed; count its actual transfer bytes rather than assuming server gzip savings.
const audioBytes = sounds.reduce((sum, file) => sum + readFileSync(join(directory, file)).length, 0);
if (audioBytes > AUDIO_BUDGET) {
  console.error(`Audio over budget: ${audioBytes} bytes of ${AUDIO_BUDGET}`);
  process.exit(1);
}

let total = gzipSync(page, { level: 9 }).length;
// The cold launcher defers the game engine to a dynamic import. Count its whole JS/CSS closure.
const bundles = readdirSync(join(directory, 'assets')).filter(file => /\.(js|css)$/.test(file)).map(file => 'assets/' + file);
/** Files only a tester downloads, held to a ceiling of their own. Returns them and their gzipped bytes. */
function apart(name, label, ceiling) {
  const files = bundles.filter(file => new RegExp(`^assets/${name}-[\\w-]{8}\\.(js|css)$`).test(file));
  if (files.some(file => linked.includes(file))) throw new Error(`${label} must not load with the page`);
  const bytes = files.reduce((sum, file) => sum + gzipSync(readFileSync(join(directory, file)), { level: 9 }).length, 0);
  if (bytes > ceiling) {
    console.error(`${label} over budget: ${bytes} bytes of ${ceiling}`);
    process.exit(1);
  }
  return { files, bytes };
}
const breaks = apart('breaks', 'Ad preview', BREAKS_BUDGET), trials = apart('trials', 'Puzzles on trial', TRIALS_BUDGET), relay = apart('relay-trial', 'Relay', RELAY_BUDGET), cards = apart('trial-cards', 'Workshop cards of the trials', TRIAL_CARDS_BUDGET);
const testers = new Set([breaks, trials, relay, cards].flatMap(({ files }) => files));
const code = new Set([...linked, ...fonts, ...bundles.filter(file => !testers.has(file))]);
for (const file of code) total += gzipSync(readFileSync(join(directory, file)), { level: 9 }).length;
// Count the textures Vite emits alongside the playable scenes.
const images = readdirSync(join(directory, 'assets')).filter(file => /\.(webp|avif|png|jpe?g)$/i.test(file));
total += audioBytes + images.reduce((sum, file) => sum + readFileSync(join(directory, 'assets', file)).length, 0);

const bootFiles = ['village-shell.js','village-themes.json'];
for (const file of bootFiles) total += gzipSync(readFileSync(join(directory,file)), {level:9}).length;
const themes = JSON.parse(readFileSync(join(directory,'village-themes.json'),'utf8'));
// The launcher downloads the selected island's poster and its demo thumbnails.
const galleries = themes.map(theme => {
  const files = new Set([theme.print, ...(theme.demo ?? []).map(card => card.image)].filter(Boolean));
  const bytes = [...files].reduce((sum, file) => sum + readFileSync(join(directory, file)).length, 0);
  return { bytes, files: files.size };
});
const gallery = galleries.reduce((largest, item) => item.bytes > largest.bytes ? item : largest, { bytes: 0, files: 0 });
total += gallery.bytes;

const summary = `${total} bytes, ${(total / 1_000_000).toFixed(3)} MB of ${(FIRST_DOWNLOAD_BUDGET / 1_000_000).toFixed(3)} MB (${code.size + sounds.length + images.length + bootFiles.length + 1 + gallery.files} files; audio ${audioBytes}/${AUDIO_BUDGET} bytes; ad preview apart, ${breaks.bytes}/${BREAKS_BUDGET} bytes; puzzles on trial apart, ${trials.bytes}/${TRIALS_BUDGET} bytes; Relay apart, ${relay.bytes}/${RELAY_BUDGET} bytes; their cards, ${cards.bytes}/${TRIAL_CARDS_BUDGET} bytes)`;
if (total > FIRST_DOWNLOAD_BUDGET) {
  console.error(`First download over budget by ${total - FIRST_DOWNLOAD_BUDGET} bytes: ${summary}`);
  process.exit(1);
}
console.log(`First download: ${summary}`);
