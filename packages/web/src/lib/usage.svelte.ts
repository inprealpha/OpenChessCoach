// Sharing how much the app is used (ADR 0029): the Player's answer, which the desktop keeps for all
// their devices, and a note to the desktop of each screen opened.
import type { Screen, UsageSharing } from '@chess-coach/shared/usage';
import { api } from './api.svelte.ts';

class UsageState {
  /** Null until loaded. While the app has nowhere to send it, nothing about it is shown. */
  sharing = $state<UsageSharing | null>(null);

  async load(): Promise<void> {
    try {
      this.sharing = await api.request('usage.get', {});
    } catch {
      // Not asked for now: the next connection asks again.
    }
  }

  async share(yes: boolean): Promise<void> {
    this.sharing = await api.request('usage.share', { share: yes });
  }

  /** Only the desktop's own count: nothing waits for it, and one lost while offline is no harm. */
  opened(screen: Screen): void {
    void api.request('usage.opened', { screen }).catch(() => undefined);
  }
}

export const usage = new UsageState();
