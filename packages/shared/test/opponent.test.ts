import { describe, expect, it } from 'vitest';
import { besideYou, drawMove, FULL_STRENGTH, isRatedOpponent, nearestOpponent, OPPONENT_RATINGS, opponentName, scoreFor, stockfishLevel, temperature, whyNextOpponent } from '../src/opponent.ts';

describe('the opponents of an Engine Game', () => {
  it('are named by their rating, and older games by their level', () => {
    expect(opponentName(1400, 'lichess')).toBe('about 1400');
    expect([1, 2, 3, FULL_STRENGTH].map((s) => opponentName(s, 'chess_rapid'))).toEqual(['Beginner', 'Casual', 'Club', 'Strong']);
    expect(opponentName(1450, 'lichess')).toBeUndefined();
  });

  it('are named in the numbers of the site the Player plays on, each its own', () => {
    expect(OPPONENT_RATINGS.map((r) => opponentName(r, 'chess_rapid'))).toEqual(
      ['under 100', 'about 200', 'about 550', 'about 750', 'about 950', 'about 1200', 'about 1500', 'about 1700', 'about 1900']);
    expect(OPPONENT_RATINGS.map((r) => opponentName(r, 'chess_blitz'))).toEqual(
      ['under 100', 'about 100', 'about 300', 'about 450', 'about 650', 'about 950', 'about 1250', 'about 1550', 'about 1900']);
    expect(whyNextOpponent({ strength: 400, from: 600 }, 'chess_rapid')).toBe('Under 100 should be a more even game for you than 200.');
  });

  it('start from the one nearest to a rating, within the ratings on offer', () => {
    expect([150, 499, 501, 899, 901, 1500, 1701, 2700].map(nearestOpponent)).toEqual([400, 400, 600, 800, 1000, 1400, 1800, 2000]);
  });

  it('are told by how strong they are beside the Player, in words', () => {
    expect([400, 600, 800, 1000, 1200].map((strength) => besideYou(864, strength))).toEqual(
      ['Much weaker than you.', 'A little weaker than you.', 'About as strong as you.', 'A little stronger than you.', 'Much stronger than you.']);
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

it('reads a result from the Player’s side', () => {
  expect([scoreFor('white', '1-0'), scoreFor('black', '1-0'), scoreFor('black', '0-1'), scoreFor('white', '1/2-1/2')]).toEqual([1, -1, 1, 0]);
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
