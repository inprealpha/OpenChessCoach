// The Coach's one sentence about a move that was just played. It is about the last move only, and it has
// to come soon, or the app says its own words.
import type { CoachRequest } from '@chess-coach/shared/coach/types';
import { api } from './api.svelte.ts';

/** How long the Player waits for the Coach's sentence before the app says its own. */
export const COACH_MS = 6000;
/** A Coach that let the Player wait twice in a row for nothing, as without internet, isn't waited for again for this long. */
const REST_MS = 5 * 60_000;

let asking: AbortController | undefined;
let missed = 0;
let restsUntil = 0;

/** The Coach's sentence, whenever it comes, or nothing: the app then says it itself. */
export interface InPlay {
  words: Promise<string | undefined>;
  /** For a Player who waits: the sentence if it comes in time. Otherwise the Coach stops writing it. */
  inTime(): Promise<string | undefined>;
}

/** Asks for the sentence. One about an earlier move is no longer wanted, so the Coach stops writing that. */
export function askInPlay(asked: CoachRequest): InPlay {
  asking?.abort();
  if (!api.coachReady || api.state !== 'online' || Date.now() < restsUntil) return { words: Promise.resolve(undefined), inTime: async () => undefined };
  const mine = (asking = new AbortController());
  const words = api.request('coach.ask', asked, undefined, undefined, mine.signal).then(
    ({ text }) => {
      missed = 0;
      return text || undefined;
    },
    () => undefined,
  );
  const inTime = async () => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<undefined>((done) => {
      timer = setTimeout(() => {
        if (++missed >= 2) restsUntil = Date.now() + REST_MS;
        mine.abort();
        done(undefined);
      }, COACH_MS);
    });
    const said = await Promise.race([words, late]);
    clearTimeout(timer);
    return said;
  };
  return { words, inTime };
}
