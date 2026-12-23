// Which parts of a Review the Coach is asked for, and when (ADR 0021). Only this file decides it.
import type { Review } from '@chess-coach/shared/protocol';

/** A key moment by its ply, or the overview of the whole game: no move has ply 0. */
export const OVERVIEW = 0;

/**
 * What the Player has open, then what they are likely to open next: the following key moment, and
 * after the last one the overview. Read ahead, a part is there by the time it is opened, and one the
 * Player never comes near is never paid for.
 */
export function partsToAsk(review: Pick<Review, 'moments' | 'overviewPending'>, cursor: number, summary: boolean): { open?: number; ahead?: number } {
  const missing = review.moments.filter((m) => !m.explanation).map((m) => m.ply);
  const overview = review.overviewPending ? OVERVIEW : undefined;
  const open = summary || !cursor ? overview : missing.find((ply) => ply === cursor);
  const ahead = missing.find((ply) => ply > cursor) ?? overview;
  return { ...(open !== undefined ? { open } : {}), ...(ahead !== undefined && ahead !== open ? { ahead } : {}) };
}
