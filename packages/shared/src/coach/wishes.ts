// How the Player asked to be taught, in their own words (ADR 0031). The Coach may notice such a wish in
// a message; only the Player's yes, or their own typing in Settings, keeps it.
import type { CoachJob } from '../protocol.ts';
import { REVIEW_REFLECTIONS, type RepeatedWish } from './types.ts';

export const MAX_WISHES = 8;
export const MAX_WISH_LENGTH = 120;

/** The Coach jobs that get the Player's wishes: the ones where keeping them was measured. */
export const WISH_JOBS: readonly CoachJob[] = ['why', 'review-moment'];

export const tidyWish = (wish: string): string => wish.replace(/\s+/g, ' ').trim();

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

/** How many of the Player's questions the Coach looks back on, the one it answers included, and how many must ask for the same. */
export const RECENT_QUESTIONS = 10;
const ASKED_OFTEN = 3;

/** The Lesson's button "Why not Nf3?", as the Coach gets it. */
export const whyNotQuestion = (san: string, lessonMove: string): string => `Why not ${san}? What did it miss that playing ${lessonMove} gets?`;

/** Whether the Player typed this, and didn't press a button that asks it for them. */
export const typedByPlayer = (question: string): boolean => !REVIEW_REFLECTIONS.includes(question) && !/^Why not \S+\? What did it miss that playing /.test(question);

/**
 * What the Coach says the Player keeps asking for, if the app may offer to do it always: at least three of
 * the last questions ask for it, this one too, and it isn't kept already. `asked` is how many questions the Coach saw.
 */
export function oftenWished(found: RepeatedWish | undefined, asked: number, kept: readonly string[]): string | undefined {
  const wish = tidyWish(found?.wish ?? '');
  const from = new Set(found?.questions.filter((n) => Number.isInteger(n) && n >= 1 && n <= asked));
  return wish && wish.length <= MAX_WISH_LENGTH && from.size >= ASKED_OFTEN && from.has(asked) && !kept.some((k) => sameWords(k, wish)) ? wish : undefined;
}
