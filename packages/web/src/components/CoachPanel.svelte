<script lang="ts">
  // The Coach panel on every board screen, docked at the foot of the panel: the latest answer right
  // above the Ask box, earlier messages folded behind "Earlier", Why Questions and follow-ups, and
  // a way to recover when the desktop or the chosen Coach can't be reached.
  import { untrack, type Snippet } from 'svelte';
  import { MAX_QUESTION_LENGTH } from '@chess-coach/shared/protocol';
  import { api } from '../lib/api.svelte.ts';
  import { gameAt, withGames } from '../lib/game-words.ts';
  import { withStops } from '../lib/with-stop.ts';
  import { narrow } from '../lib/narrow.svelte.ts';
  import { startLink } from '../lib/starts.ts';
  import { pastSecondTap } from '../lib/second-tap.ts';
  import { coachReason } from '../lib/try-again.ts';
  import { pictureIn } from '../lib/picture/read-picture.ts';
  import Icon from '../score/Icon.svelte';
  import KeepPlan from './KeepPlan.svelte';
  import KeepWork from './KeepWork.svelte';
  import type { ShownBoard } from '@chess-coach/shared/coach/types';
  import type { CoachThread, Entry, WhyAsk } from '../lib/coach.svelte.ts';

  interface Props {
    thread: CoachThread;
    /** A board that temporarily leaves the screen can keep the Player's unsent question. */
    question?: string;
    /** A board with a draft per position can restore a failed question where it was sent. */
    onrestore?: (question: string) => void;
    /** Called with the Player's Why Question. */
    onwhy?: (question: string) => void | Promise<void>;
    /** What a question asked now is about: the desktop looks at it as soon as the Player begins to type. */
    whyAbout?: () => WhyAsk | undefined;
    /** Shows a line the Engine checked on the board, from the position the question was asked in. Without it, the lines are only read. */
    online?: (fen: string, moves: string[]) => void;
    /** Puts an answer's position back on the board beside the conversation. */
    onboard?: (board: NonNullable<Entry['board']>) => void;
    /** The game this screen shows, and what a tap on one of its moves in an answer does: a link would lead here. */
    here?: { gameId: number; show: (ply: number) => void };
    /** The position there now. */
    onBoard?: ShownBoard | undefined;
    /** A Review can keep the board and draft while visiting Settings. */
    onsettings?: (event: MouseEvent) => void;
    /** Takes a picture pasted into the box or chosen beside it, and the question typed so far. */
    onpicture?: (picture: File, question: string) => void;
    /** Goes to what the Coach remembers, where this screen has it: a link would lead here. */
    onremembered?: () => void;
    placeholder?: string;
    /** What the panel is for, shown until something is said. */
    empty?: string;
    /** The words here are all the app's own, so whether the Coach can answer isn't said: an Engine Game. */
    own?: boolean;
    /** Why the Ask box takes no question right now. */
    closed?: string;
    /** A shorter prompt when the reason won't fit between the step buttons. */
    closedPlaceholder?: string;
    /** The screen's step buttons (StepButtons, by half): the thumb bar puts them either side of the Ask box. */
    steps?: Snippet<['back' | 'on']>;
    /** The conversation takes the panel's room above the Ask box, rather than a few lines: the Board's Coach tab. */
    fill?: boolean;
    /** The question isn't about a move but about the Player: there is no "why" in it. */
    aboutPlayer?: boolean;
    /** Scoresheet provides its own full conversation and Close question control. */
    standalone?: boolean;
    /** Only the Ask box: the screen shows the conversation itself, where the Player is reading. */
    boxOnly?: boolean;
    /**
     * A screen whose panel has a Coach tab (the Board): the id its tab controls, and while that tab is
     * picked, the tab's id. The Coach is then that tab's panel, so the tab leads to the conversation.
     */
    tab?: { panel: string; selected?: string };
  }
  let { thread, question = $bindable(''), onrestore, onwhy, whyAbout, online, onboard, here, onBoard, onsettings, onpicture, onremembered, placeholder = 'Why is this move good or bad?', empty, own = false, closed, closedPlaceholder, steps, fill = false, aboutPlayer = false, standalone = false, boxOnly = false, tab }: Props = $props();

  let log: HTMLDivElement | undefined = $state();
  let whyInput: HTMLInputElement | undefined = $state();
  let pictureInput: HTMLInputElement | undefined = $state();
  const available = $derived(api.coachReady);
  const askWords = $derived(aboutPlayer ? 'Ask the Coach' : 'Ask the Coach why');
  const off = $derived(api.coach.provider === 'off');
  /** Where the app speaks and the Coach isn't asked, the panel says nothing about the Coach. */
  const quiet = $derived(off || own);
  $effect(() => {
    const shown = thread;
    if (api.state === 'online') untrack(() => shown.clearOffline());
  });
  /** The count shows only near the limit, so a short question isn't cluttered with it. */
  const charsLeft = $derived(MAX_QUESTION_LENGTH - question.length);
  const COUNT_FROM = 50;

  /** The latest exchange: from the Player's last question on, or the Coach's last message. */
  const latestFrom = $derived.by(() => {
    const entries = thread.entries;
    // Put-away messages don't count: after Back to the game, the exchange before the variation is the latest again.
    for (let i = entries.length - 1; i >= 0; i--) if (entries[i]?.from === 'player' && !entries[i]?.putAway) return i;
    for (let i = entries.length - 1; i >= 0; i--) if (!entries[i]?.putAway) return i;
    return entries.length;
  });
  // What the Player or the screen put away stays behind "Earlier", in the order it was said.
  const earlier = $derived(thread.entries.filter((e, i) => i < latestFrom || e.putAway));
  const latest = $derived(thread.entries.filter((e, i) => i >= latestFrom && !e.putAway));

  /** The latest exchange answers the Player's own question. */
  const answered = $derived(latest[0]?.from === 'player');
  // A question or an explicit "Read all" borrows the panel, never the board. A new
  // message (e.g. a Lesson's next prompt) releases it without losing the scroll position.
  let reading = $state<number>();
  const lastId = $derived(latest.at(-1)?.id);
  const canExpand = $derived(narrow.on && !fill && !standalone);
  const readingReply = $derived(canExpand && reading !== undefined && reading === lastId);

  function done(): void {
    reading = undefined;
    if (answered) thread.settle();
  }

  function escape(event: KeyboardEvent): void {
    if (event.key !== 'Escape' || event.defaultPrevented || !readingReply || thread.busy) return;
    if (event.target === document.body || (event.target instanceof Element && event.target.closest('.coach.reading'))) done();
  }
  let cut = $state(false);
  $effect(() => {
    const el = log;
    if (!el) return;
    // The docked log shows the latest message alone (see .docked), so it is cut when that is taller
    // than the log.
    const measure = () => {
      const top = [...el.querySelectorAll(':scope > .entry')].at(-1)?.getBoundingClientRect().top;
      const end = el.lastElementChild?.getBoundingClientRect().bottom;
      cut = canExpand && !readingReply && top !== undefined && end !== undefined && end - top > el.clientHeight + 2;
    };
    void readingReply;
    void thread.entries[thread.entries.length - 1]?.text;
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  });

  /** The long exchange the log was last scrolled to the start of: left alone after that. */
  let atStart: Element | null = null;
  /** The newest message when the Player last scrolled the log themselves. */
  let scrolled: Element | null = null;
  const newest = () => [...(log?.querySelectorAll(':scope > .entry') ?? [])].at(-1);

  /**
   * The newest exchange in view: its end, or its start when it is taller than the log, so a long
   * answer is read from its first line, under the whole question.
   * Once there, a long answer stays where the Player scrolls it while it streams.
   */
  function showNewest(resized = false): void {
    const last = newest();
    if (!log || !last) return;
    // Docked on a phone, the newest message stands first.
    if (untrack(() => canExpand && !readingReply)) {
      if (last !== atStart) log.scrollTop = 0;
      atStart = last;
      return;
    }
    if (resized ? last === scrolled : last === atStart) return;
    const start = last.previousElementSibling?.matches('.entry.from-player') ? last.previousElementSibling : last;
    // With what stands under it: the checked lines, or a wish to keep, never push the answer out of view.
    const end = log.lastElementChild?.getBoundingClientRect().bottom ?? 0;
    if (end - start.getBoundingClientRect().top > log.clientHeight) {
      log.scrollTop = start.getBoundingClientRect().top - log.getBoundingClientRect().top + log.scrollTop;
      atStart = last;
    } else log.scrollTop = log.scrollHeight;
  }
  $effect(() => {
    void thread.entries.length;
    void thread.entries[thread.entries.length - 1]?.text;
    showNewest();
  });
  // As a phone's keyboard goes, the log is tall for a moment before the board grows back, which takes it to
  // its top, and the question would stay below its edge.
  $effect(() => {
    const el = log;
    if (!el) return;
    const theirs = () => (scrolled = newest() ?? null);
    const how = ['touchmove', 'wheel', 'keydown', 'pointerdown'];
    for (const type of how) el.addEventListener(type, theirs, { passive: true });
    const watch = new ResizeObserver(() => showNewest(true));
    watch.observe(el);
    return () => {
      watch.disconnect();
      for (const type of how) el.removeEventListener(type, theirs);
    };
  });

  /** The buttons go once one is pressed. A focused box would open the on-screen keyboard on a touch screen. */
  const OFFERS = {
    wishes: { ask: 'Always answer like this?', yes: 'Always', no: 'Just this time', kept: 'Kept for Reviews and your questions.', change: 'Change it in Settings', where: '#/settings' },
    corrections: { ask: 'Should the Coach remember this?', yes: 'Remember', no: 'Don’t remember', kept: 'The Coach will remember it.', change: 'See what it remembers', where: '#/profile' },
  };
  function turnDown(id: number): void {
    void thread.answerOffer(id, false);
    (matchMedia('(pointer: coarse)').matches ? log : whyInput)?.focus({ preventScroll: true });
  }

  /** In the Player Profile the box moves down for the answer, and Cancel comes up under the pointer that has just pressed Ask: a second press isn't meant for it. */
  let justAsked = $state(false);

  function pastePicture(e: ClipboardEvent): void {
    const file = onpicture && pictureIn(e.clipboardData);
    if (!file) return;
    e.preventDefault();
    onpicture(file, question.trim());
    question = '';
  }

  async function submit(e: SubmitEvent): Promise<void> {
    e.preventDefault();
    if (!available || thread.busy || !onwhy || closed) return;
    const asked = question.trim();
    const restore = onrestore;
    const calls = thread.calls;
    question = '';
    justAsked = aboutPlayer;
    void pastSecondTap().then(() => (justAsked = false));
    if (narrow.on) whyInput?.blur();
    const reply = onwhy(asked);
    if (canExpand) reading = lastId;
    await reply;
    // The button was disabled while the Coach answered, which drops the focus: the box takes it back, without scrolling a board or the answer's start out of view.
    // Not on a touch screen, where a focused box opens the on-screen keyboard over the board.
    if (restore === onrestore && document.activeElement === document.body && !matchMedia('(pointer: coarse)').matches) whyInput?.focus({ preventScroll: true });
    // Not answered (the desktop refused it, or the Coach couldn't be reached): give it back to edit.
    if (asked && thread.calls > calls && thread.failed) {
      if (restore) restore(asked);
      else if (!question) question = asked;
    }
  }
</script>

<svelte:window onkeydown={escape} />

<section
  class="coach"
  class:unavailable={!available}
  class:fill
  class:reading={readingReply}
  class:busy-under={aboutPlayer && thread.busy}
  aria-label={boxOnly ? 'Ask' : 'Coach'}
  id={tab?.panel}
  role={tab?.selected ? 'tabpanel' : undefined}
  aria-labelledby={tab?.selected}
>
  {#if !boxOnly}
    {#if readingReply && !thread.busy}
      <header>
        <svelte:element this={aboutPlayer ? 'h3' : 'h2'}>Coach</svelte:element>
        <button type="button" class="done" onclick={done}>Done</button>
      </header>
    {:else if !quiet}
      <!-- Beside the Ask box, "Coach ready" says nothing new: only a screen reader hears it. -->
      <header class:visually-hidden={available && !thread.busy}>
        <svelte:element this={aboutPlayer ? 'h3' : 'h2'}>Coach</svelte:element>
        <span class="status" role="status">
          {#if thread.busy}Answering…{:else if available}Coach ready{:else}Coach unavailable{/if}
        </span>
        {#if thread.busy}
          <button type="button" class="secondary" class:just-asked={justAsked} aria-label="Cancel Coach request" onclick={() => thread.cancel()}>Cancel</button>
        {:else if !available && api.coach.retryable && api.state === 'online'}
          <button type="button" class="secondary" onclick={() => thread.retryCoach()}>Check again</button>
        {/if}
      </header>
    {/if}
    {#if !quiet && !available}
      <p class="reason">{coachReason(api.coach) ?? 'The Coach is unavailable.'}</p>
    {:else if empty && !latest.length}
      <p class="empty">{empty}</p>
    {/if}
  {/if}
  {#snippet message(entry: Entry)}
      <p class="entry from-{entry.from}" class:error={entry.error} class:streaming={entry.streaming} aria-busy={entry.streaming}>
        {#if entry.from === 'player'}<span class="who">You:</span>{/if}
        {#each withStops(withGames(entry.text, entry.games), ({ game }) => Boolean(game && game.gameId === here?.gameId)) as { text, game, stop }, i (i)}{#if game && game.gameId === here?.gameId}<span class="with-stop"><button type="button" class="link" onclick={() => here.show(game.ply)}>{text}</button>{stop}</span>{:else if game}<a href={gameAt(game)}>{text}</a>{:else}{text}{/if}{/each}{#if entry.streaming && entry.status && !entry.text}<!-- Where the answer will begin: on a line of its own it moved the question up and down again. --><span class="note" role="status">{entry.status}</span>{:else if entry.streaming}<span class="cursor" aria-hidden="true"></span>{/if}
      </p>
      {#if entry.brokeOff}<p class="note error" role="status">{entry.brokeOff}</p>{/if}
      {#if entry.board && onboard && JSON.stringify(entry.board.position) !== JSON.stringify(onBoard)}
        {@const { board } = entry}
        <p class="note checked"><button type="button" onclick={() => onboard(board)}>Show it on the board</button></p>
      {/if}
      <!-- Its first step and what it is for come with it: one question at a time. -->
      {#if entry.plan}<KeepPlan steps={entry.plan} />
      {:else if entry.start}
        {@const { text, href } = startLink(entry.start)}
        <p class="start"><a class="button" {href}>{text} <Icon name="arrow" /></a></p>
      {/if}
      {#if entry.work && !entry.plan}<KeepWork topic={entry.work} />{/if}
      {#if entry.checked}
        {@const { fen, lines } = entry.checked}
        <p class="note checked">
          Lines the Engine checked:
          {#each lines as { text, moves } (text)}
            {#if online && !entry.streaming}<button type="button" onclick={() => online(fen, moves)}>{text}</button>{:else}<span>{text}</span>{/if}
          {/each}
        </p>
      {/if}
      {#if entry.offer}
        {@const { list, text, state, error } = entry.offer}
        {@const { ask, yes, no } = OFFERS[list]}
        {#if state === 'asked' || state === 'saving'}
          <div class="wish" role="group" aria-label={ask}>
            <p>{ask} <q>{text}</q></p>
            <button type="button" class="secondary" disabled={state === 'saving'} onclick={() => thread.answerOffer(entry.id, true)}>{yes}</button>
            <button type="button" class="secondary" disabled={state === 'saving'} onclick={() => turnDown(entry.id)}>{no}</button>
          </div>
        {:else}
          {@const { kept, change, where } = OFFERS[list]}
          <p class="note wish" class:error role="status">
            {state === 'kept' ? kept : error}
            {#if list === 'corrections' && onremembered}
              <button type="button" class="secondary" onclick={onremembered} {@attach (at) => at.focus({ preventScroll: true })}>{change}</button>
            {:else}
              <a href={where} onclick={list === 'wishes' ? onsettings : undefined} {@attach (link) => link.focus({ preventScroll: true })}>{change}</a>
            {/if}
          </p>
        {/if}
      {/if}
  {/snippet}
  {#if !boxOnly}
  <div class="log-wrap" class:blank={!fill && !thread.entries.length}>
    <div class="log" class:docked={canExpand && !readingReply} bind:this={log} role="log" aria-live="polite" aria-label="Coach conversation" tabindex="-1">
      {#if earlier.length}
        <details class="earlier">
          <summary>Earlier ({earlier.length})</summary>
          {#each earlier as entry (entry.id)}{@render message(entry)}{/each}
        </details>
      {/if}
      {#each latest as entry (entry.id)}{@render message(entry)}{/each}
    </div>
    {#if narrow.on && !thread.busy && cut}
      <button type="button" class="read-all" onclick={() => (reading = lastId)}><span>Read all</span></button>
    {/if}
  </div>
  {/if}
  {#if onwhy || steps}
    <div class="thumb-row">
      {@render steps?.('back')}
      {#if off}
        <span class="off">Coach off · <a href="#/settings" onclick={onsettings} aria-label="Settings for the Coach">Settings</a></span>
      {:else if onwhy}
        <form onsubmit={submit}>
          <label class="visually-hidden" for="why-input">{aboutPlayer ? 'Your question' : 'Your Why Question'}</label>
          <input
            id="why-input"
            bind:this={whyInput}
            bind:value={question}
            onpaste={pastePicture}
            onbeforeinput={() => { if (!question) thread.prepare(whyAbout?.()); }}
            placeholder={closed ? closedPlaceholder ?? closed : placeholder}
            title={closed}
            disabled={!available || Boolean(closed)}
            maxlength={MAX_QUESTION_LENGTH}
            autocomplete="off"
            aria-describedby="why-chars-left"
          />
          <button type="submit" disabled={!available || thread.busy || Boolean(closed)} aria-label={askWords}>Ask</button>
          {#if onpicture}
            <input
              type="file" accept="image/*" hidden bind:this={pictureInput}
              onchange={(e) => {
                const file = e.currentTarget.files?.[0];
                if (file) onpicture(file, question.trim());
              }}
            />
            <button type="button" class="secondary picture" title="Ask about a picture of a board" aria-label="Ask about a picture of a board" disabled={!available || thread.busy} onclick={() => pictureInput?.click()}><Icon name="picture" size={22} /></button>
          {/if}
        </form>
      {/if}
      {@render steps?.('on')}
    </div>
  {/if}
  {#if onwhy && !off}
    <p id="why-chars-left" class="chars-left" data-testid="why-chars-left" aria-live="polite" hidden={charsLeft > COUNT_FROM}>
      {charsLeft} {charsLeft === 1 ? 'character' : 'characters'} left
    </p>
  {/if}
</section>

<style>
  .just-asked { pointer-events: none; }
  .coach {
    container-type: inline-size;
    position: relative;
    background: var(--bg);
    border-top: 1px solid var(--line);
    padding: 0.75rem;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }
  /* Keep the recovery action and any earlier messages legible during an outage. */
  .unavailable .thumb-row > form { opacity: 0.6; filter: grayscale(1); }
  header { display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap; }
  /* On the Player Profile this row stands under the answer: above it, it moved what is being read when it went. */
  .busy-under > header { order: 1; }
  .busy-under > .thumb-row { order: 2; }
  .busy-under > .chars-left { order: 3; }
  header button { font-size: var(--type-14); padding: 0.3rem 0.6rem; }
  .off { color: var(--muted); font-size: var(--type-14); text-align: center; }
  .off a { min-height: var(--tap); display: inline-flex; align-items: center; font-weight: var(--weight-strong); }
  h2, h3 { margin: 0; font-size: var(--type-16); }
  .status { font-size: var(--type-13); color: var(--muted); margin-left: auto; }
  .reason { margin: 0; font-size: var(--type-14); }
  .empty { margin: 0; font-size: var(--type-14); color: var(--muted); }
  .log-wrap { position: relative; flex: 0 1 auto; min-height: 0; display: flex; flex-direction: column; }
  .log { position: relative; flex: 0 1 auto; min-height: 0; overflow-y: auto; display: flex; flex-direction: column; gap: 0.5rem; }
  /* Keep the live region ready for the first answer without adding a gap above Ask. */
  .log-wrap.blank { position: absolute; }
  .earlier { display: flex; flex-direction: column; gap: 0.5rem; font-size: var(--type-14); }
  .earlier[open] { padding-bottom: 0.4rem; border-bottom: 1px solid var(--line); }
  .earlier summary { cursor: pointer; color: var(--muted); font-size: var(--type-13); }
  .earlier > :global(p) { margin-top: 0.4rem; }
  /* Docked at the foot of the screen on a phone: the log keeps to a few lines above the Ask box,
     and the box and its button share one row. */
  @media (max-width: 820px) {
    .coach { gap: 0.3rem; padding: 0.3rem 0.5rem; }
    /* Whole lines, so none is cut through. */
    .log { max-height: 2.9em; }
    /* A folded conversation takes one tap row, leaving room for the control above it. */
    .coach:has(.earlier:only-child:not([open])) { gap: 0; padding-top: 0; }
    .earlier:only-child:not([open]) summary { line-height: var(--tap); }
    .log:has(> .earlier:only-child:not([open])) { max-height: var(--tap); }
    :global(.side.panel) > .coach.reading { flex: 1 1 auto; min-height: 0; }
    .reading header { align-items: center; height: var(--tap); flex: none; }
    .reading .log-wrap, .reading .log { flex: 1 1 auto; max-height: none; }
    .done { margin-left: auto; color: var(--accent); background: none; font-weight: var(--weight-strong); }
    /* A few lines hold one message: the one before it would only show its last words, cut at the top. */
    .log.docked > .entry:has(~ .entry) { display: none; }
    /* The message first, what was said before it under it. */
    .log.docked > .earlier:not(:only-child) { order: 1; }
    .log.docked > .earlier:not(:only-child, [open]) summary { line-height: 2rem; }
    .entry { overflow-wrap: anywhere; }
    /* Over the whole cut text, a tap anywhere on it reads the rest; the words sit at its end on a fade. */
    .read-all {
      position: absolute; inset: auto 0 0; height: 100%; min-height: var(--tap); padding: 0; margin: 0;
      background: none; border: 0; display: flex; align-items: flex-end; justify-content: flex-end; cursor: pointer;
    }
    .read-all span {
      padding: 0 0.2rem 0 2.5rem; font-size: var(--type-14); line-height: 1.45; color: var(--muted); text-decoration: underline;
      background: linear-gradient(to right, transparent, var(--bg) 2rem);
    }
    h2, h3 { font-size: var(--type-14); }
    .status { font-size: var(--type-12); }
  }
  /* The Board's Coach tab: the conversation fills the panel down to the Ask box, on a phone too. */
  :global(.board-screen .side) > .coach.fill { flex: 1 1 auto; max-height: none; border-top-color: transparent; }
  .coach.fill .log-wrap { flex: 1 1 auto; contain: size; }
  .coach.fill .log, .coach.fill:focus-within .log { flex: 1 1 auto; max-height: none; }
  /* Where the page scrolls, no panel gives the conversation its height. */
  :global(html.page-scrolls) .coach.fill .log-wrap:has(.entry) { flex: none; height: 40dvh; }
  /* "Answering…" and Cancel take their row from it, so that the page doesn't move when they come and go. */
  :global(html.page-scrolls) .coach.fill header:not(:global(.visually-hidden)) ~ .log-wrap:has(.entry) { height: calc(40dvh - var(--tap) - 0.3rem); }
  /* As in a chat, the newest message sits right above the Ask box, and earlier ones above it. */
  .coach.fill .log > :first-child { margin-top: auto; }
  .entry { margin: 0; line-height: 1.45; }
  /* Taller to a finger than the line it stands in. */
  .entry :is(a, .link) { padding-block: 13px; color: var(--accent); font-weight: var(--weight-strong); text-decoration: none; }
  .entry .link { margin-block: -13px; min-height: 0; padding-inline: 0; border: 0; border-radius: 0; background: none; font: inherit; font-weight: var(--weight-strong); letter-spacing: inherit; }
  .entry :is(a, .link):hover { text-decoration: underline; }
  .entry.from-player { color: var(--muted); }
  .who { font-weight: var(--weight-strong); margin-right: 0.3rem; }
  .error { color: var(--danger); }
  .note { margin: 0; font-size: var(--type-13); color: var(--muted); font-style: italic; }
  .start { margin: 2px 0 8px; }
  .start a { gap: 9px; min-height: var(--tap); }
  .checked { display: flex; flex-wrap: wrap; align-items: baseline; column-gap: 0.6rem; }
  .checked button {
    min-height: var(--tap); padding: 0; background: none; border: 0; color: var(--accent); font: inherit; font-style: normal;
    text-align: left; text-decoration: underline; text-underline-offset: 0.2em; cursor: pointer;
  }
  .checked span { font-style: normal; }
  .wish { display: flex; flex-wrap: wrap; align-items: center; gap: 0.3rem 0.6rem; font-size: var(--type-14); }
  div.wish > p { margin: 0; flex: 1 0 100%; overflow-wrap: anywhere; }
  div.wish { padding-bottom: 10px; }
  .wish button { min-height: var(--tap); font-style: normal; }
  .wish a { min-height: var(--tap); display: inline-flex; align-items: center; font-weight: var(--weight-strong); font-style: normal; }
  .cursor { display: inline-block; width: 0.35em; height: 1em; margin-left: 1px; vertical-align: -0.15em; background: currentColor; animation: blink 1s steps(2) infinite; }
  @keyframes blink { to { opacity: 0; } }
  /* The button wraps under the box where both don't fit on one line, so the question has room. */
  form { display: flex; gap: 0.4rem; }
  input { flex: 1 1 0; min-width: 0; }
  .picture { display: grid; place-items: center; min-width: var(--tap); padding: 0; }
  input:placeholder-shown { text-overflow: ellipsis; }
  .chars-left { margin: 0; font-size: var(--type-13); color: var(--muted); }
</style>
