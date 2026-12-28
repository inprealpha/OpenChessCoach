// The opponent that plays like a person: a move drawn from Maia-3's chances for every legal move, so
// each comes up as often as people of that rating play it, their mistakes included. No Engine check
// takes the worst ones out: Maia-3 makes no more of them than people do (docs/research/human-opponent.md).
// A device that keeps the model does the same itself (packages/web/src/lib/maia/on-device.svelte.ts).
import { INITIAL_FEN, isValidFen, outcomeOf, playLine, type PlayedMove } from '@chess-coach/shared/chess';
import { drawMove, isRatedOpponent, temperature } from '@chess-coach/shared/opponent';
import type { LevelRecord } from '@chess-coach/shared/player-level';
import type { Db } from './db.ts';
import { AppError } from './errors.ts';
import { levelRecord } from './player-level.ts';
import { getProfile } from './profile.ts';
import { linkedRating } from './tempting-moves/rating.ts';
import type { TemptingMovesService } from './tempting-moves/service.ts';

/** Far past any real game, so a client can't ask for an endless replay. */
const MAX_PLIES = 1000;

/** The moves of a client's game, played out. Refuses what isn't a game. */
export function gameSoFar(startFen: unknown, moves: unknown): { startFen: string; moves: PlayedMove[] } {
  if (typeof startFen !== 'string' || !isValidFen(startFen)) throw new AppError('bad-request', 'The position the game started from is not valid.');
  if (!Array.isArray(moves) || moves.length > MAX_PLIES || !moves.every((m) => typeof m === 'string')) throw new AppError('bad-request', 'The moves of the game are not valid.');
  const played = playLine(startFen, moves);
  if (played.length !== moves.length) throw new AppError('bad-request', `Move ${played.length + 1} of that game is not legal.`);
  return { startFen, moves: played };
}

/** The opponent's move after `moves`, or null when Maia-3 isn't ready on this desktop: the browser's Engine then plays. */
export async function opponentMove(
  temptingMoves: TemptingMovesService,
  req: { startFen?: unknown; moves: unknown; rating: unknown },
  signal?: AbortSignal,
  random: () => number = Math.random,
): Promise<string | null> {
  const { rating } = req;
  if (typeof rating !== 'number' || !isRatedOpponent(rating)) throw new AppError('bad-request', 'No opponent has that rating.');
  const { startFen, moves: played } = gameSoFar(req.startFen ?? INITIAL_FEN, req.moves);
  if (outcomeOf(played.at(-1)?.fenAfter ?? startFen)) throw new AppError('bad-request', 'That game is over.');
  const guess = await temptingMoves.suggestMaia({ startFen, moves: played.map((m) => m.uci), rating, ...(signal ? { signal } : {}) });
  return (guess?.probabilities && drawMove(guess.probabilities, temperature(rating), random())) ?? null;
}

/**
 * For the start form: whether opponents play like people here, the Player's linked rating on their
 * scale and what is known about their level. It also has the model loaded, so the first move doesn't wait for it.
 */
export function opponentInfo(temptingMoves: TemptingMovesService, db: Db): { human: boolean; rating: number | null; level: LevelRecord } {
  const human = temptingMoves.status().source === 'maia';
  if (human) void temptingMoves.suggestMaia({ startFen: INITIAL_FEN, moves: [] }).catch(() => undefined);
  const profile = getProfile(db);
  return { human, rating: linkedRating(db, profile) ?? null, level: levelRecord(db, profile) };
}
