// Games that arrive by themselves from the Player's linked account. The desktop decides when to ask
// the site (imports/new-games.ts); a device only says when a Player is there to see them.
import type { NewGames } from '@chess-coach/shared/protocol';
import { api } from './api.svelte.ts';
import { profile } from './profile.svelte.ts';

/** Away for this long, the Player may have played a game. */
const A_GAME = 3 * 60_000;
/** How long the main menu waits for the site, and for the desktop to look through the game that was lost. */
const SITE_MS = 3000;
const LOSS_MS = 10_000;
const ASK_EVERY = 400;

class NewGamesState {
  found = $state.raw<NewGames>({ count: 0, games: [], lost: null });
  /** How many games have arrived since the app opened here, so a screen that lists games rereads them. */
  arrived = $state(0);
  /** The desktop is asking the linked site at this moment. */
  looking = $state(false);
  /**
   * The Player has just come to the app, perhaps from a game they lost: the main menu's card waits a
   * moment for it, as it never changes once it offers something. First for the site's answer, then for
   * the desktop to look through the lost game.
   */
  waiting = $state<'site' | 'game'>();
  private busy = false;
  private lookedAt = -Infinity;

  /** Rereads what the desktop already has, without asking the site. */
  async refresh(): Promise<void> {
    if (api.state !== 'online') return;
    // Silent: without an answer the main menu shows what it did before.
    this.found = await api.request('games.new', {}).catch(() => this.found);
  }

  /** Has the desktop ask the linked site, while someone is looking at this page. `came`: they weren't until now. */
  async look(came = false): Promise<void> {
    if (api.state !== 'online' || !profile.profile?.ratingSource || document.visibilityState !== 'visible') return;
    if (came && !this.waiting && Date.now() - this.lookedAt > A_GAME) void this.wait();
    if (this.busy) return;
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
      this.lookedAt = Date.now();
    }
  }

  private async wait(): Promise<void> {
    this.waiting = 'site';
    const started = performance.now();
    const passed = () => performance.now() - started;
    const pause = () => new Promise((r) => setTimeout(r, ASK_EVERY / 4));
    do await pause(); while (this.busy && passed() < SITE_MS);
    // A slow site: what the menu has is from before it answered.
    if (!this.busy) this.waiting = 'game';
    while (this.waiting === 'game' && this.found.lost && !this.found.lost.chance && !this.found.lost.resigned && api.state === 'online' && passed() < LOSS_MS) {
      await new Promise((r) => setTimeout(r, ASK_EVERY));
      await this.refresh();
    }
    this.waiting = undefined;
  }
}

export const newGames = new NewGamesState();
