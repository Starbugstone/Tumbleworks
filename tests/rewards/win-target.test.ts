import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });

it('shows the load against its target, or the marbles left waiting where every win fills the belt', async () => {
  const { targetOf } = await import('../../src/rewards/win-sheet');
  expect(targetOf({ measure: 13, par: 14, limit: 15 })).toEqual({ kind: 'load', value: 13, par: 14 });
  expect(targetOf({ measure: 17, par: 18, limit: 14 })).toEqual({ kind: 'waiting', value: 3, par: 4 });
  expect(targetOf({ measure: 12, par: 18, limit: 14 })).toEqual({ kind: 'waiting', value: 0, par: 4 });
  expect(targetOf({ measure: 9, par: 10, limit: null })).toEqual({ kind: 'moves', value: 9, par: 10 });
  expect(targetOf({ measure: 9, par: undefined, limit: 15 })).toEqual({ kind: 'load', value: 9, par: undefined });
});
