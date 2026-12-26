import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { CAMPAIGN } from '../../src/campaign';
import { SWITCH_BOARDS } from '../../src/switch/boards';
import { FakeStorage } from '../breaks/fake-storage';

const KEY = 'tumbleworks.progress.v1', TRIALS = SWITCH_BOARDS.map((board) => board.id);
let storage: FakeStorage;
beforeEach(() => { storage = new FakeStorage(); vi.stubGlobal('localStorage', storage); vi.resetModules(); });
afterEach(() => vi.unstubAllGlobals());
const saved = (): Record<string, unknown> => JSON.parse(storage.items.get(KEY)!) as Record<string, unknown>;

/** Everything a village, the jar, its finishes and the gold trail are worked out from. */
async function worth() {
  const { completedLevels, goldTotal, currentLevel, pouredGold } = await import('../../src/progress');
  const { worldProgress } = await import('../../src/world/progression');
  const { earnedProjects, projectState, WORKSHOP_PROJECTS } = await import('../../src/world/workshop-projects');
  const { TRIMS, trimFor } = await import('../../src/rewards/trims');
  const completed = new Set(completedLevels()), progress = worldProgress(CAMPAIGN, completed), gold = goldTotal(CAMPAIGN.map((level) => level.id));
  return { gold, trim: trimFor(gold).id, open: TRIMS.filter((trim) => trim.at <= gold).length, progress, projects: earnedProjects(completed).map((project) => project.id),
    gates: WORKSHOP_PROJECTS.map((project) => projectState(project, progress, completed).status), current: currentLevel(), poured: pouredGold() };
}

it('keeps the trial IDs out of the campaign, the projects and the gold targets', async () => {
  const { WORKSHOP_LEVELS } = await import('../../src/workshop');
  const { targetFor } = await import('../../src/rewards/gold');
  for (const id of TRIALS) {
    expect([...CAMPAIGN, ...WORKSHOP_LEVELS].some((level) => level.id === id)).toBe(false);
    expect(targetFor(id)).toBeUndefined();
  }
});

it.each([['an empty save', 0], ['half a campaign', 150], ['one level short of the whole campaign', CAMPAIGN.length - 1]])('counts three perfect trials for nothing over %s', async (_, count) => {
  const completed = CAMPAIGN.slice(0, count).map((level) => level.id);
  const before = { completed, muted: false, current: CAMPAIGN[count]!.id, best: Object.fromEntries(completed.map((id, index) => [id, (index % 3) + 1])), poured: 12, trim: 'gold', future: { kept: true } };
  storage.setItem(KEY, JSON.stringify(before));
  const plain = await worth();
  const { markCompleted, goldFor } = await import('../../src/progress');
  for (const id of TRIALS) markCompleted(id, 3);
  expect(TRIALS.map((id) => goldFor(id))).toEqual([3, 3, 3]);
  expect(await worth()).toEqual(plain);
  // Every byte that was there is still there; the trials only add their own IDs at the end.
  expect(saved()).toEqual({ ...before, completed: [...completed, ...TRIALS], best: { ...before.best, ...Object.fromEntries(TRIALS.map((id) => [id, 3])) } });
});

it('leaves a save that a version without the trials loads and keeps', async () => {
  storage.setItem(KEY, JSON.stringify({ completed: ['board-1', ...TRIALS], muted: true, current: 'loop-1', best: { 'board-1': 2, 'switch-2': 3 } }));
  // That version reads the same file and knows none of the three IDs: they are only strings it never asks about.
  const { isCompleted, goldFor, goldTotal, markCompleted } = await import('../../src/progress');
  expect(isCompleted('board-1')).toBe(true);
  expect(goldTotal(CAMPAIGN.map((level) => level.id))).toBe(2);
  markCompleted('loop-1', 3);
  expect(goldFor('switch-2')).toBe(3);
  expect(saved()['completed']).toEqual(['board-1', ...TRIALS, 'loop-1']);
});
