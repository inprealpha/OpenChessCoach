// The piece of work the Player agreed to (shared/work.ts), as the desktop keeps it, for every screen that shows it.
import type { PlayTopic } from '@chess-coach/shared/traits';
import { WORK, type WorkSoFar } from '@chess-coach/shared/work';
import type { ResponseBody } from '@chess-coach/shared/protocol';
import { api } from './api.svelte.ts';
import { choiceOf, rememberChoice } from './folds.ts';

const TOPICS = Object.keys(WORK) as PlayTopic[];

class KeptWork {
  /** Undefined until the desktop says. */
  now = $state.raw<WorkSoFar | null>();
  /** What stood here last, for the menu until the desktop says: a line that comes later moves the rows below it from under the finger. */
  private last = choiceOf<PlayTopic | ''>('work', TOPICS, '');
  readonly shown = $derived(this.now ?? (this.now === undefined && this.last ? { topic: this.last, changed: undefined } : null));
  /** Second chances asks once while the app is open: somebody who doesn't answer isn't asked at every position. */
  asked = false;

  /** For a screen that shows it: asked again whenever games come in or are looked through. */
  follow(): void {
    $effect(() => {
      void api.changes;
      void api.playerPicture;
      if (api.state === 'online') void api.request('play.work', {}).then((w) => this.set(w), () => (this.now ??= null));
    });
  }

  /** In place of the one before it; null drops it. */
  async keep(topic: PlayTopic | null): Promise<void> {
    this.set(await api.request('play.keepWork', { topic }));
  }

  private set(work: WorkSoFar | null): void {
    this.now = work;
    rememberChoice('work', work?.topic ?? '');
  }
}

export const keptWork = new KeptWork();

/** What the game in a Review has in common with the Player's others. The Review asks as it opens, so that its summary has it from the start. */
class WorkInGame {
  private gameId?: number;
  now = $state.raw<ResponseBody<'play.workIn'>>(null);

  /** On a first evening the desktop is still at the Player's games when the Review opens. Once it says something, that stays. */
  follow(of: () => number): void {
    $effect(() => {
      const gameId = of();
      void api.playerPicture;
      if (gameId !== this.gameId) [this.gameId, this.now] = [gameId, null];
      if (api.state === 'online' && !this.now) void api.request('play.workIn', { gameId }).then((w) => { if (gameId === this.gameId) this.now ??= w; }, () => undefined);
    });
  }
}

export const workInGame = new WorkInGame();
