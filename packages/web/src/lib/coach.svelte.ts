// One conversation with the Coach on a board screen: checked replies, follow-ups that share a
// thread, and the arrows of the latest reply.
import { ANOTHER } from '@chess-coach/shared/coach/types';
import type { Arrow, CoachReply, CoachRequest, NamedGame, ShownBoard, Start } from '@chess-coach/shared/coach/types';
import type { PlanStep } from '@chess-coach/shared/plan';
import type { PlayTopic } from '@chess-coach/shared/traits';
import type { CheckedLine } from '@chess-coach/shared/coach/engine-tool';
import { untrack } from 'svelte';
import { SvelteMap } from 'svelte/reactivity';
import { api, ApiError, isOffline } from './api.svelte.ts';
import { isQuestion, withWish } from '@chess-coach/shared/coach/wishes';
import { LOOKING } from './in-play.ts';
import { randomId } from './random-id.ts';

export interface Entry {
  id: number;
  from: 'player' | 'coach';
  text: string;
  streaming: boolean;
  error?: boolean;
  /** Why the answer stops after `text`, which stays. */
  brokeOff?: string;
  /** The desktop couldn't be reached, or a question it never got: both go once the desktop is back. */
  offline?: boolean;
  /** The Player's games it names, each a link in the text. */
  games?: NamedGame[];
  /** The position it put on the board beside the conversation, with its arrows. */
  board?: { position: ShownBoard; arrows: Arrow[] };
  /** What its button opens. */
  start?: Start;
  /** The plan it makes, for the Player to keep. */
  plan?: PlanStep[];
  /** The piece of work it advises. */
  work?: PlayTopic;
  /** The lines the Engine looked at for this reply, from the position it was asked in. */
  checked?: { fen: string; lines: CheckedLine[] };
  /** While it streams: what the Coach is doing meanwhile, such as asking the Engine. */
  status?: string;
  /** What the Player said in this message, to keep if they say yes: how they want to be taught, or something about themselves. */
  offer?: { list: 'wishes' | 'corrections'; text: string; state: 'asked' | 'saving' | 'kept' | 'failed'; error?: string };
  /** Put away: the Coach panel folds it behind "Earlier". */
  putAway?: boolean;
}

/** What a Why Question on a screen is about: a move or a position, which the desktop's Engine works out the facts for. */
export interface WhyAsk extends Omit<CoachRequest, 'job' | 'question'> {
  /** What the Coach panel shows the Player asked, when they typed nothing. */
  label: string;
}

let nextEntry = 1;

export class CoachThread {
  entries = $state<Entry[]>([]);
  arrows = $state<Arrow[]>([]);
  /** The position the last question was about. */
  private askedAt?: string;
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

  /**
   * Puts the conversation away, behind "Earlier", with the board's arrows: for when the board leaves
   * what it was about, or the Player dismisses an answer. A reply still arriving stays in view.
   */
  settle({ includeStreaming = false } = {}): void {
    this.fold(includeStreaming);
    this.clearAnnotations();
  }

  /** Fold the conversation without leaving the position its arrows and question belong to. */
  fold(includeStreaming = false): void {
    this.entries = this.entries.map((e) => ((includeStreaming || !e.streaming) && !e.putAway ? { ...e, putAway: true } : e));
  }

  reset(): void {
    this.cancel();
    this.entries = [];
    this.clearAnnotations();
    this.threadId = randomId();
  }

  /** Takes the last such question out, once the Player had it forgotten, with its answer and each “Another one” that went on from it. Gives what it took out. */
  forget(question: string): Entry[] {
    const at = this.entries.findLastIndex((e) => e.from === 'player' && isQuestion(question, e.text));
    if (at < 0) return [];
    const next = this.entries.findIndex((e, i) => i > at && e.from === 'player' && e.text !== ANOTHER);
    const entries = [...this.entries];
    const gone = entries.splice(at, (next < 0 ? entries.length : next) - at);
    this.entries = entries;
    return gone;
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

  /** The Player's answer to keeping what they said. Without a yes nothing is kept. */
  async answerOffer(id: number, yes: boolean): Promise<void> {
    const set = (offer: Entry['offer']): void => { this.entries = this.entries.map((e) => (e.id === id ? { ...e, offer } : e)); };
    const { list, text } = this.entries.find((e) => e.id === id)?.offer ?? {};
    if (!list || !text || !yes) return set(undefined);
    set({ list, text, state: 'saving' });
    try {
      const settings = await api.request('settings.get', {});
      await api.request('settings.update', { [list]: withWish(settings[list], text) });
      set({ list, text, state: 'kept' });
    } catch (err) {
      set({ list, text, state: 'failed', error: err instanceof ApiError ? err.message : 'Could not save.' });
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

  /** Says what `find` comes up with, and until then `known` and that something is coming. The Player may move on first: then it says nothing. */
  async sayFound(find: () => Promise<string>, known = ''): Promise<string> {
    const id = nextEntry++;
    const controller = new AbortController();
    this.entries = [...this.entries, { id, from: 'coach', text: `${known} ${LOOKING}`.trim(), streaming: true }];
    this.pending.set(controller, [id]);
    controller.signal.addEventListener('abort', () => this.pending.delete(controller));
    try {
      const text = await find();
      const { aborted } = controller.signal;
      this.entries = this.entries.flatMap((e) => (e.id !== id ? [e] : aborted ? [] : [{ ...e, text, streaming: false }]));
      return text;
    } finally {
      this.pending.delete(controller);
    }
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

  /** Asks about the move or position a screen shows, in the Player's words if they typed any. */
  async why({ label, ...asked }: WhyAsk, question: string): Promise<CoachReply | undefined> {
    return this.ask({ job: 'why', ...asked, ...(question ? { question } : {}) }, question || label);
  }

  /** The Player begins to type a question about this: the desktop's Engine looks meanwhile, so that they wait less. */
  prepare(ask: WhyAsk | undefined): void {
    if (!ask || !api.coachReady) return;
    const { label: _, ...asked } = ask;
    // Only a head start: whatever fails here, the question itself tells.
    api.request('coach.prepare', { job: 'why', ...asked, threadId: this.threadId }).catch(() => undefined);
  }

  /**
   * Asks the Coach. The desktop's Engine works out the facts from the position and move.
   * If the call fails, the Player's words are taken back out of the conversation: they were never
   * answered, and the error shows in their place. When the desktop couldn't be reached they stay with
   * that error until it is back. The desktop sends an answer sentence by sentence, each checked first:
   * one that has been shown stays, whatever happens to the rest. `onBoard` hears a position the Coach puts up before its words.
   */
  async ask(ask: CoachRequest, playerText?: string, onBoard?: (board: ShownBoard) => void): Promise<CoachReply | undefined> {
    // The arrows of the answer before it belong to the position that one was about.
    const at = 'fen' in ask ? ask.fen : undefined;
    if (at !== this.askedAt) this.clearAnnotations();
    this.askedAt = at;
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
      // After a Lesson's move it adds something by itself: told to ask again, people looked for what they had asked.
      status: current.status || (ask.job === 'lesson-turn' && !ask.question ? 'The Coach is still writing. You can go on without it.' : 'Still waiting for the Coach. You can cancel and ask again.'),
    })), 4_500);
    try {
      const reply = await api.request('coach.ask', { ...ask, threadId: this.threadId }, (text, status, lines, board) => {
        if (board && !controller.signal.aborted) onBoard?.(board);
        update((current) => ({ ...current, text: current.text + text, ...(status !== undefined ? { status } : {}), ...(lines ? { checked: { fen: ask.fen, lines } } : {}) }));
      }, undefined, controller.signal);
      if (controller.signal.aborted) throw new ApiError('cancelled', 'Coach request cancelled.');
      update((current) => ({ ...current, text: reply.text, streaming: false, status: undefined, ...(reply.games ? { games: reply.games } : {}), ...(reply.board ? { board: { position: reply.board, arrows: reply.arrows } } : {}), ...(reply.start ? { start: reply.start } : {}), ...(reply.work ? { work: reply.work } : {}), ...(reply.plan ? { plan: reply.plan } : {}), ...(reply.checked?.length ? { checked: { fen: ask.fen, lines: reply.checked } } : {}), ...(reply.wish ? { offer: { list: 'wishes', text: reply.wish, state: 'asked' } } : reply.aboutThem ? { offer: { list: 'corrections', text: reply.aboutThem, state: 'asked' } } : {}) }));
      if (annotating === this.annotating) {
        this.arrows = reply.arrows;
        this.highlights = reply.highlights;
      }
      return reply;
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'The Coach couldn’t answer.';
      const offline = isOffline(err);
      const begun = this.entries.some((e) => e.id === entry.id && e.text);
      update((current) => ({ ...current, streaming: false, status: undefined, ...(begun ? { brokeOff: offline ? 'The connection to your desktop was lost, so the answer broke off here. You can ask again.' : message } : { text: message, error: true, offline }) }));
      if (said && !begun) this.entries = this.entries.flatMap((e) => (e.id !== said.id ? [e] : offline ? [{ ...e, offline }] : []));
      if (call === this.calls) this.failed = true;
      return undefined;
    } finally {
      clearTimeout(delay);
      this.pending.delete(controller);
    }
  }
}
