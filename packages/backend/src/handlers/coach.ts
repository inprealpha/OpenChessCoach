import { MAX_QUESTION_LENGTH, CLIENT_JOBS, saidInPlay } from '@chess-coach/shared/protocol';
import { INITIAL_FEN, isValidFen, playLine, turnOf } from '@chess-coach/shared/chess';
import { isBadGrade } from '@chess-coach/shared/grader';
import type { CoachAsk, CoachRequest, ShownBoard } from '@chess-coach/shared/coach/types';
import { AppError } from '../errors.ts';
import { askedAbout, calendarDays, daysOnItsLine, EVERY, gameLines, latelyLines, numbersOfDay, thisGame, wholeGame } from '../lately.ts';
import { openingByMoves } from '../openings.ts';
import { LEFT_LESSON } from '../counts.ts';
import { withCoachDeadline } from '../coach/deadline.ts';
import { engineLimits, EngineTool, type AskPeople } from '../coach/engine-tool.ts';
import { BoardTool, type BoardGame } from '../coach/board-tool.ts';
import { GamesTool } from '../coach/games-tool.ts';
import type { AskOptions } from '../coach/service.ts';
import { ownersGame } from '../game-record.ts';
import { aboutMove, everythingAbout, ownRow, withGame, type OwnGame } from '../player-picture.ts';
import { findGames, localDay, playingDay } from '../find-games.ts';
import { findMoves } from '../find-moves.ts';
import { findGame } from '../games.ts';
import { gamesNamed, wasPlayed } from '../games-named.ts';
import { beingExplained, withReviewScores } from '../reviews.ts';
import { historyFromSans, peopleFrom } from '../tempting-moves/ask.ts';
import { knownPlayerMaiaRating } from '../tempting-moves/rating.ts';
import { getProfile } from '../profile.ts';
import type { KeptBack } from '../quick-look.ts';
import { chanceTold, stillToTry } from '../second-chances.ts';
import { PLAN_STEPS } from '@chess-coach/shared/plan';
import { Starts } from '../starts.ts';
import { getSettings } from '../settings.ts';
import { forget, olderLines, remembered, toldLines, weAsked } from '../told.ts';
import { planLine } from '../plan.ts';
import { pupilLines } from '../pupil.ts';
import { workLine } from '../work.ts';
import { countToday } from '../usage.ts';
import type { AppContext, HandlerMap, RequestContext } from './index.ts';

/** Said while a question waits for the Review's words about the same move. */
const FIRST_THE_REVIEW = 'The Coach is finishing the Review’s words about this move first…';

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
  if (req.weAsked !== undefined && typeof req.weAsked !== 'string') throw new AppError('bad-request', 'The question is not valid.');
  const { board } = req;
  if (board && !(typeof board.startFen === 'string' && isValidFen(board.startFen) && Array.isArray(board.moves) && (board.side === 'white' || board.side === 'black'))) throw new AppError('bad-request', 'The board is not valid.');
}

/** The Player's games and moves for one answer of the Coach's; `say` tells the Player that it looks. */
const gamesFor = (app: AppContext, keptBack: KeptBack | undefined, say: (status: string) => void, signal: AbortSignal) => new GamesTool(playingDay(app.clock.now()), {
  games: (filters) => {
    say('The Coach is looking through your games…');
    return findGames(app, filters, keptBack);
  },
  moves: (question) => {
    say('The Coach is looking through your moves…');
    return findMoves(app, question, keptBack ?? stillToTry(app), !!keptBack, signal);
  },
});

/** The board beside a conversation about the Player's own chess, for one answer of the Coach's. `asked` is the game they ask about. */
function boardFor(app: AppContext, asked: OwnGame | undefined, delta: RequestContext['delta'], signal: AbortSignal): BoardTool {
  const now = app.clock.now();
  const rating = knownPlayerMaiaRating(app.db);
  const allGames = (): BoardGame[] => {
    const rows = askedAbout(app, EVERY);
    const line = gameLines(app, rows);
    const numbers = numbersOfDay(rows, now);
    return withGame(rows, asked).map((g) => ({
      id: g.id, startFen: g.start_fen, moves: g.moves.split(' '), side: g.player_side,
      days: daysOnItsLine(g.played_at, now),
      alsoDays: [...calendarDays(g.played_at, now), localDay(g.played_at), playingDay(g.played_at)],
      on: calendarDays(g.played_at, now).at(-1)!,
      asked: g.id === asked?.id,
      nth: numbers.get(g.id)?.nth,
      says: () => line(g),
    }));
  };
  let games: BoardGame[] | undefined;
  return new BoardTool({
    games: () => games ??= allGames(),
    opening: (moves) => openingByMoves(moves),
    onShown: (board) => delta('', undefined, undefined, board),
    engine: (fen, startFen, moves) => {
      delta('', 'The Coach is looking at the position…');
      const people = peopleFrom({ service: app.temptingMoves, rating, history: { startFen, moves } });
      return new EngineTool(app.desktopEngine, fen, { signal, ...engineLimits('why'), ...(people ? { people } : {}) });
    },
  });
}

/** The position a question from a Review is about, as the game came to it; undefined on every other screen. Only a game of their own has its `gameId`. */
function beforeMove({ db }: AppContext, { gameId, recentMoves, fen }: CoachRequest): ShownBoard | undefined {
  const game = typeof gameId === 'number' ? findGame(db, gameId) : undefined;
  const moves = game?.moves.slice(0, recentMoves.length) ?? [];
  if (!game || (playLine(game.startFen, moves).at(-1)?.fenAfter ?? game.startFen) !== fen) return undefined;
  return { startFen: game.startFen, moves, side: game.playerSide, title: '', ...(ownRow(db, game.id) ? { gameId: game.id } : {}) };
}

/** The same on any other board: a line of their own, the Board, a position they just solved. */
function onTheirBoard({ fen, recentMoves, playerSide }: CoachRequest): ShownBoard {
  const { startFen, moves } = historyFromSans(fen, recentMoves);
  return { startFen, moves: [...moves], side: playerSide ?? turnOf(fen), title: '' };
}

/** Where the screen keeps the answer back, the Coach isn't told of the mistakes that wait to be tried either. */
const keptBackFor = (app: AppContext, { hideWinningChances }: CoachRequest) => (hideWinningChances ? stillToTry(app) : undefined);

/** The request with the desktop Engine's facts, and what people play after a line from its position. */
async function askOf(app: AppContext, req: CoachRequest, asked: OwnGame | undefined, signal?: AbortSignal): Promise<{ ask: CoachAsk; people?: AskPeople }> {
  if (req.job === 'about-player') {
    const { question = '', threadId } = req;
    const said = app.coach.saidIn(threadId);
    return { ask: { job: req.job, fen: INITIAL_FEN, recentMoves: [], candidates: [], question, player: everythingAbout(app), lately: latelyLines(app), told: [...workLine(app), ...planLine(app), ...pupilLines(app), ...toldLines(app, said), ...olderLines(app, said)], corrections: getSettings(app.db).corrections, ...(asked ? { thisGame: thisGame(app, asked) } : {}), ...(threadId ? { threadId } : {}) } };
  }
  const rating = knownPlayerMaiaRating(app.db);
  const history = historyFromSans(req.fen, Array.isArray(req.recentMoves) ? req.recentMoves : []);
  const ask = withReviewScores(app.db, req.gameId, await app.desktopEngine.factsFor(req, signal));
  // In someone else's game, the sample game included, the Coach names the sides by colour, never as "you" (#33).
  const game = typeof req.gameId === 'number' ? findGame(app.db, req.gameId) : undefined;
  if (game && (game.source === 'sample' || !ownersGame(getProfile(app.db), game))) ask.ownGame = false;
  else if (req.job === 'why' && ask.move && ask.playerSide === turnOf(ask.fen) && !ask.othersMoves && !ask.lessonFocus) ask.player = aboutMove(app, ask);
  // Read beside a move that is no key moment.
  const said = req.job === 'why' && game && !ask.shown && ask.move ? app.coach.saidOf({ ...ask, job: 'review-move' }, ask.move.uci) : undefined;
  if (said) ask.shown = said;
  // Only for what somebody typed: with nothing to ask of it, it would only distract from the move.
  if (req.job === 'why' && req.question?.trim() && ask.ownGame !== false && !ask.lessonFocus) {
    const from = game?.id ?? (Number.isInteger(req.fromGame) ? req.fromGame : undefined);
    const keptBack = keptBackFor(app, req);
    ask.lately = latelyLines(app, { except: from, keptBack });
    ask.told = [...workLine(app), ...toldLines(app, app.coach.saidIn(req.threadId))];
    ask.corrections = getSettings(app.db).corrections;
    if (req.weAsked) ask.weAsked = weAsked(app, req.weAsked);
    const whole = from !== undefined && wholeGame(app, from, keptBack);
    if (whole) ask.wholeGame = whole;
  }
  const people = peopleFrom({ service: app.temptingMoves, rating, history });
  return { ask, ...(people ? { people } : {}) };
}

export const coachHandlers: HandlerMap<'coach.ask' | 'coach.prepare' | 'coach.cancel' | 'coach.retry' | 'coach.find' | 'coach.models' | 'coach.remembered' | 'coach.forget'> = {
  'coach.remembered': async (_req, { app }) => ({ talks: remembered(app.db) }),
  'coach.forget': async ({ talk }, { app }) => {
    if (talk !== 'all' && !Number.isInteger(talk)) throw new AppError('bad-request', 'There is nothing to forget.');
    forget(app, talk);
    return { talks: remembered(app.db) };
  },
  'coach.cancel': async ({ requestId }, { cancelCoach }) => ({ cancelled: cancelCoach?.(requestId) ?? false }),
  'coach.retry': async ({ provider }, { app }) => app.coach.retry(provider),
  'coach.find': async (_req, { app }) => app.coach.lookAgain(),
  'coach.models': async (_req, { app }) => {
    const models = await app.coach.similarModels();
    return models ? { models } : {};
  },
  'coach.prepare': async (req, { app, signal }) => {
    check(req);
    if (req.job !== 'why') throw new AppError('bad-request', 'Only a Why Question is prepared.');
    await app.coach.assertAvailable();
    const { ask, people } = await askOf(app, req, undefined, signal);
    await app.coach.prepare(ask, { engine: app.desktopEngine, ...(signal ? { signal } : {}), ...(people ? { people } : {}) });
    return {};
  },
  'coach.ask': (req, { app, delta, signal: client, connected }) => {
    const started = Date.now();
    const deadlineMs = app.coach.deadlineFor(req.job);
    return withCoachDeadline(client, async (signal) => {
      check(req);
      // What somebody typed gets an answer from every model.
      if (saidInPlay(req.job) && !req.question && !app.coach.speaksInPlay) throw new AppError('coach-unavailable', 'The app says this itself.');
      const provider = app.coach.provider;
      // Check the Coach can answer before spending the Engine's time on the facts.
      await app.coach.assertAvailable();
      signal.throwIfAborted();
      // Under a game's summary they ask about that game.
      const asked = req.job === 'about-player' && req.gameId !== undefined ? ownRow(app.db, req.gameId) : undefined;
      const { people, ...of } = await askOf(app, req, asked, signal);
      let { ask } = of;
      // The desktop's Engine sees no Blunder: then there is nothing for the Coach to explain.
      if (req.job === 'live-coaching' && !(ask.move && isBadGrade(ask.move.grade))) throw new AppError('bad-request', 'The move is not a Blunder.');
      if (req.job === 'about-player' && !ask.question?.trim()) throw new AppError('bad-request', 'There is no question.');
      if (saidInPlay(req.job) && !ask.move) throw new AppError('bad-request', 'There is no move to explain.');
      signal.throwIfAborted();
      app.coach.assertProvider(provider);
      const said = req.job === 'about-player' ? app.coach.saidIn(req.threadId) : [];
      const board = req.job === 'about-player' ? boardFor(app, asked, delta, signal) : undefined;
      const onBoard = req.board && await board?.onScreen(req.board);
      // Also under the sample game or a friend's, where a newcomer's first question may come.
      const typed = req.job === 'why' && !!req.question?.trim() && !ask.lessonFocus;
      const inReview = typed ? beforeMove(app, req) : undefined;
      const inOwn = inReview?.gameId !== undefined;
      // While they still look for a move, a button's name could tell what to look for.
      const side = turnOf(ask.fen);
      const move = typed && ask.move ? { uci: ask.move.uci, san: ask.move.san, side, takenBack: !!inReview || (side === ask.playerSide && isBadGrade(ask.move.grade)) } : undefined;
      const starts = (req.job === 'about-player' && !req.board?.find) || typed ? new Starts(app, { open: req.gameId, elsewhere: typed && !inOwn, move }) : undefined;
      const options: AskOptions = {
        ...(starts ? { starts: starts.names } : {}),
        ...(board ? { board } : {}), ...(onBoard ? { onBoard } : {}),
        ...(ask.lately ? { games: gamesFor(app, keptBackFor(app, req), (status) => delta('', status), signal) } : {}),
        signal, engine: app.desktopEngine, onStatus: (status) => delta('', status), onChecked: (lines) => delta('', '', lines),
        ...(people ? { people } : {}),
        wasPlayed: (named) => wasPlayed(app, named),
      };
      const explained = beingExplained(app.db, req.gameId, ask);
      if (explained) {
        await app.coach.prepare(ask, options);
        delta('', FIRST_THE_REVIEW);
        await explained(signal);
        signal.throwIfAborted();
        app.coach.assertProvider(provider);
        ask = withReviewScores(app.db, req.gameId, ask);
      }
      const { picked, planned, ...reply } = await app.coach.ask(ask, (text) => delta(text), {
        ...options,
        // Its own time ends just before this request's, so it can still say what it checked.
        ...(deadlineMs ? { deadlineMs: deadlineMs - (Date.now() - started) - 500 } : {}),
      });
      if (req.job === 'why' && req.fromGame !== undefined && side === ask.playerSide) chanceTold(app, ask.fen);
      if (!starts && req.job !== 'about-player') return reply;
      const games = req.job !== 'about-player' && !inOwn ? [] : gamesNamed(app, reply.text, [...(ask.player ?? []), ...(ask.lately ?? []), ...(options.games?.said ?? [])], [...(ask.told ?? []), ...said], asked);
      const plan = starts?.plan(planned ?? []) ?? [];
      return { ...reply, ...(plan.length >= PLAN_STEPS.from ? { plan } : {}), ...(games.length ? { games } : {}), ...(picked ? starts?.under(picked, { board: board?.before ?? inReview ?? (typed ? onTheirBoard(req) : undefined), games }) : {}) };
    }, deadlineMs).catch((err: unknown) => {
      // Still connected: the Player went on, and didn't close the app.
      if (req.job === 'lesson-turn' && client?.aborted && connected()) countToday(app.db, app.clock, LEFT_LESSON);
      throw err;
    });
  },
};
