import { expect, it } from 'vitest';
import { missedEnd } from '../src/analysis.ts';
import type { Score } from '../src/engine.ts';

const missed = (fenBefore: string, best: Score, pv: string[], playedScore: Score) => missedEnd({ fenBefore, candidates: [{ uci: pv[0]!, san: '', score: best, pv }], playedScore });
const PAWN_ENDING = '8/8/5k2/5p2/8/4K3/8/8 w - - 0 1';
// White's queen checks for ever on d8 and g5.
const PERPETUAL = '7k/5p1p/8/6Q1/8/8/qr3PPP/6K1 w - - 0 1';
const CHECKS = ['g5d8', 'h8g7', 'd8g5', 'g7h8'];

it('sees a checkmate only where the move gives the win up', () => {
  expect(missed(PERPETUAL, { mate: 3 }, CHECKS, { cp: 0 })).toBe('checkmate');
  expect(missed(PERPETUAL, { mate: 3 }, CHECKS, { cp: 900 })).toBeUndefined();
});

it('sees a draw only where it is sure and the move loses', () => {
  expect(missed(PAWN_ENDING, { cp: -9 }, ['e3f3'], { cp: -1000 })).toBe('draw');
  expect(missed(PAWN_ENDING, { cp: -9 }, ['e3f3'], { cp: -30 })).toBeUndefined();
  expect(missed(PERPETUAL, { cp: 0 }, CHECKS, { cp: -800 })).toBe('draw');
  // The Engine stopped one check short of the same position again (Lesson "Draws", 39. Kxg6).
  expect(missed('5N1k/5K2/6pp/8/q6P/6P1/8/8 w - - 2 39', { cp: 0 }, ['f8g6', 'h8h7', 'g6f8', 'h7h8'], { cp: -900 })).toBe('draw');
  // Level, with much still to play for.
  expect(missed(PERPETUAL, { cp: 0 }, CHECKS.slice(0, 2), { cp: -800 })).toBeUndefined();
});
