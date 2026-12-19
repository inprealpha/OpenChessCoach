<script lang="ts">
  // The Coach panel on every board screen, docked at the foot of the panel: the latest answer right
  // above the Ask box, earlier messages folded behind "Earlier", Why Questions and follow-ups, and
  // a way to recover when the desktop or the chosen Coach can't be reached.
  import type { Snippet } from 'svelte';
  import { MAX_QUESTION_LENGTH } from '@chess-coach/shared/protocol';
  import { api } from '../lib/api.svelte.ts';
  import { sheet } from '../lib/sheet.svelte.ts';
  import type { CoachThread, Entry } from '../lib/coach.svelte.ts';

  interface Props {
    thread: CoachThread;
    /** A board that temporarily leaves the screen can keep the Player's unsent question. */
    question?: string;
    /** A board with a draft per position can restore a failed question where it was sent. */
    onrestore?: (question: string) => void;
    /** Called with the Player's Why Question. */
    onwhy?: (question: string) => void | Promise<void>;
    /** A Review can keep the board and draft while visiting Settings. */
    onsettings?: (event: MouseEvent) => void;
    whyLabel?: string;
    placeholder?: string;
    actions?: Snippet;
    /** What the Coach is for, shown until it has said something, so the panel never looks broken. */
    empty?: string;
    /** Why the Ask box takes no question right now. */
    closed?: string;
    /** A shorter prompt when the reason won't fit between the step buttons. */
    closedPlaceholder?: string;
    /** The screen's step buttons (StepButtons, by half): the thumb bar puts them either side of the Ask box. */
    steps?: Snippet<['back' | 'on']>;
    /** The conversation takes the panel's room above the Ask box, rather than a few lines: the Board's Coach tab. */
    fill?: boolean;
    /**
     * A screen whose panel has a Coach tab (the Board): the id its tab controls, and while that tab is
     * picked, the tab's id. The Coach is then that tab's panel, so the tab leads to the conversation.
     */
    tab?: { panel: string; selected?: string };
  }
  let { thread, question = $bindable(''), onrestore, onwhy, onsettings, whyLabel = 'Ask the Coach why', placeholder = 'Why is this move good or bad?', actions, empty, closed, closedPlaceholder, steps, fill = false, tab }: Props = $props();

  let log: HTMLDivElement | undefined = $state();
  let whyInput: HTMLInputElement | undefined = $state();
  const available = $derived(api.coachReady);
  const off = $derived(api.coach.provider === 'off' && !thread.busy);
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
  /** The log at rest shows less than the latest message: there is more to read with the sheet up. */
  let cut = $state(false);
  $effect(() => {
    const el = log;
    if (!el) return;
    // The latest exchange, from the Player's question to the reply, not "Earlier" above it: the log
    // shows its end, so the exchange is cut when it is taller than the log.
    const measure = () => {
      const shown = [...el.children].filter((c) => !c.matches('details.earlier'));
      const first = shown[0]?.getBoundingClientRect();
      const last = shown.at(-1)?.getBoundingClientRect();
      cut = !sheet.full && Boolean(first && last) && last!.bottom - first!.top > el.clientHeight + 2;
    };
    void sheet.full;
    void thread.entries[thread.entries.length - 1]?.text;
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  });

  /** The long entry the log was last scrolled to the start of: left alone after that. */
  let atStart: Element | null = null;
  $effect(() => {
    void thread.entries.length;
    void thread.entries[thread.entries.length - 1]?.text;
    // The newest entry in view: its end, or its start when it is taller than the log, so a long
    // answer is read from its first line.
    // Once at its first line, a long answer stays where the Player scrolls it while it streams.
    const last = [...(log?.querySelectorAll(':scope > .entry') ?? [])].at(-1);
    if (!log || !last) return;
    if (last === atStart) return;
    if (last.getBoundingClientRect().height > log.clientHeight) {
      log.scrollTop = last.getBoundingClientRect().top - log.getBoundingClientRect().top + log.scrollTop;
      atStart = last;
    } else log.scrollTop = log.scrollHeight;
  });

  async function submit(e: SubmitEvent): Promise<void> {
    e.preventDefault();
    if (!available || thread.busy || !onwhy || closed) return;
    const asked = question.trim();
    const restore = onrestore;
    const calls = thread.calls;
    question = '';
    // The answer comes right above the Ask box: on a phone the panel's sheet comes up to give it room.
    sheet.pullUp();
    await onwhy(asked);
    // The button was disabled while the Coach answered, which drops the focus: the box takes it back.
    // Not on a touch screen, where a focused box opens the on-screen keyboard over the board.
    if (restore === onrestore && document.activeElement === document.body && !matchMedia('(pointer: coarse)').matches) whyInput?.focus();
    // Not answered (the desktop refused it, or the Coach couldn't be reached): give it back to edit.
    if (asked && thread.calls > calls && thread.failed) {
      if (restore) restore(asked);
      else if (!question) question = asked;
    }
  }

  // While the Player types, a phone's board shrinks to stay in view above the keyboard (app.css).
  // It grows back a moment after the box loses the focus, so a tap that took the focus away still
  // lands on the button it was aimed at, not on whatever the growing board moved under it.
  let typing = $state(false);
  let stopping: ReturnType<typeof setTimeout> | undefined;
  function startTyping(): void {
    clearTimeout(stopping);
    typing = true;
  }
  function stopTyping(): void {
    clearTimeout(stopping);
    stopping = setTimeout(() => (typing = false), 400);
  }
  $effect(() => () => clearTimeout(stopping));
</script>

<section
  class="coach"
  class:unavailable={!available}
  class:fill
  class:folded={off && !steps && earlier.length > 0 && !latest.length}
  aria-label="Coach"
  id={tab?.panel}
  role={tab?.selected ? 'tabpanel' : undefined}
  aria-labelledby={tab?.selected}
>
  {#if !off}
    <header class:idle={available && !thread.busy}>
      <h2>Coach</h2>
      <span class="status" role="status">
        {#if thread.busy}Answering…{:else if available}Coach ready{:else}Coach unavailable{/if}
      </span>
      {#if thread.busy}
        <button type="button" class="secondary" aria-label="Cancel Coach request" onclick={() => thread.cancel()}>Cancel</button>
      {:else if !available && api.coach.retryable && api.state === 'online'}
        <button type="button" class="secondary" onclick={() => thread.retryCoach()}>Check again</button>
      {/if}
    </header>
    {#if !available}
      <p class="reason">{api.coach.reason ?? 'The Coach is unavailable.'}</p>
    {:else if empty && !thread.entries.length}
      <p class="empty">{empty}</p>
    {/if}
  {/if}
  {#snippet message(entry: Entry)}
      <p class="entry from-{entry.from}" class:error={entry.error} class:streaming={entry.streaming} aria-busy={entry.streaming}>
        {#if entry.from === 'player'}<span class="who">You:</span>{/if}
        {entry.text}{#if entry.streaming}<span class="cursor" aria-hidden="true">▍</span>{/if}
      </p>
      {#if entry.streaming && entry.status && !entry.text}<p class="note" role="status">{entry.status}</p>{/if}
      {#if entry.engineQuestions}
        <p class="note">Checked with the Engine: {entry.engineQuestions} {entry.engineQuestions === 1 ? 'question' : 'questions'}</p>
      {/if}
      {#if entry.note}<p class="note">Added to your Player Profile: “{entry.note}”</p>{/if}
  {/snippet}
  <div class="log-wrap" class:blank={!fill && !thread.entries.length}>
    <div class="log" bind:this={log} role="log" aria-live="polite" aria-label="Coach conversation">
      {#if earlier.length}
        <details class="earlier" ontoggle={(e) => { if (e.currentTarget.open) sheet.pullUp(); }}>
          <summary>Earlier ({earlier.length})</summary>
          {#each earlier as entry (entry.id)}{@render message(entry)}{/each}
        </details>
      {/if}
      {#each latest as entry (entry.id)}{@render message(entry)}{/each}
    </div>
    {#if sheet.on && !thread.busy && cut}
      <!-- A phone's docked log shows two lines at rest: the cut text itself is the button that pulls
           the sheet up for the rest, marked Read all at its end, so it costs the sheet no row. -->
      <button type="button" class="read-all" onclick={() => sheet.pullUp()}><span>Read all</span></button>
    {/if}
  </div>
  {#if sheet.on && sheet.full && !thread.busy && answered}
    <!-- Pulled up, the answer takes the sheet's room: one tap puts it away behind "Earlier". -->
    <div class="log-actions">
      <button type="button" class="link" onclick={() => thread.settle()}>Put the answer away</button>
    </div>
  {/if}
  {#if actions}<div class="actions">{@render actions()}</div>{/if}
  {#if onwhy || steps}
    <div class="thumb-row">
      {@render steps?.('back')}
      {#if off}
        <span class="off">Coach off · <a href="#/settings" onclick={onsettings} aria-label="Settings for the Coach">Settings</a></span>
      {:else if onwhy}
        <form onsubmit={submit}>
          <label class="visually-hidden" for="why-input">Your Why Question</label>
          <input
            id="why-input"
            bind:this={whyInput}
            bind:value={question}
            placeholder={closed ? closedPlaceholder ?? closed : placeholder}
            title={closed}
            disabled={!available || Boolean(closed)}
            maxlength={MAX_QUESTION_LENGTH}
            autocomplete="off"
            aria-describedby="why-chars-left"
            class:typing
            onfocus={startTyping}
            onblur={stopTyping}
          />
          <!-- "Ask" on a phone, where the box and the button share one row; the name stays the same. -->
          <button type="submit" disabled={!available || thread.busy || Boolean(closed)} aria-label={whyLabel}
            ><span class="long" aria-hidden="true">{whyLabel}</span><span class="short" aria-hidden="true">Ask</span></button
          >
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
  .coach {
    container-type: inline-size;
    position: relative;
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: 10px;
    padding: 0.75rem;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }
  /* Keep the recovery action and any earlier messages legible during an outage. */
  .unavailable .thumb-row > form { opacity: 0.6; filter: grayscale(1); }
  header { display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap; }
  header button { font-size: 0.875rem; padding: 0.3rem 0.6rem; }
  .off { color: var(--muted); font-size: 0.875rem; text-align: center; }
  .off a { min-height: var(--tap); display: inline-flex; align-items: center; font-weight: 600; }
  h2 { margin: 0; font-size: 1rem; }
  .status { font-size: 0.8rem; color: var(--muted); margin-left: auto; }
  .reason { margin: 0; font-size: 0.85rem; }
  .empty { margin: 0; font-size: 0.9rem; color: var(--muted); }
  .log-wrap { position: relative; flex: 0 1 auto; min-height: 0; display: flex; flex-direction: column; }
  .log { flex: 0 1 auto; min-height: 0; overflow-y: auto; display: flex; flex-direction: column; gap: 0.5rem; }
  /* Keep the live region ready for the first answer without adding a gap above Ask. */
  .log-wrap.blank { position: absolute; }
  .earlier { display: flex; flex-direction: column; gap: 0.5rem; font-size: 0.9rem; }
  .earlier[open] { padding-bottom: 0.4rem; border-bottom: 1px solid var(--line); }
  .earlier summary { cursor: pointer; color: var(--muted); font-size: 0.8rem; }
  .earlier > :global(p) { margin-top: 0.4rem; }
  .short { display: none; }
  /* The question and Ask stay together. When four step buttons leave too little
     space to read the draft, give the form its own row across the panel. */
  .thumb-row:has(> :global(.step)) form { flex-wrap: nowrap; }
  .thumb-row:has(> :global(.step)) input { flex-basis: 0; }
  .thumb-row:has(> :global(.step)) .long { display: none; }
  .thumb-row:has(> :global(.step)) .short { display: inline; }
  @media (min-width: 821px) {
    @container (max-width: 25rem) {
      .thumb-row:has(> :is(form, .off)):has(> :global(.step)) { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); }
      .thumb-row > :global(.step) { min-width: 0; padding-inline: 0; }
      .thumb-row > :is(form, .off) { grid-column: 1 / -1; grid-row: 2; }
      .thumb-row input { padding-inline: 0.4rem; }
    }
  }
  /* Docked at the foot of the screen on a phone: the log keeps to a few lines above the Ask box,
     and the box and its button share one row. */
  @media (max-width: 820px) {
    .coach { gap: 0.4rem; padding: 0.5rem; border-radius: 10px 10px 0 0; }
    /* Docked at the foot of a phone's screen: two lines of the answer, more while typing, and the
       sheet's room when it is pulled up. */
    .log { max-height: 2.9em; } /* Two whole lines at 1.45. */
    /* The preview starts at the new answer even after closing Read all. */
    .log-wrap:has(.read-all) .earlier { display: none; }
    .earlier summary { line-height: var(--tap); }
    .folded:not(:has(details[open])) { flex-direction: row; flex-wrap: wrap; align-items: center; justify-content: space-between; }
    /* Keep the log steady through the click that blurs Ask, just like the board. */
    .coach:focus-within .log, .coach:has(.typing) .log { max-height: 9rem; }
    :global(.sheet-full) .log { max-height: 26dvh; }
    /* Full-height taps, as every phone button is, but no more than one row. */
    .log-actions { display: flex; justify-content: flex-end; gap: 1rem; margin-top: -0.35rem; }
    .log-actions button { min-height: var(--tap, 2.75rem); padding: 0 0.2rem; background: none; border: 0; color: var(--muted); font-size: 0.85rem; text-decoration: underline; }
    /* Over the whole cut text, a tap anywhere on it reads the rest; the words sit at its end on a fade. */
    .read-all {
      position: absolute; inset: auto 0 0; height: 100%; min-height: var(--tap); padding: 0; margin: 0;
      background: none; border: 0; display: flex; align-items: flex-end; justify-content: flex-end; cursor: pointer;
    }
    .read-all span {
      padding: 0 0.2rem 0 2.5rem; font-size: 0.85rem; line-height: 1.45; color: var(--muted); text-decoration: underline;
      background: linear-gradient(to right, transparent, var(--panel) 2rem);
    }
    /* Its name and "Coach ready" cost a phone a line: said only while it works or can't. */
    header.idle { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
    h2 { font-size: 0.85rem; }
    .status { font-size: 0.75rem; }
    form { flex-wrap: nowrap; }
    input { flex-basis: auto; }
    .long { display: none; }
    .short { display: inline; }
  }
  /* Size the conversation from the room below the tabs. A long answer must
     scroll inside the log even after rotating to a shorter screen. */
  :global(.board-screen .side) > .coach.fill {
    flex: 1 1 0; min-height: calc(var(--tap) + 1rem); max-height: none; overflow-y: auto; border-top-color: transparent;
  }
  .coach.fill .log-wrap { flex: 1 1 auto; }
  .coach.fill .log, .coach.fill:focus-within .log { flex: 1 1 auto; max-height: none; }
  /* As in a chat, the newest message sits right above the Ask box, and earlier ones above it. */
  .coach.fill .log > :first-child { margin-top: auto; }
  .entry { margin: 0; line-height: 1.45; }
  .entry.from-player { color: var(--muted); }
  .who { font-weight: 600; margin-right: 0.3rem; }
  .error { color: var(--danger); }
  .note { margin: 0; font-size: 0.8rem; color: var(--muted); font-style: italic; }
  .cursor { animation: blink 1s steps(2) infinite; }
  @keyframes blink { to { opacity: 0; } }
  .actions { display: flex; gap: 0.5rem; flex-wrap: wrap; }
  /* The button wraps under the box where both don't fit on one line, so the question has room. */
  form { display: flex; flex-wrap: wrap; gap: 0.4rem; }
  input { flex: 1 1 15rem; min-width: 0; }
  input::placeholder { color: var(--muted); opacity: 1; }
  input:placeholder-shown { text-overflow: ellipsis; }
  .chars-left { margin: 0; font-size: 0.8rem; color: var(--muted); }
</style>
