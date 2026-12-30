// Reviews: the desktop Engine's grades for every move and its key moments, at most five, saved as
// soon as the last move is graded. The Coach's words come after, one call at a time, for what the
// Player opens: a key moment's explanation, or the overview of the whole game. What the
// Coach has written is saved, and reread with no Coach call.
import type { GradedMove } from '@chess-coach/shared/analysis';
import { betterOptions, momentOf, pickKeyMoments } from '@chess-coach/shared/key-moments';
import type { CoachAsk, FoundFalse } from '@chess-coach/shared/coach/types';
import { otherSide } from '@chess-coach/shared/chess';
import { gameFacts, namedMoves, wonButNotWon } from '@chess-coach/shared/overview';
import { reviewMoveFacts, withReviewFacts } from './review-facts.ts';
import type { GameDetail, KeyMoment, Review, ReviewOverview, ReviewWords } from '@chess-coach/shared/protocol';
import { type Clock, iso } from './clock.ts';
import { all, one, transaction, type Db } from './db.ts';
import { AppError } from './errors.ts';
import { sampleGrades } from './sample-review.ts';
import { gameRatings, ownersGame } from './game-record.ts';
import { getGame } from './games.ts';
import { openingMoment } from './opening-moment.ts';
import { DEFAULT_RATING } from './tempting-moves/port.ts';
import { lostOnTime } from './player-picture.ts';
import { getProfile } from './profile.ts';
import { knownPlayerMaiaRating } from './tempting-moves/rating.ts';
import { THINK_DEEPER_DEADLINE_MS } from './coach/deadline.ts';
import type { TemptingMovesService } from './tempting-moves/service.ts';
import type { CoachService } from './coach/service.ts';
import type { EngineService } from './engine/service.ts';

export function getReview(db: Db, gameId: number): Review | null {
  const row = one<{ created_at: string; counted: number; overview: string | null; moments: string }>(db, 'SELECT * FROM reviews WHERE game_id = ?', gameId);
  if (!row) return null;
  const game = getGame(db, gameId);
  const moves = all<{ data: string }>(db, 'SELECT data FROM graded_moves WHERE game_id = ? ORDER BY ply', gameId).map(
    (r) => JSON.parse(r.data) as GradedMove,
  );
  if (moves.length !== game.moves.length || moves.some((m, i) => m.ply !== i + 1 || m.uci !== game.moves[i])) return null;
  // Older Reviews recommended moves by rank alone. Read the options from the saved Engine
  // lines for every Review without changing those lines or rewriting the saved moment.
  const moments = JSON.parse(row.moments) as KeyMoment[];
  for (const m of moments) {
    const move = moves[m.ply - 1];
    m.betterOptions = move ? betterOptions(move) : [];
  }
  const overview = row.overview ? (JSON.parse(row.overview) as ReviewOverview) : null;
  // What the Coach still owes. Never an overview that a Review made without
  // one, or from before there were overviews, is missing.
  const owed = one<{ want_overview: number }>(db, 'SELECT want_overview FROM review_pending WHERE game_id = ?', gameId);
  const overviewPending = !!owed?.want_overview && !overview;
  return {
    gameId,
    playerSide: game.playerSide,
    result: game.result,
    ...(owed && (overviewPending || moments.some((m) => !m.explanation)) ? { commentaryPending: true } : {}),
    ...(overviewPending ? { overviewPending } : {}),
    createdAt: row.created_at,
    counted: row.counted === 1,
    overview,
    moments,
    moves,
  };
}

export { reviewScores } from './review-facts.ts';

/**
 * A Why Question asked from a Review: the positions either side of the move scored from the
 * desktop's own graded moves, as the Review's bar and key moments score them.
 * At a key moment also what the Review said about it, for the Coach not to say again.
 * Any other ask, or a move this game's Review didn't grade, comes back unchanged.
 */
export function withReviewScores(db: Db, gameId: unknown, ask: CoachAsk): CoachAsk {
  if (typeof gameId !== 'number' || !ask.move) return ask;
  const review = getReview(db, gameId);
  const shown = review?.moments.find((m) => m.fenBefore === ask.fen && review.moves[m.ply - 1]?.uci === ask.move?.uci)?.explanation;
  return withReviewFacts(review?.moves ?? [], shown ? { ...ask, shown } : ask);
}

/**
 * How to wait for the explanation the Coach is writing about the move of this Why Question, so that the
 * answer doesn't say it again. Nothing when none is being written, or when the question names a move
 * the explanation won't be about: neither the one played nor the best one.
 */
export function beingExplained(db: Db, gameId: unknown, ask: CoachAsk): ((signal: AbortSignal) => Promise<void>) | undefined {
  if (ask.job !== 'why' || typeof gameId !== 'number' || ask.asked?.some((m) => m.uci !== ask.candidates[0]?.uci)) return undefined;
  const review = getReview(db, gameId);
  const ply = review?.moments.find((m) => m.fenBefore === ask.fen && review.moves[m.ply - 1]?.uci === ask.move?.uci)?.ply;
  const being = ply && writing.get(db)?.get(partKey(gameId, ply));
  if (!being) return undefined;
  return async (signal) => {
    const stop = AbortSignal.any([signal, AbortSignal.timeout(EXPLANATION_MS)]);
    await Promise.race([being.catch(() => undefined), new Promise((done) => stop.addEventListener('abort', done, { once: true }))]);
  };
}
/** A key moment takes about ten seconds in all. A question waits no longer than this for it. */
const EXPLANATION_MS = 15_000;

export interface ReviewDeps {
  db: Db;
  clock: Clock;
  coach: CoachService;
  engine: EngineService;
  /** The moves many players would reach for at each key moment; none without it. */
  tempting?: TemptingMovesService;
}

/** What grading a game needs: never the Coach. */
type GradingDeps = Pick<ReviewDeps, 'db' | 'clock' | 'engine' | 'tempting'>;

/** A Review being graded, the requests waiting for it, and how far it has got, for a request that joins late. */
interface Making {
  made: Promise<Review>;
  listeners: Set<(done: number, total: number) => void>;
  progress: [done: number, total: number] | undefined;
}

/** Reviews being graded right now, per database and game, so a second request joins the first. */
const inFlight = new WeakMap<Db, Map<number, Making>>();
/** What the Coach is writing right now, per database, game and part, so nothing is asked for twice. */
const writing = new WeakMap<Db, Map<string, Promise<ReviewWords>>>();
/** A key moment by its ply, or 0 for the overview: no move has ply 0. */
const partKey = (gameId: number, ply = 0) => `${gameId} ${ply}`;

/** Whether a Review of this game is being graded right now. */
export function reviewInProgress(db: Db, gameId: number): boolean {
  return inFlight.get(db)?.has(gameId) ?? false;
}

/** Whether the Coach is writing about this game right now. */
export function coachWriting(db: Db, gameId: number): boolean {
  return [...(writing.get(db)?.keys() ?? [])].some((key) => key.startsWith(`${gameId} `));
}

/**
 * Drops a game's Review, for a game whose side changed or that is being deleted. Run it inside
 * that change's transaction.
 */
export function dropReview(db: Db, gameId: number): void {
  db.prepare('DELETE FROM graded_moves WHERE game_id = ?').run(gameId);
  db.prepare('DELETE FROM reviews WHERE game_id = ?').run(gameId);
}

/**
 * Grades the whole game on the desktop's Engine and saves it. These grades are the record
 * that counts, even where an Engine Game showed others. It never waits for the Coach.
 * A request for a Review that is already being made joins that one rather than making a second,
 * so a double click saves one Review. A request that joins late
 * first hears how far the Review has got. Only `signal` stops a Review: a request that goes away
 * with its connection leaves it to finish and be saved.
 */
export async function startReview(
  deps: GradingDeps,
  gameId: number,
  progress: (done: number, total: number) => void,
  signal?: AbortSignal,
): Promise<Review> {
  let running = inFlight.get(deps.db);
  if (!running) inFlight.set(deps.db, (running = new Map()));
  let making = running.get(gameId);
  if (making) {
    if (making.progress) progress(...making.progress);
  } else {
    const existing = getReview(deps.db, gameId);
    if (existing) return existing;
    const m: Making = {
      listeners: new Set(),
      progress: undefined,
      made: Promise.resolve().then(() => makeReview(deps, gameId, (done, total) => {
        m.progress = [done, total];
        for (const l of m.listeners) l(done, total);
      }, signal)).finally(() => running.delete(gameId)),
    };
    running.set(gameId, (making = m));
  }
  making.listeners.add(progress);
  try {
    return await making.made;
  } finally {
    making.listeners.delete(progress);
  }
}

function queueCommentary(db: Db, gameId: number, moments: number, plies: number): void {
  const overview = plies > 0;
  db.prepare('DELETE FROM review_pending WHERE game_id = ?').run(gameId);
  if (overview || moments) {
    db.prepare('INSERT INTO review_pending (game_id, want_overview) VALUES (?, ?)').run(gameId, overview ? 1 : 0);
  }
}

/** Never count the first part of a game or lose grades to a failed Coach call. */
function saveGrades(db: Db, clock: Clock, game: GameDetail, graded: GradedMove[], first?: number): void {
  if (graded.length !== game.moves.length || graded.some((m, i) => m.ply !== i + 1 || m.uci !== game.moves[i])) {
    throw new AppError('engine-unavailable', 'The Engine couldn’t grade the whole game. Start the Review again.');
  }
  const moments = pickKeyMoments(graded, game.playerSide).map((m) => ({ ...momentOf(m), ...(m.ply === first ? { first: true as const } : {}) }));
  const counts = game.source !== 'sample' && ownersGame(getProfile(db), game);
  transaction(db, () => {
    // A stale, incomplete Review goes first.
    dropReview(db, game.id);
    const put = db.prepare(
      'INSERT INTO graded_moves (game_id, ply, side, uci, san, grade, win_loss, data) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    );
    for (const m of graded) put.run(game.id, m.ply, m.side, m.uci, m.san, m.grade, m.winLoss, JSON.stringify(m));
    db.prepare('INSERT INTO reviews (game_id, created_at, moments, counted) VALUES (?, ?, ?, ?)').run(
      game.id, iso(clock), JSON.stringify(moments), counts ? 1 : 0,
    );
    queueCommentary(db, game.id, moments.length, graded.length);
  });
}

async function makeReview(
  { db, clock, engine, tempting }: GradingDeps,
  gameId: number,
  progress: (done: number, total: number) => void,
  signal?: AbortSignal,
): Promise<Review> {
  const game = getGame(db, gameId);
  const cached = sampleGrades(game, engine.settings);
  if (cached) progress(cached.length + 1, cached.length + 1);
  const graded = cached ?? await engine.gradeGame(game.moves, game.startFen, progress, signal);
  signal?.throwIfAborted();
  const opponent = gameRatings(game)[otherSide(game.playerSide)] ?? knownPlayerMaiaRating(db) ?? DEFAULT_RATING;
  const moments = pickKeyMoments(graded, game.playerSide);
  // The sample walkthrough starts on its bishop sacrifice at every Engine depth.
  const example = game.source === 'sample' ? moments.find((m) => m.san === 'Bxf7+')?.ply : undefined;
  const first = example ?? (tempting && await openingMoment(moments, graded, async (ply) =>
    (await tempting.suggestMaia({ startFen: game.startFen, moves: game.moves.slice(0, ply), rating: opponent, ...(signal ? { signal } : {}) }))?.probabilities));
  saveGrades(db, clock, game, graded, first);
  return getReview(db, gameId)!;
}

function wordsOf(db: Db, gameId: number): ReviewWords {
  const { overview, moments, commentaryPending, overviewPending } = getReview(db, gameId)!;
  return { overview, moments, ...(commentaryPending ? { commentaryPending } : {}), ...(overviewPending ? { overviewPending } : {}) };
}

/**
 * The Coach's words on one part of a saved Review: the key moment at `ply`, or the whole game without
 * one. Words already saved come back with no Coach call, and a part being written is joined, so two
 * devices, or a connection that drops and asks again, cost one call. Each part is saved by itself:
 * a call that fails loses nothing else. Like grading, only `signal` stops it.
 */
export async function explainReview(deps: ReviewDeps, gameId: number, ply?: number, signal?: AbortSignal): Promise<ReviewWords> {
  const { db } = deps;
  let running = writing.get(db);
  if (!running) writing.set(db, (running = new Map()));
  const key = partKey(gameId, ply);
  const joined = running.get(key);
  if (joined) return joined;
  const review = getReview(db, gameId);
  if (!review) throw new AppError('not-found', 'That game has no Review.');
  const moment = ply === undefined ? undefined : review.moments.find((m) => m.ply === ply);
  if (ply !== undefined && !moment) throw new AppError('bad-request', 'That move is not a key moment of the Review.');
  // Only what the Review still wants: one made without an overview stays as it is.
  if (moment ? !review.commentaryPending || moment.explanation : !review.overviewPending) return wordsOf(db, gameId);
  const written = (moment
    ? explainMoment(deps, review, moment.ply, signal)
    : writeOverview(deps, review, signal)
  ).finally(() => running.delete(key));
  running.set(key, written);
  return written;
}

/** Saves one part next to whatever else was saved meanwhile. */
function saveWords({ db }: ReviewDeps, review: Review, save: () => void): ReviewWords {
  const { gameId, createdAt } = review;
  transaction(db, () => {
    if (getReview(db, gameId)?.createdAt !== createdAt) throw new AppError('cancelled', 'The Review changed. Open it again.');
    save();
    if (!getReview(db, gameId)!.commentaryPending) db.prepare('DELETE FROM review_pending WHERE game_id = ?').run(gameId);
  });
  return wordsOf(db, gameId);
}

async function writeOverview(deps: ReviewDeps, review: Review, signal?: AbortSignal): Promise<ReviewWords> {
  const { db, coach } = deps;
  const { gameId, moves: graded } = review;
  const game = getGame(db, gameId);
  const winLost = wonButNotWon(game, review);
  const facts = { ...gameFacts(game, graded, review.moments.map((m) => graded[m.ply - 1]!), getProfile(db).lichessRating), ...(winLost ? { winLost } : {}), ...(game.takenBack ? { takenBack: game.takenBack } : {}), ...(lostOnTime({ pgn: game.pgn, result: game.result, player_side: game.playerSide }) ? { lostOnTime: true as const } : {}) };
  const reply = await coach.ask(
    {
      job: 'review-overview',
      fen: graded.at(-1)?.fenAfter ?? game.startFen,
      recentMoves: graded.map((g) => g.san),
      playerSide: game.playerSide,
      candidates: [],
      game: facts,
      ...(ownersGame(getProfile(db), game) ? {} : { ownGame: false }),
    },
    () => {},
    signal ? { signal } : {},
  );
  signal?.throwIfAborted();
  const overview: ReviewOverview = { text: reply.text, moves: namedMoves(facts, reply.text) };
  return saveWords(deps, review, () => db.prepare('UPDATE reviews SET overview = ? WHERE game_id = ?').run(JSON.stringify(overview), gameId));
}

async function explainMoment(deps: ReviewDeps, review: Review, ply: number, signal?: AbortSignal): Promise<ReviewWords> {
  const { db, coach, engine } = deps;
  const { gameId, moves: graded } = review;
  const game = getGame(db, gameId);
  const m = graded[ply - 1]!;
  await coach.assertAvailable();
  // What the opponent threatened before the move: the brief keeps it only when the Engine's best
  // reply to the move is that threat, so the Coach can say the move left it on.
  const threat = await engine.threat(m.fenBefore);
  const ask: CoachAsk = {
    job: 'review-moment',
    fen: m.fenBefore,
    recentMoves: graded.slice(0, ply - 1).map((g) => g.san),
    playerSide: game.playerSide,
    ...reviewMoveFacts(graded, ply),
    ...(threat ? { threat } : {}),
    ...(ownersGame(getProfile(db), game) ? {} : { ownGame: false }),
  };
  signal?.throwIfAborted();
  const write = (foundFalse?: FoundFalse[]) => coach.ask(ask, () => {}, {
    ...(foundFalse ? { foundFalse } : {}),
    ...(signal ? { signal } : {}),
    engine,
    deadlineMs: THINK_DEEPER_DEADLINE_MS,
  });
  const first = await write();
  // The app's own reason can't stand in: at such moves it often has none.
  const reply = first.lostReason ? await write(first.lostReason).catch(() => first) : first;
  signal?.throwIfAborted();
  // Saved without words, the moment would be asked about again at once, and again after that.
  if (!reply.text) throw new AppError('coach-error', 'The Coach’s answer didn’t fit the position. Try asking again.');
  const explained: KeyMoment = {
    ...momentOf(m),
    explanation: reply.text,
    arrows: reply.arrows,
  };
  return saveWords(deps, review, () => {
    const moments = getReview(db, gameId)!.moments.map((x) => (x.ply === ply ? { ...x, ...explained } : x));
    db.prepare('UPDATE reviews SET moments = ? WHERE game_id = ?').run(JSON.stringify(moments), gameId);
  });
}
