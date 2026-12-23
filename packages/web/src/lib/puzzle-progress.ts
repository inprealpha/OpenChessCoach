// The retry list changes after every attempt. The first answer in the
// desktop's queue must never be replaced by the result of a retry.
import type { RequestBody } from '@chess-coach/shared/protocol';
import { api } from './api.svelte.ts';
import { profile } from './profile.svelte.ts';
import { editStore, store } from './storage.ts';

type Attempt = RequestBody<'puzzles.record'>;
const PENDING = 'puzzlesUnsent';
const DONE = 'puzzlesDone';
const MISSED = 'puzzlesMissed';

export async function savePuzzleProgress(attempt: Attempt) {
  const id = attempt.puzzleId;
  const progress = await editStore([PENDING, DONE, MISSED], (get, set) => {
    const attempts = get<Attempt[]>(PENDING) ?? [];
    if (!attempts.some((a) => a.puzzleId === id)) set(PENDING, [...attempts, attempt]);
    const done = get<string[]>(DONE) ?? [];
    if (!done.includes(id)) done.push(id);
    const missed = (get<string[]>(MISSED) ?? []).filter((i) => i !== id);
    if (!attempt.solved) missed.push(id);
    set(DONE, done);
    set(MISSED, missed);
    return { done, missed };
  });
  void syncPuzzleProgress();
  return progress;
}

let syncing = Promise.resolve();

export function syncPuzzleProgress(): Promise<void> {
  if (api.state !== 'online') return Promise.resolve();
  syncing = syncing.then(async () => {
    const pending = await store.get<Attempt[]>(PENDING) ?? [];
    for (const attempt of pending) {
      const stats = await api.request('puzzles.record', attempt);
      if (profile.profile) profile.set({ ...profile.profile, puzzles: stats });
      // An interrupted acknowledgement can be delivered again safely. The
      // desktop also counts each puzzle_id once, across all devices.
      await editStore([PENDING], (get, set) => {
        set(PENDING, (get<Attempt[]>(PENDING) ?? []).filter((a) => a.puzzleId !== attempt.puzzleId));
      });
    }
  }).catch(() => {
    // Try again on reconnect, or the next time a Puzzle is completed.
  });
  return syncing;
}
