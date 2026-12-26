// The one question a Review asks about a choice the Player got right. The desktop works it
// out once the Review is open; until it arrives, and away from the desktop, there is no question.
import type { Review } from '@chess-coach/shared/protocol';
import type { TestingMove } from '@chess-coach/shared/testing-move';
import { SvelteMap } from 'svelte/reactivity';
import { whyTrapFails } from '../score/explain-move.ts';
import { api } from './api.svelte.ts';

/** A re-run Review is searched again. */
const keyOf = (review: Review) => `${review.gameId} ${review.createdAt}`;

class TestingMovesStore {
  private readonly found = new SvelteMap<string, TestingMove>();
  /** What the Player answered, for as long as the app is open: coming back to the move doesn't ask again. */
  private readonly picked = new SvelteMap<string, string>();
  private readonly asked = new Set<string>();
  /** The Review whose question the Player opened, until they leave its move. */
  private opened = $state<string>();

  of(review: Review): TestingMove | undefined {
    return this.found.get(keyOf(review));
  }

  open(review: Review): void {
    this.opened = keyOf(review);
  }

  leave(): void {
    this.opened = undefined;
  }

  /** The question is open at `ply` and waits for an answer: nothing on the screen may point at one of the moves. */
  waiting(review: Review, ply: number): boolean {
    return this.opened === keyOf(review) && this.of(review)?.ply === ply && !this.answered(review);
  }

  answered(review: Review): string | undefined {
    return this.picked.get(keyOf(review));
  }

  answer(review: Review, uci: string): void {
    this.picked.set(keyOf(review), uci);
  }

  async ask(review: Review): Promise<void> {
    const key = keyOf(review);
    if (this.asked.has(key)) return;
    this.asked.add(key);
    try {
      const { testing } = await api.request('review.testing', { gameId: review.gameId });
      if (testing && whyTrapFails(testing.trap, testing.point)) this.found.set(key, testing);
    } catch {
      // Nothing was promised. Opening the Review again asks again.
      this.asked.delete(key);
    }
  }
}

export const testingMovesStore = new TestingMovesStore();
