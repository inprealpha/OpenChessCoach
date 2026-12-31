// Runs one Coach call: fresh brief, budget check, the Engine tool, Coach
// port, move guard.
import { moveLabel, moveNumberOf } from '@chess-coach/shared/chess';
import { assertBriefWithinBudget, BriefTooLargeError, buildBrief, keptBack, nextToFind, type Brief } from '@chess-coach/shared/coach/brief';
import { asFarAs, ENGINE_TOOL_JOBS, firstLooks, maxEngineQuestions, plainAnswer, type CheckedLine } from '@chess-coach/shared/coach/engine-tool';
import { guardReply } from '@chess-coach/shared/coach/guard';
import { isQuestion, offeredWish } from '@chess-coach/shared/coach/wishes';
import { THIS_AGAIN, type CoachAsk, type CoachReply, type FoundFalse } from '@chess-coach/shared/coach/types';
import { saidInPlay, type CoachJob, type CoachModels, type CoachProviderInfo, type CoachSelection, type CoachStatus, type Settings } from '@chess-coach/shared/protocol';
import { type Clock, iso } from '../clock.ts';
import { all, getMeta, setMeta, type Db } from '../db.ts';
import { AppError } from '../errors.ts';
import { openingByMoves } from '../openings.ts';
import { getProfile } from '../profile.ts';
import type { EngineService } from '../engine/service.ts';
import { getSettings, modelFor } from '../settings.ts';
import { historyFromSans } from '../tempting-moves/ask.ts';
import { withCoachDeadline } from './deadline.ts';
import { movesFromNowhere, type NamedMove } from '@chess-coach/shared/coach/moves-named';
import { containsInternalText, wholeSentences } from './parse.ts';
import type { BoardTool } from './board-tool.ts';
import type { GamesTool } from './games-tool.ts';
import { engineLimits, EngineTool, type AskPeople, type EngineCall } from './engine-tool.ts';
import { CoachDeadlineError, CoachLimitError, CoachUnavailableError, CoachUnreachedError, type CoachPort, type FalseWords, type FormCall } from './port.ts';
import { PROOF_SCHEMA, PROOFREADER, proofPrompt } from './prompts.ts';
import { CoachRouter, PROVIDER_LABELS } from './router.ts';
import { answersTo, lostTheReason, SECOND_READING_MS, takeOut } from './second-reading.ts';
import { SharedAnswers } from './shared-answers.ts';

/**
 * Who reads Opus's explanation of a key moment again. On 240 of them Sonnet took out as much that was
 * false as Opus did, for 1.6 cents instead of 2.8. Haiku took out what was true.
 */
const PROOFREADER_MODEL = 'sonnet';

/** How the Coach panel says the Coach is asking the Engine, numbered so the Player sees it move on. */
export function checkingText(n: number): string {
  return `The Coach is checking with the Engine (question ${n})…`;
}

/** What a Coach call may use besides its ask. */
export interface AskOptions {
  signal?: AbortSignal;
  /** The desktop's Engine, which the Coach may ask. */
  engine?: EngineService;
  /** The Player's games, for something they typed about their play. */
  games?: GamesTool;
  /** The board beside a conversation about the Player's own chess, and what stands on it already, for the Coach to read. */
  board?: BoardTool;
  onBoard?: string;
  /** What the Player can start from the answer, by name. */
  starts?: readonly string[];
  /** Hears what the Coach is doing while no text streams, such as asking the Engine. */
  onStatus?: (status: string) => void;
  /** Hears the lines the app had the Engine look at, before the Coach has said anything. */
  onChecked?: (lines: CheckedLine[]) => void;
  /** What people play after a line, for the Engine's answers to a Why Question. */
  people?: AskPeople;
  /** With the Engine, a shorter deadline than the Coach's own, when a Review has less time left. */
  deadlineMs?: number;
  /** Whether a game of the Player's has this move: then the Coach didn't make it up, wherever it read it. */
  wasPlayed?: (named: NamedMove) => boolean;
  /** What was false in its first answer, when it is asked once more. */
  foundFalse?: FoundFalse[];
}

/** An answer before the desktop has looked up what its button opens: `picked` is that by its name. */
export interface Answer extends CoachReply {
  picked?: string;
  /** The steps of its plan, by the same names. */
  planned?: string[];
}

/** What the Player typed, with a look at the Engine or their games: the questions to the Engine end by 20 seconds (`engineLimits`), then the Coach answers. */
const QUESTION_DEADLINE_MS = 45_000;
/** The models that may add a word to a Lesson's note without being asked: what they said was measured to be true. */
const NOTE_MODELS = ['opus', 'sonnet'];
/** Before what the Engine found, when the Coach couldn't finish its answer. */
const RAN_OUT = 'The Coach couldn’t finish its answer, but this much was checked.';
const UNREACHED = 'Your desktop can’t reach the Coach. Check its internet connection.';
const NO_ANSWER = 'The Coach couldn’t answer. Check your connection or choose another Coach in Settings.';
const FIND_IT = 'What would you play here?';
const MAX_THREADS = 200;
/** How many sentences about a move tried are kept: a few weeks of Second chances. */
const KEPT_TRIES = 300;
/** How many of the last answers a follow-up's brief still tells the Coach about. */
const REMEMBERED_TURNS = 4;

/** One question to the Coach and its answer. */
interface Turn {
  /** The move it was about, or the position. */
  about: string;
  question?: string;
  answer: string;
}

/** The conversation as a follow-up's brief tells it: the last answer nearly whole, since a follow-up is most often about that. */
function summaryOf(turns: readonly Turn[]): string {
  return turns.map(({ about, question, answer }, i) =>
    `About ${about}: ${question ? `Player asked: ${question.slice(0, 120)} ` : ''}Coach said: ${answer.slice(0, i === turns.length - 1 ? 400 : 100)}`).join(' | ');
}
/** How long the Coach waits out a usage limit with no reset estimate. */
const LIMIT_WAIT_MS = 15 * 60_000;
/**
 * The most the app spends of the owner's own limits, however many devices ask and whatever goes wrong
 * in one of them: an answer every 30 seconds for an hour, and more than a day of steady use.
 */
export const COACH_LIMITS = [
  { calls: 120, ms: 60 * 60_000, per: 'an hour' },
  { calls: 400, ms: 24 * 60 * 60_000, per: 'a day' },
] as const;
/** The meta key: when the calls of the last day started, as JSON. */
const STARTED_KEY = 'coach_started';
/** Each call is a program of its own on the desktop, of 150 MB or more. Further ones wait their turn. */
export const CALLS_AT_ONCE = 4;
/** A Review writes ahead of the Player, so it leaves a place for what somebody asked and waits for. */
export const REVIEW_CALLS_AT_ONCE = CALLS_AT_ONCE - 1;
/** How long a stopped call keeps its place, for its program to end. */
const STOPPING_MS = 10_000;
/** How many of the newest calls are kept, whatever they were for. */
export const MAX_LOGGED_CALLS = 500;
/**
 * The logged answers about the Player's own play, as an SQL condition: those they asked for as such, and those under a move
 * that sent them to practise something or to keep something in mind. "Why is this bad?" gets no such start. Under the clock
 * that ran out they were told to play with extra seconds, and for a week nothing came back to it.
 */
export const ABOUT_THEIR_PLAY = `(job = 'about-player' OR (job = 'why' AND brief ->> '$.weAsked' IS NULL AND COALESCE(raw_reply ->> '$.start', '${THIS_AGAIN}') <> '${THIS_AGAIN}' AND raw_reply ->> '$.start' NOT LIKE 'Game: from this position%'))`;
/** Clears the questions of Coach calls older than the oldest one kept (the parameter), through the index on call_id. */
export const QUESTION_CLEANUP = 'DELETE FROM coach_questions WHERE call_id < ?';

export class CoachService {
  private readonly db: Db;
  private readonly clock: Clock;
  readonly coach: CoachPort;
  private readonly threads = new Map<string, readonly Turn[]>();
  private readonly limits = new Map<CoachSelection, { until: Date; reason: string; retryable: boolean }>();
  /** When the calls of the last day started, oldest first. */
  private started: number[];
  private running = 0;
  private readonly turns = new Set<() => void>();
  /** The sentences about a move just tried. Second chances have them written before the Player needs them. */
  private readonly tries = new SharedAnswers<Answer>(KEPT_TRIES);
  private resetTimer: NodeJS.Timeout | undefined;
  private readonly stopWatchingClock?: () => void;
  private closed = false;
  private version = 0;
  private unavailableReason: string | undefined;
  private readonly onStatus: (status: CoachStatus) => void;

  constructor(db: Db, clock: Clock, coach: CoachPort, onStatus: (status: CoachStatus) => void = () => {}) {
    this.db = db;
    this.clock = clock;
    this.coach = coach;
    this.onStatus = onStatus;
    // Restarting the desktop is no way round the limits. Before 0.6 only the calls that ended were kept, in the log.
    const started = getMeta(db, STARTED_KEY);
    this.started = started ? (JSON.parse(started) as number[]) : all<{ at: string }>(db, 'SELECT at FROM coach_calls ORDER BY id').map((c) => Date.parse(c.at));
    this.stopWatchingClock = clock.onChange?.(() => this.resetIfDue());
    coach.watch?.(() => {
      if (this.closed) return;
      void this.announce().catch(() => {});
    });
  }

  get provider(): CoachSelection {
    return this.coach.provider ?? (this.coach.name === 'real' || this.coach.name === 'fake' ? 'claude' : this.coach.name);
  }

  get lockedOff(): boolean {
    return this.coach instanceof CoachRouter && this.coach.lockedOff;
  }

  settings(): Settings {
    const saved = getSettings(this.db);
    return this.lockedOff ? { ...saved, coachProvider: 'off' } : saved;
  }

  close(): void {
    this.closed = true;
    this.stopWatchingClock?.();
    clearTimeout(this.resetTimer);
  }

  /** The Coach waits until `reset`, and says why. Not `retryable`: `reset` is no estimate, so checking earlier can't help. */
  private async setLimit(provider: CoachSelection, reset: Date | undefined, reason: string, retryable: boolean): Promise<AppError> {
    const now = this.clock.now().getTime();
    const until = reset && reset.getTime() > now ? reset : new Date(now + LIMIT_WAIT_MS);
    this.limits.set(provider, { until, reason, retryable });
    if (provider === this.provider) {
      this.watchReset();
      await this.announce();
    }
    return new AppError('coach-limit', reason, until);
  }

  /** Counts a call that is about to start, or refuses it once the app has made as many as it may (`COACH_LIMITS`). */
  private async spend(provider: CoachSelection): Promise<void> {
    const now = this.clock.now().getTime();
    this.started = this.started.filter((at) => at <= now && at > now - COACH_LIMITS[1].ms);
    for (const { calls, ms, per } of COACH_LIMITS) {
      const first = this.started.filter((at) => at > now - ms).at(-calls);
      if (first !== undefined) {
        throw await this.setLimit(provider, new Date(first + ms), `The app asks the Coach at most ${calls} times in ${per}. Everything else still works.`, false);
      }
    }
    // Saved before the call: one that the Player leaves, or that a crash ends, was asked too.
    const started = [...this.started, now];
    setMeta(this.db, STARTED_KEY, JSON.stringify(started));
    this.started = started;
  }

  /** Waits until fewer than `places` calls are running. Gives what ends its own. */
  private async turn(signal: AbortSignal, places: number): Promise<() => void> {
    while (this.running >= places) {
      await new Promise<void>((resolve) => {
        const go = () => {
          this.turns.delete(go);
          signal.removeEventListener('abort', go);
          resolve();
        };
        this.turns.add(go);
        signal.addEventListener('abort', go, { once: true });
      });
      signal.throwIfAborted();
    }
    this.running++;
    let taken = true;
    const free = () => {
      if (!taken) return;
      taken = false;
      this.running--;
      // All look again, in the order they came: the first may be one that needs more room.
      for (const go of [...this.turns]) go();
    };
    // A Coach that doesn't stop when told to must not keep its place for good.
    signal.addEventListener('abort', () => setTimeout(free, STOPPING_MS).unref(), { once: true });
    return free;
  }

  private watchReset(): void {
    clearTimeout(this.resetTimer);
    const until = this.limits.get(this.provider)?.until;
    if (!until || this.closed || this.clock.onChange) return;
    // setTimeout treats values greater than 2^31-1 as 1 ms.
    const ms = Math.max(1, Math.min(2_147_483_647, until.getTime() - this.clock.now().getTime()));
    this.resetTimer = setTimeout(() => this.resetIfDue(), ms).unref();
  }

  private resetIfDue(): void {
    const until = this.limits.get(this.provider)?.until;
    if (!until || this.closed) return;
    if (until > this.clock.now()) return this.watchReset();
    this.limits.delete(this.provider);
    void this.announce().catch(() => {});
  }

  async status(): Promise<CoachStatus> {
    const provider = this.provider;
    const limit = this.limits.get(provider);
    if (limit && limit.until > this.clock.now()) return { state: 'limit-reached', provider, reason: limit.reason, until: limit.until.toISOString(), ...(limit.retryable ? { retryable: true } : {}) };
    if (this.unavailableReason) return { state: 'unavailable', provider, reason: this.unavailableReason };
    const status = await this.coach.status();
    // Local login checks can outlive a Settings change or a second usage limit.
    if (provider !== this.provider || limit !== this.limits.get(provider)) return this.status();
    return { ...status, provider, ...(NOTE_MODELS.includes(modelFor(this.settings(), 'lesson-turn')) ? {} : { quiet: true }), ...(this.speaksInPlay ? { inPlay: true } : {}), ...(this.coach.fillIn ? { pupil: true } : {}) };
  }

  async similarModels(): Promise<CoachModels | undefined> {
    return this.coach.similarModels?.();
  }

  async announce(): Promise<CoachStatus> {
    const version = ++this.version;
    const status = await this.status();
    if (!this.closed && this.version === version) this.onStatus(status);
    return status;
  }

  setUnavailable(reason: string | undefined): void {
    this.unavailableReason = reason;
  }

  /** Each provider keeps its own cooldown while another is in use. */
  async switchProvider(provider: CoachSelection): Promise<CoachStatus> {
    if (this.coach instanceof CoachRouter) {
      this.unavailableReason = undefined;
      this.coach.switchProvider(provider);
      this.watchReset();
    }
    return this.announce();
  }

  assertProvider(expected: CoachSelection): void {
    if (this.provider !== expected) throw new AppError('cancelled', 'The Coach changed. Ask again to use the new Coach.');
  }

  /** Recheck availability or restart a local service only when the Player asks.
   * A reset estimate can be wrong. This allows a new question but never resends one. */
  async retry(provider: CoachSelection): Promise<CoachStatus> {
    this.assertProvider(provider);
    this.limits.delete(provider);
    this.watchReset();
    await this.coach.retry?.();
    return this.announce();
  }

  /** Looks again for the Coaches installed and signed in on this desktop, and says when the chosen one can answer now. */
  async lookAgain(): Promise<CoachProviderInfo[]> {
    if (!(this.coach instanceof CoachRouter)) return [];
    await this.coach.lookAgain();
    await this.announce();
    return this.coach.listProviders();
  }

  /** Lists available Coach providers when backed by a `CoachRouter`. */
  listProviders(): CoachProviderInfo[] | undefined {
    if (this.coach instanceof CoachRouter) return this.coach.listProviders();
    return undefined;
  }

  /** Throws the Player-facing reason when the Coach can't answer right now. */
  async assertAvailable(): Promise<void> {
    const status = await this.status();
    if (status.state === 'limit-reached') throw new AppError('coach-limit', status.reason ?? 'Your Coach usage limit has been reached.', status.until ? new Date(status.until) : undefined);
    if (status.state === 'unavailable') throw new AppError('coach-unavailable', status.reason ?? 'The Coach is unavailable.');
  }

  /**
   * Asks the Coach. Every Engine fact in `ask` comes from the desktop's Engine.
   * A Why Question or a Review moment may also ask `options.engine` while it answers.
   */
  async ask(ask: CoachAsk, onText: (delta: string) => void, options: AskOptions = {}): Promise<Answer> {
    if ((ask.job !== 'try' && ask.job !== 'review-move') || ask.question || !ask.move) return this.askNow(ask, onText, options);
    const answer = await this.tries.get(this.tryKey(ask, ask.move.uci), options.signal, (signal) => this.askNow(ask, () => undefined, { ...options, signal }));
    onText(answer.text);
    return answer;
  }

  /** The sentence about a move, where it is written already. That of a `try` gives nothing away. */
  saidOf(of: Pick<CoachAsk, 'job' | 'fen' | 'playerSide'>, uci: string): string | undefined {
    return this.speaksInPlay ? this.tries.known(this.tryKey(of, uci))?.text || undefined : undefined;
  }

  /** Everything that a sentence about a move depends on, but the rating. */
  private tryKey({ job, fen, playerSide, toFind }: Pick<CoachAsk, 'job' | 'fen' | 'playerSide' | 'toFind'>, uci: string): string {
    const settings = this.settings();
    return JSON.stringify([job, this.provider, modelFor(settings, job), settings.wishes, fen, playerSide, uci, toFind]);
  }

  private async askNow(ask: CoachAsk, onText: (delta: string) => void, options: AskOptions): Promise<Answer> {
    const provider = this.provider;
    let soFar: (() => Answer | undefined) | undefined;
    return withCoachDeadline(options.signal, async (signal) => {
      await this.assertAvailable();
      signal.throwIfAborted();
      this.assertProvider(provider);
      const free = await this.turn(signal, ask.job === 'review-moment' || ask.job === 'review-overview' ? REVIEW_CALLS_AT_ONCE : CALLS_AT_ONCE);
      try {
        await this.spend(provider);
        signal.throwIfAborted();
        return await this.answer(ask, onText, { ...options, signal }, provider, (reply) => { soFar = reply; });
      } finally {
        free();
      }
    }, options.deadlineMs, () => soFar?.());
  }

  /** Has the Coach fill in a form that the Player waits for. */
  async fillIn(form: Pick<FormCall, 'system' | 'prompt' | 'schema'>, signal?: AbortSignal): Promise<unknown> {
    const { provider, version, coach } = this;
    return withCoachDeadline(signal, async (stop) => {
      await this.assertAvailable();
      if (!coach.fillIn) throw new AppError('coach-unavailable', 'This needs Claude as your Coach. Choose it in Settings.');
      const free = await this.turn(stop, CALLS_AT_ONCE);
      try {
        await this.spend(provider);
        return await coach.fillIn({ ...form, model: modelFor(this.settings(), 'about-player'), signal: stop });
      } catch (err) {
        if (stop.aborted || err instanceof AppError) throw err;
        await this.assertStillThere(err, provider, version);
        throw new AppError('coach-error', err instanceof CoachUnreachedError ? UNREACHED : NO_ANSWER);
      } finally {
        free();
      }
    });
  }

  /** Keeps in mind, and says, that a failed call means the Coach is at its limit or gone. */
  private async assertStillThere(err: unknown, provider: CoachSelection, startedAtVersion: number): Promise<void> {
    if (err instanceof CoachLimitError) {
      const label = provider === 'off' ? 'Coach' : PROVIDER_LABELS[provider];
      throw await this.setLimit(provider, err.resetsAt, `Your ${label} usage limit has been reached.`, true);
    }
    if (!(err instanceof CoachUnavailableError)) return;
    // The old process can finish failing after a successful manual restart.
    if (provider === this.provider && this.version === startedAtVersion) {
      this.version++;
      this.onStatus({ provider, state: 'unavailable', reason: err.message, retryable: true });
    }
    throw new AppError('coach-unavailable', err.message);
  }

  /**
   * Whether the Coach may say why a move just played fails or works, in a game or a Second chance: only on
   * Opus. Sonnet's lead over the app's own words didn't hold on fresh games (8 bad of 42, the app 13), and it takes 3 to 5 seconds.
   */
  get speaksInPlay(): boolean {
    return modelFor(this.settings(), 'try') === 'opus';
  }

  /**
   * How long a request for `job` may take in all, when longer than usual: an answer that looks at the
   * Engine or through the Player's games first needs more time than one from its brief.
   */
  deadlineFor(job: CoachJob): number | undefined {
    return job === 'why' || job === 'about-player' ? QUESTION_DEADLINE_MS : undefined;
  }

  private async answer(ask: CoachAsk, onText: (delta: string) => void, options: AskOptions, provider: CoachSelection, onSoFar: (reply: () => Answer | undefined) => void): Promise<Answer> {
    const coachName = this.coach.name;
    const brief: Brief = { ...this.brief(ask), ...(options.foundFalse ? { foundFalse: options.foundFalse } : {}) };
    const settings = getSettings(this.db);
    const model = modelFor(settings, ask.job);
    const { signal } = options;
    // The tool's Engine searches end with the call: when the client cancels, and once the Coach is done or stopped.
    const stop = new AbortController();
    const cancel = () => stop.abort();
    signal?.addEventListener('abort', cancel, { once: true });
    const why = ask.job === 'why';
    const tool = this.engineTool(ask, options, stop.signal);
    // What the Coach has written so far, and the sentences of it the Player has seen, which stay as they are.
    let written = '';
    let shown = '';
    // When the Coach runs out of time or turns, the Player still gets what the Engine found.
    const soFar = (opening = RAN_OUT): CoachReply | undefined => {
      const answer = why && !shown ? tool?.lastAnswer : undefined;
      const text = answer && plainAnswer(answer);
      return text ? { text: `${opening} ${text}`, model: 'local', arrows: [], highlights: [], stripped: 0, engineQuestions: tool!.questions, checked: tool!.checked } : undefined;
    };
    onSoFar(() => soFar());
    // Its own words come back to it as what it told the Player, so a move of no game would be believed again tomorrow.
    const madeUp = (text: string) => ask.job === 'about-player' ? movesFromNowhere(text, [ask.question, brief.summary, ...(brief.corrections ?? []), brief.thisGame, ...[brief.player, brief.lately, brief.told, options.games?.said, options.board?.said].flatMap((of) => of ?? [])].join('\n')).filter((m) => !options.wasPlayed?.(m)) : [];
    const startedAtVersion = this.version;
    let raw;
    try {
      if (tool && why) await this.lookFirst(tool, ask, options);
      const looked = tool?.calls.flatMap(({ answer }) => {
        if (!answer) return [];
        const { questionsLeft: _, ...seen } = answer;
        return [seen];
      }) ?? [];
      signal?.throwIfAborted();
      raw = await this.coach.ask(
        {
          job: ask.job,
          model,
          brief,
          ...(signal ? { signal } : {}),
          ...(looked.length ? { looked: JSON.stringify(looked) } : {}),
          ...(why && options.people ? { people: true } : {}),
          ...(options.games ? { games: options.games } : {}),
          ...(options.board ? { board: options.board } : {}),
          ...(options.onBoard ? { looked: options.onBoard } : {}),
          ...(options.starts ? { starts: options.starts } : {}),
          ...(tool ? { engine: tool, ...(options.deadlineMs !== undefined ? { deadlineMs: options.deadlineMs } : {}) } : {}),
        },
        // Another provider's deltas can contain the input or tool chatter, and a Lesson's answer is
        // checked as a whole. Those are shown once they are complete and checked, below.
        (why || ask.job === 'about-player') && provider === 'claude' ? (delta) => {
          if (!written) options.board?.putUp();
          written += delta;
          const whole = containsInternalText(written) ? '' : wholeSentences(written);
          // Words that may give away the move to find are held back as a whole, below.
          if (whole.length <= shown.length || options.board?.hidden || madeUp(whole).length) return;
          onText(whole.slice(shown.length));
          shown = whole;
        } : () => {},
      );
      signal?.throwIfAborted();
    } catch (err) {
      if (signal?.aborted || this.closed) throw new AppError('cancelled', 'Coach request cancelled.');
      this.log(coachName, ask, model, brief, null, [], tool?.calls);
      await this.assertStillThere(err, provider, startedAtVersion);
      if (err instanceof CoachDeadlineError) throw err;
      const unreached = err instanceof CoachUnreachedError;
      const checked = unreached ? soFar(`${UNREACHED} The Engine checked this much.`) : soFar();
      if (checked) return checked;
      if (unreached) throw new AppError('coach-error', UNREACHED);
      // SDK failures can include complete prompts, command output or private paths.
      throw new AppError('coach-error', NO_ANSWER);
    } finally {
      stop.abort();
      signal?.removeEventListener('abort', cancel);
    }
    if (containsInternalText(raw.text) || !raw.text.startsWith(shown)) {
      this.log(coachName, ask, model, brief, null, [], tool?.calls);
      throw new AppError('coach-error', 'The Coach returned an unreadable answer. Try asking again.');
    }
    if (!raw.text.trim()) {
      this.log(coachName, ask, model, brief, raw, [], tool?.calls);
      throw new AppError('coach-error', 'The Coach couldn’t answer: its reply was empty. Try asking again.');
    }
    const [nowhere, ...more] = madeUp(raw.text);
    if (nowhere) {
      this.log(coachName, ask, model, brief, null, [nowhere, ...more].map(({ text }) => `text names ${text}, which is in no game it was told of`));
      throw new AppError('coach-error', `The Coach named ${nowhere.text}, a move it saw in none of your games, so ${shown ? 'the rest of its answer' : 'its answer'} isn’t shown. Try asking again.`);
    }
    // Moves the Engine's answers gave the Coach count as Engine output; a move it made up is still stripped.
    const { board } = options;
    const view = board?.view;
    const guarded = guardReply(view ? { ...brief, fen: view.fen, candidates: view.candidates } : brief, raw, view?.moves ?? tool?.moves, board ? await board.keptBack() : keptBack(ask));
    const onBoard = board?.shown(raw.line);
    const reply: Answer = {
      // It gave the move away that the Player is to find.
      text: guarded.text || (onBoard?.find ? FIND_IT : ''),
      arrows: guarded.arrows,
      highlights: guarded.highlights,
      stripped: guarded.stripped.length,
      model,
      engineQuestions: tool?.questions ?? 0,
      ...(onBoard ? { board: onBoard } : {}),
      // A Puzzle set's name would tell what to look for.
      ...(raw.start && options.starts?.includes(raw.start) && !onBoard?.find ? { picked: raw.start } : {}),
      ...(raw.plan?.length ? { planned: raw.plan } : {}),
    };
    // Out of time from here on, the Player gets it as it was written.
    onSoFar(() => reply);
    const takenOut = await this.readAgain(ask, brief, reply, options, provider);
    this.log(coachName, ask, model, brief, takenOut.length ? { ...raw, takenOut } : raw, guarded.stripped, tool?.calls);
    const wish = offeredWish(raw.wish, ask.question, settings.wishes);
    const aboutThem = offeredWish(raw.aboutThem, ask.question, settings.corrections);
    if (ask.threadId) this.remember(`${provider}:${ask.threadId}`, ask, reply.text);
    onText(reply.text.slice(shown.length));
    return {
      ...reply,
      ...(why && tool?.checked.length ? { checked: asFarAs(reply.text, tool.checked) } : {}),
      ...(why && wish ? { wish } : {}),
      ...(aboutThem ? { aboutThem } : {}),
    };
  }

  /**
   * Has a key moment's explanation read once more, and takes what is false out of `reply`. Only what
   * Opus wrote: nothing else was measured. Gives the words taken out. When it fails or
   * takes too long, the explanation stays as it is.
   */
  private async readAgain(ask: CoachAsk, brief: Brief, reply: CoachReply, { engine, signal }: AskOptions, provider: CoachSelection): Promise<string[]> {
    const { coach } = this;
    if (ask.job !== 'review-moment' || !reply.text || reply.model !== 'opus' || !engine || !coach.fillIn) return [];
    const late = AbortSignal.timeout(SECOND_READING_MS);
    const stop = signal ? AbortSignal.any([signal, late]) : late;
    try {
      const answers = await answersTo(brief, reply.text, (fen) => engine.analyse(fen, 2, stop));
      await this.spend(provider);
      const { false: found } = (await coach.fillIn({ model: PROOFREADER_MODEL, system: PROOFREADER, prompt: proofPrompt(brief, answers, reply.text), schema: PROOF_SCHEMA, signal: stop })) as { false: FalseWords[] };
      const read = takeOut(reply.text, found);
      if (lostTheReason(reply.text, read.text)) reply.lostReason = found.map(({ out, why }) => ({ said: out.trim(), because: why }));
      reply.text = read.text;
      return read.out;
    } catch {
      if (signal?.aborted) throw new AppError('cancelled', 'Coach request cancelled.');
      return [];
    }
  }

  /** The desktop's Engine for one Coach call, or none where the job has no use for it. */
  private engineTool(ask: CoachAsk, { engine, onStatus, people }: AskOptions, signal?: AbortSignal): EngineTool | undefined {
    if (!engine || ask.move?.draw || !ENGINE_TOOL_JOBS.includes(ask.job)) return undefined;
    const next = nextToFind(ask);
    return new EngineTool(engine, ask.fen, {
      ...(next && ask.playerSide ? { toFind: { san: next, side: ask.playerSide } } : {}),
      ...(signal ? { signal } : {}),
      onQuestion: (n) => onStatus?.(checkingText(n)),
      maxQuestions: maxEngineQuestions(ask.job),
      ...engineLimits(ask.job),
      ...(ask.job === 'why' && people ? { people } : {}),
    });
  }

  private async lookFirst(tool: EngineTool, ask: CoachAsk, { onChecked }: AskOptions): Promise<void> {
    const looks = firstLooks(ask, !!this.threads.get(this.threadOf(ask) ?? '')?.length);
    await Promise.all(looks.map((look) => tool.ask(look)));
    // Whichever search ends first, the move they asked about is read first.
    tool.calls.sort((a, b) => looks.indexOf(a.question) - looks.indexOf(b.question));
    if (tool.checked.length) onChecked?.(tool.checked);
  }

  /**
   * Looks for a Why Question that is still being typed, so that its answer needn't wait: the Engine
   * remembers what it searched. The Coach isn't asked.
   */
  async prepare(ask: CoachAsk, options: AskOptions): Promise<void> {
    const tool = this.engineTool(ask, options, options.signal);
    if (tool) await this.lookFirst(tool, ask, options);
  }

  private threadOf({ threadId }: Pick<CoachAsk, 'threadId'>): string | undefined {
    return threadId ? `${this.provider}:${threadId}` : undefined;
  }

  /** The Coach's last answers in a conversation. */
  saidIn(threadId: string | undefined): string[] {
    return (this.threads.get(this.threadOf({ threadId }) ?? '') ?? []).map((t) => t.answer);
  }

  /** Takes these questions with their answers out of every conversation. */
  forget(questions: readonly string[]): void {
    for (const [thread, turns] of this.threads) this.threads.set(thread, turns.filter(({ question = '' }) => !questions.some((said) => isQuestion(said, question))));
  }

  /** Builds and checks the brief exactly as a Coach call would. */
  brief(ask: CoachAsk): Brief {
    try {
      const thread = this.threadOf(ask);
      const { wishes } = getSettings(this.db);
      const brief = buildBrief({
        ask: wishes.length ? { ...ask, ...openingOf(ask) } : ask,
        profile: getProfile(this.db),
        wishes,
        ...(thread && this.threads.get(thread)?.length ? { summary: summaryOf(this.threads.get(thread)!) } : {}),
      });
      // Told the better moves, Haiku said them in other words ("race your a-pawn"). Only Opus keeps them to itself.
      if (saidInPlay(ask.job) && !this.speaksInPlay) brief.candidates = brief.candidates.filter((c) => c.asked);
      assertBriefWithinBudget(brief);
      return brief;
    } catch (err) {
      if (err instanceof BriefTooLargeError) throw new AppError('brief-too-large', err.message);
      throw err;
    }
  }

  /**
   * Follow-ups are carried by a short summary, never the full history. Each part names the
   * move it was about: the Player asks about one move, then another, and what was true on one board
   * isn't on the next.
   */
  private remember(threadId: string, ask: CoachAsk, answer: string): void {
    const about = ask.job === 'about-player' ? 'their own play' : ask.move ? moveLabel(ask.fen, ask.move.san) : `the position at move ${moveNumberOf(ask.fen)}`;
    const turns = [...(this.threads.get(threadId) ?? []), { about, ...(ask.question ? { question: ask.question } : {}), answer }].slice(-REMEMBERED_TURNS);
    this.threads.delete(threadId);
    this.threads.set(threadId, turns);
    if (this.threads.size > MAX_THREADS) this.threads.delete(this.threads.keys().next().value as string);
  }

  private log(coach: CoachPort['name'], ask: CoachAsk, model: string, brief: Brief, raw: unknown, stripped: string[], engineCalls: readonly EngineCall[] = []): void {
    const { lastInsertRowid } = this.db
      .prepare('INSERT INTO coach_calls (coach, job, model, brief, raw_reply, stripped, at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(coach, ask.job, model, JSON.stringify(brief), raw ? JSON.stringify(raw) : null, JSON.stringify(stripped), iso(this.clock));
    const question = this.db.prepare('INSERT INTO coach_questions (call_id, question, answer, refused, ms) VALUES (?, ?, ?, ?, ?)');
    for (const c of engineCalls) {
      question.run(lastInsertRowid, JSON.stringify(c.question), c.answer ? JSON.stringify(c.answer) : null, c.refused ?? null, c.ms);
    }
    const oldest = this.db.prepare('SELECT MIN(id) AS id FROM (SELECT id FROM coach_calls ORDER BY id DESC LIMIT ?)').get(MAX_LOGGED_CALLS) as { id: number };
    // What it told the Player about their play stays: told.ts follows it up, also after months of Lessons.
    const trimmed = this.db.prepare(`DELETE FROM coach_calls WHERE id < ? AND NOT ${ABOUT_THEIR_PLAY}`).run(oldest.id);
    // Only once calls were trimmed: most calls trim nothing and ask the Engine nothing.
    if (trimmed.changes) this.db.prepare(QUESTION_CLEANUP).run(oldest.id);
  }
}

/** The opening a game came from, for a brief: nothing when its moves reach none, or don't start a game. */
function openingOf(ask: CoachAsk): Pick<CoachAsk, 'openingName'> {
  const name = openingByMoves(historyFromSans(ask.fen, ask.recentMoves).moves);
  return name ? { openingName: name } : {};
}
