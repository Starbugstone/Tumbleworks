import { describe, expect, it } from 'vitest';
import { FIRST_STOP, GAP_MS, LAST_KEY, Pace } from '../../src/breaks/pace';
import { FakeStorage } from './fake-storage';

describe('how often a stop may offer a break', () => {
  it('leaves the first three stops alone', () => {
    const pace = new Pace(new FakeStorage(), false);
    expect([0, 1, 2, 3, 40].map(stop => pace.past(stop))).toEqual([false, false, false, true, true]);
    expect(FIRST_STOP).toBe(3);
  });

  it('keeps the tutorial stop free for testers too', () => {
    const pace = new Pace(new FakeStorage(), true);
    expect([0, 1].map(stop => pace.past(stop))).toEqual([false, true]);
    expect([pace.due(), pace.due()]).toEqual([true, true]);
  });

  it('passes a stop between two offers', () => {
    const pace = new Pace(new FakeStorage(), false, () => GAP_MS * 9);
    expect([1, 2, 3, 4].map(() => pace.due())).toEqual([false, true, false, true]);
  });

  it('waits ten minutes after a break, across a reload', () => {
    const storage = new FakeStorage();
    let now = GAP_MS * 9;
    const visit = (): Pace => { const pace = new Pace(storage, false, () => now); pace.due(); return pace; };
    expect(visit().begin()).toBe(true);
    now += GAP_MS - 1;
    expect(visit().due()).toBe(false);
    now += 1;
    expect(visit().due()).toBe(true);
  });

  it('runs out even after a clock that was set ahead', () => {
    const storage = new FakeStorage();
    let now = GAP_MS * 9;
    storage.setItem(LAST_KEY, String(now * 1000));
    const pace = new Pace(storage, false, () => now);
    pace.due();
    expect(pace.due()).toBe(false);
    now += GAP_MS;
    expect(pace.due()).toBe(true);
  });

  it('offers nothing more this visit after "Not now"', () => {
    const pace = new Pace(new FakeStorage(), false, () => GAP_MS * 9);
    pace.due(); pace.decline();
    expect([1, 2, 3, 4].map(() => pace.due())).toEqual([false, false, false, false]);
  });

  it('holds "Not now" for testers too', () => {
    const pace = new Pace(new FakeStorage(), true);
    pace.decline();
    expect(pace.due()).toBe(false);
  });

  it('lets only one of two waiting offers begin', () => {
    const storage = new FakeStorage(), here = new Pace(storage, false), there = new Pace(storage, false);
    expect([here.begin(), there.begin()]).toEqual([true, false]);
  });

  it.each(['full', 'dropping', 'blocked'] as const)('never begins a break it cannot count: storage %s', fault => {
    const storage = new FakeStorage(); storage.fault = fault;
    expect(new Pace(storage, false).begin()).toBe(false);
    expect(new Pace(null, false).begin()).toBe(false);
  });
});
