import { MAX_QUESTION_LENGTH, CLIENT_JOBS } from '@chess-coach/shared/protocol';
import { isValidFen } from '@chess-coach/shared/chess';
import { isBadGrade } from '@chess-coach/shared/grader';
import type { CoachAsk, CoachRequest } from '@chess-coach/shared/coach/types';
import { AppError } from '../errors.ts';
import { LEFT_LESSON } from '../counts.ts';
import { withCoachDeadline } from '../coach/deadline.ts';
import type { AskPeople } from '../coach/engine-tool.ts';
import { ownersGame } from '../game-record.ts';
import { findGame } from '../games.ts';
import { withReviewScores } from '../reviews.ts';
import { guessTempting, historyFromSans, peopleFrom, withTempting } from '../tempting-moves/ask.ts';
import { knownPlayerMaiaRating } from '../tempting-moves/rating.ts';
import { getProfile } from '../profile.ts';
import { countToday } from '../usage.ts';
import type { AppContext, HandlerMap } from './index.ts';

/** Refuses a request no client of ours sends. */
function check(req: CoachRequest): void {
  // A Review's overview is the desktop's own: it is made from a Review, never asked for here.
  if (!CLIENT_JOBS.includes(req.job)) throw new AppError('bad-request', 'Unknown Coach job.');
  if (typeof req.fen !== 'string' || !isValidFen(req.fen)) throw new AppError('bad-request', 'The position is not valid.');
  if (req.moveUci !== undefined && typeof req.moveUci !== 'string') throw new AppError('bad-request', 'The move is not valid.');
  if (req.question !== undefined && typeof req.question !== 'string') throw new AppError('bad-request', 'The question is not valid.');
  if (req.question && req.question.trim().length > MAX_QUESTION_LENGTH) {
    throw new AppError('bad-request', `A question can be at most ${MAX_QUESTION_LENGTH} characters.`);
  }
}

/** The request with the desktop Engine's facts (ADR 0007), and what people play after a line from its position. */
async function askOf(app: AppContext, req: CoachRequest, signal?: AbortSignal): Promise<{ ask: CoachAsk; people?: AskPeople }> {
  const playerSide = req.playerSide === 'white' || req.playerSide === 'black' ? req.playerSide : undefined;
  const rating = knownPlayerMaiaRating(app.db);
  const history = historyFromSans(req.fen, Array.isArray(req.recentMoves) ? req.recentMoves : []);
  // The moves many players would reach for (ADR 0011), guessed while the Engine works out the facts.
  const guess = guessTempting(req.job, {
    service: app.temptingMoves,
    fen: req.fen,
    playerSide,
    rating,
    history,
    ...(signal ? { signal } : {}),
  });
  const facts = withReviewScores(app.db, req.gameId, await app.desktopEngine.factsFor(req, signal));
  // In someone else's game, the sample game included, the Coach names the sides by colour, never as "you" (#33).
  const game = typeof req.gameId === 'number' ? findGame(app.db, req.gameId) : undefined;
  if (game && (game.source === 'sample' || !ownersGame(getProfile(app.db), game))) facts.ownGame = false;
  const ask = await withTempting(facts, guess, app.desktopEngine, signal);
  const people = peopleFrom({ service: app.temptingMoves, rating, history });
  return { ask, ...(people ? { people } : {}) };
}

export const coachHandlers: HandlerMap<'coach.ask' | 'coach.prepare' | 'coach.cancel' | 'coach.retry' | 'coach.find'> = {
  'coach.cancel': async ({ requestId }, { cancelCoach }) => ({ cancelled: cancelCoach?.(requestId) ?? false }),
  'coach.retry': async ({ provider }, { app }) => app.coach.retry(provider),
  'coach.find': async (_req, { app }) => app.coach.lookAgain(),
  'coach.prepare': async (req, { app, signal }) => {
    check(req);
    if (req.job !== 'why') throw new AppError('bad-request', 'Only a Why Question is prepared.');
    await app.coach.assertAvailable();
    const { ask, people } = await askOf(app, req, signal);
    await app.coach.prepare(ask, { engine: app.desktopEngine, ...(signal ? { signal } : {}), ...(people ? { people } : {}) });
    return {};
  },
  'coach.ask': (req, { app, delta, signal: client, connected }) => {
    const started = Date.now();
    const deadlineMs = app.coach.deadlineFor(req.job);
    return withCoachDeadline(client, async (signal) => {
      check(req);
      if (req.job === 'live-coaching' && !app.coach.speaksInGames) throw new AppError('coach-unavailable', 'The app says this itself.');
      const provider = app.coach.provider;
      // Check the Coach can answer before spending the Engine's time on the facts.
      await app.coach.assertAvailable();
      signal.throwIfAborted();
      const { ask, people } = await askOf(app, req, signal);
      // The desktop's Engine sees no Blunder: then there is nothing for the Coach to explain.
      if (req.job === 'live-coaching' && !(ask.move && isBadGrade(ask.move.grade))) throw new AppError('bad-request', 'The move is not a Blunder.');
      signal.throwIfAborted();
      app.coach.assertProvider(provider);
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
