// How a finished position ended, in the Player's words.
import { SIDE_NAMES, type Outcome } from '@chess-coach/shared/chess';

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
