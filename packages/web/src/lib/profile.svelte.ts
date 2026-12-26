// The Player Profile as last seen from the desktop, cached for offline use.
import { RATING_FOR_LEVEL } from '@chess-coach/shared/opponent';
import type { PlayerLevel, PlayerProfile } from '@chess-coach/shared/protocol';
import { api } from './api.svelte.ts';
import { store } from './storage.ts';

class ProfileState {
  profile = $state<PlayerProfile | null>(null);
  /** Whether it is known who plays. No screen opens before that (App.svelte), so none starts with a beginner's Puzzle for somebody else. */
  loaded = $state(false);

  async load(): Promise<void> {
    // What this device kept is enough to open a screen with. Only a new device waits for the desktop.
    if (!this.loaded) {
      const kept = await store.get<PlayerProfile>('profile');
      if (kept) {
        this.profile ??= kept;
        this.loaded = true;
      }
    }
    try {
      // Keep the plain response: IndexedDB can't store the reactive copy in this.profile.
      const fresh = await api.request('profile.get', {});
      this.profile = fresh;
      await store.set('profile', fresh);
    } catch {
      // What this device kept stays.
    }
    this.loaded = true;
  }

  /** The Player's level picks the next Lesson and the popularity tables. */
  get level(): PlayerLevel {
    return this.profile?.level ?? 'beginner';
  }

  /** Whose games Winning Chances describe. A Profile kept on this device before 0.7 doesn't say. */
  get lichessRating(): number {
    return this.profile?.lichessRating ?? RATING_FOR_LEVEL[this.level];
  }

  set(p: PlayerProfile): void {
    this.profile = p;
    // A change to one field can leave reactive arrays in the rest of the Profile.
    void store.set('profile', $state.snapshot(p));
  }
}

export const profile = new ProfileState();
