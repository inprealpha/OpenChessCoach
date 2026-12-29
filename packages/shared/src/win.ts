// The Player's newest game, when they won it: half of all evenings end so, and then the main menu leads with it.
import { outcomeOf, playLine } from './chess.ts';
import type { GameDetail, Win } from './protocol.ts';

/** Fewer moves than this by both sides together, and no mate: the opponent only left. */
const A_GAME = 10;

export function winOf({ id, opponent, playerSide, result, startFen, moves }: Pick<GameDetail, 'id' | 'opponent' | 'playerSide' | 'result' | 'startFen' | 'moves'>): Win | undefined {
  if (result !== (playerSide === 'white' ? '1-0' : '0-1')) return undefined;
  const end = playLine(startFen, moves).at(-1);
  return end && (moves.length >= A_GAME || outcomeOf(end.fenAfter)) ? { id, opponent, playerSide, fen: end.fenAfter } : undefined;
}
