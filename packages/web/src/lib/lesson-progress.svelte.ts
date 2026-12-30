// The Player's Lesson progress for a screen that shows it: the cached Player Profile's at first, then
// the desktop's, asked afresh whenever the desktop can be reached. Progress saved while the desktop
// can't be reached is kept on this device, shown in the lists with the rest, and sent to the desktop
// once it is back (the desktop's database stays the single source of truth).
import { decisionsMade, type KnownPlayer } from '@chess-coach/shared/content/course';
import type { LessonProgress } from '@chess-coach/shared/protocol';
import { api } from './api.svelte.ts';
import { WORK } from './in-memory.ts';
import { profile } from './profile.svelte.ts';
import { editWork, store } from './storage.ts';

const UNSENT = WORK.lessons;

/** Progress the desktop hasn't taken yet, one entry per Lesson. Raw, not reactive inside: IndexedDB can't store a reactive proxy. */
let unsent = $state.raw<LessonProgress[]>([]);
const loaded = store.get<LessonProgress[]>(UNSENT).then((list) => {
  unsent = list ?? [];
});

async function changeUnsent(change: (list: LessonProgress[]) => LessonProgress[]): Promise<void> {
  unsent = await editWork([UNSENT], (get, set) => {
    const list = change(get<LessonProgress[]>(UNSENT) ?? []);
    set(UNSENT, list);
    return list;
  });
}

function acknowledge(item: LessonProgress): Promise<void> {
  return changeUnsent((list) => list.filter((p) =>
    p.lessonId !== item.lessonId || p.step > item.step || (p.completed && !item.completed)));
}

/** Saves a Lesson's progress on the desktop, or keeps it on this device until the desktop is back. */
export async function saveLessonProgress(lessonId: string, step: number, completed: boolean): Promise<void> {
  await loaded;
  // A Lesson finished while the desktop was away stays finished.
  // A timestamp, never changed: nothing reactive.
  // eslint-disable-next-line svelte/prefer-svelte-reactivity
  const saved: LessonProgress = { lessonId, step, completed, updatedAt: new Date().toISOString() };
  // Kept before it is sent, in place of this Lesson's older entry: a sync already running then
  // skips that older step instead of sending it after this one.
  await changeUnsent((list) => {
    const previous = list.find((p) => p.lessonId === lessonId);
    saved.completed ||= previous?.completed ?? false;
    saved.step = Math.max(step, previous?.step ?? 0);
    return [...list.filter((p) => p.lessonId !== lessonId), saved];
  });
  if (api.state !== 'online') return;
  try {
    await api.request('lessons.update', { lessonId, step: saved.step, completed: saved.completed });
    await acknowledge(saved);
  } catch {
    // kept on this device until the desktop is back
  }
}

let syncing: Promise<void> | undefined;

/** The desktop merges the furthest step and completion atomically across devices. */
export function syncLessonProgress(): Promise<void> {
  syncing ??= (async () => {
    await loaded;
    if (!unsent.length || api.state !== 'online') return;
    try {
      // The list as the sync started; each entry is checked against the current one before it is sent.
      for (const p of unsent) {
        // Saved again since the sync started: the newer entry has been sent, or will be.
        if (!unsent.some((x) => x.lessonId === p.lessonId && x.step === p.step && x.completed === p.completed)) continue;
        await api.request('lessons.update', { lessonId: p.lessonId, step: p.step, completed: p.completed });
        await acknowledge(p);
      }
    } catch {
      // kept for the next time the desktop is back
    }
  })().finally(() => (syncing = undefined));
  return syncing;
}

/** Progress from the desktop (or its cached copy) with what this device hasn't sent yet. */
function withUnsent(list: readonly LessonProgress[]): LessonProgress[] {
  if (!unsent.length) return [...list];
  const merged = list.map((p) => {
    const u = unsent.find((x) => x.lessonId === p.lessonId);
    return u ? { ...p, step: Math.max(p.step, u.step), completed: p.completed || u.completed, updatedAt: u.updatedAt } : p;
  });
  return [...merged, ...unsent.filter((u) => !list.some((p) => p.lessonId === u.lessonId))];
}

/** What the Player's own games say about which Lesson comes next, kept for when the desktop is away. */
type Known = Pick<KnownPlayer, 'openings' | 'mates'>;
const KNOWN = 'lesson-openings';
let known = $state.raw<Known>({});
void store.get<Known>(KNOWN).then((kept) => {
  if (kept && !known.openings && !known.mates) known = kept;
});

/** Call it as the screen is created. */
export function lessonProgress(): { readonly list: LessonProgress[]; readonly known: Known } {
  let fetched = $state<LessonProgress[] | null>(null);
  $effect(() => {
    void api.changes;
    if (api.state === 'online') {
      // Progress kept on this device goes first, so the desktop's answer includes it.
      void syncLessonProgress()
        .then(() => api.request('lessons.progress', {}))
        .then((r) => {
          fetched = r.lessons;
          known = { ...(r.openings ? { openings: r.openings } : {}), mates: r.mates };
          return store.set(KNOWN, known);
        })
        .catch(() => undefined);
    }
  });
  const list = $derived(withUnsent(fetched ?? profile.profile?.lessons ?? []));
  return {
    get list() {
      return list;
    },
    get known() {
      return known;
    },
  };
}

/** "Not started", "3 of 7 decisions" or "Complete": how far the Player got in a Lesson. */
export function lessonStatus(progress: readonly LessonProgress[], id: string, decisions: number): string {
  const p = progress.find((x) => x.lessonId === id);
  if (!p) return 'Not started';
  if (p.completed) return 'Complete';
  return `${decisionsMade(p.step, decisions)} of ${decisions} decisions`;
}
