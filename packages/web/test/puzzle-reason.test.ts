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

it('says how a mate starts, and not what comes a few moves on with nothing to lead up to it', () => {
  const mated = wrong('2kr4/ppp1pp1p/6p1/4B3/2P5/P7/1P2RPPP/1R1r2K1 w - - 1 20', 'b1d1', { mate: -2 }, { uci: 'e2e1', san: 'Re1', score: { cp: 300 }, pv: ['e2e1'] });
  expect(whyNotThePuzzleMove(mated, ['d8d1', 'e2e1', 'd1e1'], {}, 'Re1')).toBe('Black mates in 2, starting with 20… Rxd1+.');
  // White gets out of check first, and only then takes the knight.
  const later = wrong('r1b1k2r/2qp1pp1/pp2p3/3P4/2P3n1/PP1B2QP/1B4P1/R3R1K1 b kq - 2 24', 'c7c5', { cp: -419 }, { uci: 'c7g3', san: 'Qxg3', score: { cp: 300 }, pv: ['c7g3'] });
  expect(whyNotThePuzzleMove(later, ['g1f1', 'f7f5', 'h3g4', 'f5f4', 'g3f2', 'd7d6', 'b2g7'], { wins: { from: 2, to: 3 } }, 'Qxg3')).toBe('White’s best reply is 25. Kf1. After it Black is losing.');
});

it('never calls a wrong move as good as the Puzzle’s, however much a quick search likes it', () => {
  const level = wrong('4k3/7p/4pPp1/ppp1P1P1/1P2P3/P1K5/8/8 b - - 0 43', 'a5b4', { cp: 0 }, { uci: 'a5b4', san: 'axb4+', score: { cp: 0 }, pv: ['a5b4'] });
  expect(whyNotThePuzzleMove(level, ['a3b4', 'c5c4'], {}, 'cxb4+')).toBe('White’s best reply is 44. axb4. After it the game is level, but there is a stronger move.');
  const fen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  expect(whyNotThePuzzleMove(wrong(fen, 'e2e4', { cp: 60 }, { uci: 'd2d4', san: 'd4', score: { cp: 62 }, pv: ['d2d4'] }), ['e7e5'], {}, 'd4')).toBe('Black’s best reply is 1… e5. After it White is still better, but there is a stronger move.');
});

it('says that a reply takes en passant, as nobody else finds the pawn on that square', () => {
  const m = wrong('r4rk1/pp3ppp/8/4P3/3n1PQ1/4q3/PP4PP/RN3R1K b - - 1 18', 'f7f5', { cp: -130 }, { uci: 'd4c2', san: 'Nc2', score: { cp: 230 }, pv: ['d4c2', 'b1c3', 'c2a1'] });
  const threat = { threat: { at: 0, pv: ['g4g7'], score: { mate: 1 } } };
  expect(whyNotThePuzzleMove(m, ['e5f6', 'f8f6', 'b1c3', 'f6f7'], threat, 'Nc2')).toBe('White plays exf6 en passant, threatening checkmate with Qxg7.');
  // Where the threat comes later, it is in the moves before it.
  const run = wrong('8/6pp/1p2P3/1K6/2pp3P/3k4/1P6/8 w - - 0 48', 'b2b4', { cp: -445 }, { uci: 'e6e7', san: 'e7', score: { cp: 515 }, pv: ['e6e7', 'c4c3', 'b2c3'] });
  expect(whyNotThePuzzleMove(run, ['c4b3', 'b5b6', 'b3b2', 'b6c7'], { threat: { at: 2, pv: ['b2b1q'], score: { cp: 679 } } }, 'e7')).toMatch(/^After 48… cxb3 en passant 49\. Kxb6, Black plays b2/);
});
