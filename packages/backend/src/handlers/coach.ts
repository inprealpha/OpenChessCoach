import { MAX_QUESTION_LENGTH, MODEL_JOBS } from '@chess-coach/shared/protocol';
import { isValidFen } from '@chess-coach/shared/chess';
import { AppError } from '../errors.ts';
import { LEFT_LESSON } from '../counts.ts';
import { withCoachDeadline } from '../coach/deadline.ts';
import { gamePitch, type GamePitchFor } from '../game-pitch.ts';
import { findGame } from '../games.ts';
import { withReviewScores } from '../reviews.ts';
import { guessTempting, historyFromSans, peopleFrom, withTempting } from '../tempting-moves/ask.ts';
import { knownPlayerMaiaRating } from '../tempting-moves/rating.ts';
import { countToday } from '../usage.ts';
import type { Side } from '@chess-coach/shared/chess';
import type { Db } from '../db.ts';
import type { HandlerMap } from './index.ts';

export const coachHandlers: HandlerMap<'coach.ask' | 'coach.cancel' | 'coach.retry' | 'coach.find'> = {
  'coach.cancel': async ({ requestId }, { cancelCoach }) => ({ cancelled: cancelCoach?.(requestId) ?? false }),
  'coach.retry': async ({ provider }, { app }) => app.coach.retry(provider),
  'coach.find': async (_req, { app }) => app.coach.lookAgain(),
  'coach.ask': (req, { app, delta, signal: client, connected }) => {
    const started = Date.now();
    const deadlineMs = app.coach.deadlineFor(req.job);
    return withCoachDeadline(req, client, async (signal) => {
      // A Review's overview is the desktop's own: it is made from a Review, never asked for here.
      if (!MODEL_JOBS.includes(req.job)) throw new AppError('bad-request', 'Unknown Coach job.');
      if (typeof req.fen !== 'string' || !isValidFen(req.fen)) throw new AppError('bad-request', 'The position is not valid.');
      if (req.moveUci !== undefined && typeof req.moveUci !== 'string') throw new AppError('bad-request', 'The move is not valid.');
      if (req.question !== undefined && typeof req.question !== 'string') throw new AppError('bad-request', 'The question is not valid.');
      if (req.question && req.question.trim().length > MAX_QUESTION_LENGTH) {
        throw new AppError('bad-request', `A question can be at most ${MAX_QUESTION_LENGTH} characters.`);
      }
      const provider = app.coach.provider;
      // Check the Coach can answer before spending the Engine's time on the facts.
      await app.coach.assertAvailable();
      signal.throwIfAborted();
      const playerSide = req.playerSide === 'white' || req.playerSide === 'black' ? req.playerSide : undefined;
      // A Why Question about a game in the game list is pitched as its Review is (#33).
      const { pitch, maia } = pitchOf(app.db, req.gameId, playerSide);
      const history = historyFromSans(req.fen, Array.isArray(req.recentMoves) ? req.recentMoves : []);
      // The moves many players would reach for (ADR 0011), guessed while the Engine works out the facts.
      const guess = guessTempting(req.job, {
        service: app.temptingMoves,
        fen: req.fen,
        playerSide,
        ...maia,
        history,
        signal,
      });
      const facts = withReviewScores(app.db, req.gameId, { ...(await app.desktopEngine.factsFor(req)), ...(pitch ? { pitch } : {}) });
      // A sample can illustrate an idea. The Coach must name the sides by colour, never as "you".
      if (req.job === 'why' && typeof req.gameId === 'number' && findGame(app.db, req.gameId)?.source === 'sample') facts.pitch = { ...pitch, ownGame: false };
      const ask = await withTempting(facts, guess, app.desktopEngine);
      signal.throwIfAborted();
      app.coach.assertProvider(provider);
      const people = peopleFrom({ service: app.temptingMoves, fen: req.fen, playerSide, ...maia, history });
      return app.coach.ask(ask, (text) => delta(text), {
        signal, engine: app.desktopEngine, onStatus: (status) => delta('', status),
        ...(people ? { people } : {}),
        // Its own time ends just before this request's, so it can still say what it checked.
        ...(deadlineMs ? { deadlineMs: deadlineMs - (Date.now() - started) - 500 } : {}),
      });
    }, deadlineMs).catch((err: unknown) => {
      // Still connected: the Player went on, and didn't close the app.
      if (req.job === 'lesson-turn' && client?.aborted && connected()) countToday(app.db, app.clock, LEFT_LESSON);
      throw err;
    });
  },
};

/**
 * The pitch of the game a Why Question is about, for the side it asks as, or the Player Profile's
 * when it names no game in the game list.
 */
function pitchOf(db: Db, gameId: unknown, side: Side | undefined): GamePitchFor {
  const game = typeof gameId === 'number' ? findGame(db, gameId) : undefined;
  return game ? gamePitch(db, game, side) : { maia: { rating: knownPlayerMaiaRating(db) } };
}
