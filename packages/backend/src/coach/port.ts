// A Coach receives a brief and returns structured data. Only CoachService publishes
// the completed, checked explanation to clients. Adapter callbacks are internal.
import type { Brief } from '@chess-coach/shared/coach/brief';
import type { EngineQuestion } from '@chess-coach/shared/coach/engine-tool';
import type { CoachRawReply } from '@chess-coach/shared/coach/types';
import type { CoachJob, CoachSelection, CoachStatus } from '@chess-coach/shared/protocol';

export interface CoachCall {
  job: CoachJob;
  model: string;
  brief: Brief;
  signal?: AbortSignal;
  /** With Think deeper on, the desktop's Engine, which the Coach may ask while it answers (ADR 0010). */
  engine?: CoachEngine;
  /** What the app already asked the Engine about the line the Player's question names, as JSON for the Coach to read (ADR 0028). */
  looked?: string;
  /** The Player's last typed questions, oldest first, the one to answer last, while the Coach still looks for what they keep asking for (ADR 0031). */
  asked?: readonly string[];
  /** Whether the Engine's answers say what people at the Player's level mostly play. */
  people?: boolean;
  /** With the Engine, how long the call may take: the Coach's own default, or less when a Review has less left. */
  deadlineMs?: number;
}

/** The one tool the Coach can be given: questions to the desktop's Engine, answered as text for the Coach to read. */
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

export interface CoachPort {
  readonly name: 'real' | 'codex' | 'pi' | 'opencode' | 'fake' | 'off';
  /** Which Coach backend this port talks to, when it is a real provider. */
  readonly provider?: CoachSelection;
  /** Whether this backend supports Think deeper (`ask_engine` tool). Defaults to true when omitted. */
  readonly supportsEngineTool?: boolean;
  ask(call: CoachCall, onText: (delta: string) => void): Promise<CoachRawReply>;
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

/** A Coach call reached its deadline and was stopped (ADR 0010). */
export class CoachDeadlineError extends Error {
  constructor(ms: number) {
    super(`thinking deeper took longer than ${Math.round(ms / 1000)} seconds, so it stopped. Ask again.`);
  }
}
