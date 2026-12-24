import { beforeEach, describe, expect, it } from 'vitest';
import { ScriptedBreaks } from 'playgama-consent/pretend';
import { BreakChoice, CHOICE_KEY, GRANT_KEY } from '../../src/breaks/choice';
import { FakeStorage } from './fake-storage';

const DAY = 24 * 60 * 60 * 1000;
let storage: FakeStorage, now: number;

/** One page: its own consent platform and choice over the browser's shared storage. */
function page(): { choice: BreakChoice; breaks: ScriptedBreaks } {
  const breaks = new ScriptedBreaks();
  return { breaks, choice: new BreakChoice(storage, breaks, () => now) };
}

beforeEach(() => { storage = new FakeStorage(); now = Date.UTC(2026, 11, 24); });

describe('two answers, both needed', () => {
  it('is off until the player says otherwise, and contacts nobody', () => {
    const { choice, breaks } = page();
    expect(choice.on).toBe(false);
    expect(choice.ask()).toBe(true);
    expect(choice.on).toBe(false);
    expect(breaks.confirms + breaks.requests.length).toBe(0);
  });

  it('asks once: an ignored question is a no', () => {
    expect(page().choice.ask()).toBe(true);
    expect(page().choice.ask()).toBe(false);
  });

  it('is on after both, and stays on after a reload', async () => {
    const { choice } = page();
    expect(await choice.allow()).toBe(true);
    expect(choice.on).toBe(true);
    expect(page().choice.on).toBe(true);
    expect(page().choice.ask()).toBe(false);
  });

  it.each(['refused', 'none'] as const)('is off when the consent window says %s', async reply => {
    const { choice, breaks } = page();
    breaks.reply = reply;
    expect(await choice.allow()).toBe(false);
    expect(choice.on).toBe(false);
    expect(page().choice.on).toBe(false);
  });

  it('is off after a reload inside the consent window', () => {
    const { choice, breaks } = page();
    breaks.reply = null;
    void choice.allow();
    expect(breaks.confirms).toBe(1);
    expect(page().choice.on).toBe(false);
  });

  it('is off when the player leaves the consent window', async () => {
    const { choice, breaks } = page();
    breaks.reply = null;
    const visit = new AbortController();
    const allowed = choice.allow(visit.signal);
    visit.abort();
    expect(await allowed).toBe(false);
    expect(page().choice.on).toBe(false);
  });

  it('never opens the consent window for a player already gone', async () => {
    const { choice } = page();
    expect(await choice.allow(AbortSignal.abort())).toBe(false);
    expect(choice.on).toBe(false);
  });

  it('withdraws at once and clears the platform', async () => {
    const { choice, breaks } = page();
    await choice.allow();
    choice.refuse();
    expect(choice.on).toBe(false);
    expect(breaks.forgets).toBe(1);
    expect(storage.items.has(GRANT_KEY)).toBe(false);
  });

  it('clears on a later visit what it could not clear at once', async () => {
    const first = page();
    await first.choice.allow();
    first.breaks.forget = () => Promise.resolve(false);
    first.choice.refuse();
    await Promise.resolve();
    const second = page();
    await second.choice.settle();
    expect(second.breaks.forgets).toBe(1);
    const third = page();
    await third.choice.settle();
    expect(third.breaks.forgets).toBe(0);
  });

  it('runs out 180 days after the first yes, however often it is said again', async () => {
    const { choice, breaks } = page();
    await choice.allow();
    now += 179 * DAY;
    expect(await choice.allow()).toBe(true);
    expect(breaks.confirms).toBe(1);
    now += DAY + 1;
    expect(choice.on).toBe(false);
    expect(page().choice.on).toBe(false);
  });
});

describe('other tabs', () => {
  it('turns every tab off when one withdraws', async () => {
    const here = page(), there = page();
    await here.choice.allow();
    expect(there.choice.on).toBe(true);
    there.choice.refuse();
    here.choice.check();
    expect(here.choice.on).toBe(false);
  });

  it('closes a consent window whose yes another tab took back', async () => {
    const here = page(), there = page();
    here.breaks.reply = null;
    const allowed = here.choice.allow();
    there.choice.refuse();
    here.choice.check();
    expect(await allowed).toBe(false);
    expect(page().choice.on).toBe(false);
  });

  it('does not let a late window answer undo another tab', async () => {
    const here = page(), there = page();
    here.breaks.reply = null;
    const allowed = here.choice.allow();
    there.choice.refuse();
    here.breaks.answer('granted');
    expect(await allowed).toBe(false);
    expect(page().choice.on).toBe(false);
  });
});

describe('storage that fails', () => {
  it.each(['full', 'dropping', 'blocked'] as const)('asks nothing and allows nothing when %s', async fault => {
    storage.fault = fault;
    const { choice } = page();
    expect(choice.ask()).toBe(false);
    expect(await choice.allow()).toBe(false);
    expect(choice.on).toBe(false);
  });

  it('does not take an answer that has run out for the one it could not keep', async () => {
    await page().choice.allow();
    now += 181 * DAY;
    storage.fault = 'dropping';
    expect(page().choice.ask()).toBe(false);
  });

  it('asks nothing without storage', async () => {
    const choice = new BreakChoice(null, new ScriptedBreaks());
    expect(choice.ask()).toBe(false);
    expect(await choice.allow()).toBe(false);
  });

  it.each([[CHOICE_KEY, 'full'], [CHOICE_KEY, 'dropping'], [GRANT_KEY, 'full'], [GRANT_KEY, 'dropping'], [GRANT_KEY, 'blocked']] as const)(
    'stays off when only %s is %s', async (key, fault) => {
      storage.fault = fault; storage.only = key;
      const { choice } = page();
      expect(await choice.allow()).toBe(false);
      expect(choice.on).toBe(false);
      storage.fault = null;
      expect(page().choice.on).toBe(false);
    });

  it.each(['full', 'dropping'] as const)('asks the platform again after a withdrawal that could not be written: %s', async fault => {
    const { choice, breaks } = page();
    await choice.allow();
    storage.fault = fault; storage.only = CHOICE_KEY;
    choice.refuse();
    expect(breaks.forgets).toBe(1);
    expect(await choice.allow(), 'nothing new can be kept').toBe(false);
    storage.fault = null;
    expect(page().choice.on).toBe(false);
    expect(await choice.allow()).toBe(true);
    expect(breaks.confirms).toBe(2);
  });

  it('never takes a yes from before for a new one', async () => {
    const { choice, breaks } = page();
    await choice.allow();
    storage.items.delete(GRANT_KEY);
    storage.fault = 'dropping'; storage.only = CHOICE_KEY;
    expect(await choice.allow()).toBe(false);
    expect(breaks.confirms).toBe(1);
  });

  it('withdraws in a browser that has become full', async () => {
    const { choice } = page();
    await choice.allow();
    storage.fault = 'full';
    choice.refuse();
    expect(choice.on).toBe(false);
    expect(page().choice.on).toBe(false);
  });
});
