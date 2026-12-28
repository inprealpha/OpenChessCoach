// The sets of Puzzles a Player can choose between: one for each Lesson that has some, and the knight forks.
import { IDEA_PUZZLES, KNIGHT_FORKS } from '@chess-coach/shared/content/idea-puzzles';
import type { PuzzleData } from '@chess-coach/shared/content/puzzles';
import { LISTED_IDEAS, type IdeaRecord } from '@chess-coach/shared/player-picture';
import { lessonCatalogue } from './content.ts';

export interface PuzzleSet {
  id: string;
  name: string;
  /** The Lesson that teaches what they practise. */
  lesson: (typeof lessonCatalogue)[number];
  has: (p: PuzzleData) => boolean;
}

/** In the Lessons' order. A Lesson without Puzzles has a set too, with nothing in it. */
export const puzzleSets: readonly PuzzleSet[] = lessonCatalogue.flatMap((lesson) => [
  { id: lesson.id, name: lesson.name, lesson, has: (p: PuzzleData) => p.lessonId === lesson.id },
  ...(lesson.id === KNIGHT_FORKS.lessonId ? [{ id: KNIGHT_FORKS.id, name: KNIGHT_FORKS.name, lesson, has: (p: PuzzleData) => p.idea === 'knight-fork' || !!p.fails }] : []),
]);

export const puzzleSet = (id: string | undefined): PuzzleSet | undefined => puzzleSets.find((s) => s.id === id);

/**
 * The ideas the Player missed in their own games, the most missed first, each with its Puzzles. Only a count: games
 * hold too few of them to call one a weakness, which is the Player Profile's to say where it is clear.
 */
export function missedIdeas(ideas: readonly IdeaRecord[]): { id: string; name: string; missed: number; of: number }[] {
  return ideas
    .flatMap(({ idea, chances }) => {
      const missed = chances.filter((c) => c === 'missed').length;
      return missed && idea in LISTED_IDEAS ? [{ id: IDEA_PUZZLES[idea as keyof typeof LISTED_IDEAS], name: LISTED_IDEAS[idea as keyof typeof LISTED_IDEAS], missed, of: chances.length }] : [];
    })
    .sort((a, b) => b.missed - a.missed);
}

/** So many knight forks solved without a wrong move, and the Player knows what one looks like. */
const KNOWS_FORKS = 8;

/**
 * Which of a set's Puzzles the next one comes from. A Player who only ever sees forks that work learns to play every
 * fork, so once they know what one looks like, about half of the Puzzles tempt with one that fails.
 */
export function nextFrom(set: PuzzleSet | undefined, puzzles: readonly PuzzleData[], done: readonly string[], missed: readonly string[]): { from: readonly PuzzleData[]; someFail: boolean } {
  if (set?.id !== KNIGHT_FORKS.id) return { from: puzzles, someFail: false };
  const isDone = (p: PuzzleData) => done.includes(p.id);
  const work = puzzles.filter((p) => !p.fails);
  const someFail = work.filter((p) => isDone(p) && !missed.includes(p.id)).length >= KNOWS_FORKS || work.every(isDone);
  if (!someFail) return { from: work, someFail };
  const left = puzzles.filter((p) => !isDone(p));
  // The digits of the count decide (Thue-Morse): half and half, never three of a kind in a row, and the same after a reload.
  const fails = (puzzles.length - left.length).toString(2).replaceAll('0', '').length % 2 === 0;
  const kind = left.filter((p) => !!p.fails === fails);
  return { from: kind.length ? kind : left, someFail };
}
