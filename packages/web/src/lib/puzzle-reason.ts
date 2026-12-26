// Why a move that isn't the Puzzle's fails, said while the Player may still try again: from the searches
// that graded it and a few of one line each, with no Coach call. It names neither the Puzzle's move nor
// what that move would win. Measured on Maia-3's wrong moves: docs/research/wrong-puzzle-moves.md.
import type { GradedMove } from '@chess-coach/shared/analysis';
import { moveLabel, playUci, SIDE_NAMES } from '@chess-coach/shared/chess';
import { isSoundGrade, standing, winningChances } from '@chess-coach/shared/grader';
import { namedIn, withoutLines } from '@chess-coach/shared/kept-back';
import type { LinePoint } from '@chess-coach/shared/second-chance-why';
import { bestReply, whatItAllows } from '../score/reasons.ts';
import { atRest, down } from '@chess-coach/shared/material-down';

/**
 * What the wrong move loses or allows; where it only misses the chance, the reply that shows it and
 * where that leaves the Player. `solution` is the Puzzle's own move, which the Engine may not have listed.
 */
export function whyNotThePuzzleMove(g: GradedMove, replies: readonly string[], further: LinePoint, solution: string): string {
  const side = SIDE_NAMES[g.side];
  const sound = isSoundGrade(g.grade);
  const reply = bestReply(g, replies);
  // The moves in brackets go: the Player's own next one is often still the Puzzle's. So does what comes a
  // few moves on: the board is back before the try, and nothing there leads up to it.
  const said = sound ? '' : withoutLines(whatItAllows(g, replies, further) ?? '').replace(/(?:^| )In the Engine’s line, .*$/, '');
  const allows = namedIn(said, [solution]) ? '' : said;
  // A count alone, "Black mates in 2.", shows nobody how it starts.
  if (/^\S+ mates in \d+\.$/.test(allows)) return `${allows.slice(0, -1)}, starting with ${moveLabel(g.fenAfter, playUci(g.fenAfter, replies[0]!)!.san)}.`;
  if (allows) return allows.startsWith(`${side} loses`) && reply ? `${reply} ${allows}` : allows;
  const left = standing(winningChances(g.playedScore));
  const rest = atRest(g.fenAfter, replies);
  // A quick search can like a move as much as the Puzzle's: a Puzzle has one answer, so it says that another is stronger.
  const after = left === 'level' && !sound ? 'the game is only level'
    : sound || left === 'better' || left === 'winning' ? `${left === 'level' ? 'the game is' : `${side} is still`} ${left}, but there is a stronger move`
    : [`${side} is ${left}`, rest && down(g.side, rest)].filter(Boolean).join(', ');
  return reply ? `${reply} After it ${after}.` : '';
}
