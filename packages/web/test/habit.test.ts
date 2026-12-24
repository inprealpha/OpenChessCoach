import { describe, expect, it } from 'vitest';
import { habitCount, practisesHabit } from '../src/lib/habit.ts';

describe('the count of what was left to take', () => {
  it('says how many of the mistakes, in plain words', () => {
    expect(habitCount(1, 1)).toBe('Your mistake left something to take.');
    expect(habitCount(2, 5)).toBe('2 of your 5 mistakes left something to take.');
    expect(habitCount(2, 2)).toBe('Both of your mistakes left something to take.');
    expect(habitCount(3, 3)).toBe('All 3 of your mistakes left something to take.');
  });

  it('points at the key moments listed above it', () => {
    expect(habitCount(1, 1, true)).toBe('It left something to take.');
    expect(habitCount(2, 3, true)).toBe('2 of these 3 left something to take.');
    expect(habitCount(2, 2, true)).toBe('Both left something to take.');
  });

  it('says nothing about none, as some are missed', () => {
    expect(habitCount(0, 3)).toBe('');
    expect(habitCount(0, 0)).toBe('');
  });
});

it('is for Players below 1400, by their rating or else by the level they chose', () => {
  expect(practisesHabit(1399, 'club')).toBe(true);
  expect(practisesHabit(1400, 'beginner')).toBe(false);
  expect(practisesHabit(null, 'casual')).toBe(true);
  expect(practisesHabit(null, 'club')).toBe(false);
});
