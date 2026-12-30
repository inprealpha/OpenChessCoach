import { expect, it } from 'vitest';
import { gradeMove } from '@chess-coach/shared/grader';
import type { GradedMove } from '@chess-coach/shared/analysis';
import { playUci, turnOf } from '@chess-coach/shared/chess';
import { afterOtherMove, namesLessonMove } from '../src/lib/lesson-clue.ts';

function mistake(fen: string, uci: string, cp: number): GradedMove {
  const grade = gradeMove({ best: { cp: 0 }, played: { cp }, isTopMove: false, givesMate: false, ending: undefined });
  return { ...playUci(fen, uci)!, ply: 1, side: turnOf(fen), candidates: [], playedScore: { cp }, ...grade };
}

it('says what a sound move does, and that the Lesson is after another', () => {
  const start = 'rnbqkbnr/ppp1pppp/8/8/2pP4/8/PP2PPPP/RNBQKBNR w KQkq - 0 3';
  expect(afterOtherMove(mistake(start, 'b1c3', 0), [], {})).toBe('Nc3 brings the knight out from its starting square. It is a sound move. This Lesson is after another one here.');
  // Taking the piece that gives check is one capture.
  expect(afterOtherMove(mistake('8/5k2/8/p7/5q2/1P2PKP1/8/8 w - - 0 50', 'g3f4', 0), ['f7f6'], {})).toBe('gxf4 answers the check as it takes Black’s queen on f4. It is a sound move. This Lesson is after another one here.');
  expect(afterOtherMove(mistake('8/4k3/8/3Q4/4K3/8/8/8 w - - 11 65', 'e4e5', 0), [], {})).toBe('Ke5 is a sound move. This Lesson is after another one here.');
  // The Lesson plays Rd6; this one mates as fast.
  expect(afterOtherMove({ ...mistake('4k3/8/5K2/3R4/8/8/8/8 w - - 11 90', 'd5d1', 0), playedScore: { mate: 2 } }, [], {})).toBe('Rd1 forces checkmate. This Lesson shows another way.');
  const mate = { uci: 'b5b7', san: 'Qb7#', score: { mate: 1 }, pv: ['b5b7'] };
  expect(afterOtherMove({ ...mistake('k7/8/2K5/1Q6/8/8/8/8 w - - 31 76', 'b5a5', 0), playedScore: { mate: 2 }, candidates: [mate] }, [], {})).toContain('It is a sound move, but you can give checkmate at once.');
});

it('says what a poor move allows, and never names the move that was better', () => {
  // The king takes a rook where Rb8+ mates.
  const fen = '6k1/p4ppp/4p3/8/4K3/PR1r2P1/5r1P/8 w - - 0 32';
  const best = { uci: 'b3b8', san: 'Rb8+', score: { mate: 2 }, pv: ['b3b8', 'd3d8', 'b8d8'] };
  const move = { ...mistake(fen, 'e4d3', -500), candidates: [best] };
  expect(afterOtherMove(move, ['f2f3', 'd3c4', 'f3b3', 'c4b3'], {})).toBe('You had a forced checkmate here. Black plays Rf3+, which checks the king with White’s rook on b3 behind it.');
  // The line plays Nxd4 a move later. The Lesson's own move can be that one, even where the Engine calls it no sound one.
  const line = ['d5c4', 'f3d4', 'b8c6', 'd4c6', 'd8d1', 'e1d1', 'b7c6'];
  expect(afterOtherMove({ ...mistake('rnbqkbnr/ppp2ppp/8/3p4/3pP3/5N2/PPP2PPP/RNBQKB1R w KQkq - 0 4', 'f1c4', -387), candidates: [{ uci: 'e4d5', san: 'exd5', score: { cp: 33 }, pv: ['e4d5'] }] }, line, {})).toBe('Bc4 puts the bishop where Black’s pawn can take it. White loses a bishop for a pawn.');
  // Still winning: the mate only takes longer, so no chance is gone.
  expect(afterOtherMove({ ...mistake('8/8/4k3/Q7/4K3/8/8/8 w - - 9 64', 'a5e5', -200), playedScore: { cp: 895 }, candidates: [{ uci: 'a5d5', san: 'Qd5+', score: { mate: 4 }, pv: ['a5d5'] }] }, [], {})).toBe('Qe5+ is still winning, but there was a quicker way to checkmate.');
  // With nothing on the board to show, the reply and where it leaves the Player, as in a game: never a question.
  const king = { ...mistake('8/8/8/8/8/6kp/P7/6K1 w - - 1 58', 'g1h1', -900), winLoss: 0.5 };
  expect(afterOtherMove(king, ['g3f2', 'a2a4', 'h3h2'], {})).toBe('Black’s best reply is 58… Kf2. White went from worse to losing.');
  // A stalemate has no reply.
  expect(afterOtherMove({ ...mistake('k7/8/1K6/8/8/8/2Q5/8 w - - 0 1', 'c2c7', 0), grade: 'Blunder', winLoss: 0.5, playedScore: { cp: 0 } }, [], {})).toBe('Qc7 is stalemate: Black has no legal move, so the game is a draw. Before a move that isn’t check, make sure Black still has a move. White went from winning to level.');
});

it('sends a Player who names the Lesson’s move in their own words back to play it', () => {
  const fen = '6k1/p4ppp/4p3/8/4K3/PR1r2P1/5r1P/8 w - - 0 32';
  expect(namesLessonMove(fen, 'why cant i just play rb8 now? its check', 'e4d3', 'b3b8')).toBe('You thought of Rb8+ yourself, and it is a sound move here. Take this move back and try it.');
  expect(namesLessonMove(fen, 'i take the rook for free', 'e4d3', 'b3b8')).toBeUndefined();
});
