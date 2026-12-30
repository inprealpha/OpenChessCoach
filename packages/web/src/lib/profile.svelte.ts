// The Player Profile as last seen from the desktop, cached for offline use.
import { RATING_FOR_LEVEL } from '@chess-coach/shared/opponent';
import { scaleOf, type RatingScale } from '@chess-coach/shared/rating-scale';
import type { PlayerLevel, PlayerProfile } from '@chess-coach/shared/protocol';
import { api } from './api.svelte.ts';
import { store } from './storage.ts';

class ProfileState {
  profile = $state<PlayerProfile | null>(null);
  /** Whether it is known who plays. No screen opens before that (App.svelte), so none starts with a beginner's Puzzle for somebody else. */
  loaded = $state(false);

  async load(): Promise<void> {
    if (!this.loaded && api.who) {
      this.set(api.who);
      this.loaded = true;
      return;
    }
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

  /** The Player's level picks the next Lesson and the popularity tables. */
  get level(): PlayerLevel {
    return this.profile?.level ?? 'beginner';
  }

  /** Whose games Winning Chances describe. A Profile kept on this device before 0.7 doesn't say. */
  get lichessRating(): number {
    return this.profile?.lichessRating ?? RATING_FOR_LEVEL[this.level];
  }

  /** Whose numbers they read ratings in. */
  get scale(): RatingScale {
    return scaleOf(this.profile?.ratingSource);
  }

  /** Names of openings say nothing to beginners: eight of eight simulated ones rated 350 to 600 on chess.com knew no "Philidor". */
  get knowsOpenings(): boolean {
    return this.lichessRating >= 900;
  }

  set(p: PlayerProfile): void {
    this.profile = p;
    // A change to one field can leave reactive arrays in the rest of the Profile.
    void store.set('profile', $state.snapshot(p));
  }
}

export const profile = new ProfileState();
