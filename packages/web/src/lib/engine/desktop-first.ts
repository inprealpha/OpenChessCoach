// Coach work runs on the desktop's Engine, so its facts match what the Coach is given.
import type { ErrorCode } from '@chess-coach/shared/protocol';

/** Errors that mean the desktop's Engine can't be reached, so the browser's Engine stands in. */
const UNREACHABLE: ReadonlySet<ErrorCode | 'offline'> = new Set(['offline', 'engine-unavailable']);

/**
 * Asks the desktop when it is connected, and the browser when it is not or when it drops out or
 * its Engine fails. The browser's part hears what the desktop said. Any other error from the desktop is passed on, not hidden.
 */
export async function desktopFirst<T>(connected: boolean, desktop: () => Promise<T>, browser: (desktopSaid?: unknown) => Promise<T>): Promise<T> {
  if (connected) {
    try {
      return await desktop();
    } catch (err) {
      const code = (err as { code?: unknown } | null)?.code;
      if (!UNREACHABLE.has(code as ErrorCode)) throw err;
      return browser(err);
    }
  }
  return browser();
}
