// Games that arrive by themselves from the Player's linked account. The desktop decides when to ask
// the site (imports/new-games.ts); a device only says when a Player is there to see them.
import type { NewGames, RequestBody, ResponseBody } from '@chess-coach/shared/protocol';
import { api } from './api.svelte.ts';
import { triedHere, syncChances } from './kept-chances.svelte.ts';
import { lookHere, newHere } from './game-here.svelte.ts';
import { profile } from './profile.svelte.ts';

/** Away for this long, the Player may have played a game. */
const A_GAME = 3 * 60_000;
/** How long the main menu waits for the site, and for the desktop to look through the game that was lost. */
const SITE_MS = 3000;
const LOSS_MS = 10_000;
/** A phone that does it by itself takes about twice as long. */
const LOSS_HERE_MS = 25_000;
const ASK_EVERY = 400;

const NONE: NewGames = { count: 0, games: [], lost: null };

/**
 * What the desktop says is new, without a lost game that was tried on this device before the desktop had it. Settled
 * before anything shows it, as the main menu's card keeps the loss it began with.
 */
async function ask(req: RequestBody<'games.new'> = {}): Promise<ResponseBody<'games.new'>> {
  // Read first: a try that reaches the desktop while it answers is on neither side afterwards.
  const tried = await triedHere();
  const found = await api.request('games.new', req);
  const position = found.lost?.chance?.position;
  if (position === undefined || !tried.includes(position)) return found;
  await syncChances();
  return { ...(await api.request('games.new', {})), arrived: found.arrived };
}

class NewGamesState {
  found = $state.raw<NewGames>(NONE);
  /** What this device found by itself while the desktop couldn't be reached. */
  private here = $state.raw<NewGames>(NONE);
  /** What is new, from the desktop or, away from it, from this device. */
  readonly now = $derived(api.state === 'online' ? this.found : api.state === 'offline' ? this.here : NONE);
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
  /** The Player came back, and the site may not show yet what they played meanwhile. */
  late = $state(false);
  private cameBack = false;
  private busy = false;
  private lookedAt = -Infinity;

  /** Rereads what the desktop already has, without asking the site. */
  async refresh(): Promise<void> {
    if (api.state === 'offline') this.here = await newHere(await triedHere());
    if (api.state !== 'online') return;
    // Silent: without an answer the main menu shows what it did before.
    this.found = await ask().catch(() => this.found);
  }

  /** Has the desktop ask the linked site, while someone is looking at this page. `came`: they weren't until now. */
  async look(came = false): Promise<void> {
    if ((api.state !== 'online' && api.state !== 'offline') || !profile.profile?.ratingSource || document.visibilityState !== 'visible') return;
    if (came && !this.waiting && Date.now() - this.lookedAt > A_GAME) {
      this.cameBack = true;
      void this.wait();
    }
    if (this.busy) return;
    this.busy = this.looking = true;
    try {
      if (api.state === 'offline') return await lookHere(async () => {
        await this.refresh();
        if (this.waiting === 'site' && this.now.lost) this.waiting = 'game';
      });
      const { arrived, ...found } = await ask({ look: true });
      this.found = found;
      this.arrived += arrived;
      // Somebody who has been here all the time hasn't just finished a game elsewhere.
      this.late = Boolean(found.late) && (this.late || this.cameBack);
      this.cameBack = false;
      // An account linked while its site was busy gets its rating with the first games.
      if (profile.profile.rating === null) await profile.load();
    } catch {
      // The connection dropped; the desktop carries on, and the next look here finds the games.
    } finally {
      this.busy = this.looking = false;
      this.lookedAt = Date.now();
    }
  }

  /** Asks the site while nobody looks at this page (loss-notice.svelte.ts). Not counted as a look: whoever comes back still gets one. */
  async whileAway(): Promise<NewGames> {
    const { arrived, ...found } = await ask({ look: true });
    this.arrived += arrived;
    return (this.found = found);
  }

  private async wait(): Promise<void> {
    this.waiting = 'site';
    const started = performance.now();
    const passed = () => performance.now() - started;
    const pause = () => new Promise((r) => setTimeout(r, ASK_EVERY / 4));
    do await pause(); while (this.busy && this.waiting === 'site' && passed() < SITE_MS);
    // A slow site: what the menu has is from before it answered.
    if (!this.busy) this.waiting = 'game';
    while (this.waiting === 'game' && this.now.lost && !this.now.lost.chance && !this.now.lost.resigned && passed() < (api.state === 'offline' ? LOSS_HERE_MS : LOSS_MS)) {
      await new Promise((r) => setTimeout(r, ASK_EVERY));
      // A desktop that is connected and answers nothing keeps nobody from the menu.
      await Promise.race([this.refresh(), new Promise((r) => setTimeout(r, LOSS_MS))]);
    }
    this.waiting = undefined;
  }
}

export const newGames = new NewGamesState();
