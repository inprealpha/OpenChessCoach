// The sets of Puzzles a Player can choose between: one for each Lesson that has some, the knight forks and the free pieces.
import { ALONE, failingIdea, IDEA_PUZZLES, type AloneIdea } from '@chess-coach/shared/content/idea-puzzles';
import type { PuzzleData } from '@chess-coach/shared/content/puzzles';
import { LISTED_IDEAS, type IdeaRecord } from '@chess-coach/shared/player-picture';
import { lessonCatalogue } from './content.ts';

/**
 * Not in the Puzzle files, as a Puzzle has one answer: other people's positions, where the Player says which moves are mistakes (SecondChances.svelte).
 * Its Lesson is the one on what a move leaves to be taken. “Attack and defence” names the attacked piece in every question.
 */
export const SAFE_MOVES = { id: 'safe-moves', name: 'Safe moves', lessonId: 'blunder-check' } as const;

/**
 * Said once, beside the verdict on the fifth in a sitting (PER_DAY), and Next goes on. A page that stopped the Player, as in
 * Second chances, was in the way of whoever came for more, and as a link it read as a way out and not as the app's word.
 * On a phone it has to fit beside the verdict: on a line of its own it pushed the reason off the screen.
 */
export const enoughSaid = (narrow: boolean): string => (narrow ? 'Five: enough for today.' : 'That’s five: enough for today, if you like.');

export interface PuzzleSet {
  id: string;
  name: string;
  /** The Lesson that teaches what they practise. */
  lesson: (typeof lessonCatalogue)[number];
  has: (p: PuzzleData) => boolean;
  /** Of a set for one idea alone: said with every Puzzle once some that fail are mixed in. */
  someFail?: string;
}

/** Kept for each Puzzle: it takes playing a move, and opening the screen asks it of every Puzzle several times. */
const aloneIdeas = new WeakMap<PuzzleData, AloneIdea | null>();
function aloneIdea(p: PuzzleData): AloneIdea | null {
  let idea = aloneIdeas.get(p);
  if (idea === undefined) aloneIdeas.set(p, (idea = failingIdea(p)));
  return idea;
}

/** In the Lessons' order. A Lesson without Puzzles has a set too, with nothing in it. */
export const puzzleSets: readonly PuzzleSet[] = lessonCatalogue.flatMap((lesson) => [
  { id: lesson.id, name: lesson.name, lesson, has: (p: PuzzleData) => p.lessonId === lesson.id },
  ...(Object.keys(ALONE) as AloneIdea[]).filter((idea) => ALONE[idea].lessonId === lesson.id)
    .map((idea) => ({ ...ALONE[idea], lesson, has: (p: PuzzleData) => (aloneIdea(p) ?? p.idea) === idea })),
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

/** So many of an idea solved without a wrong move, and the Player knows what it looks like. */
const KNOWS = 8;

/**
 * Which of a set's Puzzles the next one comes from. A Player who only ever sees forks that work learns to play every
 * fork, so once they know what one looks like, about half of the Puzzles tempt with one that fails. Free pieces too.
 */
export function nextFrom(set: PuzzleSet | undefined, puzzles: readonly PuzzleData[], done: readonly string[], missed: readonly string[]): { from: readonly PuzzleData[]; someFail: boolean } {
  if (!set?.someFail) return { from: puzzles, someFail: false };
  const isDone = (p: PuzzleData) => done.includes(p.id);
  const work = puzzles.filter((p) => !p.fails);
  const someFail = work.filter((p) => isDone(p) && !missed.includes(p.id)).length >= KNOWS || work.every(isDone);
  if (!someFail) return { from: work, someFail };
  const left = puzzles.filter((p) => !isDone(p));
  // The digits of the count decide (Thue-Morse): half and half, never three of a kind in a row, and the same after a reload.
  const fails = (puzzles.length - left.length).toString(2).replaceAll('0', '').length % 2 === 0;
  const kind = left.filter((p) => !!p.fails === fails);
  return { from: kind.length ? kind : left, someFail };
}
