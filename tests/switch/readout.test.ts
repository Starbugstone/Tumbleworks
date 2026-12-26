import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Color } from '../../src/sim/types';
import { SwitchRuntime } from '../../src/gameplays/switch';
import { patternName } from '../../src/i18n';
import { setLocale } from '../../src/preferences';
import { SWITCH_BOARDS } from '../../src/switch/boards';
import { FORKS, type Program } from '../../src/switch/rules';
import { openSwitch } from '../fixtures/switch-stage';

beforeEach(() => { setLocale('en'); SwitchRuntime.shown.clear(); });
afterEach(() => vi.unstubAllGlobals());

const WAYS = ['L', 'l', 'r', 'R'] as const;
const every = WAYS.flatMap((a) => WAYS.flatMap((b) => WAYS.flatMap((c) => WAYS.map((d): Program => [a, b, c, d]))));
const PLACES = ['top', 'left', 'right', 'bottom'];

it('says of every lost group only what the ring and the line show, and says each sentence on screen once', () => {
  const onScreen: string[] = [], said = { top: new Set<string>(), line: new Set<string>() };
  let upstream = 0;
  for (const { id } of SWITCH_BOARDS) {
    const { runtime, set } = openSwitch(id), { machine, board } = runtime;
    for (const program of every.filter((each) => board.pinned.every((fork) => each[fork] === board.solution[fork]))) {
      if (program.join('') === board.solution.join('')) continue;
      set(program);
      runtime.activate('plunger');
      while (machine.phase === 'run') for (const event of runtime.step()) if (event.text) onScreen.push(event.text);
      const { group, fork } = machine.mark!, color: Color = board.colors[board.delivery[group]!], intro = `${patternName(color)} group, ${PLACES[fork]} fork. `;
      expect(runtime.readout.startsWith(intro), `${runtime.readout} after ${program.join('')}`).toBe(true);
      said[fork === 0 ? 'top' : 'line'].add(runtime.readout.slice(intro.length));
      const wrong = FORKS.filter((each) => program[each] !== board.solution[each]), way = machine.plan.routes[group]!.passes.map((pass) => pass.fork);
      const until = way.slice(0, way.indexOf(fork) + 1);
      expect(until.some((each) => wrong.includes(each)), `what it says is true after ${program.join('')}`).toBe(true);
      if (!wrong.includes(fork)) { upstream++; expect(fork, 'only the top fork is ever named for certain').not.toBe(0); }
    }
    runtime.dispose();
  }
  expect(upstream, 'mistakes further up are among them').toBeGreaterThan(0);
  // One sentence each, whether or not the ringed fork is itself wrong: a difference would give the answer away.
  expect([...said.top]).toEqual(['Lost here: the mistake is at this fork.']);
  expect([...said.line]).toEqual(['Lost here: the mistake is at this fork or further up the white line.']);
  expect(onScreen.sort()).toEqual([...said.top, ...said.line].sort());
});

it('follows the player from the first look to the win, in both languages', () => {
  const { runtime, run, solve } = openSwitch('switch-2');
  const reads = (english: string, french: string) => { expect(runtime.readout).toBe(english); setLocale('fr'); expect(runtime.readout).toBe(french); setLocale('en'); };
  const before = () => reads('Set the forks, then start the marbles.', 'Réglez les aiguillages, puis lancez les billes.');
  before();
  runtime.activate('plunger');
  reads('Each group must reach the jar with its pattern.', 'Chaque groupe doit atteindre le bocal à son motif.');
  run(260);
  expect(runtime.machine.phase, 'the run has gone back and the mistake is still on show').toBe('set');
  reads('Heart group, bottom fork. Lost here: the mistake is at this fork or further up the white line.', 'Groupe Cœur, aiguillage du bas. Perdu ici : l’erreur est à cet aiguillage ou plus haut sur la ligne blanche.');
  runtime.activate('fork3');
  before();
  runtime.activate('plunger');
  run(260);
  expect(runtime.machine.mark).not.toBeNull();
  runtime.undo();
  before();
  solve();
  runtime.activate('plunger');
  run(runtime.machine.plan.end + 5);
  expect(runtime.status).toBe('won');
  expect(runtime.readout, 'the win sheet speaks').toBe('');
  runtime.dispose();
});
