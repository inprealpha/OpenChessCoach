import { outcomeOfLine, playUci } from '@chess-coach/shared/chess';
import { gradeMove, negateScore } from '@chess-coach/shared/grader';
import type { CheckedReply, Review, RequestBody, ResponseBody } from '@chess-coach/shared/protocol';
import { AppError } from './errors.ts';
import { gamePitch } from './game-pitch.ts';
import { getGame } from './games.ts';
import type { AppContext } from './handlers/index.ts';
import { getReview } from './reviews.ts';

/** Only after an attempt: one local prediction, and at most two extra single-line searches. */
export async function checkReply(
  { db, desktopEngine, temptingMoves }: Pick<AppContext, 'db' | 'desktopEngine' | 'temptingMoves'>,
  { gameId, ply, uci }: RequestBody<'review.reply'>,
  signal: AbortSignal,
): Promise<ResponseBody<'review.reply'>> {
  const game = getGame(db, Number(gameId));
  const review = getReview(db, game.id);
  // A key moment's ply is one-based: the next graded move starts on the opponent's turn.
  const reply = review?.moves[ply];
  const [best, second] = reply?.candidates ?? [];
  if (!review?.moments.some((m) => m.ply === ply) || !reply || !best || !second) {
    throw new AppError('bad-request', 'There aren’t two replies to compare at this moment.');
  }
  const fen = reply.fenBefore;
  const attempt = typeof uci === 'string' && playUci(fen, uci);
  if (!attempt) throw new AppError('bad-request', 'That reply isn’t legal.');
  const { maia } = gamePitch(db, game, reply.side);
  const prediction = await temptingMoves.suggestMaia({
    startFen: game.startFen, moves: game.moves.slice(0, ply), ...maia, count: 2, signal,
  });
  const alternative = prediction?.moves.find((move) => move !== best.uci) ?? second.uci;
  const replies = await Promise.all([...new Set([best.uci, alternative, attempt.uci])].map((move) =>
    checkReviewMove(desktopEngine, game.startFen, review, ply, move, signal),
  ));
  return { replies, maiaFirst: prediction?.moves[0] ?? null };
}

/** Check a legal alternative at a zero-based index against the saved Engine lines. */
export async function checkReviewMove(
  desktopEngine: AppContext['desktopEngine'], startFen: string, review: Review,
  index: number, move: string, signal: AbortSignal,
): Promise<CheckedReply> {
  const reply = review.moves[index]!;
  const best = reply.candidates[0]!;
  const fen = reply.fenBefore;
  const moves = review.moves.slice(0, index);
  const played = playUci(fen, move)!;
  const end = outcomeOfLine(startFen, [...moves, played]);
  const givesMate = end?.reason === 'checkmate';
  let score = reply.candidates.find((c) => c.uci === move)?.score;
  if (!score && move === reply.uci) score = reply.playedScore;
  if (!score) {
    if (end) score = givesMate ? { mate: 1 } : { cp: 0 };
    else {
      const [line] = (await desktopEngine.analyse(played.fenAfter, 1, signal)).lines;
      if (!line) throw new AppError('engine-unavailable', 'The Engine couldn’t check this reply.');
      score = negateScore(line.score);
    }
  }
  const { grade } = gradeMove({ best: best.score, played: score, isTopMove: move === best.uci, givesMate });
  return { uci: move, san: played.san, score, grade };
}
