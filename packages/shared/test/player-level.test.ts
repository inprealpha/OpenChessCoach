import { describe, expect, it } from 'vitest';
import { whyNextOpponent } from '../src/opponent.ts';
import { offeredOpponent, READ_AT, readLevel, type LevelGame, type LevelRecord } from '../src/player-level.ts';

/** The moves of a game by somebody of this level: likeliest there, and less likely the further away, as Maia-3 finds real games. */
const movesOf = (level: number) => READ_AT.map((at) => -60 - ((at - level) / 100) ** 2 / 4);
const record = (start: number, games: LevelGame[] = [], linked = false): LevelRecord => ({ start, linked, games });
/** Games at one strength, such as '+-=': won, lost and drawn. */
const results = (strength: number, played: string, level?: number): LevelGame[] =>
  [...played].map((g) => ({ strength, score: ({ '+': 1, '-': -1, '=': 0 } as const)[g as '+'], ...(level ? { moves: movesOf(level) } : {}) }));

describe('the Player’s level', () => {
  it('is the first guess before the first game', () => {
    expect(readLevel(record(1200))).toBe(1200);
    expect(offeredOpponent(record(1090))).toEqual({ strength: 1000 });
  });

  it('comes near to the level of the moves after two games, from a wrong pick too', () => {
    for (const level of [600, 1000, 1600]) {
      for (const pick of [800, 1200, 1600]) expect(Math.abs(readLevel(record(pick, results(level, '+-', level))) - level), `${level} picked as ${pick}`).toBeLessThan(120);
    }
  });

  it('follows the results where they go on saying something else than the moves', () => {
    const moves = readLevel(record(1200, results(1200, '+-', 1200)));
    expect(readLevel(record(1200, results(1200, '++++++++++', 1200)))).toBeGreaterThan(moves + 150);
  });

  it('goes by the results alone where Maia-3 has read nothing', () => {
    expect(readLevel(record(1200, results(1200, '---')))).toBeLessThan(1000);
    expect(readLevel(record(1200, results(1200, '+-+-')))).toBeCloseTo(1200, -2);
  });

  it('trusts a linked rating more than a picked level', () => {
    const games = results(1200, '--', 800);
    expect(readLevel(record(1200, games, true))).toBeGreaterThan(readLevel(record(1200, games)) + 50);
  });

  it('forgets games long past', () => {
    expect(readLevel(record(1200, [...results(800, '-'.repeat(30)), ...results(1200, '+-'.repeat(10))]))).toBe(readLevel(record(1200, results(1200, '+-'.repeat(10)))));
  });
});

describe('the opponent offered next', () => {
  it('stays until the level is well away from it, and then says why', () => {
    expect(offeredOpponent(record(1200, results(1200, '+-', 1150)))).toEqual({ strength: 1200 });
    const next = offeredOpponent(record(1200, results(1200, '--', 700)));
    expect(next).toEqual({ strength: 1000, from: 1200 });
    expect(whyNextOpponent(next, 'lichess')).toBe('1000 should be a more even game for you than 1200.');
    expect(whyNextOpponent({ strength: 800 }, 'lichess')).toBeUndefined();
  });

  it('changes by 200 at most from one game to the next, and goes on after the next game', () => {
    const games = results(1200, '=', 500);
    expect(offeredOpponent(record(1200, games)).strength).toBe(1000);
    expect(offeredOpponent(record(1200, [...games, ...results(1000, '-', 500)])).strength).toBe(800);
    expect(offeredOpponent(record(800, results(800, '++', 1800))).strength).toBe(1000);
  });

  it('stays within the opponents there are', () => {
    expect(offeredOpponent(record(1600, results(2000, '++++++++')))).toEqual({ strength: 2000 });
    expect(offeredOpponent(record(800, results(400, '--------')))).toEqual({ strength: 400 });
  });
});
