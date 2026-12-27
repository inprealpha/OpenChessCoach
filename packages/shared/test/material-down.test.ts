// What a sound move gives away that the best move keeps, on moves from real and simulated beginners' games.
import { expect, it } from 'vitest';
import type { GradedMove } from '../src/analysis.ts';
import { playUci, turnOf } from '../src/chess.ts';
import { soundButLoses } from '../src/material-down.ts';
import { soundMoves } from '../src/testing-move.ts';

/** A move graded Good, with the Engine's line after it and its line for the best move. */
function good(fen: string, uci: string, cp: number, best: string, bestCp: number): GradedMove {
  const { san, fenAfter } = playUci(fen, uci)!;
  const pv = best.split(' ');
  return { ply: 31, side: turnOf(fen), uci, san, fenBefore: fen, fenAfter, grade: 'Good', winLoss: 0.05, playedScore: { cp }, candidates: [{ uci: pv[0]!, san: playUci(fen, pv[0]!)!.san, score: { cp: bestCp }, pv }] };
}

const nc6 = good('rnbq1bnr/pp1kp3/3p2Q1/7p/2B5/8/PPPP1PPP/RNB1K1NR b KQ - 0 8', 'b8c6', -335, 'f8h6 b1c3 b8c6 g1f3 d7c7 d2d4', -272);
const nc6Line = 'c4g8 c6e5 g6e6 d7e8 e6b3 c8f5'.split(' ');
const nh5 = good('1k6/5pNp/n5r1/8/8/4B3/P4P1P/2R1K1R1 w - - 1 26', 'g7h5', 616, 'g1g6 h7g6 g7e8 a6b4 c1b1 b8c8', 659);
const nh5Line = 'g6g1 e1e2 a6b4 a2a3 g1c1 e3c1'.split(' ');

it('says what a sound move loses, and why it is sound all the same', () => {
  expect(soundButLoses(nh5, nh5Line)).toBe('Nh5 loses a rook. White is still far ahead.');
  expect(soundButLoses(nc6, nc6Line)).toBe('Nc6 loses a knight. Black was already worse.');
});

it('says nothing of a trade, of what the best move loses too, of a forced mate, or without a line', () => {
  // Bxg8 takes a knight, and Black takes the bishop back.
  expect(soundButLoses(nc6, 'c4g8 h8g8 g6g8'.split(' '))).toBe('Nc6 loses a rook. Black was already worse.');
  expect(soundButLoses(nc6, 'c4g8 h8g8 b1c3 d7c7'.split(' '))).toBeUndefined();
  expect(soundButLoses({ ...nh5, candidates: [{ ...nh5.candidates[0]!, pv: ['h2h3', ...nh5Line] }] }, nh5Line)).toBeUndefined();
  expect(soundButLoses({ ...nh5, playedScore: { mate: 5 } }, nh5Line)).toBeUndefined();
  expect(soundButLoses({ ...nh5, grade: 'Mistake' }, nh5Line)).toBeUndefined();
  expect(soundButLoses(nh5, [])).toBeUndefined();
});

it('says nothing where the move had already won as much as the reply takes', () => {
  // Bxe5 takes a knight and dxe5 the bishop; Nxe5 keeps the knight.
  const even = good('4k3/p7/3p4/4n3/8/5NB1/PP6/4K3 w - - 0 30', 'g3e5', 300, 'f3e5 d6e5 g3e5 e8d7 e1d2 d7c6', 600);
  expect(soundButLoses(even, 'd6e5 f3e5 e8e7 e1d2 e7d6'.split(' '))).toBeUndefined();
  // The same reply after a quiet move there is a bishop for nothing.
  const quiet = good('4k3/p7/3p4/8/8/5NB1/PP6/4K3 w - - 0 30', 'g3e5', 600, 'e1d2 e8d7 d2c3 d7c6 c3d4 a7a5', 900);
  expect(soundButLoses(quiet, 'd6e5 f3g5 e8e7 e1d2 e7d6'.split(' '))).toBe('Be5 loses a bishop. White is still far ahead.');
});

it('never says that a queen was lost where a pawn became one', () => {
  const ke2 = good('8/8/8/8/1k6/5K2/p7/8 w - - 0 52', 'f3e2', -900, 'f3f4 b4c5 f4f5 a2a1q', -900);
  expect(soundButLoses(ke2, 'a2a1q e2e3 a1e5 e3f3'.split(' '))).toBeUndefined();
});

it('is no choice between good moves where one of them gives a piece away', () => {
  expect(soundMoves(nh5, 'white')?.map((m) => m.san)).toEqual(['Rxg6', 'Nh5']);
  expect(soundMoves(nh5, 'white', nh5Line)).toBeUndefined();
  // Also where the Player played another.
  const played = { ...nh5, uci: 'g1g6', candidates: [...nh5.candidates, { uci: 'g7h5', san: 'Nh5', score: { cp: 616 }, pv: ['g7h5', ...nh5Line] }] };
  expect(soundMoves(played, 'white')).toBeUndefined();
});
