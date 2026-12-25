import * as THREE from 'three';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { LOOP_BOARDS } from '../../src/loop/boards';
import { DECK_TOP, laneSpacing, LOOP, MARBLE_RADIUS, RIDE_Y, TICK_SECONDS, TRUCK, TUB } from '../../src/loop/layout';
import { LoopMachine } from '../../src/loop/machine';
import { arrival, departure, DOCKED_AT, GATE, SHORTEST_RUN, TIP, underway } from '../../src/view/lorry-motion';

const LENGTH = TRUCK.bedLength + 0.95;
const lifts = (machine: LoopMachine): number => Math.max(...Array.from({ length: 64 }, (_, i) => machine.track.point(i / 64 * machine.track.length).y)) + 0.35;

describe('lorries changing places', () => {
  it('never drives the next lorry into the one that is leaving, however far away it starts', () => {
    const out = { z: 0, y: 0 }, next = { z: 0, y: 0 };
    for (const distance of [SHORTEST_RUN, 7, 12, 18]) for (let tick = 0; tick * TICK_SECONDS < DOCKED_AT; tick += 0.25) {
      const seconds = tick * TICK_SECONDS;
      if (!underway(seconds)) continue;
      const gap = departure(seconds, out).z - arrival(seconds, distance, 0.35, next).z - LENGTH;
      expect(gap, `${distance} away after ${seconds.toFixed(3)} s`).toBeGreaterThan(0.1);
    }
  });

  it('starts and ends in the bay, and is off the board before the machine forgets the lorry', () => {
    expect(arrival(DOCKED_AT, 12, 1.6, { z: 1, y: 1 })).toEqual({ z: -0, y: 0 });
    expect(departure(0, { z: 1, y: 1 })).toEqual({ z: -0, y: 0 });
    expect(departure(TRUCK.leaveSeconds, { z: 0, y: 0 }).z).toBeGreaterThan(15);
  });

  it.each(['loop-31', 'loop-29', 'loop-30', 'loop-98'])('clears the belt, its walls and its bridge on the way in: %s', (id) => {
    const board = LOOP_BOARDS.find((candidate) => candidate.id === id)!;
    const machine = new LoopMachine(board), lift = lifts(machine), at = { z: 0, y: 0 };
    const half = TRUCK.bedWidth / 2 + 0.1, wall = LOOP.channelHalf + LOOP.wallThickness;
    for (let seconds = 0.23; seconds < DOCKED_AT; seconds += 0.01) {
      arrival(seconds, 9, lift, at);
      machine.bays.forEach((bay, lane) => {
        const back = machine.mouthZ(lane) + at.z - 0.15, front = back + LENGTH + 0.15;
        for (let i = 0; i < 240; i++) for (const side of [-wall, 0, wall]) {
          const p = machine.track.point(i / 240 * machine.track.length, side);
          if (Math.abs(p.x - bay.x) > half || p.z < back || p.z > front) continue;
          expect(DECK_TOP + at.y, `lane ${lane} after ${seconds.toFixed(2)} s`).toBeGreaterThanOrEqual(LOOP.floorY + p.y + LOOP.wallHeight - 1e-6);
        }
      });
    }
  });
});

it('marbles cross the lowered tailgate without touching it', () => {
  const machine = new LoopMachine(LOOP_BOARDS.find((board) => board.id === 'loop-31')!);
  const poses = Array.from({ length: machine.marblesPerUnit }, () => ({ x: 0, y: 0, z: 0, roll: 0, visible: false, flight: 0 }));
  machine.tap(0);
  let crossed = 0, nearest = Infinity;
  for (let tick = 0; tick < 900; tick++) {
    machine.step();
    if (tick === 200) machine.tap(1);
    for (const marble of machine.rules.state.marbles) {
      if (marble.status !== 'absorbing') continue;
      machine.readUnit(marble.id, poses);
      for (const pose of poses) {
        // Distance out along the gate from its hinge, and height above its upper face.
        const out = machine.mouthZ(marble.lane!) - 0.05 - pose.z, up = pose.y - DECK_TOP - TRUCK.bedHeight - 0.055;
        const along = Math.max(0, Math.min(GATE.length, out * Math.cos(GATE.open) + up * Math.sin(GATE.open)));
        const gap = Math.hypot(out - along * Math.cos(GATE.open), up - along * Math.sin(GATE.open));
        if (gap > 0.4) continue;
        crossed++;
        nearest = Math.min(nearest, gap);
      }
    }
  }
  expect(crossed).toBeGreaterThan(50);
  expect(nearest).toBeGreaterThanOrEqual(MARBLE_RADIUS - 0.015);
  expect(RIDE_Y + MARBLE_RADIUS).toBeLessThan(DECK_TOP);
});

describe('the lorry model', () => {
  beforeAll(() => {
    const context = new Proxy({}, { get: () => () => undefined, set: () => true });
    vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => context }) });
  });

  it.each([TRUCK.bedLength, TRUCK.bedLength / 2])('a bed %s long stays above the deck and out of the next lane at the furthest it can tip', async (length) => {
    const { lorry, lorryMaterials } = await import('../../src/view/lorry');
    const shell = lorry('red', length, lorryMaterials(), 'blue', new Map(), new Map());
    for (const lanes of [3, 6]) {
      const roomy = laneSpacing(lanes) > 1.3;
      for (const pitch of [-TIP.pitch, TIP.pitch]) for (const roll of [-1, 1]) for (const gate of [GATE.stop, 1.5]) {
        shell.sprung.position.y = -TIP.squat;
        shell.sprung.rotation.set(pitch, 0, roll * (roomy ? TIP.roll : TIP.roll / 2));
        shell.sprung.scale.set(roomy ? 1 + TIP.squat * 0.7 : 1, 1 - TIP.squat * 1.5, 1);
        shell.setGate(gate);
        const group = new THREE.Group();
        group.add(shell.sprung);
        group.updateMatrixWorld(true);
        const bounds = new THREE.Box3().setFromObject(group, true);
        expect(bounds.min.y, `pitch ${pitch}, roll ${roll}, gate ${gate}`).toBeGreaterThan(0);
        expect(Math.max(-bounds.min.x, bounds.max.x), `${lanes} lanes`).toBeLessThan(laneSpacing(lanes) / 2);
      }
    }
    const wheels = new THREE.Box3().setFromObject(shell.wheels);
    expect(wheels.min.y).toBeGreaterThanOrEqual(-1e-6);
    expect(wheels.max.x).toBeLessThan(laneSpacing(6) / 2);
  });

  it('a shut tailgate reaches the shoulder of the cargo, and a dropped one stops above the deck', () => {
    expect(TRUCK.bedHeight + 0.055 + GATE.length * Math.sin(GATE.shut)).toBeGreaterThan(TRUCK.bedHeight + TUB.cargo - 0.085);
    expect(TRUCK.bedHeight + 0.055 + GATE.length * Math.sin(GATE.stop) - GATE.thickness).toBeGreaterThan(0.05);
  });
});
