import { expect, it } from 'vitest';
import { hardToBringHome, type FinishedGame } from '../src/lone-king.ts';

const QUEEN = '7k/8/7K/8/8/8/8/1Q6 w - - 0 1';
const STALEMATE = 'b1b7 h8g8 b7a7 g8h8 a7f7';
const MATE = 'b1b7 h8g8 b7g7';
const CIRCLE = 'b1b2 h8g8 b2b1 g8h8 ';
const game = (startFen: string, moves: string, more: Partial<FinishedGame> = {}): FinishedGame => ({ startFen, moves: moves.split(' '), playerSide: 'white', result: '1/2-1/2', ...more });

it('names the Lesson for a queen against a lone king that ended in stalemate', () => {
  expect(hardToBringHome(game(QUEEN, STALEMATE))).toEqual({
    lessonId: 'queen-mate', trouble: 'You had a queen against a lone king, and it ended in stalemate, a draw.',
  });
});

it('counts a stalemate they took back, though the game was won', () => {
  const position = '7k/8/7K/8/8/8/8/5Q2 w - - 0 1';
  const won = game(QUEEN, MATE, { result: '1-0', retracted: [{ position, uci: 'f1a1' }] });
  expect(hardToBringHome(won)).toBeUndefined();
  expect(hardToBringHome({ ...won, retracted: [{ position, uci: 'f1f7' }] })).toEqual({
    lessonId: 'queen-mate', trouble: 'You had a queen against a lone king, and you had to take back a move that was stalemate, a draw.',
  });
});

it('says how long a mate took only when it took a good deal longer than it ever needs', () => {
  expect(hardToBringHome(game(QUEEN, CIRCLE.repeat(5) + MATE, { result: '1-0' }))).toBeUndefined();
  expect(hardToBringHome(game(QUEEN, CIRCLE.repeat(6) + MATE, { result: '1-0' }))).toEqual({
    lessonId: 'queen-mate', trouble: 'You had a queen against a lone king, and mate took you 14 moves. It never needs more than 10.',
  });
});

it('tells the rook and two rooks apart, for Black too', () => {
  expect(hardToBringHome(game('8/8/8/8/4k3/8/r7/1K6 b - - 0 1', 'e4e3 b1a2', { playerSide: 'black' }))).toEqual({ lessonId: 'rook-mate', trouble: 'You had a rook against a lone king, and it ended in a draw.' });
  expect(hardToBringHome(game('8/7r/8/8/4k3/1r6/8/K7 b - - 0 1', 'h7h2', { playerSide: 'black' }))).toEqual({ lessonId: 'two-rook-mate', trouble: 'You had two rooks against a lone king, and it ended in stalemate, a draw.' });
});

it('sends a stalemate given while far ahead, with pieces left, to the Lesson on draws', () => {
  expect(hardToBringHome(game('7k/p6p/P6P/5K2/8/8/8/1Q6 w - - 0 1', 'b1g1'))).toEqual({
    lessonId: 'draws', trouble: 'You were far ahead, and it ended in stalemate, a draw.',
  });
});

it('says nothing of a stalemate that saved them, a clock that ran out, or a queen that never came', () => {
  expect(hardToBringHome(game(QUEEN, STALEMATE, { playerSide: 'black' }))).toBeUndefined();
  expect(hardToBringHome(game(QUEEN, 'b1b2 h8g8'))).toBeUndefined();
  expect(hardToBringHome(game('7k/8/7K/8/8/8/P7/8 w - - 0 1', 'a2a4 h8g8', { result: '1-0' }))).toBeUndefined();
});
