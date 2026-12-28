import * as THREE from 'three';
import { vi } from 'vitest';
import { browser } from './tube-stage';

/** A phone's stage that draws nothing, in a browser that is only sketched. */
export function stillStage(reduced = false) {
  const known = browser(reduced);
  // The physics engine reads the clock from the window it finds.
  for (const [name, value] of Object.entries({ ...known, window: { ...known.window, performance, setTimeout: () => 0, clearTimeout: () => undefined } })) vi.stubGlobal(name, value);
  const canvas = { clientWidth: 375, clientHeight: 690 };
  const renderer = new Proxy({}, { get: (_, key) => key === 'getClearColor' ? (into: THREE.Color) => into : key === 'domElement' ? canvas : () => 0 });
  return { canvas, renderer, rect: { left: 0, top: 0, width: 375, height: 690 }, createScene: () => new THREE.Scene(), disposeScene: () => undefined, lightFrom: () => undefined, fitShadows: () => undefined, draw: () => undefined };
}
