import { expect, it } from 'vitest';
import { gradeMove } from '@chess-coach/shared/grader';
import type { GradedMove } from '@chess-coach/shared/analysis';
import { playUci, turnOf } from '@chess-coach/shared/chess';
import type { Score } from '@chess-coach/shared/engine';
import { whyRight, whyWrong } from '../src/score/reasons.ts';

// Positions, moves, lines and scores from real games, as the Engine gave them.
function played(fen: string, uci: string, playedScore: Score, best: Score): GradedMove {
  const move = playUci(fen, uci)!;
  return { ...move, ply: 1, side: turnOf(fen), candidates: [], playedScore, ...gradeMove({ best, played: playedScore, isTopMove: false, givesMate: false }) };
}

it('says what a check wins, not that it is a check', () => {
  const m = played('rnb1kb1r/ppp1pppp/8/3q4/8/8/PPPP1PPP/R1BQKBNR w KQkq - 0 5', 'b2b3', { cp: -400 }, { cp: 20 });
  expect(whyWrong(m, ['d5e5', 'g1e2', 'e5a1'])).toEqual({
    why: ['Black plays Qe5+, which attacks two pieces at once: White’s king on e1 and White’s rook on a1.', 'White loses a rook (5… Qe5+ 6. Ne2 Qxa1).'],
    now: 'White went from level to losing.',
    plies: 4,
  });
});

const queen = '8/8/8/1P5Q/K3rb2/3k4/8/8 w - - 1 54';

it('gives no reason when the line shows none, and still says what the move cost', () => {
  expect(whyWrong(played(queen, 'a4a3', { cp: -20 }, { cp: 272 }), [])).toMatchObject({ why: [], now: 'White went from better to level.' });
});

it('does not call a pawn a piece', () => {
  const m = played('r1b1k1nr/ppp3pp/2np4/2q5/4P3/2N1BN2/PP3PPP/R4RK1 b - - 1 11', 'c6d4', { cp: 150 }, { cp: 500 });
  expect(whyWrong(m, ['e3d4', 'c5h5', 'd4g7']).why[0]).toBe('White plays Bxd4, which takes Black’s knight on d4 and attacks Black’s queen on c5 and Black’s pawn on g7.');
});

it('names a draw by stalemate', () => {
  const m = played('7k/8/5K2/8/8/8/8/6Q1 w - - 0 1', 'g1g6', { cp: 0 }, { mate: 1 });
  expect(whyWrong(m, [])).toMatchObject({ why: ['Qg6 is stalemate: Black has no legal move, so the game is a draw.'], now: 'White went from winning to level.' });
});

it('names a draw by endless checks only when the Engine calls it even', () => {
  const checks = ['f4d6', 'a3b3', 'e4b4', 'b3a2', 'b4a4', 'a2b1', 'a4b4', 'b1a1', 'b4a4'];
  const draw = 'Black can keep giving check, and the game ends in a draw.';
  expect(whyWrong(played(queen, 'a4a3', { cp: 0 }, { cp: 272 }), checks).why).toEqual([draw]);
  expect(whyWrong(played(queen, 'a4a3', { cp: -60 }, { cp: 272 }), checks).why).toEqual([]);
  expect(whyWrong(played(queen, 'a4a3', { cp: 0 }, { cp: 272 }), checks.slice(0, 3)).why).toEqual([]);
});

it('never says a side got worse off when it is level', () => {
  const m = played('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'g2g4', { cp: -90 }, { cp: 90 });
  expect(whyWrong(m, ['d7d5']).now).toBe('The game is still about level, but a small edge went from White to Black.');
});

it('says what a good move does, and only what it gains', () => {
  expect(whyRight('8/1kp5/1p1p1R2/8/3BP1K1/6R1/1P4N1/5q2 b - - 10 40', 'f1d1', ['g4g5', 'd1d4'], { cp: -200 })).toEqual({
    why: ['Qd1+ attacks two pieces at once: White’s king on g4 and White’s bishop on d4.', 'Black wins a bishop (40… Qd1+ 41. Kg5 Qxd4).'],
    now: 'Black is still worse, but loses no more ground.',
    plies: 3,
  });
  expect(whyRight('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'e2e4', ['e7e5'], { cp: 30 })).toEqual({ why: [], now: 'The game stays level.', plies: 2 });
  expect(whyRight('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', 'a1a8', [], { mate: 1 })).toEqual({ why: ['Ra8# is checkmate.'], now: '', plies: 1 });
});

it('leaves an even trade alone, and says a chance was missed when one was', () => {
  const m = played('4r1k1/1bprbppn/p6p/2p1B3/2P5/1P2RN2/P2N1PPP/3R2K1 b - - 4 19', 'e7g5', { cp: 30 }, { cp: 211 });
  const line = ['f3g5', 'h6g5', 'e5c3', 'e8e3', 'f2e3', 'g5g4', 'd1e1'];
  // Nxg5 is taken back: no piece is lost, and the line doesn't stop between the captures.
  expect(whyWrong(m, line)).toEqual({ why: [], now: 'Black went from better to level.', plies: 6 });
  expect(whyWrong(m, line, 'material').why).toEqual(['Bg5 misses a chance to win something.']);
  expect(whyWrong(m, line, 'mate').why).toEqual(['Bg5 misses a forced mate.']);
});

it('says what the mistake stopped guarding, and lets a mate speak for itself', () => {
  const loose = played('6k1/5ppp/8/8/8/3n4/1B1Q1PPP/6K1 w - - 0 1', 'd2e3', { cp: -100 }, { cp: 800 });
  expect(whyWrong(loose, ['d3b2']).why[0]).toBe('Qe3 stops guarding the bishop on b2, so Black’s knight can take it.');
  // The king takes it in the line, although the rook could too.
  const pawn = played('8/RP6/2k5/6p1/prp5/7P/5PPK/8 w - - 1 45', 'a7a5', { cp: -400 }, { cp: 500 });
  expect(whyWrong(pawn, ['c6b7']).why[0]).toBe('Ra5 stops guarding the pawn on b7, so Black’s king can take it.');
  const mated = played('6k1/8/8/8/8/6q1/8/R6K w - - 0 1', 'a1a2', { mate: -1 }, { cp: -500 });
  expect(whyWrong(mated, ['g3e1'])).toMatchObject({ why: [expect.stringMatching(/checkmate|mates/)], now: '' });
});
