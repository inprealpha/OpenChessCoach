// The opponent that plays like a person: a move drawn from Maia-3's chances for every legal move, so
// each comes up as often as people of that rating play it, their mistakes included. No Engine check
// takes the worst ones out: Maia-3 makes no more of them than people do (docs/research/human-opponent.md).
import { INITIAL_FEN, isValidFen, outcomeOf, playLine } from '@chess-coach/shared/chess';
import { isRatedOpponent } from '@chess-coach/shared/opponent';
import type { Db } from './db.ts';
import { AppError } from './errors.ts';
import { knownPlayerMaiaRating } from './tempting-moves/rating.ts';
import type { TemptingMovesService } from './tempting-moves/service.ts';

/** Far past any real game, so a client can't ask for an endless replay. */
const MAX_PLIES = 1000;

/**
 * How closely the opponent keeps to the likelier moves. Drawn as they come (1), Maia-3's moves match
 * real players' up to about 1300; above that they give away a little too much, and 0.8 matches at 1900.
 */
export function temperature(rating: number): number {
  return Math.min(1, Math.max(0.8, 1 - (rating - 1300) / 3000));
}

/** Draws a move by its chance; `random` is in [0, 1). */
export function drawMove(chances: ReadonlyMap<string, number>, temperature: number, random: number): string | undefined {
  const weights = [...chances].map(([uci, p]) => [uci, p ** (1 / temperature)] as const);
  let left = random * weights.reduce((sum, [, w]) => sum + w, 0);
  for (const [uci, w] of weights) if ((left -= w) < 0) return uci;
  return weights[0]?.[0];
}

/** The opponent's move after `moves`, or null when Maia-3 isn't ready on this desktop: the browser's Engine then plays. */
export async function opponentMove(
  temptingMoves: TemptingMovesService,
  req: { startFen?: unknown; moves: unknown; rating: unknown },
  signal?: AbortSignal,
  random: () => number = Math.random,
): Promise<string | null> {
  const { startFen = INITIAL_FEN, moves, rating } = req;
  if (typeof rating !== 'number' || !isRatedOpponent(rating)) throw new AppError('bad-request', 'No opponent has that rating.');
  if (typeof startFen !== 'string' || !isValidFen(startFen)) throw new AppError('bad-request', 'The position the game started from is not valid.');
  if (!Array.isArray(moves) || moves.length > MAX_PLIES || !moves.every((m) => typeof m === 'string')) throw new AppError('bad-request', 'The moves of the game are not valid.');
  const played = playLine(startFen, moves);
  if (played.length !== moves.length) throw new AppError('bad-request', `Move ${played.length + 1} of that game is not legal.`);
  if (outcomeOf(played.at(-1)?.fenAfter ?? startFen)) throw new AppError('bad-request', 'That game is over.');
  const guess = await temptingMoves.suggestMaia({ startFen, moves: played.map((m) => m.uci), rating, ...(signal ? { signal } : {}) });
  return (guess?.probabilities && drawMove(guess.probabilities, temperature(rating), random())) ?? null;
}

/**
 * For the start form: whether opponents play like people here, and the Player's own rating on their
 * scale. It also has the model loaded, which takes a second or more, so the first move doesn't wait for it.
 */
export function opponentInfo(temptingMoves: TemptingMovesService, db: Db): { human: boolean; rating: number | null } {
  const human = temptingMoves.status().source === 'maia';
  if (human) void temptingMoves.suggestMaia({ startFen: INITIAL_FEN, moves: [] }).catch(() => undefined);
  return { human, rating: knownPlayerMaiaRating(db) ?? null };
}
