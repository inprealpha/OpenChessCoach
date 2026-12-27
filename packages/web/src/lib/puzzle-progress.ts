// The desktop hears of every attempt at a Puzzle and says what the Player's devices did together.
import type { RequestBody } from '@chess-coach/shared/protocol';
import { api } from './api.svelte.ts';
import { WORK } from './in-memory.ts';
import { profile } from './profile.svelte.ts';
import { editWork, store } from './storage.ts';

type Attempt = Omit<RequestBody<'puzzles.record'>, 'now'>;
const PENDING = WORK.puzzles;
const DONE = 'puzzlesDone';
const MISSED = 'puzzlesMissed';
/** Done Puzzles this device offers again: it is alone in that until they are done once more. */
const AGAIN = 'puzzlesAgain';
/** The Puzzle on the board and how it has gone so far. */
const SO_FAR = 'puzzleSoFar';

export interface SoFar {
  mistakes: number;
  /** The Player had a Hint. */
  helped: boolean;
}

/** Wrong moves and a Hint count from the moment they happen: a phone reloads a page whenever it likes. */
export function keepSoFar(id: string, soFar: SoFar): Promise<void> {
  return editWork([SO_FAR], (_, set) => set(SO_FAR, { id, ...soFar }));
}

export async function soFar(id: string): Promise<SoFar> {
  const kept = await store.get<SoFar & { id: string }>(SO_FAR).catch(() => undefined);
  return kept?.id === id ? { mistakes: kept.mistakes, helped: kept.helped } : { mistakes: 0, helped: false };
}

export async function savePuzzleProgress(attempt: Attempt) {
  const id = attempt.puzzleId;
  const at = Date.now();
  const progress = await editWork([PENDING, DONE, MISSED, AGAIN, SO_FAR], (get, set) => {
    const attempts = get<Attempt[]>(PENDING) ?? [];
    set(PENDING, [...attempts, { ...attempt, at }]);
    const done = get<string[]>(DONE) ?? [];
    if (!done.includes(id)) done.push(id);
    const missed = (get<string[]>(MISSED) ?? []).filter((i) => i !== id);
    if (!attempt.solved) missed.push(id);
    set(DONE, done);
    set(MISSED, missed);
    set(AGAIN, (get<string[]>(AGAIN) ?? []).filter((i) => i !== id));
    set(SO_FAR, null);
    return { done, missed };
  });
  void syncPuzzleProgress();
  return progress;
}

/** Lets done Puzzles be picked again on this device. */
export function offerAgain(ids: readonly string[]): Promise<void> {
  return editWork([DONE, AGAIN], (get, set) => {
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
      await editWork([PENDING], (get, set) => {
        set(PENDING, (get<Attempt[]>(PENDING) ?? []).filter((a) => a.puzzleId !== attempt.puzzleId || a.at !== attempt.at));
      });
    }
    // What the Player did on any device. A Puzzle the desktop hasn't heard of stays as this device has it.
    const all = await api.request('puzzles.progress', {});
    await editWork([PENDING, DONE, MISSED, AGAIN], (get, set) => {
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
