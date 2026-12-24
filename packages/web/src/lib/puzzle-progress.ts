// The desktop hears of every attempt at a Puzzle and says what the Player's devices did together.
import type { RequestBody } from '@chess-coach/shared/protocol';
import { api } from './api.svelte.ts';
import { profile } from './profile.svelte.ts';
import { editStore, store } from './storage.ts';

type Attempt = Omit<RequestBody<'puzzles.record'>, 'now'>;
const PENDING = 'puzzlesUnsent';
const DONE = 'puzzlesDone';
const MISSED = 'puzzlesMissed';
/** Done Puzzles this device offers again: it is alone in that until they are done once more. */
const AGAIN = 'puzzlesAgain';
/** The Puzzle on the board and the wrong moves in it so far. */
const WRONG = 'puzzleWrong';

/** Wrong moves count from the moment they are played: a phone reloads a page whenever it likes. */
export function wrongMove(id: string, mistakes: number): Promise<void> {
  return store.set(WRONG, { id, mistakes }).catch(() => undefined);
}

export async function mistakesIn(id: string): Promise<number> {
  const wrong = await store.get<{ id: string; mistakes: number }>(WRONG).catch(() => undefined);
  return wrong?.id === id ? wrong.mistakes : 0;
}

export async function savePuzzleProgress(attempt: Attempt) {
  const id = attempt.puzzleId;
  const progress = await editStore([PENDING, DONE, MISSED, AGAIN, WRONG], (get, set) => {
    const attempts = get<Attempt[]>(PENDING) ?? [];
    set(PENDING, [...attempts, { ...attempt, at: Date.now() }]);
    const done = get<string[]>(DONE) ?? [];
    if (!done.includes(id)) done.push(id);
    const missed = (get<string[]>(MISSED) ?? []).filter((i) => i !== id);
    if (!attempt.solved) missed.push(id);
    set(DONE, done);
    set(MISSED, missed);
    set(AGAIN, (get<string[]>(AGAIN) ?? []).filter((i) => i !== id));
    set(WRONG, null);
    return { done, missed };
  });
  void syncPuzzleProgress();
  return progress;
}

/** Lets done Puzzles be picked again on this device. */
export function offerAgain(ids: readonly string[]): Promise<void> {
  return editStore([DONE, AGAIN], (get, set) => {
    set(DONE, (get<string[]>(DONE) ?? []).filter((id) => !ids.includes(id)));
    set(AGAIN, [...(get<string[]>(AGAIN) ?? []), ...ids]);
  });
}

let syncing = Promise.resolve();

export function syncPuzzleProgress(): Promise<void> {
  if (api.state !== 'online') return Promise.resolve();
  syncing = syncing.then(async () => {
    const pending = await store.get<Attempt[]>(PENDING) ?? [];
    for (const attempt of pending) {
      const stats = await api.request('puzzles.record', { ...attempt, now: Date.now() });
      if (profile.profile) profile.set({ ...profile.profile, puzzles: stats });
      // An interrupted acknowledgement can be delivered again safely. The
      // desktop counts the first attempt made at each Puzzle, across all devices.
      await editStore([PENDING], (get, set) => {
        set(PENDING, (get<Attempt[]>(PENDING) ?? []).filter((a) => a.puzzleId !== attempt.puzzleId || a.at !== attempt.at));
      });
    }
    // What the Player did on any device. A Puzzle the desktop hasn't heard of stays as this device has it.
    const all = await api.request('puzzles.progress', {});
    await editStore([PENDING, DONE, MISSED, AGAIN], (get, set) => {
      if (get<Attempt[]>(PENDING)?.length) return;
      const again = get<string[]>(AGAIN) ?? [];
      set(DONE, [...new Set([...(get<string[]>(DONE) ?? []), ...all.done])].filter((id) => !again.includes(id)));
      set(MISSED, [...(get<string[]>(MISSED) ?? []).filter((id) => !all.done.includes(id)), ...all.missed]);
    });
  }).catch(() => {
    // Try again on reconnect, or the next time a Puzzle is completed.
  });
  return syncing;
}
