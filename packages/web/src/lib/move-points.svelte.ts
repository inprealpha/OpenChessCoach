// What the desktop's searches add to the reasons a Review gives for a move (score/reasons.ts), asked
// for when the move is opened. Until they arrive, and away from the desktop, the saved lines do.
import type { Review } from '@chess-coach/shared/protocol';
import type { MovePoints } from '@chess-coach/shared/second-chance-why';
import { SvelteMap } from 'svelte/reactivity';
import { api } from './api.svelte.ts';

/** A re-run Review has new lines, so its points are asked for again. */
const keyOf = (review: Review, ply: number) => `${review.gameId} ${review.createdAt} ${ply}`;

class MovePointsStore {
  private readonly found = new SvelteMap<string, MovePoints>();
  private readonly asked = new Set<string>();

  of(review: Review, ply: number): MovePoints | undefined {
    return this.found.get(keyOf(review, ply));
  }

  async ask(review: Review, ply: number): Promise<void> {
    const key = keyOf(review, ply);
    if (this.asked.has(key)) return;
    this.asked.add(key);
    try {
      this.found.set(key, await api.request('review.points', { gameId: review.gameId, ply }));
    } catch {
      // The saved lines still say something. Opening the move again asks again.
      this.asked.delete(key);
    }
  }
}

export const movePointsStore = new MovePointsStore();
