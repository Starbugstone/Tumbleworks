import * as THREE from 'three';
import type { GameServices } from '../../src/engine/contracts';
import { MarbleFactory } from '../../src/engine/marbles';
import { TubeRuntime } from '../../src/gameplays/tube';
import { TUBE_BOARDS } from '../../src/puzzles/levels';
import { rimHeight, TUBE_SEAT } from '../../src/puzzles/tube-rack';

/** What the checks read of the running view. */
export interface TubeProbe {
  readonly rack: { readonly places: readonly { readonly x: number; readonly z: number }[] };
  readonly identities: readonly (readonly string[])[];
  readonly marbles: ReadonlyMap<string, { readonly entity: { readonly mesh: THREE.Mesh }; readonly target: { readonly x: number; readonly y: number; readonly z: number } }>;
  readonly motions: ReadonlyMap<string, unknown>;
  readonly cages: readonly THREE.Group[];
  readonly lids: readonly { readonly group: THREE.Group }[];
  readonly still: boolean;
}

/** A canvas that takes every drawing call and draws nothing. */
const blank = (): unknown => new Proxy(() => undefined, { get: (_, key) => key === Symbol.toPrimitive ? () => 0 : blank(), apply: () => blank(), set: () => true });

/** The real Tube Sort runtime and view on a stage that draws nothing: call after stubbing the browser with `browser`. */
export function openTube(id: string): { runtime: TubeRuntime; view: TubeProbe; tap: (tube: number) => void } {
  const canvas = { clientWidth: 375, clientHeight: 690 };
  const renderer = new Proxy({}, { get: (_, key) => key === 'getClearColor' ? (into: THREE.Color) => into : () => 0 });
  const stage = { canvas, renderer, marbles: new MarbleFactory(), rect: { left: 0, top: 0, width: 375, height: 690 },
    createScene: () => new THREE.Scene(), disposeScene: () => undefined, fitShadows: () => undefined, draw: () => undefined };
  const runtime = new TubeRuntime(TUBE_BOARDS.find((board) => board.id === id)!, { stage } as unknown as GameServices);
  return { runtime, view: (runtime as unknown as { view: TubeProbe }).view, tap: (tube) => { runtime.activate(`tube${tube}`); } };
}

export const browser = (reduced = false) => ({
  window: { matchMedia: () => ({ matches: reduced }), innerWidth: 375, innerHeight: 690 },
  matchMedia: () => ({ matches: reduced }), innerWidth: 375, innerHeight: 690,
  document: { documentElement: blank(), head: blank(), body: blank(), getElementById: () => blank(), createElement: () => new Proxy({ width: 0, height: 0, getContext: () => blank() }, { get: (known, key) => key in known ? known[key as keyof typeof known] : blank() }) },
});

/** The room left between marbles, between a marble and its glass, and under a lid; negative is one plastic inside another. */
export function clearances(runtime: TubeRuntime, view: TubeProbe, note: (kind: 'marbles' | 'glass' | 'lid', gap: number, where: () => string) => void): void {
  const all = [...view.marbles].map(([id, { entity }]) => ({ id, mesh: entity.mesh, tube: view.identities.findIndex((ids) => ids.includes(id)) }));
  for (const [i, { mesh: a, tube, id }] of all.entries()) {
    for (const { mesh: b, id: other } of all.slice(i + 1)) {
      const across = Math.hypot(a.position.x - b.position.x, a.position.z - b.position.z), up = Math.abs(a.position.y - b.position.y);
      if (across > 1.4 || up > 1.4) continue;
      // Along a column a marble is as tall as it is drawn; anywhere else its narrow measure counts.
      const reach = across < .1 ? a.scale.y + b.scale.y : Math.min(a.scale.x, a.scale.y) + Math.min(b.scale.x, b.scale.y);
      const state = (key: string, m: THREE.Mesh) => `${key}@${tube}${view.motions.has(key) ? 'm' : ''} y${m.position.y.toFixed(2)} s${m.scale.y.toFixed(2)}`;
      note('marbles', Math.hypot(across, up) - reach, () => `${state(id, a)} / ${state(other, b)}`);
    }
    const place = view.rack.places[tube]!, cage = view.cages[tube]!, lid = view.lids[tube]!.group;
    const off = Math.abs(a.position.x - place.x + Math.sin(cage.rotation.z) * (a.position.y - TUBE_SEAT));
    if (Math.hypot(off, a.position.z - place.z) > .3) continue;
    const slack = runtime.board.containers?.[tube]?.role === 'cup' ? .74 : .67;
    if (a.position.y < rimHeight(runtime.board, tube)) note('glass', slack - off - a.scale.x, () => `${id}@${tube} y${a.position.y.toFixed(2)} s${a.scale.x.toFixed(2)} lean ${cage.rotation.z.toFixed(3)}`);
    if (lid.visible) note('lid', cage.position.y + lid.position.y - .05 * lid.scale.y - a.position.y - a.scale.y, () => `${id}@${tube}`);
  }
}
