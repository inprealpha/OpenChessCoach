// The Coach's one sentence about a move that was just played. The Player waits for it, so it has to
// come soon, or the app says its own words.
import type { CoachRequest } from '@chess-coach/shared/coach/types';
import { api } from './api.svelte.ts';

/** How long the Player waits for the Coach's sentence before the app says its own. */
export const COACH_MS = 6000;

/** The Coach's sentence, or nothing: the app then says it itself. */
export async function coachInTime(asked: CoachRequest): Promise<string | undefined> {
  if (!api.coachReady || api.state !== 'online') return undefined;
  const late = new Promise<undefined>((done) => setTimeout(() => done(undefined), COACH_MS));
  const reply = api.request('coach.ask', asked).catch(() => undefined);
  return (await Promise.race([reply, late]))?.text || undefined;
}
