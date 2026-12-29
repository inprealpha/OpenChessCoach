import type { ErrorCode } from './protocol.ts';

/** An error whose message is written for the Player and safe to send to clients. */
export class AppError extends Error {
  readonly code: ErrorCode;
  /** When it can be tried again, where that is known. */
  readonly until: Date | undefined;
  constructor(code: ErrorCode, message: string, until?: Date) {
    super(message);
    this.code = code;
    this.until = until;
  }
}
