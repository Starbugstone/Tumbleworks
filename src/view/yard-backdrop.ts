import * as THREE from 'three';
import themes from '../world/village-themes.json' with { type: 'json' };
import type { CounterFinish } from './board-counter';
import { worldLocation } from '../world/locations';
import { VILLAGE_SCENE_PLANS } from '../world/village-plans';
import { distanceToPolygon, pointInPolygon, terrainFieldHeight, terrainHeightRows, type VillageTerrainSpec } from '../world/village-terrain';

/** The worktop takes its finish from the current village, with that village's water or terrain beyond the edge. */
let village: number | null = null;

/** The village whose boards are being played, by chapter (`boardChapter` resolves it); null for a board that belongs to none. */
export function setBoardVillage(chapter: number | null): void { village = chapter; }
/** The chapter the board on screen was built for, for anything else that themes itself by village. */
export function boardVillage(): number | null { return village; }

/** Board units drawn per village unit: the landform is seen large and soft, as from close above. */
const SCALE = 1.5;
/** The square of ground, in board units, that is painted from the terrain; the camera never sees past it. */
const REACH = 56;
const GRID = 168;

const scratch = new THREE.Color();
/** An authored colour as bytes. */
function bytes(hex: string): [number, number, number] {
  const value = scratch.set(hex).getHex(THREE.SRGBColorSpace);
  return [value >> 16 & 255, value >> 8 & 255, value & 255];
}
type Rgb = readonly [number, number, number];
const mix = (a: Rgb, b: Rgb, t: number): [number, number, number] => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const smooth = (from: number, to: number, value: number): number => { const t = Math.min(1, Math.max(0, (value - from) / (to - from))); return t * t * (3 - 2 * t); };
/** Smooth value noise in 0–1, for the broad patches a meadow has. */
function noise(x: number, z: number): number {
  const corner = (ix: number, iz: number): number => { const s = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453; return s - Math.floor(s); };
  const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
  return (corner(ix, iz) * (1 - ux) + corner(ix + 1, iz) * ux) * (1 - uz) + (corner(ix, iz + 1) * (1 - ux) + corner(ix + 1, iz + 1) * ux) * uz;
}

/** Where the second colour lies in soft-edged drifts: flower beds, dunes, banks of cloud. */
const meadow = (x: number, z: number): number => smooth(0.38, 0.72, noise(x * 0.42 + 7, z * 0.42 + 3) * 0.75 + noise(x * 1.1, z * 1.1) * 0.25);

const painted = new Map<number, HTMLCanvasElement>();

/** Fills one small canvas a row at a time; `row` gives the colours along one line of ground. */
function paintGround(row: (z: number) => (x: number) => Rgb, [focusX, focusZ]: readonly [number, number]): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = GRID;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('The board backdrop needs a canvas');
  const image = ctx.createImageData(GRID, GRID);
  const at = (pixel: number, focus: number): number => ((pixel + 0.5) / GRID - 0.5) * REACH / SCALE + focus;
  for (let py = 0; py < GRID; py++) {
    // Canvas up is the back of the board, as in the village's own plan.
    const colorAt = row(at(py, focusZ));
    for (let px = 0; px < GRID; px++) image.data.set([...colorAt(at(px, focusX)), 255], (py * GRID + px) * 4);
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

/** One village's land seen from straight above: its coast, its water, its paths and beds, and its slopes in soft relief. */
function paintLand(spec: VillageTerrainSpec, focus: readonly [number, number], finish: CounterFinish): HTMLCanvasElement {
  // The landform is the village's own; its colours are the bright ones its worktop was chosen beside.
  const grass = bytes(finish.land), patch = bytes(finish.patch), shore = bytes(finish.bank), sea = bytes(finish.water);
  const holes = spec.features.filter((feature) => feature.kind === 'hole');
  const paths = spec.features.filter((feature) => feature.kind === 'paint'), path = mix(shore, grass, 0.45);
  const step = 0.4;
  const rowAt = terrainHeightRows(spec);
  return paintGround((z) => {
    const row = rowAt(z), slopeRow = rowAt(z + step);
    return (x) => {
      const coast = (pointInPolygon(spec.outline, x, z) ? 1 : -1) * distanceToPolygon(spec.outline, x, z);
      if (coast < -0.5) return sea;
      const height = terrainFieldHeight(row, x, z);
      const slopeX = (terrainFieldHeight(row, x + step, z) - height) / step, slopeZ = (terrainFieldHeight(slopeRow, x, z + step) - height) / step;
      let color = mix(grass, patch, meadow(x, z));
      if (height < spec.water + 0.45) color = mix(color, shore, 0.7);
      for (const { polygon } of paths) if (pointInPolygon(polygon, x, z)) color = path;
      color = mix(color, shore, smooth(0.5, 1.1, Math.hypot(slopeX, slopeZ)) * 0.35);
      // Lit from the back left like the board itself: slopes that face the light are a little lighter.
      const relief = 1 + Math.max(-0.13, Math.min(0.1, (slopeX * 0.55 + slopeZ * 0.6) * 0.11)) + Math.max(-0.03, Math.min(0.05, (height - spec.base) * 0.012));
      color = [color[0] * relief, color[1] * relief, color[2] * relief];
      for (const { polygon } of holes) if (pointInPolygon(polygon, x, z)) color = mix(shore, sea, smooth(0.1, 0.4, distanceToPolygon(polygon, x, z)));
      // A pale strand, then the sea.
      color = mix(mix(sea, shore, 0.55), color, smooth(-0.5, 0.7, coast));
      return coast < 0 ? mix(sea, color, smooth(-0.5, 0, coast)) : color;
    };
  }, focus);
}

export interface BoardBackdrop {
  /** Water drifts and laps the hull; land lies still. */
  readonly kind: 'water' | 'land';
  readonly finish: CounterFinish;
  /** Paints the land into a square canvas that covers `span` board units, centred under the board. */
  readonly paint?: (ctx: CanvasRenderingContext2D, size: number, span: number) => void;
}

/** The backdrop for the board being built now. Harbour villages give water; every other kind gives its land. */
export function boardBackdrop(): BoardBackdrop {
  const finish = themes[(village ?? 0) % themes.length]!.counter as CounterFinish;
  if (village === null) return { kind: 'water', finish };
  const chapter = village, theme = worldLocation(chapter);
  if (theme.kind === 'harbour') return { kind: 'water', finish };
  const plan = VILLAGE_SCENE_PLANS.find((candidate) => candidate.chapter === chapter);
  return {
    kind: 'land', finish,
    paint: (ctx, size, span) => {
      let land = painted.get(chapter);
      if (!land) painted.set(chapter, land = plan ? paintLand(plan.cinematicTerrain ?? plan.terrain, theme.backdropFocus, finish) : paintGround((z) => (x) => mix(bytes(finish.land), bytes(finish.patch), meadow(x, z)), [0, 0]));
      ctx.fillStyle = plan ? finish.water : finish.land;
      ctx.fillRect(0, 0, size, size);
      const side = REACH / span * size;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(land, (size - side) / 2, (size - side) / 2, side, side);
    },
  };
}
