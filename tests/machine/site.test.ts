import { beforeAll, expect, it } from 'vitest';
import { initPhysics } from '../../src/machine/machine';
import { BOARDS } from '../../src/sim/boards';
import { machineTrace } from '../fixtures/machine-trace';
import { FUNNEL_WITNESSES } from '../witnesses';

beforeAll(initPhysics);

/** Recorded on the machine as it was before Relay could give it another shape. A saved replay depends on every bit of these. */
const RECORDED: Readonly<Record<string, string>> = {
  'board-1': 'e64987c4',
  'board-6': '603443af',
  'board-46': '33b88fc9',
  'board-200': '95888435',
  'board-202': 'a023e77d',
  'board-99': '98bef0d3',
  'board-76': '43169d38',
  'board-89': '22b4638d',
};

it.each(Object.entries(RECORDED))('plays %s bit for bit as it did before the machine could stand in another toy', (id, recorded) => {
  expect(machineTrace(BOARDS.find((board) => board.id === id)!, FUNNEL_WITNESSES[id] ?? 'ABCABCABC')).toBe(recorded);
}, 20_000);
