// The desktop's Engine: it grades games for Reviews, grades Lesson turns, and computes
// every Engine fact in a Coach brief, so the Coach move guard checks the Coach against facts the
// backend produced, never facts a client sent. Each position is analysed once.
import { candidatesFrom, candidatesInGame, drawnBy, gradeFromAnalyses, gradeGame, type Candidate, type GameSoFar, type GradedMove } from '@chess-coach/shared/analysis';
import { INITIAL_FEN, isValidFen, playLine, playUci, questionMove, recordedGameStatus, sansIn, turnOf, type Side } from '@chess-coach/shared/chess';
import { moveFeared, movesInWords, withoutTheirMoves } from '@chess-coach/shared/coach/players-words';
import { JUDGED, type CoachAsk, type CoachRequest } from '@chess-coach/shared/coach/types';
import { EngineCancelled, MOST_NODES, type AnalyseOptions, type Analysis, type Engine, type Waiting } from '@chess-coach/shared/engine';
import { saidInPlay } from '@chess-coach/shared/protocol';
import { findThreat, nullMoveFen, type Threat } from '@chess-coach/shared/threat';
import { AppError } from '../errors.ts';
import { historyFromSans } from '../tempting-moves/ask.ts';

export interface EngineSettings {
  depth: number;
  multiPv: number;
}

/** What the desktop grades with. Deeper than a browser, as it searches several positions at a time. */
export const DESKTOP_ENGINE: EngineSettings = { depth: 16, multiPv: 5 };

const CACHE_SIZE = 2000;
/** A tenth of the time of a Review's search. What is typical of players was measured at this depth, on one thread. */
export const SWEEP_DEPTH = 10;
/** A Coach question that asks for a longer look: this many plies more than the usual depth, over fewer lines. */
const DEEPER_BY = 4;
const DEEPER_LINES = 2;
/** A longer look may take longer than MOST_NODES. */
const DEEPER_NODES = 4 * MOST_NODES;
/** How many moves a Why Question may name for the brief, each costing one search when it isn't a candidate. */
const MAX_ASKED = 2;

/**
 * The moves a question names that are legal in `fen`, besides `moveUci`, at most MAX_ASKED, in UCI.
 * Unless `moveUci` is the Player's own, a move that could also be played right after it is left
 * out: "Why not Nd4?" could then mean either side's move, and a wrong guess explains the wrong one.
 */
function namedMoves(fen: string, question: string, moveUci: string | undefined, playerSide: Side | undefined): string[] {
  const next = moveUci && turnOf(fen) !== playerSide ? playUci(fen, moveUci)?.fenAfter : undefined;
  const words = moveUci && !next ? withoutTheirMoves(fen, question, moveUci) : question;
  const out: string[] = [];
  for (const san of sansIn(words, { pushes: true })) {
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
 * so a forged one could otherwise push a brief over its budget.
 */
const plainText = (text: string): string => text.replace(/\p{Cc}/gu, ' ').toWellFormed();

/** A client's Lesson context, checked field by field so a malformed one is refused rather than breaking the brief. */
function lessonOf(value: unknown): NonNullable<CoachAsk['lesson']> {
  if (!isRecord(value) || typeof value.opening !== 'string' || typeof value.notes !== 'string') {
    throw new AppError('bad-request', 'The Lesson context is not valid.');
  }
  return { opening: plainText(value.opening), notes: plainText(value.notes) };
}

/**
 * A client's Lesson focus: three strings, copied alone, which the brief clips. It is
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
  };
}

export class EngineService {
  private engine: Promise<Engine> | undefined;
  private readonly cache = new Map<string, Promise<Analysis>>();
  private readonly start: () => Promise<Engine>;
  readonly settings: EngineSettings;
  private readonly deeperLines: (fen: string) => Analysis['lines'];

  /** `deeperLines` come with the app, and stand before what the Engine finds itself. */
  constructor(start: () => Promise<Engine>, settings: EngineSettings, deeperLines: (fen: string) => Analysis['lines'] = () => []) {
    this.start = start;
    this.settings = settings;
    this.deeperLines = deeperLines;
  }

  private async get(): Promise<Engine> {
    this.engine ??= this.start().catch((err: unknown) => {
      this.engine = undefined;
      throw new AppError('engine-unavailable', `The Engine couldn’t start on the desktop: ${err instanceof Error ? err.message : String(err)}`);
    });
    return this.engine;
  }

  /** A search. An Engine that fails is said as that, so that a device can use its own. */
  private async search(fen: string, options: AnalyseOptions): Promise<Analysis> {
    const engine = await this.get();
    try {
      return await engine.analyse(fen, options);
    } catch (err) {
      if (err instanceof EngineCancelled) throw err;
      throw Object.assign(new AppError('engine-unavailable', 'The Engine stopped on the desktop. Try again.'), { cause: err });
    }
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
    // It can also be far back in the queue.
    if (hit) {
      // Asked for a moment ago, it stands in the queue only once `get` has answered it: any sooner, and a
      // Review opened while its game was graded ahead stayed behind that, a minute instead of 17 seconds.
      void this.get().then((e) => e.hurry?.(fen, multiPv, waiting), () => undefined);
      const shared = hit.catch((err: unknown) => {
        if (signal?.aborted || !(err instanceof EngineCancelled)) throw err;
        return this.analyse(fen, multiPv, signal, waiting);
      });
      if (!signal) return shared;
      // Whoever has no time left leaves the search to the others: a verdict that had two seconds waited six.
      return Promise.race([shared, new Promise<never>((_, reject) => {
        const leave = () => reject(new EngineCancelled());
        if (signal.aborted) leave();
        signal.addEventListener('abort', leave, { once: true });
      })]);
    }
    // A cancelled search rejects, and the catch below takes it out of the cache.
    const analysis = this.search(fen, { multiPv, depth: this.settings.depth, waiting, ...(signal ? { signal } : {}) }).then((found) => {
      const known = this.deeperLines(fen);
      return known.length ? { ...found, lines: [...known, ...found.lines.filter((l) => !known.some((k) => k.pv[0] === l.pv[0]))].slice(0, multiPv) } : found;
    });
    this.cache.set(key, analysis);
    analysis.catch(() => this.cache.get(key) === analysis && this.cache.delete(key));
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
    return this.search(fen, { multiPv: DEEPER_LINES, depth: this.settings.depth + DEEPER_BY, nodes: DEEPER_NODES, ...(signal ? { signal } : {}) });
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

  /** Grades one move and lists the Engine's replies to it. Without the `game` before it, a draw by repetition isn't seen. */
  async grade(fen: string, uci: string, ply = 1, signal?: AbortSignal, waiting?: Waiting, game?: GameSoFar): Promise<{ move: GradedMove; replies: Candidate[] }> {
    if (!isValidFen(fen)) throw new AppError('bad-request', 'The position is not valid.');
    const played = playLine(fen, [uci])[0];
    if (!played) throw new AppError('bad-request', `${uci} is not a legal move in this position.`);
    const [before, after] = await Promise.all([this.analyse(fen, undefined, signal, waiting), this.analyse(played.fenAfter, undefined, signal, waiting)]);
    if (!before.lines.length) throw new AppError('bad-request', 'The game is already over in this position.');
    return { move: gradeFromAnalyses(ply, played.uci, before, after, game), replies: candidatesFrom(after) };
  }

  /** Grades every move of a game, reporting each position as it is analysed. */
  async gradeGame(moves: readonly string[], startFen = INITIAL_FEN, onProgress?: (done: number, total: number) => void, signal?: AbortSignal, waiting: Waiting = 'review'): Promise<GradedMove[]> {
    const lanes = await this.lanes();
    // The shared grader drives any Engine; this one answers from the cache.
    const cached: Engine = {
      lanes,
      analyse: (fen) => {
        if (signal?.aborted) return Promise.reject(new AppError('cancelled', 'The Review was cancelled.'));
        return this.analyse(fen, undefined, undefined, waiting);
      },
      bestMove: () => Promise.reject(new Error('not used')),
      threat: (fen) => this.threat(fen),
      stop: () => undefined,
      dispose: () => undefined,
    };
    return gradeGame(cached, moves, this.settings, startFen, onProgress);
  }

  /** A quick look at one position, to choose between positions: never for what is said of one. */
  async glance(fen: string, multiPv: number, signal?: AbortSignal): Promise<Analysis> {
    return this.search(fen, { multiPv, depth: Math.min(SWEEP_DEPTH, this.settings.depth), waiting: 'player', ...(signal ? { signal } : {}) });
  }

  /**
   * A quick look over a whole game: one line at depth 10 per position, about a tenth of the work of
   * a Review's search. It finds where to look, never the grade that counts. With `seen`,
   * a position looked at before isn't searched again, for several moves from the same one.
   */
  async sweep(moves: readonly string[], startFen: string, signal: AbortSignal, seen?: Map<string, Analysis>, waiting: Waiting = 'nobody'): Promise<GradedMove[]> {
    const engine = await this.get();
    const quick: Engine = {
      lanes: engine.lanes ?? 1,
      analyse: async (fen, options) => {
        const found = seen?.get(fen) ?? await this.search(fen, { ...options, signal, waiting });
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
   * sends besides the position and the moves played is ignored. `signal` drops the searches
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
      ...(Number.isInteger(req.othersMoves) && req.othersMoves! > 0 ? { othersMoves: req.othersMoves } : {}),
      ...(req.judged && JUDGED.includes(req.judged) ? { judged: req.judged } : {}),
      ...(req.threadId ? { threadId: req.threadId } : {}),
      ...(req.playerSide === 'white' || req.playerSide === 'black' ? { playerSide: req.playerSide } : {}),
      ...(question ? { question } : {}),
      ...(req.lesson !== undefined ? { lesson: lessonOf(req.lesson) } : {}),
      ...(req.lessonFocus !== undefined ? { lessonFocus: lessonFocusOf(req.lessonFocus) } : {}),
      // It goes into the Coach's instructions, so nothing but a move gets through.
      ...(typeof req.toFind === 'string' && /^[KQRBNOa-h1-8x=+#-]{2,8}$/.test(req.toFind) ? { toFind: req.toFind } : {}),
      ...(typeof req.shown === 'string' && req.shown ? { shown: plainText(req.shown) } : {}),
      ...(req.hideWinningChances === true ? { hideWinningChances: true } : {}),
      ...(req.chancesSide === 'white' || req.chancesSide === 'black' ? { chancesSide: req.chancesSide } : {}),
    };
    // The opponent's threat in the position: it reuses the analysis of `fen` and costs one
    // more search, after the null move. After a move, the brief keeps it only when the Engine's
    // best reply to the move is that threat.
    // In play the replies say it, and the search would only make the Player wait.
    const threat = saidInPlay(req.job) ? undefined : this.threat(req.fen, signal);
    // Told that a queen's check wins, where it brought the position up a third time, the Coach said so.
    const before = historyFromSans(req.fen, ask.recentMoves);
    const game = { startFen: before.startFen, moves: playLine(before.startFen, before.moves) };
    if (req.moveUci) {
      const [{ move, replies }, found] = await Promise.all([this.grade(req.fen, req.moveUci, 1, signal, undefined, game), threat]);
      const draw = drawnBy(game, move);
      const [asked, feared] = await Promise.all([this.askedIn(ask, move.candidates, game, move.uci, signal), this.fearedIn(ask, move.uci, signal)]);
      return {
        ...ask,
        move: { uci: move.uci, san: move.san, grade: move.grade, playedScore: move.playedScore, ...(draw ? { draw } : {}) },
        candidates: move.candidates,
        ...(asked.length ? { asked } : {}),
        replies: draw ? [] : replies,
        ...(found ? { threat: found } : {}),
        ...(feared ? { feared } : {}),
      };
    }
    const [analysis, found] = await Promise.all([this.analyse(req.fen, undefined, signal), threat]);
    const candidates = candidatesInGame(analysis, game);
    if (!candidates.length) throw new AppError('bad-request', 'The game is already over in this position.');
    const asked = await this.askedIn(ask, candidates, game, undefined, signal);
    return { ...ask, candidates, ...(asked.length ? { asked } : {}), ...(found ? { threat: found } : {}) };
  }

  /**
   * The moves a Why Question names in its position (see `namedMoves`), or the words a Player types with
   * their move in a Lesson ("why can't I just take the rook?"): a candidate as it is, and any
   * other graded as `grade` grades a move, at the cost of one search after it: the search its Move
   * Grade uses if it is played, so the two always agree. Other jobs pay for none.
   */
  private async askedIn(ask: CoachAsk, candidates: readonly Candidate[], game: GameSoFar, moveUci?: string, signal?: AbortSignal): Promise<Candidate[]> {
    if ((ask.job !== 'why' && ask.job !== 'lesson-turn' && ask.job !== 'try') || ask.question === undefined) return [];
    const named = ask.job === 'why' ? namedMoves(ask.fen, ask.question, moveUci, ask.playerSide) : movesInWords(ask.fen, ask.question, moveUci, MAX_ASKED);
    return Promise.all(
      named.map(async (uci) => {
        const candidate = candidates.find((c) => c.uci === uci);
        return candidate ?? (await this.gradeAsked(ask.fen, uci, signal, game)).move;
      }),
    );
  }

  /** The opponent's move that a Player gives as the reason for their own ("because he wanted Bg4"), scored as if they had passed. */
  private async fearedIn({ job, fen, playerSide, question = '' }: CoachAsk, moveUci: string, signal?: AbortSignal): Promise<Candidate | undefined> {
    const uci = job === 'why' && turnOf(fen) === playerSide ? moveFeared(fen, question, moveUci) : undefined;
    return uci ? (await this.gradeAsked(nullMoveFen(fen)!, uci, signal)).move : undefined;
  }

  /**
   * A move the Coach asks about, as a candidate: scored by the search after it, the search its Move
   * Grade uses if it is played, with the Engine's line there, and the Engine's replies to it.
   */
  async gradeAsked(fen: string, uci: string, signal?: AbortSignal, game?: GameSoFar): Promise<{ move: Candidate; replies: Candidate[] }> {
    const { move, replies } = await this.grade(fen, uci, 1, signal, undefined, game);
    const then = move.repeats ? [move.repeats].filter((r) => r !== move.uci) : replies[0]?.pv ?? [];
    return { move: { uci: move.uci, san: move.san, score: move.playedScore, pv: [move.uci, ...then] }, replies };
  }
}
