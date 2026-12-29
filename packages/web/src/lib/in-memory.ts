// What this browser refused to store, because its storage is full, turned off or held by another tab. It lasts until the tab closes.
import { SvelteMap } from 'svelte/reactivity';

export const inMemory = new SvelteMap<string, unknown>();

/** The Player's own work, each a list of what the desktop doesn't have yet. */
export const WORK = { chances: 'chance-tries', lessons: 'lessonProgressUnsent', puzzles: 'puzzlesUnsent' } as const;

/** Whether closing the tab loses work of the Player's that isn't on the desktop yet. */
export function lostOnClosing(): boolean {
  return Object.values(WORK).some((key) => (inMemory.get(key) as { sent?: boolean }[] | undefined)?.some((w) => !w.sent));
}
