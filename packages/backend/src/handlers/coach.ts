import { MAX_QUESTION_LENGTH, MODEL_JOBS } from '@chess-coach/shared/protocol';
import { isValidFen, outcomeOfLine } from '@chess-coach/shared/chess';
import { REVIEW_REFLECTIONS, type CoachRequest } from '@chess-coach/shared/coach/types';
import { sideOf } from '@chess-coach/shared/pgn';
import { AppError } from '../errors.ts';
import { withCoachDeadline } from '../coach/deadline.ts';
import { gamePitch, type GamePitchFor } from '../game-pitch.ts';
import { findGame } from '../games.ts';
import { withReviewScores } from '../reviews.ts';
import { guessTempting, historyFromSans, withTempting } from '../tempting-moves/ask.ts';
import { knownPlayerMaiaRating } from '../tempting-moves/rating.ts';
import type { Side } from '@chess-coach/shared/chess';
import { all, one, type Db } from '../db.ts';
import type { HandlerMap } from './index.ts';

export const coachHandlers: HandlerMap<'coach.ask' | 'coach.cancel' | 'coach.retry'> = {
  'coach.cancel': async ({ requestId }, { cancelCoach }) => ({ cancelled: cancelCoach?.(requestId) ?? false }),
  'coach.retry': async ({ provider }, { app }) => app.coach.retry(provider),
  'coach.ask': (req, { app, delta, signal: client, connected }) => withCoachDeadline(req, client, async (signal) => {
    // A Review's overview is the desktop's own: it is made from a Review, never asked for here.
    if (!MODEL_JOBS.includes(req.job)) throw new AppError('bad-request', 'Unknown Coach job.');
    if (typeof req.fen !== 'string' || !isValidFen(req.fen)) throw new AppError('bad-request', 'The position is not valid.');
    if (req.moveUci !== undefined && typeof req.moveUci !== 'string') throw new AppError('bad-request', 'The move is not valid.');
    if (req.question !== undefined && typeof req.question !== 'string') throw new AppError('bad-request', 'The question is not valid.');
    if (req.question && req.question.trim().length > MAX_QUESTION_LENGTH) {
      throw new AppError('bad-request', `A question can be at most ${MAX_QUESTION_LENGTH} characters.`);
    }
    const practice = practiceReview(app.db, req);
    const provider = app.coach.provider;
    // Check the Coach can answer before spending the Engine's time on the facts.
    await app.coach.assertAvailable();
    signal.throwIfAborted();
    const playerSide = req.playerSide === 'white' || req.playerSide === 'black' ? req.playerSide : undefined;
    // A Why Question about a game in the game list is pitched as its Review is (#33).
    const { pitch, maia } = pitchOf(app.db, req.gameId, playerSide);
    // The moves many players would reach for (ADR 0011), guessed while the Engine works out the facts.
    const guess = guessTempting(req.job, {
      service: app.temptingMoves,
      fen: req.fen,
      playerSide,
      ...maia,
      practice: req.lessonFocus !== undefined || req.hideWinningChances === true,
      history: historyFromSans(req.fen, Array.isArray(req.recentMoves) ? req.recentMoves : []),
      signal,
    });
    const facts = withReviewScores(app.db, req.gameId, { ...(await app.desktopEngine.factsFor(req)), ...(pitch ? { pitch } : {}) });
    // A sample can illustrate an idea. The Coach must name the sides by colour, never as "you".
    if (practice?.sample) facts.pitch = { ...pitch, ownGame: false };
    const ask = await withTempting(facts, guess, app.desktopEngine);
    signal.throwIfAborted();
    app.coach.assertProvider(provider);
    return app.coach.ask(ask, (text) => delta(text), {
      signal, engine: app.desktopEngine, onStatus: (status) => delta('', undefined, status),
      ...(practice ? { canPractise: () => connected() && practice.current() } : {}),
    });
  }),
};

// Only the Review's Ask box. Extra context (e.g. a Lesson, a Puzzle, or a client trying to
// supply a Move Grade, a reply or a choice) leaves the ordinary Coach call alone.
const REVIEW_FIELDS = new Set([
  'v', 'id', 'type', 'job', 'threadId', 'gameId', 'fen', 'recentMoves', 'moveUci', 'playerSide', 'opening', 'question', 'typedQuestion',
]);

/** A typed Why Question about the reviewed side's actual move, as the desktop recorded it. */
function practiceReview(db: Db, req: CoachRequest) {
  const { gameId, recentMoves, moveUci, playerSide } = req;
  if (req.job !== 'why' || req.typedQuestion !== true || !req.question?.trim() || REVIEW_REFLECTIONS.includes(req.question.trim())
    || Object.keys(req).some((field) => !REVIEW_FIELDS.has(field))
    || typeof gameId !== 'number' || !Number.isSafeInteger(gameId) || !Array.isArray(recentMoves)
    || typeof moveUci !== 'string' || !moveUci || (playerSide !== 'white' && playerSide !== 'black')) return;

  const ply = recentMoves.length + 1;
  // Recheck the same saved Review and linked account before returning an offer. Switching sides
  // drops the Review. A Review that didn't count when made stays excluded even after unlinking.
  const read = () => one<{
    source: string; opening: string; white: string; black: string; start_fen: string; created_at: string;
    rating_site: string | null; rating_username: string | null;
  }>(db, `SELECT g.source, g.opening, g.white, g.black, g.start_fen, r.created_at, p.rating_site, p.rating_username
          FROM games g JOIN reviews r ON r.game_id = g.id JOIN profile p ON p.id = 1
          JOIN graded_moves m ON m.game_id = g.id AND m.side = g.player_side
          WHERE g.id = ? AND g.player_side = ? AND m.ply = ? AND m.uci = ? AND json_extract(m.data, '$.fenBefore') = ?
            AND ((g.source = 'sample' AND r.counted = 0) OR (g.source <> 'sample' AND r.counted = 1))`,
    gameId, playerSide, ply, moveUci, req.fen);
  const row = read();
  if (!row || (req.opening !== undefined && req.opening !== row.opening)) return;
  if (row.source === row.rating_site && sideOf({ White: row.white, Black: row.black }, row.rating_username ?? undefined) !== playerSide) return;
  const moves = all<{ san: string; fenAfter: string }>(db,
    "SELECT san, json_extract(data, '$.fenAfter') AS fenAfter FROM graded_moves WHERE game_id = ? AND ply <= ? ORDER BY ply", gameId, ply);
  if (moves.length !== ply || !recentMoves.every((san, i) => san === moves[i]?.san) || outcomeOfLine(row.start_fen, moves)) return;
  return {
    sample: row.source === 'sample',
    current: () => {
      const now = read();
      return now?.created_at === row.created_at && now.source === row.source && now.rating_site === row.rating_site && now.rating_username === row.rating_username;
    },
  };
}

/**
 * The pitch of the game a Why Question is about, for the side it asks as, or the Player Profile's
 * when it names no game in the game list.
 */
function pitchOf(db: Db, gameId: unknown, side: Side | undefined): GamePitchFor {
  const game = typeof gameId === 'number' ? findGame(db, gameId) : undefined;
  return game ? gamePitch(db, game, side) : { maia: { rating: knownPlayerMaiaRating(db) } };
}
