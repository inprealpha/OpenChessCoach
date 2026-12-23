import { describe, expect, it } from 'vitest';
import { habit, mistakeTrend, practiceDay, schedule, settle, worth, type GameCount, type Try } from '../src/second-chance.ts';

/** Noon on a day of January 2026, on this computer's clock. */
const noon = (day: number) => new Date(2026, 0, 1 + day, 12).getTime();
const four = (day: number) => new Date(2026, 0, 1 + day, 4).getTime();
const t = (day: number, sound: boolean, first = true): Try => ({ at: noon(day), sound, first });

describe('when a second chance comes back', () => {
  it('is new until it is tried', () => {
    expect(schedule([])).toEqual({ streak: 0, fixed: false, due: null });
  });
  it('comes back the next day after a wrong first try, even when it was then found', () => {
    expect(schedule([t(0, false), t(0, true, false)])).toEqual({ streak: 0, fixed: false, due: four(1) });
  });
  it('comes back later each time it is found at once, and is fixed after three in a row', () => {
    expect(schedule([t(0, true)]).due).toBe(four(3));
    expect(schedule([t(0, true), t(3, true)]).due).toBe(four(13));
    expect(schedule([t(0, true), t(3, true), t(13, true)])).toEqual({ streak: 3, fixed: true, due: null });
  });
  it('waits until tomorrow with an answer the Player has just read, and keeps the count', () => {
    const seen = (day: number): Try => ({ at: noon(day), sound: false, first: false, shown: true });
    expect(schedule([seen(0)])).toEqual({ streak: 0, fixed: false, due: four(1) });
    expect(schedule([seen(0), t(1, true)])).toEqual({ streak: 1, fixed: false, due: four(4) });
    // Read on the day it came back: not today. Read while it was away anyway: no change.
    expect(schedule([t(0, true), seen(3)])).toEqual({ streak: 1, fixed: false, due: four(4) });
    expect(schedule([t(0, true), seen(1)])).toEqual({ streak: 1, fixed: false, due: four(3) });
  });
  it('counts a late evening as the same day', () => {
    const late = new Date(2026, 0, 2, 1, 30).getTime();
    expect(practiceDay(late)).toBe(four(0));
    expect(schedule([{ at: late, first: true, sound: false }]).due).toBe(four(1));
  });
  it('puts tries from two devices in order, and counts one first try a day', () => {
    // Found at noon on one device, but missed that morning on another whose try arrives later.
    const morning = { ...t(0, false), at: noon(0) - 3_600_000 };
    expect(settle([t(0, true), morning])).toEqual([morning, t(0, true, false)]);
    expect(schedule(settle([t(0, true), morning]))).toEqual({ streak: 0, fixed: false, due: four(1) });
    expect(settle([t(3, true), t(0, true)])).toEqual([t(0, true), t(3, true)]);
  });
  it('starts over after a miss', () => {
    expect(schedule([t(0, true), t(3, true), t(13, false)])).toMatchObject({ streak: 0, fixed: false });
  });
});

it('prefers a smaller mistake the Player can learn from over a bigger one nobody finds', () => {
  expect(worth(0.3, 0.6)).toBeGreaterThan(worth(0.9, 0.12));
  expect(worth(0.4, null)).toBeCloseTo(0.2);
});

describe('the mistake rate', () => {
  /** Games of 30 decisions with these mistakes, repeated to fill twenty. */
  const twenty = (...mistakes: number[]): GameCount[] => Array.from({ length: 20 }, (_, i) => ({ decisions: 30, mistakes: mistakes[i % mistakes.length]! }));
  it('says nothing from a handful of games', () => {
    expect(mistakeTrend(twenty(3).slice(0, 4))).toBeNull();
    expect(mistakeTrend(twenty(3).slice(0, 5))).toMatchObject({ recent: { games: 5, per40: 4 }, before: null, change: null });
  });
  it('makes no comparison until both halves have twenty games', () => {
    expect(mistakeTrend([...twenty(3), ...twenty(1).slice(0, 19)])).toMatchObject({ before: null, change: null });
  });
  it('calls a difference chance could explain unclear', () => {
    expect(mistakeTrend([...twenty(0, 2, 5, 3), ...twenty(1, 6, 4, 1)])?.change).toBe('unclear');
  });
  it('names a real difference either way', () => {
    expect(mistakeTrend([...twenty(1, 2), ...twenty(4, 5)])?.change).toBe('fewer');
    expect(mistakeTrend([...twenty(4, 5), ...twenty(1, 2)])?.change).toBe('more');
  });
  it('survives players who never vary and games with nothing to decide', () => {
    expect(mistakeTrend([...twenty(2), ...twenty(2)])?.change).toBe('unclear');
    expect(mistakeTrend(Array.from({ length: 10 }, () => ({ decisions: 0, mistakes: 0 })))).toBeNull();
  });
});

it('says what to look for only from enough mistakes, when they show it', () => {
  expect(habit({ mistakes: 9, forcing: 9 })).toBeNull();
  expect(habit({ mistakes: 12, forcing: 3 })).toBeNull();
  expect(habit({ mistakes: 12, forcing: 6 })).toContain('In 6 of your last 12 mistakes');
});
