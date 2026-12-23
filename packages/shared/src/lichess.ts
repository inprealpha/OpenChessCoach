// One line of Lichess's export of a player's games, read the same on the desktop (imports) and in the
// page that needs no install.
import { parseSinglePgn, type ParsedGame } from './pgn.ts';

/** Lichess statuses of a game still being played. */
const PLAYING = new Set(['created', 'started']);
/** Lichess statuses of a game that never became one: it was aborted or never started. */
const VOID = new Set(['aborted', 'noStart', 'unknownFinish']);

export interface LichessGame {
  id: string;
  game: ParsedGame;
  /** False for a game still being played. */
  finished: boolean;
  /** When it started, in ms. */
  createdAt?: number;
  /** "bullet", "blitz", "rapid" and so on. */
  speed?: string;
}

/** A game; null for one that can't be read, and undefined for a variant or one that never was played. */
export function readLichessGame(line: string): LichessGame | null | undefined {
  const g = JSON.parse(line) as { id: string; status?: string; variant?: string; speed?: string; pgn?: string; createdAt?: number };
  if ((g.variant && g.variant !== 'standard') || VOID.has(g.status ?? '')) return undefined;
  const finished = !PLAYING.has(g.status ?? 'started');
  let game: ParsedGame;
  try {
    game = parseSinglePgn(g.pgn ?? '');
  } catch {
    return null;
  }
  // A game Lichess calls over must have moves that end in a result.
  if (finished && !game.finished) return null;
  return { id: g.id, game, finished, ...(g.createdAt ? { createdAt: g.createdAt } : {}), ...(g.speed ? { speed: g.speed } : {}) };
}
