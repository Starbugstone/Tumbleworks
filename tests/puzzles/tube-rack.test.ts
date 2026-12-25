import { PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { frameBoard } from '../../src/engine/framing';
import { chainSeconds, flightSeconds, arcHeight, rackFlightAcross, rackFlightY, RIM_CLEARANCE } from '../../src/engine/rack-flight';
import { RACK_DECK, rimHeight, TUBE_STEP, tubeRack, tubeTop } from '../../src/puzzles/tube-rack';
import { tubeContainer } from '../../src/puzzles/rules';
import { TUBE_BOARDS } from '../../src/puzzles/levels';

const RADIUS = .49;
const board = (id: string) => TUBE_BOARDS.find(candidate => candidate.id === id)!;

it('keeps board order, centres every row and stands tubes with their rails apart', () => {
  for (const board of TUBE_BOARDS) {
    const rack = tubeRack(board);
    expect(rack.places).toHaveLength(board.tubes.length);
    const rows = [...new Set(rack.places.map(({ z }) => z))];
    expect(rows, board.id).toEqual([...rows].sort((a, b) => a - b));
    if (board.rows) expect(rows.map(z => rack.places.filter(place => place.z === z).length)).toEqual(board.rows);
    const middles = rows.map(z => {
      const xs = rack.places.filter(place => place.z === z).map(({ x }) => x);
      expect(xs).toEqual([...xs].sort((a, b) => a - b));
      return (xs[0]! + xs.at(-1)!) / 2;
    });
    for (const middle of middles) expect(middle, board.id).toBeCloseTo(middles[0]!, 6);
    // Foot or rail edge, plus the .17 a refused tube rocks either way.
    const reach = (index: number, side: number) => tubeContainer(board, index).role === 'cup' ? (side < 0 ? 1.13 : 1.42) : (side < 0 ? .95 : 1.17);
    rack.places.forEach((a, i) => rack.places.forEach((b, j) => {
      if (a.z === b.z && b.x > a.x) expect(b.x - reach(j, -1) - a.x - reach(i, 1), `${board.id} ${i}-${j}`).toBeGreaterThan(-.121);
    }));
    for (const [index, { x, z }] of rack.places.entries()) {
      expect(x - reach(index, -1), board.id).toBeGreaterThan(-rack.halfWidth);
      expect(x + reach(index, 1), board.id).toBeLessThan(rack.halfWidth);
      expect(z - 1.1).toBeGreaterThan(rack.back); expect(z + 1.1).toBeLessThan(rack.front);
    }
  }
  for (const rows of [[], [1, 2], [0, 5], [2.5, 2.5], [6]]) expect(() => tubeRack({ ...board('tube-41'), rows })).toThrow();
});

it('draws marbles at least 35 px wide on the reference phone and hides none behind the row in front', () => {
  for (const board of TUBE_BOARDS) {
    const rack = tubeRack(board), camera = new PerspectiveCamera(20, 1, .1, 300);
    const points = [-rack.halfWidth, rack.halfWidth].flatMap(x => [{ x, y: RACK_DECK, z: rack.back }, { x, y: RACK_DECK, z: rack.front + .1 }]);
    rack.places.forEach(({ x, z }, i) => { for (const side of [-.8, 1.2]) points.push({ x: x + side, y: tubeTop(board, i), z: z - .74 }, { x: x + side, y: rimHeight(board, i) + .6, z }); });
    frameBoard(camera, 375, 690, points, new Vector3(0, 1.15, .65));
    const pixel = (x: number, y: number, z: number) => { const v = new Vector3(x, y, z).project(camera); return { x: (v.x + 1) * 187.5, y: (1 - v.y) * 345 }; };
    rack.places.forEach(({ x, z }, i) => {
      expect(pixel(x + RADIUS, 1.25, z).x - pixel(x - RADIUS, 1.25, z).x, board.id).toBeGreaterThan(35);
      const bottom = pixel(x, 1.25 - RADIUS * .87, z + RADIUS * .49).y;
      rack.places.forEach((front, j) => {
        if (front.z > z && Math.abs(front.x - x) < 1.3) expect(pixel(front.x, rimHeight(board, j), front.z - .74).y, `${board.id} ${i} behind ${j}`).toBeGreaterThan(bottom - 1);
      });
    });
  }
});

describe('a pour across the rack', () => {
  it('clears rims with the entire airborne marble on diagonal moves across the middle tube', () => {
    const source = board('tube-41'), rack = tubeRack(source);
    const from = rack.places[0]!, to = rack.places[4]!, middle = rack.places[2]!;
    const rim = rimHeight(source, 0), radius = RADIUS * 1.11, clearance = rim + RIM_CLEARANCE;
    const arc = arcHeight(Math.hypot(to.x - from.x, to.z - from.z));
    for (const fromY of [1.25, 4.31, 4.31 + .92]) for (const toY of [1.25, 4.31]) for (let step = 1; step < 200; step++) {
      const u = step / 200, across = rackFlightAcross(u);
      const x = from.x + (to.x - from.x) * across, z = from.z + (to.z - from.z) * across;
      const y = rackFlightY(fromY, toY, clearance, u, arc);
      expect(y).toBeLessThanOrEqual(clearance + arc + 1e-9);
      if (across === 0 || across === 1) continue;
      for (const at of [from, middle, to]) if (Math.hypot(x - at.x, z - at.z) <= .74 + radius) expect(y - radius).toBeGreaterThan(rim + .07);
    }
  });

  it('starts and ends in place without a jump, and rises to one peak', () => {
    for (const from of [1.25, 5.2]) {
      expect(rackFlightY(from, 2.27, 5.7, 0, .8)).toBeCloseTo(from, 9);
      expect(rackFlightY(from, 2.27, 5.7, 1, .8)).toBeCloseTo(2.27, 9);
      let peaked = false, last = from;
      for (let step = 1; step <= 400; step++) {
        const y = rackFlightY(from, 2.27, 5.7, step / 400, .8);
        expect(Math.abs(y - last)).toBeLessThan(.1);
        if (y < last - 1e-9) peaked = true; else if (peaked) expect(y).toBeLessThanOrEqual(last + 1e-9);
        last = y;
      }
    }
  });

  it('never lets one marble of a chain catch the one ahead of it', () => {
    // Boards share most of their distances and heights: each distinct pour is flown once.
    const pours = new Map<string, { id: string; distance: number; from: number; to: number }>();
    for (const board of TUBE_BOARDS) {
      const { places } = tubeRack(board);
      places.forEach((a, i) => places.forEach((b, j) => {
        const distance = Math.hypot(b.x - a.x, b.z - a.z), from = tubeContainer(board, i).capacity, to = tubeContainer(board, j).capacity;
        if (i !== j) pours.set([distance.toFixed(2), from, to].join(), { id: `${board.id} ${i}-${j}`, distance, from, to });
      }));
    }
    for (const { id, distance, from, to } of pours.values()) {
      const duration = flightSeconds(distance), gap = chainSeconds(distance);
      const clearance = .9 + Math.max(from, to) * TUBE_STEP + RIM_CLEARANCE;
      const at = (order: number, time: number) => {
        const u = Math.max(0, Math.min(1, (time - order * gap) / duration)), across = rackFlightAcross(u) * distance;
        return { across, y: rackFlightY(1.25 + (from - 1 - order) * TUBE_STEP + .92, 1.25 + order * TUBE_STEP, clearance, u, arcHeight(distance)) };
      };
      let nearest = Infinity;
      for (let order = 0; order + 1 < Math.min(from, to); order++) for (let time = order * gap; time < duration + (order + 1) * gap; time += 1 / 240) {
        const a = at(order, time), b = at(order + 1, time);
        nearest = Math.min(nearest, Math.hypot(a.across - b.across, a.y - b.y));
      }
      expect(nearest, id).toBeGreaterThan(RADIUS * 2 * .98);
    }
  });
});
