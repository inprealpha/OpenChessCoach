import { describe, expect, it } from 'vitest';
import { FULL_STRENGTH, isRatedOpponent, nearestOpponent, OPPONENT_RATINGS, opponentName, stockfishLevel } from '../src/opponent.ts';

describe('the opponents of an Engine Game', () => {
  it('are named by their rating, and older games by their level', () => {
    expect(opponentName(1400)).toBe('about 1400');
    expect([1, 2, 3, FULL_STRENGTH].map(opponentName)).toEqual(['Beginner', 'Casual', 'Club', 'Strong']);
    expect(opponentName(1450)).toBeUndefined();
  });

  it('start from the one nearest to a rating, within the ratings on offer', () => {
    expect([300, 899, 901, 1500, 1701, 2700].map(nearestOpponent)).toEqual([800, 800, 1000, 1400, 1800, 2000]);
  });

  it('each have a Stockfish setting, never weaker than the one below', () => {
    const levels = OPPONENT_RATINGS.map(stockfishLevel);
    for (const [i, level] of levels.entries()) {
      const below = levels[i - 1];
      if (below) expect(level.skill > below.skill || (level.skill === below.skill && level.slip < below.slip)).toBe(true);
    }
    expect(stockfishLevel(FULL_STRENGTH)).toMatchObject({ skill: 20, slip: 0 });
    expect([1, 2, 3, FULL_STRENGTH].some(isRatedOpponent)).toBe(false);
  });
});
