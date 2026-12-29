import { expect, it } from 'vitest';
import { leftAgainSays, playedBefore } from '../src/lib/played-before.ts';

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
