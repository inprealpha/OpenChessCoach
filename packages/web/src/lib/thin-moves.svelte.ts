// The Coach's sentence on a mistake in a Review that is no key moment, where the app has no reason of its own
// to show. There the app missed the point in 12 to 16 of 18, the Coach in 2. Where the app has one, that stands: the
// Coach takes five seconds, and words don't change under somebody who reads them.
import type { GradedMove } from '@chess-coach/shared/analysis';
import type { Review } from '@chess-coach/shared/protocol';
import { SvelteMap } from 'svelte/reactivity';
import { askInPlay } from './in-play.ts';

/** How long a move is open before the Coach is asked. Who steps through the game stays shorter, and costs nothing. */
export const STAYS_MS = 800;

const keyOf = (review: Review, ply: number) => `${review.gameId} ${review.createdAt} ${ply}`;

class ThinMoves {
  /** Empty where the Coach had nothing, until the move is opened again. */
  private readonly found = new SvelteMap<string, string>();
  private readonly asked = new Set<string>();

  said(review: Review, ply: number): string | undefined {
    return this.found.get(keyOf(review, ply));
  }

  /** Has the Coach write about `move`, the Player's own, if they stay on it. Gives what to call when they leave. */
  open(review: Review, move: GradedMove): () => void {
    const key = keyOf(review, move.ply);
    if (this.found.get(key) || this.asked.has(key)) return () => undefined;
    this.found.delete(key);
    const timer = setTimeout(async () => {
      this.asked.add(key);
      const said = await askInPlay({ job: 'try', fen: move.fenBefore, recentMoves: [], playerSide: move.side, moveUci: move.uci }).inTime();
      this.asked.delete(key);
      this.found.set(key, said ?? '');
    }, STAYS_MS);
    return () => clearTimeout(timer);
  }
}

export const thinMoves = new ThinMoves();
