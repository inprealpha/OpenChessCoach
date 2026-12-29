// The piece of work the Player agreed to (shared/work.ts), as the desktop keeps it, for every screen that shows it.
import type { PlayTopic } from '@chess-coach/shared/traits';
import type { WorkSoFar } from '@chess-coach/shared/work';
import { api } from './api.svelte.ts';

class KeptWork {
  /** Undefined until the desktop says. */
  now = $state.raw<WorkSoFar | null>();
  /** Second chances asks once while the app is open: somebody who doesn't answer isn't asked at every position. */
  asked = false;

  /** For a screen that shows it: asked again whenever games come in or are looked through. */
  follow(): void {
    $effect(() => {
      void api.changes;
      void api.playerPicture;
      if (api.state === 'online') void api.request('play.work', {}).then((w) => (this.now = w), () => (this.now ??= null));
    });
  }

  /** In place of the one before it; null drops it. */
  async keep(topic: PlayTopic | null): Promise<void> {
    this.now = await api.request('play.keepWork', { topic });
  }
}

export const keptWork = new KeptWork();
