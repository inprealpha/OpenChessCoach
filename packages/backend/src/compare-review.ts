import { isBadGrade, type MoveGrade } from '@chess-coach/shared/grader';
import type { ResponseBody } from '@chess-coach/shared/protocol';
import { checkReviewMove } from './check-reply.ts';
import { gamePitch } from './game-pitch.ts';
import { getGame } from './games.ts';
import type { AppContext } from './handlers/index.ts';
import { getReview } from './reviews.ts';
import { MAIA_HISTORY } from './tempting-moves/maia.ts';

const LIMIT = 24;
const sound = (grade: MoveGrade) => grade === 'Best' || grade === 'Good';

/** Compare choices in the same positions. Sampling by grade would exaggerate weaknesses. */
export async function compareReview(
  { db, desktopEngine, temptingMoves }: Pick<AppContext, 'db' | 'desktopEngine' | 'temptingMoves'>,
  gameId: number, signal: AbortSignal,
): Promise<ResponseBody<'review.compare'>> {
  const game = getGame(db, gameId);
  const review = getReview(db, gameId);
  if (!review) return { unavailable: 'review' };
  const { pitch, maia } = gamePitch(db, game);
  if (game.source === 'sample' || pitch?.ownGame === false) return { unavailable: 'other-player' };
  if (maia.rating === undefined) return { unavailable: 'rating' };

  const choices = review.moves.filter((m) => m.side === game.playerSide && m.candidates.length >= 2);
  const count = Math.min(choices.length, LIMIT);
  const positions = [];
  const strengths: number[] = [];
  const weaknesses: number[] = [];
  let matched = 0;
  for (let i = 0; i < count; i++) {
    signal.throwIfAborted();
    const m = choices[Math.floor((i + 0.5) * choices.length / count)]!;
    const start = Math.max(0, m.ply - MAIA_HISTORY);
    const prediction = await temptingMoves.suggestMaia({
      ...maia, startFen: review.moves[start]!.fenBefore,
      moves: game.moves.slice(start, m.ply - 1), count: 1, signal,
    });
    const first = prediction?.moves[0];
    if (!first || !prediction.probabilities) return { unavailable: 'maia' };
    const alternative = first === m.uci ? m
      : await checkReviewMove(desktopEngine, game.startFen, review, m.ply - 1, first, signal);
    if (first === m.uci) matched++;
    if (sound(m.grade) && isBadGrade(alternative.grade)) strengths.push(m.ply);
    if (sound(alternative.grade) && isBadGrade(m.grade)) weaknesses.push(m.ply);
    positions.push({
      ply: m.ply,
      played: { san: m.san, grade: m.grade, probability: prediction.probabilities.get(m.uci)! },
      predicted: { san: alternative.san, grade: alternative.grade, probability: prediction.probabilities.get(first)! },
    });
  }
  return { maiaBlitzRating: maia.rating, eligible: choices.length, matched, strengths, weaknesses, positions };
}
