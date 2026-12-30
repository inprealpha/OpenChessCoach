// The course across the four tracks: the catalogue entry of each Lesson, and which
// Lesson the app suggests next. Nothing is locked; the suggestion only orders what to do first.
import { SIDE_NAMES, type Side } from '../chess.ts';
import type { LessonProgress, PlayerLevel } from '../protocol.ts';
import type { HowItWasBroughtHome } from '../lone-king.ts';
import type { CourseLevel, LessonKind, Track } from './lessons.ts';

/** One Lesson in `data/lessons/index.json`, which lists them in the course's suggested order. */
export interface CatalogueItem {
  id: string;
  name: string;
  kind: LessonKind;
  track: Track;
  level: CourseLevel;
  side: Side;
  eco?: string;
  goal: string;
  priorKnowledge: string[];
  decisions: number;
  /** Whether the Lesson ends with a position to play out against the Engine. */
  playOut?: boolean;
  /** For an opening that a Player chooses: the names its games go by (as Lichess tags its puzzles), and the moves the Lesson plays. */
  opening?: { tags: string[]; line: string[] };
}

/** An opening the course has a Lesson on, as often as the Player gets it in their own games. */
export interface PlayedOpening {
  lessonId: string;
  games: number;
  /** The games with that colour it is counted in. */
  of: number;
  /** The move they usually play where the Lesson plays another, such as "2… Nc6", and in how many of those games. */
  instead?: { move: string; games: number };
}

/** What is known of the Player besides the level: their rating on Lichess's scale, and their own openings, the most played first. No `openings` while they have too few games to tell. */
export interface KnownPlayer {
  rating?: number;
  openings?: readonly PlayedOpening[];
  /** Lessons on mating a lone king and on stalemate, where the Player's last game that came to it shows they need it, the newest first. */
  mates?: readonly Required<HowItWasBroughtHome>[];
}

/**
 * How many of a Lesson's decisions the Player has made, for "3 of 7 decisions". Saved progress can
 * be past the end of a Lesson that was shortened after it was saved; the Lesson then resumes at its
 * last decision, so the count stops one short of the Lesson's length, never past it. Lesson.svelte
 * resumes at this step.
 */
export function decisionsMade(step: number, decisions: number): number {
  return Math.max(0, Math.min(step, decisions - 1));
}

export const TRACK_NAMES: Record<Track, { name: string; text: string }> = {
  themes: { name: 'Themes', text: 'Patterns that win material, give mate or save a game, such as forks and pins.' },
  endgames: { name: 'Endgames', text: 'Positions with few pieces left, and how to win or save them.' },
  openings: { name: 'Openings', text: 'How to start a game, and openings for White and for Black.' },
  thinking: { name: 'How to think during a game', text: 'What to check before every move, and how to make a plan.' },
};

export const LEVEL_NAMES: Record<CourseLevel, string> = { beginner: 'Beginner', intermediate: 'Intermediate' };

/** Course levels a Player at this level already knows: a casual or club Player skips the beginner Lessons. */
export function knownLevels(level: PlayerLevel): readonly CourseLevel[] {
  return level === 'beginner' ? [] : ['beginner'];
}

/**
 * The habits of looking at both sides' forcing moves before every move. Leaving something to take, and
 * missing what the opponent leaves, make up most of what separates players of 1500 from players of
 * 1800, as they do at 900, so no Player skips these, and they come before the Lessons at the Player's own level.
 */
export const HABITS: ReadonlySet<string> = new Set(['threats', 'blunder-check', 'checks-captures-threats']);

/** What a Player learns from playing: the first four Lessons. From about 900 on chess.com (`BASICS_BEHIND` on Lichess's scale) nobody is sent back to them. */
const BASICS: ReadonlySet<string> = new Set(['attack-and-defend', 'check', 'mate-in-one', 'piece-values']);
const BASICS_BEHIND = 1150;

/** Whether a Player at this level can skip a Lesson, because the course counts it as known. */
export const canSkip = (lesson: Pick<CatalogueItem, 'id' | 'level'>, level: PlayerLevel): boolean =>
  knownLevels(level).includes(lesson.level) && !HABITS.has(lesson.id);

export interface Suggestion {
  lesson: CatalogueItem;
  /**
   * Why this Lesson, so the screen can say so in a line:
   * - `unfinished`: the Player started it and has not finished it;
   * - `yours`: their own games ask for it: a lone king they couldn't mate, a stalemate they gave, or an opening they play;
   * - `habit`: it is one of the `HABITS`, for a Player past the first Lessons;
   * - `first`: the Player has finished no Lesson yet, so this is where to start;
   * - `ready`: it builds on other Lessons, and the Player has finished every one of them;
   * - `next`: it is the next Lesson in the course order.
   */
  why: 'unfinished' | 'yours' | 'habit' | 'first' | 'ready' | 'next';
}

/**
 * The Lesson to suggest next:
 * 1. the Lesson the Player most recently worked on without finishing it;
 * 2. otherwise the mate that a game of theirs lacked, whatever they have done before: half a point went, or nearly;
 * 3. otherwise the opening they get most in their own games. Somebody who plays it needs no Lesson before
 *    it, except the very first ones;
 * 4. otherwise the next of the `HABITS`, once they are past the first Lessons, or went straight to one of these;
 * 5. otherwise the first Lesson in the course order that is not finished, is not below the Player's
 *    level, and whose prior knowledge is all finished (or below the Player's level). Openings that they
 *    don't play come after everything else at their level;
 * 6. otherwise the first of those Lessons not finished;
 * 7. otherwise the first Lesson not finished. Undefined when every Lesson is finished.
 * Prior knowledge that names no Lesson in the catalogue counts as known: nothing is locked, and a
 * Lesson must not drop out of the suggestions because one it built on was taken out.
 */
export function suggestNext(
  catalogue: readonly CatalogueItem[],
  progress: readonly LessonProgress[],
  level: PlayerLevel,
  { rating = 0, openings, mates = [] }: KnownPlayer = {},
): Suggestion | undefined {
  const levelOf = new Map(catalogue.map((l) => [l.id, l.level]));
  const finished = new Set(progress.filter((p) => p.completed && levelOf.has(p.lessonId)).map((p) => p.lessonId));
  const unfinished = progress
    .filter((p) => !p.completed && p.step > 0 && levelOf.has(p.lessonId))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
  const started = unfinished && catalogue.find((l) => l.id === unfinished.lessonId);
  if (started) return { lesson: started, why: 'unfinished' };
  const known = knownLevels(level);
  const met = (id: string) => {
    const at = levelOf.get(id);
    return finished.has(id) || at === undefined || known.includes(at) || (basicsBehind && BASICS.has(id));
  };
  const pastBasics = level !== 'beginner' || rating >= BASICS_BEHIND;
  // Safe moves leads a beginner straight to a habit, and from there the first Lessons are a step back.
  const basicsBehind = pastBasics || ([...HABITS].some((id) => finished.has(id)) && [...BASICS].some((id) => !finished.has(id)));
  const open = catalogue.filter((l) => !finished.has(l.id));
  const builtUpTo = (l: CatalogueItem) => l.priorKnowledge.every(met);
  const mate = mates.flatMap((m) => open.find((l) => l.id === m.lessonId) ?? [])[0];
  if (mate) return { lesson: mate, why: 'yours' };
  const own = (openings ?? []).flatMap((o) => open.find((l) => l.id === o.lessonId) ?? []).find((l) => pastBasics || builtUpTo(l));
  if (own) return { lesson: own, why: 'yours' };
  const inOrder = open.filter((l) => !canSkip(l, level) && !(basicsBehind && BASICS.has(l.id)));
  const habit = basicsBehind && inOrder.find((l) => HABITS.has(l.id) && builtUpTo(l));
  if (habit) return { lesson: habit, why: 'habit' };
  // Whatever is left of the openings isn't theirs.
  const atLevel = openings ? [...inOrder.filter((l) => !l.opening), ...inOrder.filter((l) => l.opening)] : inOrder;
  const ready = atLevel.find(builtUpTo);
  const lesson = ready ?? atLevel[0] ?? open[0];
  if (!lesson) return undefined;
  if (finished.size === 0) return { lesson, why: 'first' };
  const builtOn = lesson.priorKnowledge.filter((id) => levelOf.has(id));
  return { lesson, why: lesson === ready && builtOn.length > 0 && builtOn.every((id) => finished.has(id)) ? 'ready' : 'next' };
}

/** Why a Lesson that their own games ask for comes next. An opening's move is still theirs to find. */
export function yoursSays({ id, side }: Pick<CatalogueItem, 'id' | 'side'>, { openings, mates }: KnownPlayer): string | undefined {
  const mate = mates?.find((m) => m.lessonId === id);
  if (mate) return `From your last game that came to this: ${mate.trouble[0]!.toLowerCase()}${mate.trouble.slice(1)}`;
  const opening = openings?.find((o) => o.lessonId === id);
  return opening && playedSays(opening, side);
}

function playedSays({ games, of, instead }: PlayedOpening, side: Side): string {
  return `${games} of your last ${of} games as ${SIDE_NAMES[side]} began this way.${instead ? ` In ${instead.games} of them you chose ${instead.move}, where this Lesson plays another move.` : ''}`;
}
