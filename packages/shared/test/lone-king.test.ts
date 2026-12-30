import { expect, it } from 'vitest';
import { broughtHome, type FinishedGame } from '../src/lone-king.ts';

const QUEEN = '7k/8/7K/8/8/8/8/1Q6 w - - 0 1';
const STALEMATE = 'b1b7 h8g8 b7a7 g8h8 a7f7';
const MATE = 'b1b7 h8g8 b7g7';
const CIRCLE = 'b1b2 h8g8 b2b1 g8h8 ';
const game = (startFen: string, moves: string, more: Partial<FinishedGame> = {}): FinishedGame => ({ startFen, moves: moves.split(' '), playerSide: 'white', result: '1/2-1/2', ...more });

it('names the Lesson for a queen against a lone king that ended in stalemate', () => {
  expect(broughtHome(game(QUEEN, STALEMATE))).toEqual({
    lessonId: 'queen-mate', trouble: 'You had a queen against a lone king, and it ended in stalemate, a draw.',
  });
});

it('counts a stalemate they took back, though the game was won', () => {
  const position = '7k/8/7K/8/8/8/8/5Q2 w - - 0 1';
  const won = game(QUEEN, MATE, { result: '1-0', retracted: [{ position, uci: 'f1a1' }] });
  expect(broughtHome(won)).toEqual({ lessonId: 'queen-mate' });
  expect(broughtHome({ ...won, retracted: [{ position, uci: 'f1f7' }] })).toEqual({
    lessonId: 'queen-mate', trouble: 'You had a queen against a lone king, and you had to take back a move that was stalemate, a draw.',
  });
});

it('says how long a mate took only when it took a good deal longer than it ever needs', () => {
  expect(broughtHome(game(QUEEN, CIRCLE.repeat(5) + MATE, { result: '1-0' }))).toEqual({ lessonId: 'queen-mate' });
  expect(broughtHome(game(QUEEN, CIRCLE.repeat(6) + MATE, { result: '1-0' }))).toEqual({
    lessonId: 'queen-mate', trouble: 'You had a queen against a lone king, and mate took you 14 moves. It never needs more than 10.',
  });
});

it('tells the rook and two rooks apart, for Black too', () => {
  expect(broughtHome(game('8/8/8/8/8/6k1/r7/7K b - - 0 1', 'a2a1', { playerSide: 'black', result: '0-1' }))).toEqual({ lessonId: 'rook-mate' });
  expect(broughtHome(game('8/8/8/2k5/8/r7/1r6/7K b - - 0 1', 'a3a1', { playerSide: 'black', result: '0-1' }))).toEqual({ lessonId: 'two-rook-mate' });
});

it('sends a stalemate given while far ahead, with pieces left, to the Lesson on draws', () => {
  expect(broughtHome(game('7k/p6p/P6P/5K2/8/8/8/1Q6 w - - 0 1', 'b1g1'))).toEqual({
    lessonId: 'draws', trouble: 'You were far ahead, and it ended in stalemate, a draw.',
  });
});

it('says nothing of a stalemate that saved them, a clock that ran out, or a queen that never came', () => {
  expect(broughtHome(game(QUEEN, STALEMATE, { playerSide: 'black' }))).toBeUndefined();
  expect(broughtHome(game(QUEEN, 'b1b2 h8g8'))).toBeUndefined();
  expect(broughtHome(game('7k/8/7K/8/8/8/P7/8 w - - 0 1', 'a2a4 h8g8', { result: '1-0' }))).toBeUndefined();
});
