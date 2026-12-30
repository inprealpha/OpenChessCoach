// The piece of work the Player agreed to (shared/work.ts), as the desktop keeps it, for every screen that shows it.
import type { PlayTopic } from '@chess-coach/shared/traits';
import { WORK, type WorkSoFar } from '@chess-coach/shared/work';
import { api } from './api.svelte.ts';
import { choiceOf, rememberChoice } from './folds.ts';

const TOPICS = Object.keys(WORK) as PlayTopic[];

class KeptWork {
  /** Undefined until the desktop says. */
  now = $state.raw<WorkSoFar | null>();
  /** What stood here last, for the menu until the desktop says: a line that comes later moves the rows below it from under the finger. */
  private last = choiceOf<PlayTopic | ''>('work', TOPICS, '');
  readonly shown = $derived(this.now ?? (this.now === undefined && this.last ? { topic: this.last, changed: undefined, day: undefined, bullet: undefined } : null));
  /** How often the Player has said yes or no. What was asked before that comes too late to say what they work on. */
  private said = 0;
  /** Second chances asks once while the app is open: somebody who doesn't answer isn't asked at every position. */
  asked = false;
  /** They said yes to it while the app is open: the Coach's next answer proposed another piece of work, one question later. It goes once they drop it. */
  agreedHere = $state(false);

  /** For a screen that shows it: asked again whenever games come in or are looked through. */
  follow(): void {
    $effect(() => {
      void api.changes;
      void api.playerPicture;
      if (api.state !== 'online') return;
      const { said } = this;
      void api.request('play.work', {}).then((w) => { if (said === this.said) this.set(w); }, () => (this.now ??= null));
    });
  }

  /** In place of the one before it; null drops it. */
  async keep(topic: PlayTopic | null): Promise<void> {
    const said = ++this.said;
    const work = await api.request('play.keepWork', { topic });
    if (said !== this.said) return;
    this.set(work);
    this.agreedHere = work !== null;
  }

  private set(work: WorkSoFar | null): void {
    this.now = work;
    rememberChoice('work', work?.topic ?? '');
  }
}

export const keptWork = new KeptWork();

/** What the desktop says of the game in a Review. The Review asks as it opens, so that its summary has it from the start. */
class OfThisGame<T> {
  private gameId?: number;
  private saidOf?: PlayTopic;
  now = $state.raw<T | null>(null);

  /** `work`: what they work on, where it is said of that too. */
  constructor(private readonly ask: (gameId: number) => Promise<T | null>, private readonly work: () => PlayTopic | undefined = () => undefined) {}

  /** On a first evening the desktop is still at the Player's games when the Review opens. Once it says something, that stays until it is said of something else. */
  follow(of: () => number): void {
    $effect(() => {
      const gameId = of();
      void api.playerPicture;
      const work = this.work();
      const other = work !== this.saidOf;
      if (gameId !== this.gameId) this.now = null;
      [this.gameId, this.saidOf] = [gameId, work];
      // What stands there stays until the answer is here: the button they agreed with is in it, and has the focus.
      if (gameId && api.state === 'online' && (other || !this.now)) void this.ask(gameId).then((said) => { if (gameId === this.gameId && work === this.saidOf && (other || said)) this.now = said; }, () => undefined);
    });
  }
}

/** What it has in common with the Player's others. */
export const workInGame = new OfThisGame((gameId) => api.request('play.workIn', { gameId }), () => keptWork.shown?.topic);
/** Whether it was as good as won and got away. */
export const letGoHere = new OfThisGame(async (gameId) => (await api.request('play.letGo', { gameId })).games[0] ?? null);
