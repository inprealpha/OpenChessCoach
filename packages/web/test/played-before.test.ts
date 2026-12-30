import { describe, expect, it } from 'vitest';
import type { Ending } from '@chess-coach/shared/second-chance';
import { fromGame, lastTime, leftAgainSays, playedBefore } from '../src/lib/played-before.ts';

// A Sunday evening.
const now = new Date(2026, 11, 27, 20).getTime();
const said = (days: number, found = false, place?: string, at = now) => playedBefore({ days, found }, place, at);

it('names the last day on which the same move failed', () => {
  expect(said(1)).toBe('You played this yesterday too.');
  expect(said(5, false, 'game')).toBe('You played this in the game and on Tuesday too.');
  // The weekday a week ago is today's.
  expect(said(7)).toBe('You played this on 20 December too.');
  // After midnight it is still the evening before.
  expect(said(5, false, undefined, new Date(2026, 11, 28, 1).getTime())).toBe('You played this on Tuesday too.');
});

it('says that they found a better move then, and not which', () => {
  expect(said(4, true, 'Lesson')).toBe('You played this in the Lesson and on Wednesday, then found a better move.');
});

it('counts what came back this week', () => {
  expect(leftAgainSays(2)).toBe('You’ve left something to be taken twice in practice this week.');
  expect(leftAgainSays(3)).toBe('You’ve left something to be taken 3 times in practice this week.');
});

describe('what ties a position to the evening it was last here', () => {
  const last = (days: number, then: Ending, today: Ending) => lastTime({ days, then, now: today }, now);
  it('says that they were shown it, and whether they found it now', () => {
    expect(last(4, 'shown', 'found')).toBe('On Wednesday you were shown this one. Now you found it.');
    expect(last(1, 'shown', 'later')).toBe('Yesterday you were shown this one. Now you found it.');
    expect(last(4, 'shown', 'shown')).toBe('You were shown this one on Wednesday too.');
  });
  it('doesn’t call it shown when they only read about it, or left it', () => {
    expect(last(4, 'seen', 'found')).toBe('On Wednesday you read about this one. Now you found it.');
    expect(last(4, 'seen', 'shown')).toBe('You read about this one on Wednesday.');
    expect(last(4, 'left', 'found')).toBe('On Wednesday you left this one open. Now you found it.');
  });
  it('says no more of a day than it was', () => {
    expect(last(4, 'found', 'found')).toBe('You found this one on Wednesday too.');
    expect(last(4, 'found', 'later')).toBe('You found this one at once on Wednesday, but not today.');
    expect(last(4, 'later', 'found')).toBe('On Wednesday you needed more than one try here. Now you found it at once.');
    expect(last(4, 'later', 'later')).toBe('On Wednesday you found this one after a wrong try too.');
    expect(last(4, 'later', 'shown')).toBe('On Wednesday you found this one after a wrong try.');
  });
});

it('names a game against the Engine by its day', () => {
  const at = (day: number, hour = 20) => new Date(2026, 11, day, hour).toISOString();
  expect(fromGame({ opponent: 'marta_k', opening: 'Pirc Defense' }, now)).toBe('From your game against marta_k, Pirc Defense.');
  expect(fromGame({ opponent: 'Engine (about 1600)', opening: '', playedHere: at(23) }, now)).toBe('From the game you played here on Wednesday.');
  expect(fromGame({ opponent: 'Engine (about 1600)', opening: 'Pirc Defense', playedHere: at(27, 9) }, now)).toBe('From the game you played here today, Pirc Defense.');
});
