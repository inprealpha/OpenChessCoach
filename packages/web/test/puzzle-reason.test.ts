import { expect, it } from 'vitest';
import { gradeMove } from '@chess-coach/shared/grader';
import type { GradedMove } from '@chess-coach/shared/analysis';
import { playUci, turnOf } from '@chess-coach/shared/chess';
import type { Score } from '@chess-coach/shared/engine';
import { whyNotThePuzzleMove } from '../src/lib/puzzle-reason.ts';

// Real Puzzles, wrong moves by Maia-3, lines and scores as the Engine gave them.
function wrong(fen: string, uci: string, playedScore: Score, solution: { uci: string; san: string; score: Score; pv: string[] }): GradedMove {
  return { ...playUci(fen, uci)!, ply: 1, side: turnOf(fen), candidates: [solution], playedScore, ...gradeMove({ best: solution.score, played: playedScore, isTopMove: false, givesMate: false, queenOrRookEnding: false }) };
}

it('says what the board shows, without the moves of the line', () => {
  const queen = wrong('3r2k1/1p3ppp/5b2/p4b2/P1P2P1q/1P2R2P/6B1/1N1Q3K w - - 3 26', 'h1h2', { mate: -7 }, { uci: 'd1d8', san: 'Qxd8+', score: { mate: 2 }, pv: ['d1d8', 'f6d8', 'e3e8'] });
  expect(whyNotThePuzzleMove(queen, ['h4f4', 'e3g3', 'd8d1', 'b1d2', 'd1d2'], {}, 'Qxd8+')).toBe('The queen on d1 was already under attack, and Black’s rook can take it. White loses a queen and a pawn.');
  // Where only the count is known, the reply goes before it.
  const later = wrong('8/p5kp/6p1/3qQ3/1P1n2P1/P6P/5P1K/4R3 b - - 4 37', 'g7h6', { mate: -8 }, { uci: 'd5e5', san: 'Qxe5+', score: { cp: 172 }, pv: ['d5e5', 'e1e5', 'd4f3', 'h2g3', 'f3e5'] });
  expect(whyNotThePuzzleMove(later, ['e5f4', 'h6g7', 'e1e7', 'd5f7', 'f4f7'], {}, 'Qxe5+')).toBe('White’s best reply is 38. Qf4+. Black loses a queen.');
});

it('says where the reply leaves the Player when the move only misses the chance, not what the chance was', () => {
  const mate = wrong('r1bqk2r/bpp2p1p/p2p1p2/4p2Q/P1B1P2n/2PP4/1P1N1PPP/R3K2R w KQkq - 0 12', 'c4f7', { cp: -207 }, { uci: 'h5f7', san: 'Qxf7#', score: { mate: 1 }, pv: ['h5f7'] });
  expect(whyNotThePuzzleMove(mate, ['e8e7', 'h5h4', 'e7f7', 'f2f4', 'h7h5', 'h1f1'], {}, 'Qxf7#')).toBe('Black’s best reply is 12… Ke7. After it White is worse, a bishop down for a pawn.');
  const level = wrong('rnb1k2r/pp3ppp/1q3B2/2bp4/8/2N2N2/PPP2PPP/R2QKB1R b KQkq - 0 8', 'b6f6', { cp: -20 }, { uci: 'c5f2', san: 'Bxf2+', score: { mate: 2 }, pv: ['c5f2', 'e1e2', 'b6e3'] });
  expect(whyNotThePuzzleMove(level, ['c3d5', 'f6e6', 'd1e2'], {}, 'Bxf2+')).toBe('White’s best reply is 9. Nxd5. After it the game is only level.');
  const better = wrong('r7/1b2NQbk/p6q/1p2B3/8/7P/PPP3P1/5R1K b - - 2 27', 'a8f8', { cp: 127 }, { uci: 'h6h3', san: 'Qxh3+', score: { mate: 2 }, pv: ['h6h3', 'e5h2', 'h3g2'] });
  expect(whyNotThePuzzleMove(better, ['h1h2', 'b7g2'], {}, 'Qxh3+')).toBe('White’s best reply is 28. Kh2. After it Black is still better, but there is a stronger move.');
});

it('leaves out a line that names the Puzzle’s move, even where the Engine never listed it', () => {
  // The same threat twice: once it goes by another name than the Puzzle's move, once by the same.
  const m = wrong('3r2k1/1p3ppp/5b2/p4b2/P1P2P1q/1P2R2P/6B1/1N1Q3K w - - 3 26', 'h1h2', { mate: -7 }, { uci: 'd1d8', san: 'Qxd8+', score: { mate: 2 }, pv: ['d1d8', 'f6d8', 'e3e8'] });
  const threat = { threat: { at: 0, pv: ['d8d1'], score: { cp: 900 } } };
  const line = ['f5c2', 'd1c2'];
  expect(whyNotThePuzzleMove(m, line, threat, 'Qxd8+')).toContain('Rxd1');
  expect(whyNotThePuzzleMove(m, line, threat, 'Rxd1')).not.toContain('Rxd1');
});

it('says so when the move is as good as the Puzzle’s', () => {
  const fen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  expect(whyNotThePuzzleMove(wrong(fen, 'e2e4', { cp: 30 }, { uci: 'd2d4', san: 'd4', score: { cp: 32 }, pv: ['d2d4'] }), ['e7e5'], {}, 'd4')).toBe('It is a sound move, but this Puzzle is after another one.');
});
