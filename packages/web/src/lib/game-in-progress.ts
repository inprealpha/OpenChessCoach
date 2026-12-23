// The main menu and the Engine Game screen resume the same game in this tab.
import { INITIAL_FEN, moveNumberOf, outcomeOf, playLine, type Side } from '@chess-coach/shared/chess';
import { currentGame } from './game-slot.ts';
import { positionAfter, type PlayedBefore } from './play-on.ts';

export interface GameInProgress {
  fen: string;
  playerSide: Side;
  /** The move number the game is at, as the move list counts them. */
  moveNumber: number;
}

/**
 * A saved Engine Game as a game to continue, replayed move by move from where it started. Null for a game
 * with a result, one whose moves can't all be played, and one already over on the board: the app
 * can close after the last move is saved but before the result is.
 */
export function continuable(saved: unknown): GameInProgress | null {
  if (!saved || typeof saved !== 'object') return null;
  const g = saved as { playerSide?: unknown; moves?: unknown; result?: unknown; from?: PlayedBefore };
  if (g.result || (g.playerSide !== 'white' && g.playerSide !== 'black')) return null;
  if (!Array.isArray(g.moves) || !g.moves.every((m) => typeof m === 'string')) return null;
  const start = g.from ? positionAfter(g.from) : INITIAL_FEN;
  if (!start) return null;
  const played = playLine(start, g.moves);
  const fen = played.at(-1)?.fenAfter ?? start;
  if (played.length !== g.moves.length || outcomeOf(fen)) return null;
  return { fen, playerSide: g.playerSide, moveNumber: moveNumberOf(fen) };
}

export async function gameInProgress(): Promise<GameInProgress | null> {
  return continuable(await currentGame());
}
