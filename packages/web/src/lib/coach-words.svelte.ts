// What the Coach is writing about the Review on screen. The desktop saves each part and joins a request
// for one it is already writing, so leaving the screen or losing the connection costs nothing: the
// part is asked for again and comes back.
import type { ReviewWords } from '@chess-coach/shared/protocol';
import { SvelteMap } from 'svelte/reactivity';
import { api } from './api.svelte.ts';
import { OVERVIEW } from './coach-parts.ts';

/** How many parts are written at once before nothing more is read ahead. */
const AT_ONCE = 2;

export class CoachWords {
  private readonly parts = new SvelteMap<number, 'writing' | 'failed'>();

  /** Undefined for a part nobody asked for, or that has arrived. */
  state(part: number): 'writing' | 'failed' | undefined {
    return this.parts.get(part);
  }

  get busy(): boolean {
    return [...this.parts.values()].filter((s) => s === 'writing').length >= AT_ONCE;
  }

  async ask(gameId: number, part: number, onwords: (words: ReviewWords) => void): Promise<void> {
    if (this.parts.get(part) === 'writing') return;
    this.parts.set(part, 'writing');
    try {
      onwords(await api.request('review.explain', { gameId, ...(part === OVERVIEW ? {} : { ply: part }) }));
      this.parts.delete(part);
    } catch {
      // Never asked for again by itself: a call that fails can still cost.
      this.parts.set(part, 'failed');
    }
  }

  /** The Coach or the desktop is back, so what failed without it can be asked for again. */
  retry(): void {
    for (const [part, state] of this.parts) if (state === 'failed') this.parts.delete(part);
  }
}
