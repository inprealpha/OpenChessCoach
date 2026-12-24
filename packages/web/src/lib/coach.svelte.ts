// One conversation with the Coach on a board screen: checked replies, follow-ups that share a
// thread, and the arrows of the latest reply.
import type { Arrow, CoachReply, CoachRequest } from '@chess-coach/shared/coach/types';
import type { CheckedLine } from '@chess-coach/shared/coach/engine-tool';
import { untrack } from 'svelte';
import { SvelteMap } from 'svelte/reactivity';
import { api, ApiError } from './api.svelte.ts';
import { withWish } from '@chess-coach/shared/coach/wishes';
import { randomId } from './random-id.ts';

export interface Entry {
  id: number;
  from: 'player' | 'coach';
  text: string;
  streaming: boolean;
  error?: boolean;
  /** The desktop couldn't be reached, or a question it never got: both go once the desktop is back. */
  offline?: boolean;
  /** How many questions the Coach asked the Engine for this reply, with Think deeper on. */
  engineQuestions?: number;
  /** The lines the Engine looked at for this reply, from the position it was asked in. */
  checked?: { fen: string; lines: CheckedLine[] };
  /** While it streams: what the Coach is doing meanwhile, such as asking the Engine. */
  status?: string;
  /** A way of being taught the Player asked for in this message, or in several (`often`), to keep if they say yes (ADR 0031), and what came of it. */
  wish?: { text: string; often?: true; state: 'asked' | 'saving' | 'kept' | 'failed'; error?: string };
  /** Put away: the Coach panel folds it behind "Earlier". */
  putAway?: boolean;
}

let nextEntry = 1;

const isOffline = (err: unknown): boolean => err instanceof ApiError && err.code === 'offline';

export class CoachThread {
  entries = $state<Entry[]>([]);
  arrows = $state<Arrow[]>([]);
  highlights = $state<string[]>([]);
  /** The calls still on their way, each with its entries. A request can outlive a change of position. */
  private readonly pending = new SvelteMap<AbortController, number[]>();
  busy = $derived(this.pending.size > 0);
  calls = $state(0);
  /** Whether the latest call failed, so a Why Question it carried was never answered. */
  failed = $state(false);
  threadId = randomId();
  /**
   * Counts what the board was annotated for. A new call or a cleared board moves it on, so a reply
   * still on its way, about an earlier move or position, never draws on the board as it is now.
   */
  private annotating = 0;

  /** Where the messages said from now on begin: what `settle` can put away later. */
  mark(): number {
    return nextEntry;
  }

  /**
   * Puts messages away, behind "Earlier", with the board's arrows: for when the board leaves what
   * they were about (Back to the game, from the `mark` taken as the variation began), or the Player
   * dismisses the answer (all of them). A reply still arriving stays in view by default.
   */
  settle(from = 0, { includeStreaming = false } = {}): void {
    this.fold(from, includeStreaming);
    this.clearAnnotations();
  }

  /** Fold the conversation without leaving the position its arrows and question belong to. */
  fold(from = 0, includeStreaming = false): void {
    this.entries = this.entries.map((e) => (e.id >= from && (includeStreaming || !e.streaming) && !e.putAway ? { ...e, putAway: true } : e));
  }

  reset(): void {
    this.cancel();
    this.entries = [];
    this.clearAnnotations();
    this.threadId = randomId();
  }

  /** Stops the calls still on their way. A late answer cannot annotate a new position. */
  cancel(): void {
    // Untracked: an effect that resets the thread must not run again with every call.
    untrack(() => { for (const controller of [...this.pending.keys()]) controller.abort(); });
  }

  /**
   * Cancels, and takes the unanswered questions out of the conversation with the board's arrows: for
   * when the Player moves on without waiting, so there is nothing to tell them about.
   */
  drop(): void {
    const dropped = untrack(() => [...this.pending.values()].flat());
    this.cancel();
    this.entries = this.entries.filter((e) => !dropped.includes(e.id));
    this.clearAnnotations();
  }

  /** Recheck local availability. The Player still chooses whether to send a question. */
  async retryCoach(): Promise<void> {
    const provider = api.coach.provider;
    if (!provider || provider === 'off' || api.state !== 'online') return;
    try {
      await api.request('coach.retry', { provider });
    } catch (err) {
      this.sayError(err);
    }
  }

  /** The Player's answer to keeping a wish: "Always" saves it in Settings, and otherwise it is only for this answer. */
  async answerWish(id: number, always: boolean): Promise<void> {
    const set = (wish: Entry['wish']): void => { this.entries = this.entries.map((e) => (e.id === id ? { ...e, wish } : e)); };
    const asked = this.entries.find((e) => e.id === id)?.wish;
    if (!asked || !always) return set(undefined);
    const { text } = asked;
    set({ ...asked, state: 'saving' });
    try {
      const { wishes } = await api.request('settings.get', {});
      await api.request('settings.update', { wishes: withWish(wishes, text) });
      set({ text, state: 'kept' });
    } catch (err) {
      set({ text, state: 'failed', error: err instanceof ApiError ? err.message : 'Could not save.' });
    }
  }

  clearAnnotations(): void {
    this.arrows = [];
    this.highlights = [];
    this.annotating++;
  }

  /** Shows a line from the app itself in the conversation, with no Coach call. */
  say(text: string): void {
    this.entries = [...this.entries, { id: nextEntry++, from: 'coach', text, streaming: false }];
  }

  /** Shows why something the Player asked for failed, such as an error from the desktop's Engine. */
  sayError(err: unknown): void {
    const text = err instanceof ApiError ? err.message : 'Something went wrong. Try again.';
    this.entries = [...this.entries, { id: nextEntry++, from: 'coach', text, streaming: false, error: true, offline: isOffline(err) }];
  }

  /** Once the desktop is back, "can't be reached" is no longer true. The question it was about waits in the Ask box. */
  clearOffline(): void {
    if (this.entries.some((e) => e.offline)) this.entries = this.entries.filter((e) => !e.offline);
  }

  /**
   * Asks the Coach. The desktop's Engine works out the facts from the position and move (ADR 0007).
   * If the call fails, the Player's words are taken back out of the conversation: they were never
   * answered, and the error shows in their place. When the desktop couldn't be reached they stay with
   * that error until it is back.
   */
  ask(ask: CoachRequest, playerText?: string): Promise<CoachReply | undefined> {
    return this.answer(playerText, ask, () => Promise.resolve(undefined));
  }

  /** Says what `find` finds, with no Coach call, and asks the Coach only when it finds nothing. */
  async sayOrAsk(find: () => Promise<string | undefined>, ask: CoachRequest): Promise<string | undefined> {
    return (await this.answer(undefined, ask, find))?.text;
  }

  private async answer(playerText: string | undefined, ask: CoachRequest, find: () => Promise<string | undefined>): Promise<CoachReply | undefined> {
    const said: Entry | undefined = playerText ? { id: nextEntry++, from: 'player', text: playerText, streaming: false } : undefined;
    if (said) this.entries = [...this.entries, said];
    const entry: Entry = { id: nextEntry++, from: 'coach', text: '', streaming: true };
    this.entries = [...this.entries, entry];
    // The reply goes to its own entry wherever it stands by then: a failed call before it takes its
    // Player entry out, and a reset clears the thread, which drops the reply.
    const update = (change: (current: Entry) => Entry): void => {
      const index = this.entries.findIndex((e) => e.id === entry.id);
      const current = this.entries[index];
      if (current) this.entries[index] = change(current);
    };
    const call = ++this.calls;
    const annotating = ++this.annotating;
    const controller = new AbortController();
    this.pending.set(controller, said ? [said.id, entry.id] : [entry.id]);
    this.failed = false;
    const delay = setTimeout(() => update((current) => ({
      ...current,
      status: ask.job === 'hint' ? 'Still waiting. A local Hint will appear shortly.' : 'Still waiting for the Coach. You can cancel and ask again.',
    })), 4_500);
    try {
      const found = await find().catch(() => undefined);
      if (controller.signal.aborted) throw new ApiError('cancelled', 'Coach request cancelled.');
      const reply: CoachReply = found
        ? { text: found, moves: [], arrows: [], highlights: [], stripped: 0, model: '', engineQuestions: 0 }
        : await api.request('coach.ask', { ...ask, threadId: this.threadId }, (_text, status) => {
        // Ignore all text deltas, including those sent by an older desktop before validation.
        if (status !== undefined) update((current) => ({ ...current, status }));
      }, undefined, controller.signal);
      if (controller.signal.aborted) throw new ApiError('cancelled', 'Coach request cancelled.');
      update((current) => ({ ...current, text: reply.text, streaming: false, status: undefined, engineQuestions: reply.engineQuestions, ...(reply.checked?.length ? { checked: { fen: ask.fen, lines: reply.checked } } : {}), ...(reply.wish ? { wish: { text: reply.wish, state: 'asked' } } : reply.often ? { wish: { text: reply.often, often: true, state: 'asked' } } : {}) }));
      if (annotating === this.annotating) {
        this.arrows = reply.arrows;
        this.highlights = reply.highlights;
      }
      return reply;
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'The Coach couldn’t answer.';
      const offline = isOffline(err);
      update((current) => ({ ...current, text: message, streaming: false, status: undefined, error: true, offline }));
      if (said) this.entries = this.entries.flatMap((e) => (e.id !== said.id ? [e] : offline ? [{ ...e, offline }] : []));
      if (call === this.calls) this.failed = true;
      return undefined;
    } finally {
      clearTimeout(delay);
      this.pending.delete(controller);
    }
  }
}
