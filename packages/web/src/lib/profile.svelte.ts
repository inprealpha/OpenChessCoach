// The Player Profile as last seen from the desktop, cached for offline use.
import type { PlayerProfile } from '@chess-coach/shared/protocol';
import { api } from './api.svelte.ts';
import { store } from './storage.ts';

class ProfileState {
  profile = $state<PlayerProfile | null>(null);
  loaded = $state(false);

  async load(): Promise<void> {
    try {
      // Keep the plain response: IndexedDB can't store the reactive copy in this.profile.
      const fresh = await api.request('profile.get', {});
      this.profile = fresh;
      await store.set('profile', fresh);
    } catch {
      // Read first, then look again: the desktop may have answered another request meanwhile.
      const kept = await store.get<PlayerProfile>('profile');
      this.profile ??= kept ?? null;
    }
    this.loaded = true;
  }

  /** The Player's level and linked rating: their band (`bandFor`) picks the next Lesson and the popularity tables. */
  get player(): Pick<PlayerProfile, 'level' | 'rating'> {
    return { level: this.profile?.level ?? 'beginner', rating: this.profile?.rating ?? null };
  }

  /**
   * Whether evaluations (+0.65) show beside Winning Chances: at the club level only. A beginner or a
   * casual Player reads the percentage, one number for one idea.
   */
  get showsEvaluations(): boolean {
    return this.profile?.level === 'club';
  }

  set(p: PlayerProfile): void {
    this.profile = p;
    // A change to one field can leave reactive arrays in the rest of the Profile.
    void store.set('profile', $state.snapshot(p));
  }
}

export const profile = new ProfileState();
