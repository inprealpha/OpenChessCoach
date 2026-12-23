import { describe, expect, it } from 'vitest';
import { drawMove, FULL_STRENGTH, isRatedOpponent, nearestOpponent, nextOpponent, OPPONENT_RATINGS, opponentName, scoreFor, stockfishLevel, temperature, whyNextOpponent, type NextOpponent } from '../src/opponent.ts';

describe('the opponents of an Engine Game', () => {
  it('are named by their rating, and older games by their level', () => {
    expect(opponentName(1400)).toBe('about 1400');
    expect([1, 2, 3, FULL_STRENGTH].map(opponentName)).toEqual(['Beginner', 'Casual', 'Club', 'Strong']);
    expect(opponentName(1450)).toBeUndefined();
  });

  it('start from the one nearest to a rating, within the ratings on offer', () => {
    expect([150, 499, 501, 899, 901, 1500, 1701, 2700].map(nearestOpponent)).toEqual([400, 400, 600, 800, 1000, 1400, 1800, 2000]);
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

describe('the opponent offered next', () => {
  /** Games in order, such as '1000 +++-=': won, lost and drawn. */
  const after = (...played: string[]) =>
    played.flatMap((run) => {
      const [strength, games] = run.split(' ') as [string, string];
      return [...games].map((g) => ({ strength: Number(strength), score: ({ '+': 1, '-': -1, '=': 0 } as const)[g as '+'] }));
    }).reduce<NextOpponent | null>(nextOpponent, null);

  it('is one stronger after three more wins than losses, and one weaker after three more losses', () => {
    expect(after('1000 ++')).toEqual({ strength: 1000, ahead: 2 });
    expect(after('1000 +++')).toEqual({ strength: 1200, ahead: 0, from: 1000 });
    expect(after('1000 +=-++=+')).toMatchObject({ strength: 1200, from: 1000 });
    expect(after('1000 ---')).toMatchObject({ strength: 800, from: 1000 });
  });

  it('starts the count again after a move, and when the Player picks another strength', () => {
    expect(after('1000 +++', '1200 ++')).toEqual({ strength: 1200, ahead: 2 });
    expect(after('1000 +++', '1000 ++')).toEqual({ strength: 1000, ahead: 2 });
    expect(after('1000 ++', '1400 -')).toEqual({ strength: 1400, ahead: -1 });
  });

  it('stays within the ratings on offer, and full strength and the old levels change nothing', () => {
    expect(after('2000 +++')).toEqual({ strength: 2000, ahead: 0 });
    expect(after('800 ---')).toEqual({ strength: 600, ahead: 0, from: 800 });
    expect(after('400 ---')).toEqual({ strength: 400, ahead: 0 });
    expect(after('4 ---')).toBeNull();
    expect(after('1000 ++', '4 -', '2 -', '1000 +')).toMatchObject({ strength: 1200, from: 1000 });
  });

  it('says why only when the last game moved it', () => {
    expect(whyNextOpponent(after('1000 +++')!)).toBe('You won three more than you lost at 1000, so here is 1200.');
    expect(whyNextOpponent(after('1000 ---')!)).toBe('You lost three more than you won at 1000, so here is 800.');
    expect(whyNextOpponent(after('1000 +++', '1200 =')!)).toBeUndefined();
  });

  it('reads a result from the Player’s side', () => {
    expect([scoreFor('white', '1-0'), scoreFor('black', '1-0'), scoreFor('black', '0-1'), scoreFor('white', '1/2-1/2')]).toEqual([1, -1, 1, 0]);
  });
});

const CHANCES = new Map([['e7e5', 0.6], ['c7c5', 0.3], ['g7g5', 0.1]]);

describe('drawing a move', () => {
  it('plays each move as often as people do, the bad ones included', () => {
    const count: Record<string, number> = {};
    for (let i = 0; i < 1000; i++) {
      const uci = drawMove(CHANCES, 1, i / 1000)!;
      count[uci] = (count[uci] ?? 0) + 1;
    }
    for (const [uci, p] of CHANCES) expect(count[uci]! / 1000).toBeCloseTo(p, 2);
  });

  it('keeps closer to the likelier moves at higher ratings', () => {
    expect([800, 1300, 1600, 1900, 2000].map(temperature)).toEqual([1, 1, 0.9, 0.8, 0.8]);
    // The bad move's share falls from 10% to 6.6%.
    expect(drawMove(CHANCES, 1, 0.92)).toBe('g7g5');
    expect(drawMove(CHANCES, 0.8, 0.92)).toBe('c7c5');
  });

  it('has a move for every number in range, and none without chances', () => {
    expect(drawMove(CHANCES, 1, 0)).toBe('e7e5');
    expect(drawMove(CHANCES, 1, 1 - Number.EPSILON)).toBe('g7g5');
    expect(drawMove(new Map(), 1, 0.5)).toBeUndefined();
  });
});
