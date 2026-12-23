// Reviews: the desktop Engine's grades for every move (ADR 0007) and the 3 to 5 key moments, saved as
// soon as the last move is graded. The Coach's words come after, one call at a time, for what the
// Player opens: a key moment's explanation, or the overview of the whole game (ADR 0021). What the
// Coach has written is saved, and reread with no Coach call.
import type { GradedMove } from '@chess-coach/shared/analysis';
import { playSan, playUci } from '@chess-coach/shared/chess';
import { changesContinuation } from '@chess-coach/shared/reply-comparison';
import { isSoundGrade, type MoveGrade } from '@chess-coach/shared/grader';
import { betterOptions, pickKeyMoments } from '@chess-coach/shared/key-moments';
import type { CoachAsk } from '@chess-coach/shared/coach/types';
import { gameFacts, namedMoves } from '@chess-coach/shared/overview';
import { reviewMoveFacts, withReviewFacts } from './review-facts.ts';
import type { GameDetail, KeyMoment, Review, ReviewOverview, ReviewWords } from '@chess-coach/shared/protocol';
import { type Clock, iso } from './clock.ts';
import { all, one, transaction, type Db } from './db.ts';
import { AppError } from './errors.ts';
import { sampleGrades } from './sample-review.ts';
import { gamePitch } from './game-pitch.ts';
import { getGame } from './games.ts';
import type { EngineCall } from './coach/engine-tool.ts';
import { THINK_DEEPER_DEADLINE_MS } from './coach/real.ts';
import { addCoachNote, addGradeCounts, removeGradeCounts } from './profile.ts';
import { getSettings } from './settings.ts';
import { guessTempting, withTempting } from './tempting-moves/ask.ts';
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
  // What the Coach still owes. The overview only while Settings want one, and never one that a
  // Review made without it, or from before there were overviews, is missing.
  const owed = one<{ want_overview: number }>(db, 'SELECT want_overview FROM review_pending WHERE game_id = ?', gameId);
  const overviewPending = !!owed?.want_overview && !overview && getSettings(db).reviewOverview;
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
 * The Coach can ask for the position after one move, or ask about that move in the original
 * position. Keep the Engine's first reply. When it agrees with the saved line,
 * also look for an already checked Best or Good reply that changes what the
 * saved next move does. Never treat the move suggested by the question as evidence.
 */
export function checkedRepliesFor(moment: GradedMove, calls: readonly EngineCall[]): NonNullable<KeyMoment['checkedReplies']> {
  const checked: KeyMoment['checkedReplies'] = [];
  for (const { question, answer, refused } of calls) {
    if (!answer || refused || (question.line?.length ?? 0) > 1) continue;
    const afterMove = question.line?.length === 1;
    const first = afterMove
      ? answer.lastMove && playSan(moment.fenBefore, answer.lastMove.san)
      : answer.move && playUci(moment.fenBefore, answer.move.uci);
    if (!first || answer.fen !== (afterMove ? first.fenAfter : moment.fenBefore)) continue;
    if (first.uci !== moment.uci && !moment.candidates.some((c) => c.uci === first.uci)) continue;
    const answers = afterMove ? answer.candidates : answer.move?.replies;
    const top = answers?.[0];
    const reply = top && playUci(first.fenAfter, top.uci);
    if (!reply || !answers || !top) continue;
    const saved = moment.candidates.find((c) => c.uci === first.uci)?.pv.slice(1, 3);
    const extra = saved && saved[0] === reply.uci && isSoundGrade(top.grade)
      ? answers.slice(1).find((r) => isSoundGrade(r.grade) && changesContinuation(first.fenAfter, saved, r.uci))
      : undefined;
    const original = answers.find((r) => r.uci === saved?.[0]);
    const weaker = original && original.uci !== reply.uci && !isSoundGrade(original.grade)
      ? { uci: original.uci, grade: original.grade } : undefined;
    for (const uci of extra ? [reply.uci, extra.uci] : [reply.uci]) {
      if (checked.some((c) => c.move === first.uci && c.reply === uci)) continue;
      checked.push({ move: first.uci, reply: uci, ...(weaker ? { weaker } : {}) });
    }
  }
  return checked;
}

/**
 * A Why Question asked from a Review: the positions either side of the move scored from the
 * desktop's own graded moves, as the Review's bar and key moments score them (ADR 0007).
 * Any other ask, or a move this game's Review didn't grade, comes back unchanged.
 */
export function withReviewScores(db: Db, gameId: unknown, ask: CoachAsk): CoachAsk {
  if (typeof gameId !== 'number' || !ask.move) return ask;
  return withReviewFacts(getReview(db, gameId)?.moves ?? [], ask);
}

export interface ReviewDeps {
  db: Db;
  clock: Clock;
  coach: CoachService;
  engine: EngineService;
  /** The moves many players would reach for at each key moment (ADR 0011); none without it. */
  tempting?: TemptingMovesService;
}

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
 * Drops a game's Review and takes back the Move Grades it counted into the Player Profile, for a
 * game whose side changed or that is being deleted. Run it inside that change's transaction.
 */
export function dropReview(db: Db, gameId: number): void {
  const review = one<{ counted: number }>(db, 'SELECT counted FROM reviews WHERE game_id = ?', gameId);
  if (!review) return;
  const game = getGame(db, gameId);
  // A Review that never counted into the Player Profile (the sample game's, a game the owner didn't
  // play) has nothing to take back. It is the Review's own record: who played may read otherwise now.
  if (review.counted === 1) {
    const grades = all<{ grade: MoveGrade }>(db, 'SELECT grade FROM graded_moves WHERE game_id = ? AND side = ?', gameId, game.playerSide);
    removeGradeCounts(db, game.opening, grades.map((g) => g.grade));
  }
  db.prepare('DELETE FROM graded_moves WHERE game_id = ?').run(gameId);
  db.prepare('DELETE FROM reviews WHERE game_id = ?').run(gameId);
}

/**
 * Grades the whole game on the desktop's Engine (ADR 0007) and saves it. These grades are the record
 * that counts, even where an Engine Game showed others. It never waits for the Coach (ADR 0021).
 * A request for a Review that is already being made joins that one rather than making a second,
 * so a double click saves one Review and counts its Move Grades once. A request that joins late
 * first hears how far the Review has got. Only `signal` stops a Review: a request that goes away
 * with its connection leaves it to finish and be saved.
 */
export async function startReview(
  deps: Pick<ReviewDeps, 'db' | 'clock' | 'engine'>,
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

function localMoment(m: GradedMove): KeyMoment {
  return {
    ply: m.ply, san: m.san, uci: m.uci, grade: m.grade, fenBefore: m.fenBefore,
    betterOptions: betterOptions(m), explanation: '', arrows: [],
  };
}

/** A corrected result changes the story of the game, never the positions. */
export function invalidateCommentary(db: Db, gameId: number): void {
  const review = getReview(db, gameId);
  if (!review) return;
  const moments = review.moments.map(m => localMoment(review.moves[m.ply - 1]!));
  db.prepare('UPDATE reviews SET overview = NULL, moments = ? WHERE game_id = ?').run(JSON.stringify(moments), gameId);
  queueCommentary(db, gameId, moments.length, review.moves.length);
}

function queueCommentary(db: Db, gameId: number, moments: number, plies: number): void {
  const overview = plies > 0 && getSettings(db).reviewOverview;
  db.prepare('DELETE FROM review_pending WHERE game_id = ?').run(gameId);
  if (overview || moments) {
    db.prepare('INSERT INTO review_pending (game_id, want_overview) VALUES (?, ?)').run(gameId, overview ? 1 : 0);
  }
}

/** Never count the first part of a game or lose grades to a failed Coach call. */
function saveGrades(db: Db, clock: Clock, game: GameDetail, graded: GradedMove[]): void {
  if (graded.length !== game.moves.length || graded.some((m, i) => m.ply !== i + 1 || m.uci !== game.moves[i])) {
    throw new AppError('engine-unavailable', 'The Engine couldn’t grade the whole game. Start the Review again.');
  }
  const moments = pickKeyMoments(graded, game.playerSide).map(localMoment);
  const counts = game.source !== 'sample' && gamePitch(db, game).pitch?.ownGame !== false;
  transaction(db, () => {
    // Replacing a stale, incomplete Review must also unwind any old counts.
    dropReview(db, game.id);
    const put = db.prepare(
      'INSERT INTO graded_moves (game_id, ply, side, uci, san, grade, win_loss, data) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    );
    for (const m of graded) put.run(game.id, m.ply, m.side, m.uci, m.san, m.grade, m.winLoss, JSON.stringify(m));
    db.prepare('INSERT INTO reviews (game_id, created_at, moments, counted) VALUES (?, ?, ?, ?)').run(
      game.id, iso(clock), JSON.stringify(moments), counts ? 1 : 0,
    );
    if (counts) addGradeCounts(db, game.opening, graded.filter(m => m.side === game.playerSide).map(m => m.grade));
    queueCommentary(db, game.id, moments.length, graded.length);
  });
}

async function makeReview(
  { db, clock, engine }: Pick<ReviewDeps, 'db' | 'clock' | 'engine'>,
  gameId: number,
  progress: (done: number, total: number) => void,
  signal?: AbortSignal,
): Promise<Review> {
  const game = getGame(db, gameId);
  const cached = sampleGrades(game, engine.settings);
  if (cached) progress(cached.length + 1, cached.length + 1);
  const graded = cached ?? await engine.gradeGame(game.moves, game.startFen, progress, signal);
  signal?.throwIfAborted();
  saveGrades(db, clock, game, graded);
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
  // Only what the Review still wants: one made with the overview off, or before there was one, stays as it is.
  if (moment ? !review.commentaryPending || moment.explanation : !review.overviewPending) return wordsOf(db, gameId);
  const others = review.moments.filter((m) => m.ply !== ply);
  const last = others.every((m) => m.explanation || running.has(partKey(gameId, m.ply)));
  const written = (moment
    // The Review's one Player Profile note is the overview's, which sees the whole game. Without an
    // overview, the last key moment may write it.
    ? explainMoment(deps, review, moment.ply, review.counted && last && !review.overview && !review.overviewPending, signal)
    : writeOverview(deps, review, signal)
  ).finally(() => running.delete(key));
  running.set(key, written);
  return written;
}

/** Saves one part next to whatever else was saved meanwhile, and the note it came with. */
function saveWords({ db, clock }: ReviewDeps, review: Review, note: string | null, save: () => void): ReviewWords {
  const { gameId, createdAt, counted } = review;
  transaction(db, () => {
    if (getReview(db, gameId)?.createdAt !== createdAt) throw new AppError('cancelled', 'The Review changed. Open it again.');
    save();
    if (counted && note) addCoachNote(db, clock, note, gameId);
    if (!getReview(db, gameId)!.commentaryPending) db.prepare('DELETE FROM review_pending WHERE game_id = ?').run(gameId);
  });
  return wordsOf(db, gameId);
}

async function writeOverview(deps: ReviewDeps, review: Review, signal?: AbortSignal): Promise<ReviewWords> {
  const { db, coach } = deps;
  const { gameId, moves: graded, counted } = review;
  const game = getGame(db, gameId);
  const { pitch } = gamePitch(db, game);
  const facts = gameFacts(game, graded, review.moments.map((m) => graded[m.ply - 1]!));
  const reply = await coach.ask(
    {
      job: 'review-overview',
      fen: graded.at(-1)?.fenAfter ?? game.startFen,
      recentMoves: graded.map((g) => g.san),
      playerSide: game.playerSide,
      candidates: [],
      opening: game.opening,
      allowNote: counted,
      game: facts,
      ...(pitch ? { pitch } : {}),
    },
    () => {},
    { holdNote: true, ...(signal ? { signal } : {}) },
  );
  signal?.throwIfAborted();
  const overview: ReviewOverview = { text: reply.text, moves: namedMoves(facts, reply.text, reply.moves) };
  return saveWords(deps, review, reply.note, () => db.prepare('UPDATE reviews SET overview = ? WHERE game_id = ?').run(JSON.stringify(overview), gameId));
}

async function explainMoment(deps: ReviewDeps, review: Review, ply: number, allowNote: boolean, signal?: AbortSignal): Promise<ReviewWords> {
  const { db, coach, engine, tempting } = deps;
  const { gameId, moves: graded } = review;
  const game = getGame(db, gameId);
  const { pitch, maia } = gamePitch(db, game);
  const m = graded[ply - 1]!;
  await coach.assertAvailable();
  // The moves many players would reach for at the moment (ADR 0011), from the game's own moves.
  const guess = tempting && guessTempting('review-moment', { service: tempting, fen: m.fenBefore, playerSide: game.playerSide, ...maia, history: { startFen: game.startFen, moves: game.moves.slice(0, ply - 1) }, ...(signal ? { signal } : {}) });
  // What the opponent threatened before the move: the brief keeps it only when the Engine's best
  // reply to the move is that threat, so the Coach can say the move left it on.
  const threat = await engine.threat(m.fenBefore);
  const ask = await withTempting(
    {
      job: 'review-moment',
      fen: m.fenBefore,
      recentMoves: graded.slice(0, ply - 1).map((g) => g.san),
      playerSide: game.playerSide,
      ...reviewMoveFacts(graded, ply),
      ...(threat ? { threat } : {}),
      opening: game.opening,
      allowNote,
      ...(pitch ? { pitch } : {}),
    },
    guess,
    engine,
  );
  signal?.throwIfAborted();
  let checkedReplies: KeyMoment['checkedReplies'];
  const reply = await coach.ask(ask, () => {}, {
    holdNote: true,
    ...(signal ? { signal } : {}),
    engine,
    deadlineMs: THINK_DEEPER_DEADLINE_MS,
    onReviewChecks: (calls) => { checkedReplies = checkedRepliesFor(m, calls); },
  });
  signal?.throwIfAborted();
  const explained: KeyMoment = {
    ...localMoment(m),
    ...(checkedReplies?.length ? { checkedReplies } : {}),
    explanation: reply.text,
    arrows: reply.arrows,
  };
  return saveWords(deps, review, reply.note, () => {
    const moments = getReview(db, gameId)!.moments.map((x) => (x.ply === ply ? explained : x));
    db.prepare('UPDATE reviews SET moments = ? WHERE game_id = ?').run(JSON.stringify(moments), gameId);
  });
}
