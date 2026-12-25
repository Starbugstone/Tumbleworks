import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { BOX, CRATE, DOCK_SPACING, MARBLE_RADIUS, STACK } from '../../src/machine/layout';
import { beltWarmth, boxLeap, boxZ, crateFall, crateToss, docking, LEAP_SECONDS, QUEUE, rackLine, type Leap } from '../../src/view/funnel-feel';

/** The label face reaches this far in front of a docked box. */
const LABEL = 1;
const CARGO_TOP = BOX.floorThickness + MARBLE_RADIUS * 2;
const ease = (t: number): number => { const u = Math.max(0, Math.min(1, t)); return u * u * (3 - 2 * u); };
const leapAt = (age: number, gain: number, away: number): Leap => boxLeap(age, gain, away, false, { x: 0, y: 0, z: 0, spin: 0, tilt: 0, size: 1, squash: 0 });

describe('a finished box', () => {
  const corners = [-1, 1].flatMap((x) => [0, CARGO_TOP].flatMap((y) => [-BOX.halfDepth, LABEL].map((z) => new THREE.Vector3(x * BOX.halfWidth, y, z))));
  for (const gain of [0, 1, 2]) for (const away of [-1, 0, 1]) it(`leaps clear of its neighbours, the chute and the next box (streak ${gain}, side ${away})`, () => {
    const place = new THREE.Matrix4(), turn = new THREE.Quaternion();
    for (let age = 0; age < LEAP_SECONDS; age += 1 / 240) {
      const leap = leapAt(age, gain, away);
      place.compose(new THREE.Vector3(leap.x, leap.y, leap.z), turn.setFromEuler(new THREE.Euler(leap.tilt, leap.spin, 0)), new THREE.Vector3().setScalar(leap.size));
      const at = corners.map((corner) => corner.clone().applyMatrix4(place));
      const low = Math.min(...at.map(({ y }) => y));
      // Beside a loaded neighbour it still stands inside its own bay.
      if (low < CARGO_TOP) for (const { x } of at) expect(Math.abs(x), `age ${age}`).toBeLessThan(DOCK_SPACING - BOX.halfWidth);
      // The receiving shoe ends 0.77 behind the dock, about 1.75 up.
      const back = Math.min(...at.map(({ z }) => z));
      if (back < -0.77) expect(low, `age ${age}`).toBeGreaterThan(1.75);
      // The next box starts one tick later and may only be under it once it is clear.
      const moved = ease((age - 1 / 60) / BOX.moveSeconds);
      const next = boxZ(BOX.queueZ + (BOX.z - BOX.queueZ) * moved) - BOX.z;
      if (next - BOX.halfDepth * (1 - (1 - BOX.queueScale) * (1 - moved) * 0.34) < Math.max(...at.map(({ z }) => z)) && leap.size > 0.1) expect(low, `age ${age}`).toBeGreaterThan(BOX.height + 0.16 * Math.sin(Math.PI * docking(BOX.queueZ + (BOX.z - BOX.queueZ) * moved)));
    }
    expect(leapAt(LEAP_SECONDS, gain, away).size).toBeCloseTo(0, 6);
  });

  it('goes higher and turns further the longer the streak', () => {
    const peak = (gain: number): number => Math.max(...Array.from({ length: 60 }, (_, i) => leapAt(i / 60 * LEAP_SECONDS, gain, 1).y));
    expect(peak(1)).toBeGreaterThan(peak(0));
    expect(peak(2)).toBeGreaterThan(peak(1));
  });
});

describe('the queue', () => {
  it('ends every move exactly on its dock, never touches the chute and keeps its order', () => {
    expect(boxZ(BOX.z)).toBeCloseTo(BOX.z, 10);
    expect(boxZ(BOX.queueZ)).toBeCloseTo(QUEUE.z, 10);
    expect(docking(BOX.z)).toBe(1);
    expect(docking(BOX.queueZ + BOX.queueSpacing)).toBe(0);
    for (let z = BOX.z; z <= BOX.queueZ; z += 0.01) expect(boxZ(z) - BOX.halfDepth).toBeGreaterThan(BOX.z - 0.75);
    // A docked box's label face stops short of the box waiting behind it.
    expect(QUEUE.z - BOX.halfDepth * (1 - (1 - BOX.queueScale) * 0.34)).toBeGreaterThan(BOX.z + LABEL);
  });
});

describe('the crates', () => {
  it('fall a row behind the tossed one and land with the machine, without meeting its walls', () => {
    expect(crateFall(0)).toBe(0);
    expect(crateFall(1)).toBe(1);
    const height = CRATE.floorThickness + CRATE.wallHeight;
    for (let t = 0; t < CRATE.openSeconds; t += 1 / 240) {
      const toss = crateToss(t / CRATE.openSeconds, { y: 0, z: 0, tilt: 0, size: 1 });
      const fallen = crateFall(Math.min(1, t / STACK.slideSeconds));
      const below = STACK.stepY * (1 - fallen), front = STACK.stepZ * (1 - fallen) + CRATE.halfDepth;
      const wallsBack = toss.z - CRATE.halfDepth * toss.size;
      expect(toss.y + height * toss.size <= below + 1e-6 || wallsBack >= front || toss.size < 0.1, `at ${t.toFixed(3)} s`).toBe(true);
    }
  });

  it('rest clear of the sloping bed on every depth of rack', () => {
    const racks = [1, 2, 3, 4].flatMap((rows) => [
      Array.from({ length: rows }, (_, row) => ({ y: STACK.y + row, z: STACK.z + STACK.stepZ * row })),
      Array.from({ length: rows }, (_, row) => ({ y: STACK.y + row, z: Math.max(-2.71, STACK.z + 1 + STACK.stepZ * row) })),
    ]);
    for (const crates of racks) {
      const { foot, top } = rackLine(crates);
      for (const { y, z } of crates) for (const height of [0, CRATE.wallHeight + CRATE.floorThickness]) {
        const bed = foot.z + (top.z - foot.z) * (y + height - foot.y) / (top.y - foot.y);
        expect(z - CRATE.halfDepth - bed, `${crates.length} rows`).toBeGreaterThan(0.08);
      }
    }
  });
});

it('warms the rim only as the belt nears full, and steadily', () => {
  expect(beltWarmth(0.5)).toBe(0);
  expect(beltWarmth(1)).toBe(1);
  for (let load = 0.5; load < 1; load += 0.02) expect(beltWarmth(load + 0.02)).toBeGreaterThanOrEqual(beltWarmth(load));
});
