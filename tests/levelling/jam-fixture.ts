import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { stateKey as loopStateKey } from '../../scripts/loop-author';
import { LoopRules } from '../../src/loop/rules';
import { settleLoop } from '../../src/loop/solver';
import type { LoopBoardDef } from '../../src/loop/types';
import { funnelStateKey, MachineRules } from '../../src/sim/rules';
import { settle } from '../../src/sim/solver';
import type { BoardDef } from '../../src/sim/types';

/** structuredClone for plain rule state, and only that: most of a jam search is copying positions. */
const copyPlain = (value: unknown): unknown => {
  if (typeof value !== 'object' || value === null) return value;
  if (Array.isArray(value)) return value.map(copyPlain);
  if (Object.getPrototypeOf(value) !== Object.prototype) throw new Error('Rule state is no longer plain data: use structuredClone here');
  const copy: Record<string, unknown> = {};
  for (const key in value) copy[key] = copyPlain((value as Record<string, unknown>)[key]);
  return copy;
};
const copyFaster = (): void => {
  beforeAll(() => { vi.stubGlobal('structuredClone', copyPlain); });
  afterAll(() => { vi.unstubAllGlobals(); });
};

type Machineish = { status: string; state: unknown; actions(): number[]; snapshot(): { status: string }; restore(value: unknown): void };
/**
 * With the jam check off, nothing within reach of a declared jam can still win. States are keyed the way the authoring
 * search keys them (marbles of one colour are interchangeable), so twelve-crate boards finish in seconds.
 */
const explore = <R extends Machineish>(make: () => R, act: (rules: R, choice: number) => boolean, proto: Record<'evaluateStatus', () => void>, won: (rules: R) => boolean, key: (rules: R) => string): { jams: number; live: number; dead: number } => {
  const rules = make();
  const probe = make();
  // Both players copy what they restore, so a state one has moved on from can be kept without copying it again.
  const reached = (player: R): { status: string } => player.state as { status: string };
  const seen = new Set<string>();
  const stack = [rules.snapshot()];
  let jams = 0;
  let live = 0;
  let dead = 0;
  while (stack.length) {
    const here = stack.pop()!;
    rules.restore(here);
    const id = `${rules.status}|${key(rules)}`;
    if (seen.has(id)) continue;
    seen.add(id);
    if (rules.status === 'won') continue;
    if (rules.status === 'jammed') {
      jams += 1;
      const spy = vi.spyOn(proto, 'evaluateStatus').mockImplementation(() => undefined);
      const opened = { ...here, status: 'playing' };
      const inner = new Set<string>();
      const frontier = [opened];
      while (frontier.length && inner.size < 150) {
        const at = frontier.pop()!;
        probe.restore(at);
        const atKey = key(probe);
        if (inner.has(atKey)) continue;
        inner.add(atKey);
        if (won(probe)) { live += 1; break; }
        for (const choice of probe.actions()) {
          probe.restore(at);
          if (act(probe, choice)) frontier.push(reached(probe));
        }
      }
      spy.mockRestore();
      continue;
    }
    let moved = false;
    for (const choice of rules.actions()) {
      rules.restore(here);
      if (act(rules, choice)) { moved = true; stack.push(reached(rules)); }
    }
    if (!moved) dead += 1;
  }
  return { jams, live, dead };
};

/** Split over several files so that vitest searches the boards side by side. */
export function funnelJamsAreDead(boards: readonly BoardDef[]): void {
  copyFaster();
  it.each(boards)('$id', (board) => {
    const result = explore(() => new MachineRules(board) as unknown as Machineish & MachineRules, (rules, choice) => { if (!rules.release(choice).ok) return false; settle(rules); return true; }, MachineRules.prototype as unknown as Record<'evaluateStatus', () => void>, (rules) => rules.state.marbles.every((marble) => marble.status === 'in-box'), (rules) => funnelStateKey(rules));
    expect(result.live).toBe(0);
    expect(result.dead).toBe(0);
  }, 60_000);
}
export function loopJamsAreDead(boards: readonly LoopBoardDef[]): void {
  copyFaster();
  it.each(boards)('$id', (board) => {
    const result = explore(() => new LoopRules(board) as unknown as Machineish & LoopRules, (rules, choice) => { if (!rules.tap(choice).ok) return false; settleLoop(rules); return true; }, LoopRules.prototype as unknown as Record<'evaluateStatus', () => void>, (rules) => rules.state.lanes.every((queue) => queue.length === 0), (rules) => loopStateKey(rules));
    expect(result.live).toBe(0);
  }, 60_000);
}
