// Why a move that isn't the Puzzle's fails, said while the Player may still try again: from the searches
// that graded it and a few of one line each, with no Coach call. It names neither the Puzzle's move nor
// what that move would win. Measured on Maia-3's wrong moves: docs/research/wrong-puzzle-moves.md.
import type { GradedMove } from '@chess-coach/shared/analysis';
import { SIDE_NAMES } from '@chess-coach/shared/chess';
import { isSoundGrade, standing, winningChances } from '@chess-coach/shared/grader';
import type { LinePoint } from '@chess-coach/shared/second-chance-why';
import { bestReply, whatItAllows } from '../score/reasons.ts';
import { down } from '@chess-coach/shared/material-down';

/**
 * What the wrong move loses or allows; where it only misses the chance, the reply that shows it and
 * where that leaves the Player. `solution` is the Puzzle's own move, which the Engine may not have listed.
 */
export function whyNotThePuzzleMove(g: GradedMove, replies: readonly string[], further: LinePoint, solution: string): string {
  if (isSoundGrade(g.grade)) return 'It is a sound move, but this Puzzle is after another one.';
  const side = SIDE_NAMES[g.side];
  // The moves in brackets go: the Player's own next one is often still the Puzzle's. So does what comes a
  // few moves on, where the reply says enough: four lines don't fit under the board of a small phone.
  const said = whatItAllows(g, replies, further)?.replace(/ \([^()]*\)/g, '').replace(/ In the Engine’s line, .*$/, '');
  const bare = (words: string) => words.replace(/[+#]/g, '');
  const allows = said && !bare(said).replace(/ on [a-h][1-8]\b/g, '').split(/[\s,.…]+/).includes(bare(solution)) ? said : undefined;
  const reply = bestReply(g, replies);
  if (allows) return allows.startsWith(`${side} loses`) && reply ? `${reply} ${allows}` : allows;
  const left = standing(winningChances(g.playedScore));
  const after = left === 'level' ? 'the game is only level' : left === 'better' || left === 'winning' ? `${side} is still ${left}, but there is a stronger move` : [`${side} is ${left}`, down(g.side, g.fenAfter, replies)].filter(Boolean).join(', ');
  return reply ? `${reply} After it ${after}.` : '';
}
