// What the move that works does, where all three moves to judge are mistakes, with no search: from the
// lines that come along. Empty where they show nothing: then the move alone stands there.
import type { AnsweredMove } from '@chess-coach/shared/protocol';
import { savedPoints } from '@chess-coach/shared/second-chance-why';
import { whyRight } from '../score/reasons.ts';

/** `instead` is the mistake it is compared with: one the Player has just read about. */
export function whatWorks({ move, replies }: AnsweredMove, instead: AnsweredMove): string {
  const { best } = savedPoints(move, replies);
  return whyRight(move.fenBefore, move.uci, replies, move.playedScore, best, { uci: instead.move.uci, replies: instead.replies }).why.join(' ');
}
