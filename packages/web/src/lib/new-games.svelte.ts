// Games that arrive by themselves from the Player's linked account. The desktop decides when to ask
// the site (imports/new-games.ts); a device only says when a Player is there to see them.
import type { NewGames } from '@chess-coach/shared/protocol';
import { api } from './api.svelte.ts';
import { profile } from './profile.svelte.ts';

class NewGamesState {
  found = $state.raw<NewGames>({ count: 0, games: [] });
  /** How many games have arrived since the app opened here, so a screen that lists games rereads them. */
  arrived = $state(0);
  /** The desktop is asking the linked site at this moment. */
  looking = $state(false);
  private busy = false;

  /** Rereads what the desktop already has, without asking the site. */
  async refresh(): Promise<void> {
    if (api.state !== 'online') return;
    // Silent: without an answer the main menu shows what it did before.
    this.found = await api.request('games.new', {}).catch(() => this.found);
  }

  /** Has the desktop ask the linked site, while someone is looking at this page. */
  async look(): Promise<void> {
    if (this.busy || api.state !== 'online' || !profile.profile?.ratingSource || document.visibilityState !== 'visible') return;
    this.busy = this.looking = true;
    try {
      const { arrived, ...found } = await api.request('games.new', { look: true });
      this.found = found;
      this.arrived += arrived;
      // An account linked while its site was busy gets its rating with the first games.
      if (profile.profile.rating === null) await profile.load();
    } catch {
      // The connection dropped; the desktop carries on, and the next look here finds the games.
    } finally {
      this.busy = this.looking = false;
    }
  }
}

export const newGames = new NewGamesState();
