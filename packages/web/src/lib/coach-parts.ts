// The way through a Review's key moments, and which parts the Coach is asked for along it.
// Only this file decides either.
import type { KeyMoment, Review } from '@chess-coach/shared/protocol';

/** A key moment by its ply, or the overview of the whole game: no move has ply 0. */
export const OVERVIEW = 0;

const cost = (review: Pick<Review, 'moves'>, m: KeyMoment) => review.moves[m.ply - 1]?.winLoss ?? 0;

/** Where a Review opens: the key moment the desktop chose, or else the one that lost the most, the first of them when some are level. */
export function openingMoment(review: Pick<Review, 'moments' | 'moves'>): KeyMoment | undefined {
  return review.moments.find((m) => m.first) ?? review.moments.reduce<KeyMoment | undefined>((most, m) => (most && cost(review, most) >= cost(review, m) ? most : m), undefined);
}

/**
 * The opening moment, where it may be called the worst of several: the desktop chooses by what a move costs against
 * people, and the chances on the screen can show another one that lost more.
 */
export function worstMoment(review: Pick<Review, 'moments' | 'moves'>): KeyMoment | undefined {
  const opening = openingMoment(review);
  return opening && review.moments.length > 1 && review.moments.every((m) => cost(review, m) <= cost(review, opening)) ? opening : undefined;
}

/** Where Next goes from a move: on through the game to a key moment not opened yet, then back to any before it. */
export function nextMoment(moments: readonly KeyMoment[], cursor: number, opened: ReadonlySet<number>): KeyMoment | undefined {
  const left = moments.filter((m) => m.ply !== cursor && !opened.has(m.ply));
  return left.find((m) => m.ply > cursor) ?? left[0];
}

/**
 * What the Player has open, then what they are likely to open next: the key moment Next goes to, and
 * after the last one the overview. Read ahead, a part is there by the time it is opened, and one the
 * Player never comes near is never paid for.
 */
export function partsToAsk(review: Pick<Review, 'moments' | 'overviewPending'>, cursor: number, summary: boolean, opened: ReadonlySet<number>): { open?: number; ahead?: number } {
  const missing = review.moments.filter((m) => !m.explanation).map((m) => m.ply);
  const overview = review.overviewPending ? OVERVIEW : undefined;
  const open = summary || !cursor ? overview : missing.find((ply) => ply === cursor);
  const ahead = nextMoment(review.moments.filter((m) => !m.explanation), cursor, opened)?.ply ?? overview;
  return { ...(open !== undefined ? { open } : {}), ...(ahead !== undefined && ahead !== open ? { ahead } : {}) };
}
