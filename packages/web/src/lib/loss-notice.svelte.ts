// A notice from the browser after a game lost on Lichess, for a Player who asked for one. Nobody opens
// the app by themselves then, though that is when they want to know. It needs a tab of the app open.
// Not for chess.com: it shows a game up to half an hour late and doesn't say that the next one has begun,
// so 2 to 3 notices in 10 came in the middle of a game (measured in December 2026).
import { api } from './api.svelte.ts';
import { choiceOf, rememberChoice } from './folds.ts';
import { newGames } from './new-games.svelte.ts';
import { profile } from './profile.svelte.ts';
import { chanceLink } from './starts.ts';
import { onPhoneOrTablet } from './this-device.ts';

/** Two looks this far apart: the first sees the lost game, the second that the Player has stopped. */
const LOOK_MS = 2 * 60_000;
/** A computer that slept in between says nothing about when the game was. */
const SLEPT_MS = 5 * LOOK_MS;
const CHOICE = 'loss-notice';
const TOLD = 'loss-notice-day';

class LossNotice {
  /** The Player's answer in this browser. */
  answer = $state(choiceOf(CHOICE, ['yes', 'no', 'not asked'], 'not asked'));
  /** The day of the last notice: after a second loss the first one has said it. */
  private told = choiceOf<string>(TOLD, [new Date().toDateString()], '');
  /** The browser refuses, and only the Player can change that, in its own settings. */
  blocked = $state(typeof Notification !== 'undefined' && Notification.permission === 'denied');
  /** Yes was said here, and the browser hasn't allowed it yet. */
  asking = $state(false);
  readonly possible = $derived(profile.profile?.ratingSource?.site === 'lichess' && !onPhoneOrTablet && typeof Notification !== 'undefined' && isSecureContext);
  readonly on = $derived(this.possible && this.answer === 'yes' && !this.blocked);

  async choose(yes: boolean): Promise<void> {
    this.asking = yes && Notification.permission === 'default';
    const said = yes ? await Notification.requestPermission() : 'granted';
    if (said === 'default') {
      // Edge shows no question, only a small bell in the address bar, and gives up waiting after a few
      // seconds. The bell stays, so the Player's answer there comes as a change of the permission.
      const permission = await navigator.permissions.query({ name: 'notifications' });
      permission.onchange = () => {
        if (this.asking) void this.choose(true);
      };
      return;
    }
    this.asking = false;
    this.blocked = said === 'denied';
    this.answer = yes ? 'yes' : 'no';
    rememberChoice(CHOICE, this.answer);
  }

  /** Looks while the page is in the background. Returns how to stop. */
  watch(): (() => void) | undefined {
    if (!this.on) return undefined;
    /** The newest game at the last look. */
    let seen: { id: number | undefined; at: number; fresh: boolean } | undefined;
    const look = async () => {
      if (document.visibilityState === 'visible') return void (seen = undefined);
      if (api.state !== 'online' || this.told === new Date().toDateString()) return;
      const { games: [newest], lost, playing } = await newGames.whileAway();
      const at = Date.now();
      const before = seen && at - seen.at < SLEPT_MS ? seen : undefined;
      const same = before?.id === newest?.id;
      seen = { id: newest?.id, at, fresh: before !== undefined && (!same || before.fresh) };
      if (!newest || !same || !seen.fresh || playing) return;
      if (lost?.chance?.gameId !== newest.id || document.visibilityState as string === 'visible') return;
      seen.fresh = false;
      this.tell(lost.opponent, chanceLink(lost.chance.position, newest.id));
    };
    const timer = setInterval(() => void look().catch(() => undefined), LOOK_MS);
    return () => clearInterval(timer);
  }

  private tell(opponent: string, link: string): void {
    this.told = new Date().toDateString();
    rememberChoice(TOLD, this.told);
    const notice = new Notification(`You lost to ${opponent}`, { body: 'One move cost you most. Have another go at it.', icon: '/icon-192.png', tag: 'loss' });
    notice.onclick = () => {
      window.focus();
      location.hash = link;
      notice.close();
    };
  }
}

export const lossNotice = new LossNotice();
