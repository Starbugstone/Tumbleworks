import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CAMPAIGN } from '../../src/campaign';
import { enterStop, worldProgress } from '../../src/world/progression';
import { WORKSHOP_PROJECTS } from '../../src/world/workshop-projects';
import { TRIMS, trimFor } from '../../src/rewards/trims';
import old from '../fixtures/save-240-levels.json';

/** `old` is the campaign and film keys of e6922d3, written out: nothing here is derived from today's play order. */
const SAVE = 'tumbleworks.progress.v1', FILMS = 'tumbleworks.valley.v1';
const campaign = CAMPAIGN.map(level => level.id);
let entries: Map<string, string>;
const load = async (progress?: unknown, films?: unknown) => {
  if (progress !== undefined) entries.set(SAVE, JSON.stringify(progress));
  if (films !== undefined) entries.set(FILMS, JSON.stringify(films));
  return { save: await import('../../src/progress'), film: await import('../../src/world/film-progress') };
};
const saved = (key: string): Record<string, unknown> => JSON.parse(entries.get(key)!) as Record<string, unknown>;

beforeEach(() => {
  vi.resetModules(); entries = new Map();
  vi.stubGlobal('localStorage', { getItem: (key: string) => entries.get(key) ?? null, setItem: (key: string, value: string) => entries.set(key, value) });
});
afterEach(() => { vi.unstubAllGlobals(); });

describe('a save from the 240-level campaign', () => {
  it('meets the same levels and the same film keys, with new rounds only after them', () => {
    expect(campaign.slice(0, 240)).toEqual(old.campaign);
    expect(worldProgress(CAMPAIGN, new Set()).chapters.slice(0, 8).map(chapter => chapter.key)).toEqual(old.filmKeys);
    expect(campaign.length).toBeGreaterThan(240);
    expect(campaign.slice(240).filter(id => WORKSHOP_PROJECTS.some(project => project.id === id))).toEqual([]);
  });

  it('opens the next island at once, with no film backlog and no gold it did not earn', async () => {
    const { save, film } = await load({ completed: old.campaign, muted: true });
    const progress = worldProgress(CAMPAIGN, new Set(save.completedLevels()));
    film.initializeValley(progress.chapters);
    expect(progress.frontier).toBe(80);
    expect(progress.chapters[8]).toMatchObject({ available: true, complete: false });
    expect(enterStop(progress.stops[80]!, new Set(save.completedLevels()))).toEqual({ index: 240, replay: false });
    expect(saved(FILMS)['seen']).toEqual(old.filmKeys);
    expect(progress.chapters.filter(chapter => chapter.complete && !film.filmSeen(chapter.key))).toEqual([]);
    expect(save.goldTotal(campaign)).toBe(240);
  });

  it('keeps one genuinely pending film pending', async () => {
    const { save, film } = await load({ completed: old.campaign, muted: false }, { seen: old.filmKeys.slice(0, 7), chapter: 7 });
    const chapters = worldProgress(CAMPAIGN, new Set(save.completedLevels())).chapters;
    film.initializeValley(chapters);
    expect(chapters.filter(chapter => chapter.complete && !film.filmSeen(chapter.key)).map(chapter => chapter.index)).toEqual([7]);
    film.markFilmSeen(old.filmKeys[7]!);
    expect(saved(FILMS)['seen']).toEqual(old.filmKeys);
  });

  it.each([238, 239])('with %i wins finishes stop 80 before the new island opens', async wins => {
    const { save } = await load({ completed: old.campaign.slice(0, wins), muted: false });
    const at = () => worldProgress(CAMPAIGN, new Set(save.completedLevels()));
    expect(at().chapters[8]!.available).toBe(false);
    for (let index = wins; index < 240; index++) {
      expect(enterStop(at().stops[79]!, new Set(save.completedLevels()))).toEqual({ index, replay: false });
      save.markCompleted(campaign[index]!);
    }
    expect(at().stops[80]!.status).toBe('available');
    expect(at().stops[81]!.status).toBe('locked');
  });

  it('is not moved on by Workshop wins, retired levels, repeats or IDs from another version', async () => {
    const extra = [...WORKSHOP_PROJECTS.map(project => project.id), 'tray-1', 'connected-4', 'board-9999', old.campaign[0]!];
    const { save } = await load({ completed: [...old.campaign.slice(0, 200), ...extra], muted: false, best: { 'tray-1': 3, 'board-210': 3 } });
    const progress = worldProgress(CAMPAIGN, new Set(save.completedLevels()));
    expect(progress.frontier).toBe(66);
    expect(progress.stops.slice(67).every(stop => stop.status === 'locked')).toBe(true);
    expect(save.goldTotal(campaign)).toBe(200);
    save.markCompleted(old.campaign[200]!, 2);
    expect(saved(SAVE)['completed']).toEqual([...old.campaign.slice(0, 200), ...extra, old.campaign[200]]);
    expect(saved(SAVE)['best']).toEqual({ 'tray-1': 3, 'board-210': 3, [old.campaign[200]!]: 2 });
  });

  it('keeps its finishes, its choice and its jar: a perfect 720 stays 720', async () => {
    const best = Object.fromEntries(old.campaign.map(id => [id, 3]));
    const { save } = await load({ completed: old.campaign, best, muted: false, trim: 'rose', poured: 720, looked: 720 });
    const gold = save.goldTotal(campaign);
    expect(gold).toBe(720);
    expect(trimFor(gold, save.chosenTrim()).id).toBe('rose');
    expect(TRIMS.every(trim => trim.at <= 620)).toBe(true);
    expect([save.pouredGold(), save.lookedGold()]).toEqual([720, 720]);
    save.markCompleted(campaign[240]!, 3);
    expect(save.goldTotal(campaign)).toBe(723);
    expect(saved(SAVE)).toMatchObject({ trim: 'rose', poured: 720, looked: 720 });
  });

  it('survives a trip through the old game and back', async () => {
    const more = campaign.slice(240, 250);
    const { save } = await load(
      { completed: [...old.campaign, ...more], best: { [more[0]!]: 3, [more[1]!]: 2 }, muted: false, trim: 'midnight' },
      { seen: [...old.filmKeys, 'valley:later:later'], chapter: 8 });
    // The old build knows only its own levels; it plays one and changes the sound.
    expect(save.goldTotal(old.campaign)).toBe(240);
    save.markCompleted(old.campaign[5]!, 3);
    save.setMuted(true);
    vi.resetModules();
    const back = await load();
    expect(worldProgress(CAMPAIGN, new Set(back.save.completedLevels())).frontier).toBe(83);
    expect(back.save.goldTotal(campaign)).toBe(240 + 2 + 10 + 2 + 1);
    expect(back.save.chosenTrim()).toBe('midnight');
    expect(back.film.filmSeen('valley:later:later')).toBe(true);
  });
});
