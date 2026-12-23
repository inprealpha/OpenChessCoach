import { expect, it } from 'vitest';
import { gradeMove } from '@chess-coach/shared/grader';
import type { GradedMove } from '@chess-coach/shared/analysis';
import { playUci, turnOf } from '@chess-coach/shared/chess';
import { afterOtherMove, lessonClue, localHint, namesLessonMove } from '../src/lib/lesson-clue.ts';

function mistake(fen: string, uci: string, cp: number): GradedMove {
  const grade = gradeMove({ best: { cp: 0 }, played: { cp }, isTopMove: false, givesMate: false, queenOrRookEnding: false });
  return { ...playUci(fen, uci)!, ply: 1, side: turnOf(fen), candidates: [], playedScore: { cp }, ...grade };
}

// The first Lesson, two moves on: Black's king attacks the knight on g8.
const attacked = '6N1/pp4kp/3p4/8/8/2P4K/PP6/8 w - - 1 45';

it('hints at the piece that can be taken when the move saves it', () => {
  expect(localHint(attacked, 'Ne7')).toBe('Hint · Your opponent could take one of your pieces. Which one, and where is it safe?');
});

it('hints at a quiet move when no piece of the Player’s is at risk, or the move leaves it there', () => {
  const quiet = 'Hint · Look beyond checks and captures. Can a quiet move improve your position?';
  expect(localHint('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'Nf3')).toBe(quiet);
  expect(localHint(attacked, 'b4')).toBe(quiet);
});

it('hints at checks and captures first', () => {
  expect(localHint('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', 'Ra8#')).toContain('leaves the king no escape');
  expect(localHint('4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1', 'exd5')).toContain('Look at your captures');
});

it('says first that the piece just moved can be taken, before what the opponent’s last move took', () => {
  // The first Lesson: Black's knight has just taken a rook on g8, and Nxg8+ takes it back for nothing.
  const took = playUci('6R1/pp2n2p/3p1N1k/8/8/2P4K/PP6/8 b - - 0 43', 'e7g8')!;
  expect(lessonClue(mistake(took.fenAfter, 'f6h7', -900), took)).toBe('Black can take your knight on h7. What could you take back?');
  expect(lessonClue(mistake(took.fenAfter, 'f6d7', -500), took)).toBe('Think about the knight that took your rook. If you wait, could it get away?');
});

it('says what a sound move does, and that the Lesson is after another', () => {
  const start = 'rnbqkbnr/ppp1pppp/8/8/2pP4/8/PP2PPPP/RNBQKBNR w KQkq - 0 3';
  expect(afterOtherMove(mistake(start, 'b1c3', 0), [], {})).toBe('Nc3 brings the knight out from its starting square. It is a sound move. This Lesson is after another one here.');
  expect(afterOtherMove(mistake('8/4k3/8/3Q4/4K3/8/8/8 w - - 11 65', 'e4e5', 0), [], {})).toBe('Ke5 is a sound move. This Lesson is after another one here.');
});

it('says what a poor move allows, and never names the move that was better', () => {
  // The king takes a rook where Rb8+ mates.
  const fen = '6k1/p4ppp/4p3/8/4K3/PR1r2P1/5r1P/8 w - - 0 32';
  const best = { uci: 'b3b8', san: 'Rb8+', score: { mate: 2 }, pv: ['b3b8', 'd3d8', 'b8d8'] };
  const move = { ...mistake(fen, 'e4d3', -500), candidates: [best] };
  expect(afterOtherMove(move, ['f2f3', 'd3c4', 'f3b3', 'c4b3'], {})).toBe('Black plays Rf3+, which checks the king with White’s rook on b3 behind it.');
  // Still winning: the mate only takes longer, so no chance is gone.
  expect(afterOtherMove({ ...mistake('8/8/4k3/Q7/4K3/8/8/8 w - - 9 64', 'a5e5', -200), playedScore: { cp: 895 }, candidates: [{ uci: 'a5d5', san: 'Qd5+', score: { mate: 4 }, pv: ['a5d5'] }] }, [], {})).toBe('Qe5+ is still winning, but there was a quicker way to checkmate.');
  // Black has no check or capture to ask about.
  expect(afterOtherMove(mistake('8/8/8/8/8/6kp/P7/6K1 w - - 1 58', 'g1h1', -900), [], {})).toBe('After Kh1, what does Black want to play next? Look for the move that helps them most.');
  // With nothing the board or the line confirms, a question about the move.
  expect(afterOtherMove(mistake(attacked, 'b2b4', -400), [], {})).toMatch(/\?/);
});

it('sends a Player who names the Lesson’s move in their own words back to play it', () => {
  const fen = '6k1/p4ppp/4p3/8/4K3/PR1r2P1/5r1P/8 w - - 0 32';
  expect(namesLessonMove(fen, 'why cant i just play rb8 now? its check', 'e4d3', 'b3b8')).toBe('You thought of Rb8+ yourself, and it is a sound move here. Take this move back and try it.');
  expect(namesLessonMove(fen, 'i take the rook for free', 'e4d3', 'b3b8')).toBeUndefined();
});
