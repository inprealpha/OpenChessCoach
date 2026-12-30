import { AppError } from '@chess-coach/shared/app-error';

export { AppError };

const DISK_FULL = 'The disk of your desktop is full, so nothing can be saved. Make some room on it, then try again.';

/** SQLite's own number for what went wrong, in the lowest byte. */
const SQLITE_PROBLEMS: Record<number, string> = {
  5: 'Another program is using the app’s data on your desktop, so nothing was saved. Close it, then try again.',
  13: DISK_FULL,
};

/** What to tell the Player when their data couldn't be saved for a reason they can put right, or undefined. */
export function savingProblem(err: unknown): string | undefined {
  const { code, errcode } = (err ?? {}) as { code?: string; errcode?: number };
  if (code === 'ENOSPC') return DISK_FULL;
  return code === 'ERR_SQLITE_ERROR' && errcode !== undefined ? SQLITE_PROBLEMS[errcode & 0xff] : undefined;
}
