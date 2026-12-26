// The Engine and Maia-3 as the Coach's one tool. Each
// Coach call gets its own, bound to its brief's position. It holds the call to its limits in code,
// whatever the model asks for: a number of questions, a number of calls, time on the Engine and time
// in all. A question asked twice is answered from memory. It keeps every move its answers gave, which
// the move guard then accepts as Engine output. A client never reaches it: only the backend builds
// it, from its own Engine. It reads chess positions and nothing else.
import { candidatesFrom, type Candidate } from '@chess-coach/shared/analysis';
import { playUci, positionKey, turnOf, type Side } from '@chess-coach/shared/chess';
import { isAnswer } from '@chess-coach/shared/coach/brief';
import {
  answerMoves,
  checkedLine,
  engineAnswer,
  MAX_ENGINE_QUESTIONS,
  MAX_REFUSED_QUESTIONS,
  placeQuestion,
  QuestionError,
  type CheckedLine,
  type EngineAnswer,
  type EngineMove,
  type EngineQuestion,
  type PlacedQuestion,
} from '@chess-coach/shared/coach/engine-tool';
import type { CoachJob } from '@chess-coach/shared/protocol';
import type { EngineService } from '../engine/service.ts';
import type { CoachEngine } from './port.ts';

/** One question as the call log keeps it: what the Coach asked, and the Engine's answer or why it was refused. */
export interface EngineCall {
  question: EngineQuestion;
  answer?: EngineAnswer;
  refused?: string;
  ms: number;
}

/** What people at this level play after `line` (UCI, from the brief's position), most likely first, with the share of them who do. */
export type AskPeople = (line: readonly string[], signal?: AbortSignal) => Promise<{ uci: string; share: number }[]>;

export interface EngineToolOptions {
  /** Ends the call: questions after it are refused, and searches it started are stopped or dropped. */
  signal?: AbortSignal;
  /** Hears each question the Engine starts on, numbered from 1, so the Player can be told. */
  onQuestion?: (n: number) => void;
  /** The cap for the Coach job (`maxEngineQuestions`). */
  maxQuestions?: number;
  /** The move `side` is to find next in a Lesson, which no line shown to the Player may tell. */
  toFind?: { san: string; side: Side };
  /** Maia-3, when it is on this desktop. */
  people?: AskPeople;
  /** How long this call's questions may keep the Engine busy, in all. */
  engineMs?: number;
  /** How long after the start the last question may be asked, so there is time left to answer. */
  askWithinMs?: number;
}

/** A likely move must be at least this common to be worth telling, and an answer has at most this many. */
const LIKELY_SHARE = 0.1;
const LIKELY_COUNT = 2;
/**
 * A Player waits for a Why Question's answer, so its questions end early enough to leave time to
 * write it. A Review's moments wait for each other's searches, within the Review's own time.
 */
const LIMITS = {
  why: { engineMs: 15_000, askWithinMs: 20_000 },
  review: { engineMs: 60_000, askWithinMs: 60_000 },
};

/** How long a Coach answer for `job` may keep the Engine busy, and keep asking. */
export function engineLimits(job: CoachJob): { engineMs: number; askWithinMs: number } {
  return job === 'why' ? LIMITS.why : LIMITS.review;
}

const ANSWER_NOW = "Answer now from the brief and the Engine's answers so far.";

export class EngineTool implements CoachEngine {
  readonly maxQuestions: number;
  readonly maxCalls: number;
  /** Every question, in the order asked. */
  readonly calls: EngineCall[] = [];
  /** Every move the Engine's answers gave the Coach, with the position it is played in. */
  readonly moves: EngineMove[] = [];
  private readonly engine: EngineService;
  private readonly fen: string;
  private readonly options: EngineToolOptions;
  private readonly started = Date.now();
  /** Answers by position, move and depth: a question asked again costs nothing. */
  private readonly known = new Map<string, Promise<EngineAnswer>>();
  private answered = 0;
  private engineMs = 0;

  constructor(engine: EngineService, fen: string, options: EngineToolOptions = {}) {
    this.maxQuestions = options.maxQuestions ?? MAX_ENGINE_QUESTIONS;
    this.maxCalls = this.maxQuestions + MAX_REFUSED_QUESTIONS;
    this.engine = engine;
    this.fen = fen;
    this.options = options;
  }

  /** How many questions the Engine answered. */
  get questions(): number {
    return this.answered;
  }

  get questionsLeft(): number {
    return Math.max(0, this.maxQuestions - this.answered);
  }

  /** What the Engine answered that the Player may see, with its line. */
  private get showable(): { answer: EngineAnswer; line: CheckedLine }[] {
    return this.calls.flatMap(({ question, answer }) => {
      const line = answer && checkedLine(this.fen, question, answer);
      return line && !this.tells(line) ? [{ answer, line }] : [];
    });
  }

  private tells({ moves }: CheckedLine): boolean {
    const { toFind } = this.options;
    let fen = this.fen;
    return !!toFind && moves.some((uci) => {
      const move = playUci(fen, uci)!;
      const mover = turnOf(fen);
      fen = move.fenAfter;
      return mover === toFind.side && isAnswer(move.san, toFind.san);
    });
  }

  /** The last answer the Player may be told as it is, when the Coach has no words of its own. */
  get lastAnswer(): EngineAnswer | undefined {
    return this.showable.at(-1)?.answer;
  }

  /** The lines the Engine looked at, once each, for the Player to play through on the board. */
  get checked(): CheckedLine[] {
    const lines = this.showable.map((s) => s.line);
    return lines.filter((l, i) => lines.findIndex((o) => o.text === l.text) === i);
  }

  /** Whether every further question would be refused. */
  get exhausted(): boolean {
    return this.answered >= this.maxQuestions || this.calls.length >= this.maxCalls || this.engineLeft <= 0 || Date.now() - this.started >= (this.options.askWithinMs ?? LIMITS.review.askWithinMs);
  }

  private get engineBudget(): number {
    return this.options.engineMs ?? LIMITS.review.engineMs;
  }

  private get engineLeft(): number {
    return this.engineBudget - this.engineMs;
  }

  async ask(question: EngineQuestion): Promise<{ text: string; refused: boolean }> {
    const started = Date.now();
    const refuse = (reason: string) => {
      this.calls.push({ question, refused: reason, ms: Date.now() - started });
      return { text: reason, refused: true };
    };
    if (this.options.signal?.aborted) return refuse('The answer was stopped, so the Engine answers no more questions.');
    if (this.calls.length >= this.maxCalls) return refuse(`You have asked too many times. ${ANSWER_NOW}`);
    let placed: PlacedQuestion;
    try {
      placed = placeQuestion(this.fen, question);
    } catch (err) {
      if (err instanceof QuestionError) return refuse(err.message);
      throw err;
    }
    const key = `${positionKey(placed.fen)}|${placed.move?.uci ?? ''}|${question.deeper === true}|${placed.last?.uci ?? ''}`;
    const known = await this.known.get(key)?.catch(() => undefined);
    if (known) {
      const again = { ...known, questionsLeft: this.questionsLeft };
      this.calls.push({ question, answer: again, ms: Date.now() - started });
      return { text: JSON.stringify({ note: 'You asked this before, and the answer is the same.', ...again }), refused: false };
    }
    // Counted before the search, so questions asked at once can't slip past the cap together.
    if (this.exhausted) return refuse(`You have asked the Engine all it may be asked for one answer. ${ANSWER_NOW}`);
    this.answered++;
    const left = this.questionsLeft;
    this.options.onQuestion?.(this.answered);
    // A search past the Engine time this answer has left is stopped, not waited for.
    const late = AbortSignal.timeout(Math.max(1, this.engineLeft));
    const signal = this.options.signal ? AbortSignal.any([this.options.signal, late]) : late;
    const search = this.search(placed, question.deeper === true, left, signal);
    this.known.set(key, search);
    try {
      const answer = await search;
      this.moves.push(...answerMoves(answer));
      this.calls.push({ question, answer, ms: Date.now() - started });
      return { text: JSON.stringify(answer), refused: false };
    } catch (err) {
      // The Coach answers from what it has; a question the Engine couldn't answer isn't spent.
      this.known.delete(key);
      this.answered--;
      if (late.aborted) return refuse(`The Engine's time for this answer is used up. ${ANSWER_NOW}`);
      return refuse(`The Engine couldn’t answer this question (${err instanceof Error ? err.message : String(err)}). Answer from the brief and the Engine's answers so far.`);
    } finally {
      this.engineMs += Date.now() - started;
      // A timer can end a millisecond early by the clock: a search it stopped has used up the time.
      if (late.aborted) this.engineMs = Math.max(this.engineMs, this.engineBudget);
    }
  }

  private async search(placed: PlacedQuestion, deeper: boolean, left: number, signal: AbortSignal): Promise<EngineAnswer> {
    const [analysis, asked, people] = await Promise.all([
      deeper ? this.engine.analyseDeeper(placed.fen, signal) : this.engine.analyse(placed.fen, undefined, signal),
      placed.move ? this.engine.gradeAsked(placed.fen, placed.move.uci, signal) : undefined,
      this.peoplePlay(placed, signal),
    ]);
    const candidates = candidatesFrom(analysis);
    // A move the Engine listed is graded as it is, as a brief grades a candidate the Player asks about.
    const graded = async (uci: string): Promise<Candidate> => candidates.find((c) => c.uci === uci) ?? (await this.engine.gradeAsked(placed.fen, uci, signal)).move;
    // Without the Engine's own moves there is nothing to grade a likely move against.
    const likely = candidates.length ? await Promise.all(people.map(async ({ uci, share }) => ({ move: await graded(uci), percent: Math.round(share * 100) }))) : [];
    return engineAnswer(placed, candidates, asked && placed.move && { move: candidates.find((c) => c.uci === placed.move?.uci) ?? asked.move, replies: asked.replies }, left, likely);
  }

  /** What people would play in the position. Without Maia-3, or when it fails, the Engine answers alone. */
  private async peoplePlay(placed: PlacedQuestion, signal: AbortSignal): Promise<{ uci: string; share: number }[]> {
    const ask = this.options.people;
    if (!ask) return [];
    const guesses = await ask(placed.played.map((m) => m.uci), signal).catch(() => []);
    return guesses.filter((g) => g.share >= LIKELY_SHARE && playUci(placed.fen, g.uci)).slice(0, LIKELY_COUNT);
  }
}
