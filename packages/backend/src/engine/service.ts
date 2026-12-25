// The desktop's Engine (ADR 0007): it grades games for Reviews, grades Lesson turns, and computes
// every Engine fact in a Coach brief, so the Coach move guard checks the Coach against facts the
// backend produced, never facts a client sent. Each position is analysed once.
import { candidatesFrom, gradeFromAnalyses, gradeGame, type Candidate, type GradedMove } from '@chess-coach/shared/analysis';
import { INITIAL_FEN, isValidFen, playLine, playUci, recordedGameStatus, sansIn, turnOf, type Side } from '@chess-coach/shared/chess';
import { questionMove } from '@chess-coach/shared/coach/engine-tool';
import { movesInWords } from '@chess-coach/shared/coach/players-words';
import type { CoachAsk, CoachRequest } from '@chess-coach/shared/coach/types';
import { EngineCancelled, type Analysis, type Engine, type Waiting } from '@chess-coach/shared/engine';
import { findThreat, type Threat } from '@chess-coach/shared/threat';
import { AppError } from '../errors.ts';

export interface EngineSettings {
  depth: number;
  multiPv: number;
}

/** What the desktop grades with. Deeper than a browser, as it searches several positions at a time (ADR 0007). */
export const DESKTOP_ENGINE: EngineSettings = { depth: 16, multiPv: 5 };

const CACHE_SIZE = 2000;
/** A tenth of the time of a Review's search (ADR 0016). What is typical for a play question was measured at this depth, on one thread (ADR 0020). */
const SWEEP_DEPTH = 10;
/** A Coach question that asks for a longer look: this many plies more than the usual depth, over fewer lines. */
const DEEPER_BY = 4;
const DEEPER_LINES = 2;
/** How many moves a Why Question may name for the brief, each costing one search when it isn't a candidate. */
const MAX_ASKED = 2;

/**
 * The moves a question names that are legal in `fen`, besides `moveUci`, at most MAX_ASKED, in UCI.
 * Unless `moveUci` is the Player's own, a move that could also be played right after it is left
 * out: "Why not Nd4?" could then mean either side's move, and a wrong guess explains the wrong one.
 */
function namedMoves(fen: string, question: string, moveUci: string | undefined, playerSide: Side | undefined): string[] {
  const next = moveUci && turnOf(fen) !== playerSide ? playUci(fen, moveUci)?.fenAfter : undefined;
  const out: string[] = [];
  for (const san of sansIn(question, { pushes: true })) {
    const uci = questionMove(fen, san)?.uci;
    if (uci && uci !== moveUci && !out.includes(uci) && !(next && questionMove(next, san))) out.push(uci);
    if (out.length === MAX_ASKED) break;
  }
  return out;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;

/**
 * A client's text for the brief: control characters become spaces, and half of a UTF-16 pair is
 * replaced. JSON writes either as a 6-character escape, and the brief never trims a Lesson's focus,
 * so a forged one could otherwise push a brief over its budget (ADR 0004).
 */
const plainText = (text: string): string => text.replace(/\p{Cc}/gu, ' ').toWellFormed();

/** A client's Lesson context, checked field by field so a malformed one is refused rather than breaking the brief. */
function lessonOf(value: unknown): NonNullable<CoachAsk['lesson']> {
  const isEntry = (p: unknown) => isRecord(p) && typeof p.san === 'string' && typeof p.percent === 'number' && Number.isFinite(p.percent);
  if (
    !isRecord(value) ||
    typeof value.lessonId !== 'string' ||
    typeof value.opening !== 'string' ||
    typeof value.notes !== 'string' ||
    (value.isLessonMove !== undefined && typeof value.isLessonMove !== 'boolean') ||
    (value.shown !== undefined && typeof value.shown !== 'string') ||
    (value.answer !== undefined && typeof value.answer !== 'string') ||
    !Array.isArray(value.popularity) ||
    !value.popularity.every(isEntry)
  ) {
    throw new AppError('bad-request', 'The Lesson context is not valid.');
  }
  // A share of games is 0 to 100.
  const popularity = (value.popularity as { san: string; percent: number }[]).map(({ san, percent }) => ({ san: plainText(san), percent: Math.min(100, Math.max(0, percent)) }));
  return {
    lessonId: value.lessonId,
    opening: plainText(value.opening),
    notes: plainText(value.notes),
    popularity,
    // Whether the move is the Lesson's: when it isn't, the brief keeps the answer back.
    ...(typeof value.isLessonMove === 'boolean' ? { isLessonMove: value.isLessonMove } : {}),
    ...(typeof value.shown === 'string' ? { shown: plainText(value.shown) } : {}),
    // Only the guard reads it, and only if it is a legal move.
    ...(typeof value.answer === 'string' ? { answer: value.answer } : {}),
  };
}

/**
 * A client's Lesson focus (ADR 0012): three strings, copied alone, which the brief clips. It is
 * Lesson text from the client, never an Engine fact.
 */
function lessonFocusOf(value: unknown): NonNullable<CoachAsk['lessonFocus']> {
  if (!isRecord(value) || typeof value.lesson !== 'string' || typeof value.learningGoal !== 'string' || typeof value.keyIdea !== 'string') {
    throw new AppError('bad-request', 'The Lesson focus is not valid.');
  }
  return {
    lesson: plainText(value.lesson),
    learningGoal: plainText(value.learningGoal),
    keyIdea: plainText(value.keyIdea),
    ...(typeof value.next === 'string' ? { next: value.next } : {}),
  };
}

export class EngineService {
  private engine: Promise<Engine> | undefined;
  private readonly cache = new Map<string, Promise<Analysis>>();
  /** The cached searches still going on for a whole game: they can be last in the queue. */
  private readonly unhurried = new Set<Promise<Analysis>>();
  private readonly start: () => Promise<Engine>;
  readonly settings: EngineSettings;

  constructor(start: () => Promise<Engine>, settings: EngineSettings) {
    this.start = start;
    this.settings = settings;
  }

  private async get(): Promise<Engine> {
    this.engine ??= this.start().catch((err: unknown) => {
      this.engine = undefined;
      throw new AppError('engine-unavailable', `The Engine couldn’t start on the desktop: ${err instanceof Error ? err.message : String(err)}`);
    });
    return this.engine;
  }

  /** How many positions the Engine searches at a time. */
  async lanes(): Promise<number> {
    return (await this.get()).lanes ?? 1;
  }

  /** Ends the Engine's searches, and its processes when it has any (pool.ts). */
  close(): void {
    void this.engine?.then((e) => e.dispose(), () => undefined);
  }

  /**
   * The Engine's top lines in a position, at the configured depth. Fewer lines than configured are
   * cached apart, so they are never served as a position's candidates.
   */
  async analyse(fen: string, multiPv = this.settings.multiPv, signal?: AbortSignal, waiting: Waiting = 'player'): Promise<Analysis> {
    if (!isValidFen(fen)) throw new AppError('bad-request', 'The position is not valid.');
    if (recordedGameStatus(fen, 1) === 'ended') return { fen, depth: 0, lines: [] };
    const key = multiPv === this.settings.multiPv ? fen : `${fen}|${multiPv}`;
    const hit = this.cache.get(key);
    // The search may be another request's, and stop when that one is cancelled: this one still wants it.
    // One that can still be far back in the queue is not worth the Player's wait: it is searched again.
    if (hit && !(waiting === 'player' && this.unhurried.has(hit))) return hit.catch((err: unknown) => {
      if (signal?.aborted || !(err instanceof EngineCancelled)) throw err;
      return this.analyse(fen, multiPv, signal, waiting);
    });
    // A cancelled search rejects, and the catch below takes it out of the cache.
    const analysis = this.get().then((e) => e.analyse(fen, { multiPv, depth: this.settings.depth, waiting, ...(signal ? { signal } : {}) }));
    this.cache.set(key, analysis);
    if (waiting !== 'player') this.unhurried.add(analysis);
    analysis
      .catch(() => this.cache.get(key) === analysis && this.cache.delete(key))
      .finally(() => this.unhurried.delete(analysis));
    if (this.cache.size > CACHE_SIZE) this.cache.delete(this.cache.keys().next().value as string);
    return analysis;
  }

  /**
   * A longer look at one position, for a Coach question the usual depth leaves unexplained: fewer
   * lines, so it stays within a few seconds. Kept apart from the usual analyses, which grade moves.
   */
  async analyseDeeper(fen: string, signal?: AbortSignal): Promise<Analysis> {
    if (!isValidFen(fen)) throw new AppError('bad-request', 'The position is not valid.');
    if (recordedGameStatus(fen, 1) === 'ended') return { fen, depth: 0, lines: [] };
    const engine = await this.get();
    return engine.analyse(fen, { multiPv: DEEPER_LINES, depth: this.settings.depth + DEEPER_BY, ...(signal ? { signal } : {}) });
  }

  /**
   * The opponent's threat in a position, from the cached analyses at the configured depth: a
   * position the desktop already analysed, as every position of a graded game is, costs only the
   * one-line search after the null move.
   */
  async threat(fen: string, signal?: AbortSignal): Promise<Threat | undefined> {
    if (!isValidFen(fen)) throw new AppError('bad-request', 'The position is not valid.');
    return findThreat((f, multiPv) => this.analyse(f, multiPv, signal), fen);
  }

  /** Grades one move and lists the Engine's replies to it. */
  async grade(fen: string, uci: string, ply = 1, signal?: AbortSignal, waiting?: Waiting): Promise<{ move: GradedMove; replies: Candidate[] }> {
    if (!isValidFen(fen)) throw new AppError('bad-request', 'The position is not valid.');
    const played = playLine(fen, [uci])[0];
    if (!played) throw new AppError('bad-request', `${uci} is not a legal move in this position.`);
    const [before, after] = await Promise.all([this.analyse(fen, undefined, signal, waiting), this.analyse(played.fenAfter, undefined, signal, waiting)]);
    if (!before.lines.length) throw new AppError('bad-request', 'The game is already over in this position.');
    return { move: gradeFromAnalyses(ply, played.uci, before, after), replies: candidatesFrom(after) };
  }

  /** Grades every move of a game, reporting each position as it is analysed. */
  async gradeGame(moves: readonly string[], startFen = INITIAL_FEN, onProgress?: (done: number, total: number) => void, signal?: AbortSignal): Promise<GradedMove[]> {
    const lanes = await this.lanes();
    // The shared grader drives any Engine; this one answers from the cache.
    const cached: Engine = {
      lanes,
      analyse: (fen) => {
        if (signal?.aborted) return Promise.reject(new AppError('cancelled', 'The Review was cancelled.'));
        return this.analyse(fen, undefined, undefined, 'review');
      },
      bestMove: () => Promise.reject(new Error('not used')),
      threat: (fen) => this.threat(fen),
      stop: () => undefined,
      dispose: () => undefined,
    };
    return gradeGame(cached, moves, this.settings, startFen, onProgress);
  }

  /**
   * A quick look over a whole game: one line at depth 10 per position, about a tenth of the work of
   * a Review's search. It finds where to look, never the grade that counts (ADR 0016). With `seen`,
   * a position looked at before isn't searched again, for several moves from the same one.
   */
  async sweep(moves: readonly string[], startFen: string, signal: AbortSignal, seen?: Map<string, Analysis>, waiting: Waiting = 'nobody'): Promise<GradedMove[]> {
    const engine = await this.get();
    const quick: Engine = {
      lanes: engine.lanes ?? 1,
      analyse: async (fen, options) => {
        const found = seen?.get(fen) ?? await engine.analyse(fen, { ...options, signal, waiting });
        seen?.set(fen, found);
        return found;
      },
      bestMove: () => Promise.reject(new Error('not used')),
      threat: () => Promise.reject(new Error('not used')),
      stop: () => undefined,
      dispose: () => undefined,
    };
    return gradeGame(quick, moves, { depth: Math.min(SWEEP_DEPTH, this.settings.depth), multiPv: 1 }, startFen);
  }

  /**
   * Turns a client's Coach request into a full ask with the Engine's facts. Anything a client
   * sends besides the position and the moves played is ignored (ADR 0007). `signal` drops the searches
   * of a request nobody waits for any more.
   */
  async factsFor(req: CoachRequest, signal?: AbortSignal): Promise<CoachAsk> {
    // Trimmed, as the handler measures it, so a question padded with spaces costs no more to read.
    const question = typeof req.question === 'string' ? req.question.trim() : '';
    const ask: CoachAsk = {
      job: req.job,
      fen: req.fen,
      recentMoves: Array.isArray(req.recentMoves) ? req.recentMoves.filter((m) => typeof m === 'string') : [],
      candidates: [],
      ...(req.threadId ? { threadId: req.threadId } : {}),
      ...(req.playerSide === 'white' || req.playerSide === 'black' ? { playerSide: req.playerSide } : {}),
      ...(question ? { question } : {}),
      ...(req.lesson !== undefined ? { lesson: lessonOf(req.lesson) } : {}),
      ...(req.lessonFocus !== undefined ? { lessonFocus: lessonFocusOf(req.lessonFocus) } : {}),
      ...(req.hideWinningChances === true ? { hideWinningChances: true } : {}),
      ...(req.chancesSide === 'white' || req.chancesSide === 'black' ? { chancesSide: req.chancesSide } : {}),
    };
    // The opponent's threat in the position: it reuses the analysis of `fen` and costs one
    // more search, after the null move. After a move, the brief keeps it only when the Engine's
    // best reply to the move is that threat.
    // During a game the replies say it, and the search would only make the Player wait.
    const threat = req.job === 'live-coaching' ? undefined : this.threat(req.fen, signal);
    if (req.moveUci) {
      const [{ move, replies }, found] = await Promise.all([this.grade(req.fen, req.moveUci, 1, signal), threat]);
      const asked = await this.askedIn(ask, move.candidates, move.uci, signal);
      return {
        ...ask,
        move: { uci: move.uci, san: move.san, grade: move.grade, playedScore: move.playedScore },
        candidates: move.candidates,
        ...(asked.length ? { asked } : {}),
        replies,
        ...(found ? { threat: found } : {}),
      };
    }
    const [analysis, found] = await Promise.all([this.analyse(req.fen, undefined, signal), threat]);
    const candidates = candidatesFrom(analysis);
    if (!candidates.length) throw new AppError('bad-request', 'The game is already over in this position.');
    const asked = await this.askedIn(ask, candidates, undefined, signal);
    return { ...ask, candidates, ...(asked.length ? { asked } : {}), ...(found ? { threat: found } : {}) };
  }

  /**
   * The moves a Why Question names in its position (see `namedMoves`), or the words a Player types with
   * their move in a Lesson ("why can't I just take the rook?"): a candidate as it is, and any
   * other graded as `grade` grades a move, at the cost of one search after it: the search its Move
   * Grade uses if it is played, so the two always agree. Other jobs pay for none.
   */
  private async askedIn(ask: CoachAsk, candidates: readonly Candidate[], moveUci?: string, signal?: AbortSignal): Promise<Candidate[]> {
    if ((ask.job !== 'why' && ask.job !== 'lesson-turn') || ask.question === undefined) return [];
    const named = ask.job === 'why' ? namedMoves(ask.fen, ask.question, moveUci, ask.playerSide) : movesInWords(ask.fen, ask.question, moveUci, MAX_ASKED);
    return Promise.all(
      named.map(async (uci) => {
        const candidate = candidates.find((c) => c.uci === uci);
        return candidate ?? (await this.gradeAsked(ask.fen, uci, signal)).move;
      }),
    );
  }

  /**
   * A move the Coach asks about, as a candidate: scored by the search after it, the search its Move
   * Grade uses if it is played, with the Engine's line there, and the Engine's replies to it.
   */
  async gradeAsked(fen: string, uci: string, signal?: AbortSignal): Promise<{ move: Candidate; replies: Candidate[] }> {
    const { move, replies } = await this.grade(fen, uci, 1, signal);
    return { move: { uci: move.uci, san: move.san, score: move.playedScore, pv: [move.uci, ...(replies[0]?.pv ?? [])] }, replies };
  }
}
