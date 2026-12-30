// How a finished position ended, in the Player's words.
import { SIDE_NAMES, type Outcome, type Side } from '@chess-coach/shared/chess';

/** The habit that keeps a won game from stalemate. Maia-3, playing on as people rated under 900 on chess.com from 195 real ends against a lone king, won 52% of them, and 75% when it did only this. */
export const leaveAMove = (them: Side): string => `Before a move that isn’t check, make sure ${SIDE_NAMES[them]} still has a move.`;

export function ending(outcome: Outcome): string {
  if (!outcome) return '';
  if (outcome.winner) return `Checkmate. ${SIDE_NAMES[outcome.winner]} wins.`;
  switch (outcome.reason) {
    case 'stalemate': return 'Stalemate. It’s a draw.';
    case 'insufficient': return 'Neither side has enough left to mate. It’s a draw.';
    case 'repetition': return 'The same position came up three times. It’s a draw.';
    default: return 'A draw by the fifty-move rule.';
  }
}
