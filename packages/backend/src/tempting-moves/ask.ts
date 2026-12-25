// What people at the Player's level play, by Maia-3 on the desktop, for the Engine's answers to the Coach
// (ADR 0011, ADR 0028).
import { INITIAL_FEN, playSan, positionKey } from '@chess-coach/shared/chess';
import type { AskPeople } from '../coach/engine-tool.ts';
import { DEFAULT_RATING } from './port.ts';
import type { TemptingMovesService } from './service.ts';

/** A game up to a position: its first position and its moves in UCI. */
interface History {
  startFen: string;
  moves: readonly string[];
}

/** What people play after a line from the position `history` ends at: undefined without a model. */
export function peopleFrom({ service, rating = DEFAULT_RATING, history }: { service: TemptingMovesService; rating: number | undefined; history: History }): AskPeople | undefined {
  if (service.status().source === 'off') return undefined;
  return (line, signal) => service.shares({
    startFen: history.startFen,
    moves: [...history.moves, ...line],
    rating,
    ...(signal ? { signal } : {}),
  });
}

/**
 * The game up to `fen` from a client's SAN moves, when they are the game from its usual start and
 * lead to `fen`; otherwise `fen` alone, as for a position set up by hand. Maia-3 reads the last 8
 * positions, and a history that doesn't end at `fen` would describe a different game.
 */
export function historyFromSans(fen: string, sans: readonly unknown[]): History {
  let current = INITIAL_FEN;
  const moves: string[] = [];
  for (const san of sans) {
    const played = typeof san === 'string' ? playSan(current, san) : undefined;
    if (!played) return { startFen: fen, moves: [] };
    moves.push(played.uci);
    current = played.fenAfter;
  }
  return positionKey(current) === positionKey(fen) ? { startFen: INITIAL_FEN, moves } : { startFen: fen, moves: [] };
}
