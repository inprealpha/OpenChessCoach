import { expect, it } from 'vitest';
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

it('ties a position to the evening it was last here', () => {
  const last = (days: number, found: boolean, today: boolean) => lastTime({ days, found }, today, now);
  expect(last(4, false, true)).toBe('On Wednesday you didn’t find this one. Now you did.');
  expect(last(1, false, false)).toBe('You didn’t find this one yesterday either.');
  expect(last(4, true, true)).toBe('You found this one on Wednesday too.');
  expect(last(4, true, false)).toBe('You found this one on Wednesday, but not today.');
});

it('names a game against the Engine by its day', () => {
  const at = (day: number, hour = 20) => new Date(2026, 11, day, hour).toISOString();
  expect(fromGame({ opponent: 'marta_k', opening: 'Pirc Defense' }, now)).toBe('From your game against marta_k, Pirc Defense.');
  expect(fromGame({ opponent: 'Engine (about 1600)', opening: '', playedHere: at(23) }, now)).toBe('From the game you played here on Wednesday.');
  expect(fromGame({ opponent: 'Engine (about 1600)', opening: 'Pirc Defense', playedHere: at(27, 9) }, now)).toBe('From the game you played here today, Pirc Defense.');
});
