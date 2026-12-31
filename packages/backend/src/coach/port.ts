// A Coach receives a brief and returns structured data. Only CoachService publishes
// checked words to clients. What an adapter streams is internal, and only the start of its reply's text.
import type { Brief } from '@chess-coach/shared/coach/brief';
import type { EngineQuestion } from '@chess-coach/shared/coach/engine-tool';
import type { CoachRawReply } from '@chess-coach/shared/coach/types';
import type { CoachJob, CoachModels, CoachSelection, CoachStatus } from '@chess-coach/shared/protocol';
import type { BoardTool } from './board-tool.ts';
import type { GamesTool } from './games-tool.ts';

export interface CoachCall {
  job: CoachJob;
  /** A Claude model. For another Coach a quality, which it turns into one of its models, or `default`. */
  model: string;
  brief: Brief;
  signal?: AbortSignal;
  /** The desktop's Engine, which the Coach may ask while it answers. */
  engine?: CoachEngine;
  /** The Player's saved games, which the Coach may look through while it answers what they typed. */
  games?: GamesTool;
  /** The board beside a conversation about the Player's own chess. */
  board?: BoardTool;
  /** The names of what the Player can start from the answer, of which it may pick one (starts.ts). */
  starts?: readonly string[];
  /** What the app already asked the Engine for a Why Question, as JSON for the Coach to read. */
  looked?: string;
  /** Whether the Engine's answers say what people at the Player's level often play. */
  people?: boolean;
  /** With the Engine, how long the call may take: the Coach's own default, or less when a Review has less left. */
  deadlineMs?: number;
}

/** One of the Coach's two tools: questions to the desktop's Engine, answered as text for the Coach to read. */
export interface CoachEngine {
  readonly maxQuestions: number;
  /** How many of them are left: fewer than `maxQuestions` once the app has asked the first. */
  readonly questionsLeft: number;
  /** How many calls the tool takes in all, refused ones included: the turns the Coach needs for them. */
  readonly maxCalls: number;
  /** Whether every further question would be refused, so the Coach's next turn is its answer. */
  readonly exhausted: boolean;
  ask(question: EngineQuestion): Promise<{ text: string; refused: boolean }>;
}

/** A form to fill in, instead of words for the Player: a second reading (second-reading.ts), or what the pupil takes from what it was told (pupil.ts). */
export interface FormCall {
  model: string;
  system: string;
  prompt: string;
  /** JSON schema of what comes back. */
  schema: object;
  signal?: AbortSignal;
}

/** What a second reading found false: words of the answer, copied, and what the facts show instead. */
export interface FalseWords {
  why: string;
  out: string;
}

export interface CoachPort {
  readonly name: 'real' | 'codex' | 'pi' | 'opencode' | 'fake' | 'off';
  /** Which Coach backend this port talks to, when it is a real provider. */
  readonly provider?: CoachSelection;
  ask(call: CoachCall, onText: (delta: string) => void): Promise<CoachRawReply>;
  /** Only a Coach this was measured with has it. */
  fillIn?(call: FormCall): Promise<unknown>;
  /** Its models similar to Claude's three, when it has them. */
  similarModels?(): Promise<CoachModels | undefined>;
  status(): Promise<CoachStatus>;
  /** Recheck local login or restart a stopped service without repeating a model call. */
  retry?(): Promise<void>;
  /** The local service stopped or its availability changed. */
  watch?(listener: () => void): void;
}

/** The active Coach provider's usage limits are used up. */
export class CoachLimitError extends Error {
  readonly resetsAt: Date | undefined;
  constructor(message: string, resetsAt?: Date) {
    super(message);
    this.resetsAt = resetsAt;
  }
}

/** The Coach can't be reached at all, for example because Claude Code is logged out. */
export class CoachUnavailableError extends Error {}

/** The desktop can't connect to the provider: often it has no internet. The next question may get through. */
export class CoachUnreachedError extends Error {}

/** A Coach call reached its deadline and was stopped. */
export class CoachDeadlineError extends Error {
  constructor(ms: number) {
    super(`thinking deeper took longer than ${Math.round(ms / 1000)} seconds, so it stopped. Ask again.`);
  }
}
