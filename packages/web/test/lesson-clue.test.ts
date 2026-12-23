import { expect, it } from 'vitest';
import { gradeMove } from '@chess-coach/shared/grader';
import type { GradedMove } from '@chess-coach/shared/analysis';
import { playUci, turnOf } from '@chess-coach/shared/chess';
import { lessonClue, localHint } from '../src/lib/lesson-clue.ts';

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
