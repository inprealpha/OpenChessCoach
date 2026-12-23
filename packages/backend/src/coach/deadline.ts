import { isCheck } from '@chess-coach/shared/chess';
import { HINT_FALLBACK } from '@chess-coach/shared/coach/guard';
import type { CoachAsk, CoachReply } from '@chess-coach/shared/coach/types';
import { AppError } from '../errors.ts';
import { CoachDeadlineError } from './port.ts';

/** An interactive request includes the time spent waiting for the Engine and checking the login.
 * Background Review calls can supply their own budget. A slow adapter that ignores cancellation
 * must never hold the request open, replace a local Hint, or save late answers. */
export async function withCoachDeadline(
  request: Pick<CoachAsk, 'job' | 'fen'>,
  signal: AbortSignal | undefined,
  run: (signal: AbortSignal) => Promise<CoachReply>,
  ms = request.job === 'hint' ? 9_500 : 30_000,
  /** What the call can still say once its time is up. */
  soFar?: () => CoachReply | undefined,
): Promise<CoachReply> {
  const cancelled = new AppError('cancelled', 'Coach request cancelled.');
  if (signal?.aborted) throw cancelled;
  const stop = new AbortController();
  const cancel = () => stop.abort(cancelled);
  signal?.addEventListener('abort', cancel, { once: true });
  const timeout = setTimeout(() => stop.abort(new CoachDeadlineError(ms)), ms);
  const interrupted = new Promise<never>((_, reject) => {
    stop.signal.addEventListener('abort', () => reject(stop.signal.reason), { once: true });
  });
  try {
    return await Promise.race([interrupted, run(stop.signal)]);
  } catch (err) {
    if (!(err instanceof CoachDeadlineError)) throw err;
    if (request.job === 'hint') {
      const hint = isCheck(request.fen)
        ? 'Your king is in check. Can you block the check, capture the attacker or move your king to safety?'
        : HINT_FALLBACK;
      return { text: `The Coach is slow, so here is a first Hint. ${hint}`, model: 'local', moves: [], arrows: [], highlights: [], note: null, stripped: 0, engineQuestions: 0 };
    }
    const checked = soFar?.();
    if (checked) return checked;
    throw new AppError('coach-error', `The Coach did not answer within ${Math.ceil(ms / 1000)} seconds. Try again when you’re ready.`);
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener('abort', cancel);
  }
}
