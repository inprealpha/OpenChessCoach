// The first meeting: what the app has to say about the Player once it has been through their games, said
// once. Only what lasts is said: ways of playing that set them apart from the people they play, a strength or a
// weakness that luck doesn't explain, a decision they keep getting wrong. Where there is none, it says so.
import type { Side } from './chess.ts';
import { ratingName, type RatingStory } from './rating.ts';
import { LISTED_IDEAS, repeatSays, standsOut, workOn, type PlayerPicture, type Repeat, type Seen, type Trait } from './player-picture.ts';
import { TRAITS, type PlayTopic } from './traits.ts';

/** A way of playing: in how many of the games the Player did it, and in how many their opponents did. */
export interface Habit {
  /** After "you": "castle by move 8". */
  you: string;
  verdict: 'more' | 'less' | 'alike' | 'luck';
  own: number;
  theirs: number;
  games: number;
}

interface Point {
  title: string;
  says: string;
}

export interface Meeting {
  games: number;
  /** How they play. Empty where nothing sets them apart. */
  who: string;
  well: Point | null;
  /** What keeps going wrong, and where to look at it: a position to play again, or a game. */
  wrong: (Point & {
    board: { fen: string; side: Side; played?: { uci: string; san: string } } | null;
    /** The position for Second chances. */
    again: string | null;
    game: Seen | null;
  }) | null;
  /** A weakness beside it. */
  also: Point | null;
}

/** What the menu is told: that the games are still being looked through, or that there is something to read. Null once it was read, and with too few games. */
export type MeetingNews = { looking: { done: number; total: number; minutes: number | null } } | { ready: { games: number; title: string; board: NonNullable<Meeting['wrong']>['board'] } } | null;

/** Fewer games than this hardly ever show a habit or a mistake that comes back. */
export const MEETING_GAMES = 50;

/** More than two make a list. */
const HABITS_SAID = 2;
/** In how many more games than their opponents, not how many times as often: who somebody is shows in what they do a lot. */
const apart = ({ verdict, own, theirs }: Habit) => (verdict === 'more' ? own - theirs : verdict === 'less' ? theirs - own : 0);

function whoSays(habits: readonly Habit[]): string {
  const [first, second] = habits.filter((h) => apart(h) > 0).sort((a, b) => apart(b) - apart(a)).slice(0, HABITS_SAID);
  if (!first) return '';
  const times = (n: number) => `in ${n || 'none'}`;
  const than = (h: Habit) => (h.verdict === 'more' ? 'More' : 'Less');
  return [
    `${than(first)} than the people you play, you ${first.you}: ${times(first.own)} of ${first.games} games, and they ${times(first.theirs)}.`,
    ...(second ? [`${than(second)} than they do, you ${second.you}: ${times(second.own)}, and they ${times(second.theirs)}.`] : []),
  ].join(' ');
}

/** What each count comes to, for somebody who reads it for the first time: the numbers follow. */
const COMES_TO: Record<PlayTopic, { less: string; more: string }> = {
  'won-games': { less: 'You win the games you are winning', more: 'Games you are winning slip away' },
  taken: { less: 'You keep your pieces safe', more: 'You leave too much to be taken' },
  free: { less: 'You take what you can', more: 'You miss pieces you could simply take' },
  mates: { less: 'You see a quick mate', more: 'You miss quick mates' },
  'opening-moves': { less: 'You start well', more: 'Your first ten moves cost you' },
  time: { less: 'You keep enough time', more: 'Your time runs out too often' },
  resigning: { less: 'You play on while there is hope', more: 'You resign before the game is lost' },
};
const pointOf = (t: Trait): Point => (t.change
  ? { title: `${TRAITS[t.topic]}: ${t.change.better ? 'better' : 'worse'} than before`, says: t.change.says }
  : { title: COMES_TO[t.topic][standsOut(t) === 'more' ? 'more' : 'less'], says: t.because[0]! });

function wellSays({ traits, forks, repeats }: PlayerPicture, ratings: readonly RatingStory[]): Point | null {
  const good = traits.filter((t) => standsOut(t) === 'less').sort((a, b) => Number(!a.change) - Number(!b.change))[0];
  if (good) return pointOf(good);
  if (forks?.verdict === 'less') return { title: LISTED_IDEAS['knight-fork'], says: forks.says };
  const up = ratings.find((r) => r.verdict === 'up');
  if (up) return { title: 'You are getting better', says: `Your ${ratingName(up)} rating went from ${up.then} to ${up.now} in ${up.games} games. That is more than luck does.` };
  const over = repeats.find((r) => r.state === 'over');
  return over ? { title: 'A mistake you got over', says: `${over.opening}: ${repeatSays(over)}` } : null;
}

/** What it says without the board: which position or game stands beside it is for the desktop to find. */
export interface Said extends Omit<Meeting, 'wrong'> {
  wrong: (Point & { from: Repeat | Trait }) | null;
}

/** Twice is chance: of 20 real players, none who had gone wrong only twice did it again in their next hundred games. */
const keeps = ({ state, wrong }: Repeat): boolean => state === 'again' && wrong > 2;
function titleOf({ moves: [first, second, third] }: Repeat): string {
  // Named on the menu too: "You keep going wrong here" was passed over two evenings, as it didn't say with what.
  return third ? 'You keep going wrong here' : `You keep playing ${first!.move}${second ? ` or ${second.move}` : ''} here`;
}

export function meetingFrom(picture: PlayerPicture, habits: readonly Habit[], ratings: readonly RatingStory[]): Said {
  const repeat = picture.repeats.find(keeps);
  const more = picture.traits.filter((t) => standsOut(t) === 'more');
  // Resigning too early costs few games (see `workOn`), and the last position of such a game shows nothing to do better.
  const early = more.find((t) => t.topic === 'resigning');
  const work = workOn(picture)?.trait;
  const weak = more.find((t) => t === work && t !== early);
  const also = repeat && weak ? weak : early;
  return {
    games: picture.games,
    who: whoSays(habits),
    well: wellSays(picture, ratings),
    wrong: repeat ? { title: titleOf(repeat), says: `${repeat.opening}: ${repeatSays(repeat).replace(/^You|^In/, (w) => w.toLowerCase())}`, from: repeat } : weak ? { ...pointOf(weak), from: weak } : null,
    also: also ? pointOf(also) : null,
  };
}
