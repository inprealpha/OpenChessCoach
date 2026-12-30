// What the desktop's searches add to the reasons a Review gives for a move (score/reasons.ts), asked
// for when the move is opened and, for the key moments, soon after. Until they arrive, and away from the desktop, the saved lines do.
import type { RequestMap, Review } from '@chess-coach/shared/protocol';
import { SvelteMap, SvelteSet } from 'svelte/reactivity';
import { api } from './api.svelte.ts';

type MovePoints = RequestMap['review.points']['res'];

/** A re-run Review has new lines, so its points are asked for again. */
const keyOf = (review: Review, ply: number) => `${review.gameId} ${review.createdAt} ${ply}`;

/** How long a move goes without words, so that they don't change just after the Player has begun to read. */
const HOLD_MS = 400;

class MovePointsStore {
  private readonly found = new SvelteMap<string, MovePoints>();
  private readonly asked = new Set<string>();
  private readonly held = new SvelteSet<string>();
  /** The move whose words are being read. */
  private read: string | undefined;
  /** What came for it once it was. */
  private late: MovePoints | undefined;
  /** What to ask for next, before it is opened. */
  private plan: readonly [Review, readonly number[]] | undefined;
  private planned: Promise<void> | undefined;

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
    this.opened();
    this.read = key;
  }

  /** The Player opens the words they had the beginning of: they begin to read anew, with what has come. */
  opened(): void {
    if (this.read !== undefined && this.late) this.found.set(this.read, this.late);
    this.late = undefined;
  }

  /** For the move the Player looks at. False when the desktop didn't answer: opening the move asks again. */
  async ask(review: Review, ply: number): Promise<boolean> {
    const key = keyOf(review, ply);
    if (this.asked.has(key)) return true;
    this.asked.add(key);
    this.held.add(key);
    const timer = setTimeout(() => this.held.delete(key), HOLD_MS);
    try {
      const answer = await api.request('review.points', { gameId: review.gameId, ply });
      if (key === this.read && !this.held.has(key)) this.late = answer;
      else this.found.set(key, answer);
      return true;
    } catch {
      // The saved lines still say something.
      this.asked.delete(key);
      return false;
    } finally {
      clearTimeout(timer);
      this.held.delete(key);
    }
  }

  /** For the moves the Player may open next, one after another in this order, so that their words are there by then. */
  askAhead(review: Review, plies: readonly number[]): void {
    this.plan = [review, plies];
    this.planned ??= this.goOn().finally(() => (this.planned = undefined));
  }

  private async goOn(): Promise<void> {
    for (let answered = true; answered;) {
      const [review, plies] = this.plan!;
      const ply = plies.find((p) => !this.asked.has(keyOf(review, p)));
      answered = ply !== undefined && await this.ask(review, ply);
    }
  }
}

export const movePointsStore = new MovePointsStore();
