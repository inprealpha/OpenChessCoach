// The newest games of a Lichess account, straight from the browser: Lichess lets any page ask for
// public games. It is the only request this page makes to anyone else.
import { type LichessGame, readLichessGame } from '@chess-coach/shared/lichess';

/** Enough to find mistakes in, and about two seconds of Lichess's answer. */
export const NEWEST = 30;
/** How long Lichess may go quiet before the page gives up. */
const QUIET_MS = 20_000;

/** Why there are no games, written for the Player. */
export class NoGames extends Error {}

/** The username in what the Player typed: a name, or the address of their Lichess page. */
export function usernameIn(typed: string): string {
  const name = /lichess\.org\/@\/([^/?#\s]+)/i.exec(typed)?.[1] ?? typed.trim().replace(/^@/, '');
  if (!name) throw new NoGames('Type your Lichess username first.');
  if (!/^[A-Za-z0-9_-]{2,30}$/.test(name)) throw new NoGames('Lichess usernames only use letters, numbers, - and _.');
  return name;
}

/** Hands over the newest finished games one by one as they arrive, newest first. */
export async function newestGames(username: string, onGame: (game: LichessGame) => void, signal: AbortSignal): Promise<void> {
  const params = new URLSearchParams({ max: String(NEWEST), pgnInJson: 'true', opening: 'true', clocks: 'false', evals: 'false' });
  const abort = new AbortController();
  const stop = () => abort.abort();
  signal.addEventListener('abort', stop, { once: true });
  let timer: ReturnType<typeof setTimeout> | undefined;
  const alive = () => {
    clearTimeout(timer);
    timer = setTimeout(stop, QUIET_MS);
  };
  alive();
  let handed = 0;
  const line = (text: string) => {
    const game = text.trim() && readLichessGame(text);
    if (!game || !game.finished) return;
    handed++;
    onGame(game);
  };
  try {
    const res = await fetch(`https://lichess.org/api/games/user/${encodeURIComponent(username)}?${params}`, {
      headers: { accept: 'application/x-ndjson' }, signal: abort.signal, referrerPolicy: 'no-referrer', credentials: 'omit',
    });
    if (res.status === 404) throw new NoGames(`Lichess has no player called “${username}”. Check the spelling.`);
    if (res.status === 429) throw new NoGames('Lichess is getting too many requests from your connection right now. Wait a minute, then try again.');
    if (!res.ok || !res.body) throw new NoGames(`Lichess answered with an error (${res.status}). Try again later.`);
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let rest = '';
    for (;;) {
      const { done, value } = await reader.read();
      alive();
      const lines = (rest + decoder.decode(value, { stream: !done })).split('\n');
      rest = lines.pop() ?? '';
      lines.forEach(line);
      if (done) break;
    }
    line(rest);
  } catch (err) {
    // What has arrived is enough to go on with.
    if (signal.aborted || handed) return;
    throw err instanceof NoGames ? err : new NoGames('Lichess couldn’t be reached. Check your connection. If other pages work, wait a minute and try again.');
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', stop);
  }
  if (!handed && !signal.aborted) throw new NoGames(`“${username}” has no finished games of standard chess on Lichess yet.`);
}
