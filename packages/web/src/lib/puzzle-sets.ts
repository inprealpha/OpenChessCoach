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
  ...(lesson.id === KNIGHT_FORKS.lessonId ? [{ id: KNIGHT_FORKS.id, name: KNIGHT_FORKS.name, lesson, has: (p: PuzzleData) => p.idea === 'knight-fork' }] : []),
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
