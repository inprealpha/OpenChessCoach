// What the move that works does, where all three moves to judge are mistakes, with no search: from the
// lines that come along. Empty where they show nothing: then the move alone stands there.
import { standing, winningChances } from '@chess-coach/shared/grader';
import { materialLost } from '@chess-coach/shared/material-down';
import type { AnsweredMove } from '@chess-coach/shared/protocol';
import { savedPoints } from '@chess-coach/shared/second-chance-why';
import { whyRight } from '../score/reasons.ts';

/** "works here", or what goes all the same: “Bxe5 works” stood beside a line that gives a rook for a knight. Where the score makes up for it, it works. */
export function howItWorks({ move, replies }: AnsweredMove): string {
  const gone = ['worse', 'losing'].includes(standing(winningChances(move.playedScore))) ? materialLost(move.side, move.fenBefore, move.fenAfter, replies) : undefined;
  return gone ? `is the best move here, but still loses ${gone}` : 'works here';
}

/** `instead` is the mistake it is compared with: one the Player has just read about. */
export function whatWorks({ move, replies }: AnsweredMove, instead: AnsweredMove): string {
  const { best } = savedPoints(move, replies);
  return whyRight(move.fenBefore, move.uci, replies, move.playedScore, best, { uci: instead.move.uci, replies: instead.replies }).why.join(' ');
}
