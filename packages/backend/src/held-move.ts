// What a Review says the Player got right: of the positions they held, the hardest one,
// where about half of the players at their level go wrong. Second chances finds those anyway, so this
// only waits for it to look through the game. No Coach call.
import { isSoundGrade } from '@chess-coach/shared/grader';
import { HARD_TO_HOLD } from '@chess-coach/shared/how-common';
import { isDecided } from '@chess-coach/shared/key-moments';
import { givesAway } from '@chess-coach/shared/material-down';
import type { HeldMove } from '@chess-coach/shared/protocol';
import { movePoints, repliesTo } from '@chess-coach/shared/second-chance-why';
import { AppError } from './errors.ts';
import { getGame } from './games.ts';
import type { AppContext } from './handlers/index.ts';
import { getProfile } from './profile.ts';
import { getReview } from './reviews.ts';
import { heldMoves, isOwn, lookThrough } from './second-chances.ts';

export async function heldMoveOf(app: AppContext, gameId: number, signal: AbortSignal): Promise<HeldMove | null> {
  const { db, desktopEngine, temptingMoves } = app;
  if (!getReview(db, gameId)) throw new AppError('not-found', 'That game has no saved Review.');
  if (temptingMoves.status().source !== 'maia' || !isOwn(getProfile(db), getGame(db, gameId))) return null;
  await lookThrough(app, gameId);
  // Deleted, or turned round, while the Engine worked: this is about another game now.
  const moves = getReview(db, gameId)?.moves ?? [];
  // The Review grades every move itself. Where it disagrees, it has the last word.
  const best = heldMoves(db, gameId).find((m) => {
    const graded = moves[m.ply - 1];
    return m.held!.danger >= HARD_TO_HOLD && graded?.uci === m.uci && isSoundGrade(graded.grade) && !isDecided(graded)
      // Nobody got it right who lost a piece on the way.
      && !givesAway(graded, repliesTo(moves, m.ply));
  });
  if (!best) return null;
  const { danger, trap } = best.held!;
  const move = { ...trap.move, candidates: best.candidates.slice(0, 1) };
  const { game: further } = await movePoints((fen, lines) => desktopEngine.analyse(fen, lines, signal, 'nobody'), move, trap.replies);
  return { ply: best.ply, danger, trap: { ...trap, move, further } };
}
