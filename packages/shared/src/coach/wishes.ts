// How the Player asked to be taught, in their own words. The Coach may notice such a wish in
// a message; only the Player's yes, or their own typing in Settings, keeps it.
import type { CoachJob } from '../protocol.ts';

export const MAX_WISHES = 8;
export const MAX_WISH_LENGTH = 120;

/** The Coach jobs that get the Player's wishes: the ones where keeping them was measured. */
export const WISH_JOBS: readonly CoachJob[] = ['why', 'review-moment', 'about-player'];

export const tidyWish = (wish: string): string => wish.replace(/\s+/g, ' ').trim();

/** Whether the log's `said` is this question: a brief with no room for a long one keeps its start. */
export const isQuestion = (said: string, question: string): boolean => (said.endsWith('…') ? question.trim().startsWith(said.slice(0, -1).trimEnd()) : question.trim() === said.trim());

const words = (text: string): string[] => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
const sameWords = (a: string, b: string): boolean => words(a).join(' ') === words(b).join(' ');

/** The list with `wish` as its last line: said again, an old wish counts as the newest, which wins. */
export function withWish(wishes: readonly string[], wish: string): string[] {
  return [...wishes.filter((w) => !sameWords(w, wish)), tidyWish(wish)];
}

/**
 * What the Coach took for a lasting wish in `message`, if the app may offer to keep it: the Player's own
 * words, give or take a few, and not kept already.
 */
export function offeredWish(found: string | undefined, message: string | undefined, kept: readonly string[]): string | undefined {
  const wish = tidyWish(found ?? '');
  if (!wish || !message || wish.length > MAX_WISH_LENGTH || kept.some((k) => sameWords(k, wish))) return undefined;
  const said = new Set(words(message));
  const used = words(wish);
  return used.length && used.filter((w) => said.has(w)).length >= used.length * 0.6 ? wish : undefined;
}
