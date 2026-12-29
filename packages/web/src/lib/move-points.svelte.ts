// What the desktop's searches add to the reasons a Review gives for a move (score/reasons.ts), asked
// for when the move is opened and, for the key moments, soon after. Until they arrive, and away from the desktop, the saved lines do.
import type { RequestMap, Review } from '@chess-coach/shared/protocol';
import { SvelteMap, SvelteSet } from 'svelte/reactivity';
import { api } from './api.svelte.ts';

type MovePoints = RequestMap['review.points']['res'];

/** A re-run Review has new lines, so its points are asked for again. */
const keyOf = (review: Review, ply: number) => `${review.gameId} ${review.createdAt} ${ply}`;

/**
 * How long a move goes without words, so that they don't change just after the Player has begun to read. The searches
 * took 0.35 to 1.04 s for the five moves of a real game, on four cores.
 */
const HOLD_MS = 1000;

class MovePointsStore {
  private readonly found = new SvelteMap<string, MovePoints>();
  private readonly asked = new Set<string>();
  private readonly held = new SvelteSet<string>();
  /** The move whose words are being read. */
  private read: string | undefined;
  /** What came for it once it was. */
  private late: MovePoints | undefined;

  of(review: Review, ply: number): MovePoints | undefined {
    return this.found.get(keyOf(review, ply));
  }

  /** The answer may come any moment, and with it other words than the saved lines give. */
  soon(review: Review, ply: number): boolean {
    return this.held.has(keyOf(review, ply));
  }

  /** The move whose words the Player has before them. An answer that comes after the hold waits until they leave it. */
  reading(review?: Review, ply?: number): void {
    const key = review && ply !== undefined ? keyOf(review, ply) : undefined;
    if (key === this.read) return;
    if (this.read !== undefined && this.late) this.found.set(this.read, this.late);
    this.late = undefined;
    this.read = key;
  }

  /** One after another, in this order: the first is the one the Player looks at. */
  async ask(review: Review, plies: readonly number[]): Promise<void> {
    for (const ply of plies) {
      const key = keyOf(review, ply);
      if (this.asked.has(key)) continue;
      this.asked.add(key);
      this.held.add(key);
      const timer = setTimeout(() => this.held.delete(key), HOLD_MS);
      try {
        const answer = await api.request('review.points', { gameId: review.gameId, ply });
        if (key === this.read && !this.held.has(key)) this.late = answer;
        else this.found.set(key, answer);
      } catch {
        // The saved lines still say something. Opening a move asks again.
        this.asked.delete(key);
      } finally {
        clearTimeout(timer);
        this.held.delete(key);
      }
    }
  }
}

export const movePointsStore = new MovePointsStore();
