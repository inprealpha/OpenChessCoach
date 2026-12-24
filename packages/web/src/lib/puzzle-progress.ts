// The retry list changes after every attempt. The desktop hears of the first one and of a retry that
// went otherwise, and says what the Player's devices did together.
import type { RequestBody, ResponseBody } from '@chess-coach/shared/protocol';
import { api } from './api.svelte.ts';
import { profile } from './profile.svelte.ts';
import { editStore, store } from './storage.ts';

type Attempt = Omit<RequestBody<'puzzles.record'>, 'now'>;
const PENDING = 'puzzlesUnsent';
const DONE = 'puzzlesDone';
const MISSED = 'puzzlesMissed';
/** What the desktop last said of all devices together: only what changed since is taken over, so a Puzzle offered again here stays offered. */
const TOLD = 'puzzlesTold';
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
  const progress = await editStore([PENDING, DONE, MISSED, WRONG], (get, set) => {
    const attempts = get<Attempt[]>(PENDING) ?? [];
    if (attempts.findLast((a) => a.puzzleId === id)?.solved !== attempt.solved) set(PENDING, [...attempts, { ...attempt, at: Date.now() }]);
    const done = get<string[]>(DONE) ?? [];
    if (!done.includes(id)) done.push(id);
    const missed = (get<string[]>(MISSED) ?? []).filter((i) => i !== id);
    if (!attempt.solved) missed.push(id);
    set(DONE, done);
    set(MISSED, missed);
    set(WRONG, null);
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
      const stats = await api.request('puzzles.record', { ...attempt, now: Date.now() });
      if (profile.profile) profile.set({ ...profile.profile, puzzles: stats });
      // An interrupted acknowledgement can be delivered again safely. The
      // desktop counts the first attempt made at each Puzzle, across all devices.
      await editStore([PENDING], (get, set) => {
        set(PENDING, (get<Attempt[]>(PENDING) ?? []).filter((a) => a.puzzleId !== attempt.puzzleId || a.at !== attempt.at));
      });
    }
    // What the Player did on another device: a Puzzle done there isn't new here, nor one solved there still missed.
    const now = await api.request('puzzles.progress', {});
    await editStore([PENDING, DONE, MISSED, TOLD], (get, set) => {
      const done = new Set(get<string[]>(DONE));
      const missed = new Set(get<string[]>(MISSED));
      const told = get<ResponseBody<'puzzles.progress'>>(TOLD) ?? { done: [...done], missed: now.missed };
      const newer = new Set((get<Attempt[]>(PENDING) ?? []).map((a) => a.puzzleId));
      const sent = new Set(pending.map((a) => a.puzzleId));
      const before = { done: new Set(told.done), missed: new Set(told.missed) };
      const after = new Set(now.missed);
      for (const id of now.done) {
        if (newer.has(id) || (before.done.has(id) && before.missed.has(id) === after.has(id) && !sent.has(id))) continue;
        if (!before.done.has(id)) done.add(id);
        if (after.has(id)) missed.add(id);
        else missed.delete(id);
      }
      set(DONE, [...done]);
      set(MISSED, [...missed]);
      set(TOLD, now);
    });
  }).catch(() => {
    // Try again on reconnect, or the next time a Puzzle is completed.
  });
  return syncing;
}
