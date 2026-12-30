// The way through a Review's key moments, and which parts the Coach is asked for along it.
// Only this file decides either.
import type { KeyMoment, Review } from '@chess-coach/shared/protocol';

/** A key moment by its ply, or the overview of the whole game: no move has ply 0. */
export const OVERVIEW = 0;

/** What a key moment cost by its grade. */
export const cost = (review: Pick<Review, 'moves'>, m: KeyMoment) => review.moves[m.ply - 1]?.winLoss ?? 0;

/** Where a Review opens: the key moment the desktop chose, or else the one that lost the most, the first of them when some are level. */
export function openingMoment(review: Pick<Review, 'moments' | 'moves'>): KeyMoment | undefined {
  return review.moments.find((m) => m.first) ?? review.moments.reduce<KeyMoment | undefined>((most, m) => (most && cost(review, most) >= cost(review, m) ? most : m), undefined);
}

/** How many key moments a Review leads with. After a loss players look at one or two of five. */
const LEADING = 2;

/**
 * The key moments a Review leads through, in its order: where it opens, then the others as they came in the game. Where
 * at least two would wait, it leads with the two costliest, and through the rest only with `all`: the line that offers
 * one more would take that one's place. One the Player has just `tried` comes first, so that the count goes on from it.
 */
export function wayThrough(review: Pick<Review, 'moments' | 'moves'>, all: boolean, tried?: ReadonlySet<number>): KeyMoment[] {
  const first = openingMoment(review);
  if (!first) return [];
  const rest = review.moments.filter((m) => m !== first);
  const few = review.moments.length < LEADING + 2;
  const second = few ? undefined : openingMoment({ moments: rest, moves: review.moves });
  const leading = second ? [first, second] : [first, ...rest];
  const known = (m: KeyMoment) => !!tried?.has(m.ply);
  return [...leading.filter(known), ...leading.filter((m) => !known(m)), ...(all && second ? rest.filter((m) => m !== second) : [])];
}

/** Where Next goes from a move: to the first key moment on the way that isn't opened yet. */
export function nextMoment(way: readonly KeyMoment[], cursor: number, opened: ReadonlySet<number>): KeyMoment | undefined {
  return way.find((m) => m.ply !== cursor && !opened.has(m.ply));
}

/**
 * What the Player has open, then what they are likely to open next: the key moment Next goes to, and
 * after the last one the overview. Read ahead, a part is there by the time it is opened, and one the
 * Player never comes near is never paid for.
 */
export function partsToAsk(review: Pick<Review, 'moments' | 'overviewPending'>, way: readonly KeyMoment[], cursor: number, summary: boolean, opened: ReadonlySet<number>): { open?: number; ahead?: number } {
  const overview = review.overviewPending ? OVERVIEW : undefined;
  const open = summary || !cursor ? overview : review.moments.find((m) => m.ply === cursor && !m.explanation)?.ply;
  const ahead = nextMoment(way.filter((m) => !m.explanation), cursor, opened)?.ply ?? overview;
  return { ...(open !== undefined ? { open } : {}), ...(ahead !== undefined && ahead !== open ? { ahead } : {}) };
}

/** What the Coach writes while the Player tries the game's mistakes, in the order it is read once they are back: the summary, where the Review leads, and then the rest. */
export const partsAhead = (review: Pick<Review, 'moments' | 'moves' | 'overviewPending'>): { ply?: number }[] =>
  [...(review.overviewPending ? [{}] : []), ...wayThrough(review, true).map(({ ply }) => ({ ply }))];
