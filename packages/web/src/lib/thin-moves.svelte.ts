// The Coach's sentence on a mistake in a Review that is no key moment, the Player's or the opponent's, where the app has
// no reason of its own to show. There the app missed the point in 12 to 16 of 18 and in 8 of 10, the Coach in 2 and in 3.
// Where the app has one, that stands: the Coach takes five seconds and still missed 10 to 14 of 46 of the Player's, the app 18 to 21.
// The better move stands on the screen here, so unlike in a second chance the Coach may name it. Told to keep it back, it said
// "you miss a chance to use a pin". Without its sentence at an Inaccuracy, 23 of 25 leave the Player with no reason at all.
import type { GradedMove } from '@chess-coach/shared/analysis';
import type { Review } from '@chess-coach/shared/protocol';
import type { Side } from '@chess-coach/shared/chess';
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

  /** Has the Coach write about `move`, if the Player, who has `playerSide`, stays on it. Gives what to call when they leave. */
  open(review: Review, move: GradedMove, playerSide: Side): () => void {
    const key = keyOf(review, move.ply);
    if (this.found.get(key) || this.asked.has(key)) return () => undefined;
    this.found.delete(key);
    const timer = setTimeout(async () => {
      this.asked.add(key);
      const said = await askInPlay({ job: 'review-move', fen: move.fenBefore, recentMoves: [], playerSide, moveUci: move.uci }).inTime();
      this.asked.delete(key);
      this.found.set(key, said ?? '');
    }, STAYS_MS);
    return () => clearTimeout(timer);
  }
}

export const thinMoves = new ThinMoves();
