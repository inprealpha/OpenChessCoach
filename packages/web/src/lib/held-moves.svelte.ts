// The hardest move the Player got right in a game. The desktop finds it once the Review is
// open; until it arrives, and away from the desktop, the Review says nothing about it.
import { positionKey } from '@chess-coach/shared/chess';
import type { HeldMove, Review } from '@chess-coach/shared/protocol';
import { SvelteMap } from 'svelte/reactivity';
import { whyTrapFails } from '../score/explain-move.ts';
import { api } from './api.svelte.ts';
import { chanceSeen } from './kept-chances.svelte.ts';

/** A re-run Review has its own grades, so it is asked for again. */
const keyOf = (review: Review) => `${review.gameId} ${review.createdAt}`;

class HeldMovesStore {
  private readonly found = new SvelteMap<string, HeldMove>();
  private readonly asked = new Set<string>();

  of(review: Review): HeldMove | undefined {
    return this.found.get(keyOf(review));
  }

  async ask(review: Review): Promise<void> {
    const key = keyOf(review);
    if (this.asked.has(key)) return;
    this.asked.add(key);
    try {
      const { held } = await api.request('review.held', { gameId: review.gameId });
      if (held && whyTrapFails(held.trap, held.trap.further)) this.found.set(key, held);
    } catch {
      // Nothing was promised. Opening the Review again asks again.
      this.asked.delete(key);
    }
  }

  /** The Player has read it: Second chances doesn't ask for this position as new today. */
  read(review: Review): void {
    const held = this.of(review);
    const move = held && review.moves[held.ply - 1];
    if (move) void chanceSeen(review.gameId, held.ply, positionKey(move.fenBefore));
  }
}

export const heldMovesStore = new HeldMovesStore();
