// After the day's second chances the main menu offers a game, once a day.
import { describe, expect, it } from 'vitest';
import { offersGame } from '../src/lib/next-game.ts';

/** Three in the afternoon, on this computer's clock. */
const now = new Date(2026, 9, 26, 15).getTime();
const at = (day: number, hour: number) => new Date(2026, 9, day, hour).toISOString();
const newest = (date: string | null, source: 'lichess' | 'engine' | 'pgn' | 'sample' = 'lichess') => ({ date, source });

describe('a game after the day’s second chances', () => {
  it('is offered when positions were tried today and no game was played', () => {
    expect(offersGame(5, newest(at(25, 20)), undefined, now)).toBe(true);
    expect(offersGame(1, undefined, undefined, now)).toBe(true);
    expect(offersGame(0, newest(at(25, 20)), undefined, now)).toBe(false);
  });

  it('isn’t once the Player has played today, in the app or elsewhere', () => {
    expect(offersGame(5, newest(at(26, 9)), undefined, now)).toBe(false);
    expect(offersGame(5, newest(at(26, 9), 'engine'), undefined, now)).toBe(false);
    // Finished here while the desktop was away.
    expect(offersGame(5, newest(at(20, 9)), { moves: ['e2e4'], startedAt: at(25, 9), playedAt: at(26, 9) }, now)).toBe(false);
    // Opened and left without a move.
    expect(offersGame(5, newest(at(20, 9)), { moves: [], startedAt: at(26, 9) }, now)).toBe(true);
  });

  it('reads a PGN’s date without a time as that day, and no date as another day', () => {
    expect(offersGame(5, newest('2026-10-26T00:00:00Z', 'pgn'), undefined, now)).toBe(false);
    expect(offersGame(5, newest('2026-10-25T00:00:00Z', 'pgn'), undefined, now)).toBe(true);
    expect(offersGame(5, newest(null, 'pgn'), undefined, now)).toBe(true);
    expect(offersGame(5, newest(at(26, 9), 'sample'), undefined, now)).toBe(true);
  });

  it('counts a game after midnight with the evening before, as a day of practice does', () => {
    const late = new Date(2026, 9, 27, 1).getTime();
    expect(offersGame(5, newest(at(26, 22)), undefined, late)).toBe(false);
  });
});
