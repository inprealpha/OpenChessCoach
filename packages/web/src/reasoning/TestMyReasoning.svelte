<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { moveLabel } from '@chess-coach/shared/chess';
  import { PRACTICE_QUESTIONS, type PracticeQuestion } from '@chess-coach/shared/coach/types';
  import { api } from '../lib/api.svelte.ts';
  import { PracticeBook } from '../lib/practice-book.svelte.ts';
  import { card, idsFor, label, type Card, type Choice, type Prompt } from './positions.ts';
  import { answerBoard, dateOf, describeVisit, nextBoard, nextReturn, onDayChange, openBoard, readRecord, today, unfinished, type Practice } from './practice.ts';
  import ReviewReturn from '../components/ReviewReturn.svelte';
  import Study from './Study.svelte';
  import './reasoning.css';

  // Review owns the game and the return location. Learn can run the same
  // boards on a paired device without a game, a network or the Coach.
  let { choice: offered, initial, onback, onutility, onlearn, fresh, fromSaved = false }: {
    choice?: Choice; initial?: Prompt; onback?: () => void; fromSaved?: boolean;
    onutility?: (e: MouseEvent) => void;
    onlearn?: () => void; fresh?: PracticeQuestion | true;
  } = $props();

  type Page = 'play' | 'record' | 'keep' | 'forget';
  const book = new PracticeBook<Practice | null>('reasoning', () => null, readRecord);
  let page = $state<Page>('play');
  let session = $state.raw<Partial<Record<PracticeQuestion, Practice>>>({});
  let current = $state.raw<{ prompt: Prompt; board?: Card; later?: boolean; revisiting?: 'resume' | 'replay' }>();
  let answer = $state<string>();
  let forgotten = $state(false);
  let day = $state(today());
  let menu = $state<HTMLDialogElement>();
  let root = $state<HTMLElement>();
  let nav = $state<HTMLButtonElement>();
  let alive = true;
  const saved = $derived(book.practice);
  // Recheck a Learn invitation when opening the record. An older tab
  // must not bring back a question forgotten or changed in the meantime.
  const choice = $derived(!fromSaved || (book.saved && saved?.question === initial?.question) ? offered : undefined);
  const offer = $derived(saved && nextReturn(saved));
  const question = $derived(current?.prompt.question);
  const pending = $derived(question ? recordFor(question) : undefined);
  const stillOpen = $derived(current?.board && current.revisiting !== 'replay' && !answer);
  const canSave = $derived(book.mode !== 'failed' && saved?.question !== question);

  onMount(() => {
    void book.open().then(async () => {
      if (!alive) return;
      if (initial && choice) current = { prompt: initial };
      else if (!choice && book.saved) {
        page = 'record';
        if (saved && (fresh === true || fresh === saved.question)) {
          const resume = unfinished(saved);
          if (resume) await revisit(resume.id);
          else if (offer && day >= offer.day) await start(saved.question, 'open');
        }
      }
      void focusHeading('open');
    });
    return () => { alive = false; };
  });

  onMount(() => onDayChange(refresh));

  $effect(() => {
    if (book.mode === 'changed') {
      menu?.close();
      discard();
      page = 'play';
    }
  });

  async function refresh() {
    if (await book.current() && alive) day = today();
  }

  async function focusHeading(reason: 'open' | 'action' = 'action') {
    await tick();
    // The header works while the record loads. A player may already have
    // tabbed to Review or opened the menu before the question appears.
    if (reason === 'open' && root?.contains(document.activeElement)) return;
    root?.querySelector<HTMLElement>('.tr-page [data-focus], .tr-study:not([hidden]) [data-focus]')?.focus({ preventScroll: true });
  }

  async function show(to: Page) {
    if (book.busy || !await book.current() || !alive) return;
    day = today();
    page = to;
    if (to === 'play') {
      await tick();
      nav?.focus({ preventScroll: true });
    } else await focusHeading();
  }

  function recordFor(q: PracticeQuestion): Practice {
    if (saved?.question === q) return saved;
    return session[q] ?? { question: q, since: day, visits: [] };
  }

  function discard() {
    current = undefined;
    answer = undefined;
    session = {};
  }

  function choose(prompt?: Prompt) {
    current = prompt && { prompt };
    answer = undefined;
    forgotten = false;
    page = 'play';
    void focusHeading();
  }

  async function update(next: Practice) {
    if (book.busy) return false;
    if (saved?.question === next.question) return book.save(next);
    session = { ...session, [next.question]: next };
    return true;
  }

  async function start(q: PracticeQuestion, mode: 'now' | 'later' | 'open' = 'now') {
    if (book.busy || !await book.current() || !alive) return;
    const record = recordFor(q);
    const later = mode !== 'now';
    const board = nextBoard(record, later);
    if (!board) {
      day = today();
      return;
    }
    // Reserve the board before it is shown. Closing the tab mid-question
    // leaves it opened without a result, never "wrong" or eligible again.
    if (!await update(openBoard(record, board, today())) || !alive) return;
    current = { prompt: board, board, later };
    answer = undefined;
    forgotten = false;
    page = 'play';
    if (mode !== 'open') void focusHeading();
  }

  // An interruption spends a fresh board but shouldn't cost the Player
  // the chance to try it. Replays leave the original evidence untouched.
  async function revisit(id: string) {
    if (stillOpen || book.busy || !await book.current() || !alive || page !== 'record') return;
    const visit = saved?.visits.find(v => v.id === id);
    if (!visit) return;
    const board = card(id);
    current = { prompt: board, board, revisiting: visit.answer || visit.resumed ? 'replay' : 'resume' };
    answer = undefined;
    page = 'play';
    void focusHeading();
  }

  async function commit(value: string) {
    if (book.busy || answer || !current || page !== 'play') return;
    const active = current;
    // An answer on the original Review stays on that screen. Only the
    // finite practice boards can ever enter a record.
    if (active.board && active.revisiting !== 'replay') {
      const record = recordFor(active.board.question);
      const next = answerBoard(record, active.board, value, active.revisiting === 'resume');
      if (record === next || !await update(next)) return;
    } else if (!await book.current()) return;
    if (active === current && alive) answer = value;
  }

  async function keep() {
    if (!pending || book.busy || page !== 'keep') return;
    if (await book.save({ ...pending, since: today() }, 'keep')) {
      day = today();
      session = {};
      page = 'record';
      void focusHeading();
    }
  }

  // Refresh just the record. Reloading the page would discard the game
  // position and any unsent question in the Review behind this screen.
  async function reloadRecord() {
    if (book.mode !== 'changed') return;
    await book.open();
    if (alive) await show('record');
  }

  async function reset(unsaved: boolean) {
    if (book.busy) return;
    if (unsaved) book.continueUnsaved();
    else if (!await book.save(null, 'forget')) return;
    discard();
    forgotten = !unsaved;
    page = 'play';
    void focusHeading();
  }

  function ordinaryLeft(q: PracticeQuestion) {
    const record = recordFor(q);
    return [...idsFor(q, 'practice'), ...idsFor(q, 'bank')].some(id => !record.visits.some(v => v.id === id));
  }

  function escape(e: KeyboardEvent) {
    if (e.key !== 'Escape' || book.busy || menu?.open || book.problem) return;
    if (page !== 'play') void show(page === 'forget' ? 'record' : 'play');
  }
</script>

<svelte:window onfocus={refresh} onpageshow={e => { if (e.persisted) void refresh(); }} onkeydown={escape} />
<svelte:document onvisibilitychange={() => { if (!document.hidden) void refresh(); }} />

{#snippet left()}
  <svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
{/snippet}

{#snippet visits(record: Practice)}
  <ul class="tr-list">
    {#each record.visits as visit (visit.id)}
      {@const { last, cue } = card(visit.id)}
      {#snippet fact()}
        <span class="tr-when">
          <small>{dateOf(visit.day)}</small>
          <b>After {moveLabel(last.fenBefore, last.san)}</b>
          {#if (visit.answer || visit.resumed) && cue}<small>{cue}</small>{/if}
        </span>
        <span>{stillOpen && current?.board?.id === visit.id ? 'Still thinking' : describeVisit(visit)}</span>
      {/snippet}
      {#if page === 'record' && !stillOpen}
        <li class="tr-visit">
          <button class="tr-row" disabled={book.busy} onclick={() => revisit(visit.id)}>
            <span class="visually-hidden">{visit.answer || visit.resumed ? 'Try again' : 'Resume'}</span>
            {@render fact()}
            <svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7" /></svg>
          </button>
        </li>
      {:else}
        <li class="tr-row">{@render fact()}</li>
      {/if}
    {/each}
  </ul>
{/snippet}

<section class="reasoning" aria-busy={book.busy} bind:this={root}>
  <header class="tr-mast">
    {#if onback}<ReviewReturn {onback} />
    {:else if onlearn}<button onclick={onlearn}>{@render left()} Learn</button>
    {:else}<a href="#/learn">{@render left()} Learn</a>{/if}
    <h1>
      <button aria-haspopup="dialog" title="Open menu" onclick={() => menu?.showModal()}>
        {page === 'record' || page === 'forget' ? 'Practice record' : 'Test my reasoning'}
        <svg width="13" height="13" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 9l7 7 7-7" /></svg>
      </button>
    </h1>
    {#if !book.problem && book.mode !== 'loading'}
      <button bind:this={nav} disabled={book.busy} onclick={() => show(page === 'play' ? 'record' : page === 'forget' ? 'record' : 'play')}>
        {page === 'play' ? 'Record' : 'Back'}
      </button>
    {/if}
  </header>

  <!-- Record and consent cover the board temporarily. Returning keeps the
       exact step, orientation, scroll position and any line being tried. -->
  {#if book.mode !== 'loading' && !book.problem && (choice || current)}
    {#key current}
      <Study prompt={current?.prompt ?? choice!.prompts[0]!} choices={current ? undefined : choice}
        board={current?.board} later={current?.later} revisiting={current?.revisiting} {answer} busy={book.busy} {forgotten} hidden={page !== 'play'}
        canSave={canSave} unsaved={book.mode === 'failed'} kept={!!saved && saved.question === question}
        more={!!question && ordinaryLeft(question)} onchoose={choose} onanswer={commit}
        onkeep={() => show('keep')} onnext={() => question && start(question)} />
    {/key}
  {/if}
  {#if book.mode === 'loading'}
    <p class="tr-page" role="status">Preparing the board…</p>
  {:else if page === 'forget' && book.mode !== 'changed'}
    <section class="tr-page">
      <h2 tabindex="-1" data-focus>Forget this record?</h2>
      <p>Delete the saved question and all its practice answers from this browser. This won’t change your games or other practice.</p>
      <div class="tr-actions">
        <button disabled={book.busy} onclick={() => show('record')}>Cancel</button>
        <button class="primary" disabled={book.busy} onclick={() => reset(false)}>Yes, forget</button>
      </div>
    </section>
  {:else if book.problem}
    <section class="tr-page" role="alert">
      {#if book.mode === 'unreadable'}
        <h2 tabindex="-1" data-focus>We couldn’t read this record.</h2>
        <p>Your saved answers haven’t been replaced.</p>
        <button class="tr-link" onclick={() => page = 'forget'}>Forget this record</button>
      {:else}
        <h2 tabindex="-1" data-focus>This tab can’t save changes.</h2>
        <p>The practice record or pairing may have changed, or storage may be full. Reload to see what’s saved.</p>
        <button class="tr-link" onclick={reloadRecord}>Reload record</button>
      {/if}
      <div class="tr-actions"><button class="primary" onclick={() => reset(true)}>Continue without saving</button></div>
    </section>
  {:else if page === 'keep' && pending}
    <section class="tr-page">
      <small>For another day</small>
      <h2 tabindex="-1" data-focus>{saved ? 'Replace your saved question?' : 'Keep this question here?'}</h2>
      <h3 class="tr-ruled">{label(pending.question)}</h3>
      {#if saved}<p class="tr-warning">This will delete “{label(saved.question)}” and its saved answers.</p>{/if}
      <p>From tomorrow, Learn can offer a fresh position for this question. Open Practice from a Review and you may also see it in that game.</p>
      <p>This browser will keep the date, which practice boards you opened and how you answered or asked for help. A resumed try is marked separately.</p>
      <p>Anyone using this browser can see the record. Your game and the words you typed stay out of it. Nothing from practice goes to the Coach.</p>
      {#if pending.visits.length}
        <h3>From this visit</h3>
        {@render visits(pending)}
      {/if}
      <p>Open Record to see or forget what’s saved.</p>
      <div class="tr-actions">
        <button disabled={book.busy} onclick={() => show('play')}>Cancel</button>
        <button class="primary" disabled={book.busy} onclick={keep}>{saved ? 'Replace here' : 'Save here'}</button>
      </div>
    </section>
  {:else if page === 'record'}
    <section class="tr-page">
      {#if saved}
        <small>Saved in this browser · {dateOf(saved.since)}</small>
        <h2 tabindex="-1" data-focus>{label(saved.question)}</h2>
        {#if stillOpen}
          <p>Finish the open position to continue. Back takes you there.</p>
        {:else if offer && day >= offer.day}
          <p>You chose this question for another day. Try it now on a board you haven’t seen here.</p>
          <div class="tr-actions">
            <button class="primary" disabled={book.busy} onclick={() => start(saved.question, 'later')}>Try a fresh board</button>
          </div>
        {:else}
          {#if offer}
            <p>You chose this question for another day. Look in Learn {offer.day === day + 1 ? 'tomorrow' : `on ${dateOf(offer.day)}`} for a fresh board.</p>
          {:else}
            <p>You’ve opened both return positions for this question.</p>
            {#if !unfinished(saved)}<a class="tr-link" href="#/read-the-reply" onclick={onutility}>Next, predict the reply in another game</a>{/if}
          {/if}
          {#if ordinaryLeft(saved.question)}
            <button class="tr-link" disabled={book.busy} onclick={() => start(saved.question)}>Practise now</button>
          {/if}
        {/if}
        {#if saved.visits.length}
          <h3>First answers</h3>
          {@render visits(saved)}
          {#if !stillOpen}<p>Select an unfinished board to resume. Your first answers won’t change.</p>{/if}
        {:else}
          <p>No practice boards opened yet.</p>
        {/if}
        <button class="tr-link tr-delete" onclick={() => show('forget')}>Forget this record</button>
      {:else}
        <h2 tabindex="-1" data-focus>{book.mode === 'failed' ? 'Practising without saving' : 'No question saved'}</h2>
        <p>{book.mode === 'failed' ? 'This tab can’t use the local record. You can still try a move and see why it works.' : 'After you try a question, choose “For another day” to keep it in this browser.'}</p>
        {#if canSave && pending && answer}
          <button class="tr-link" onclick={() => show('keep')}>For another day</button>
        {/if}
      {/if}
    </section>
  {:else if !choice && !current}
    <section class="tr-page">
      <h2 tabindex="-1" data-focus>What would you like to test?</h2>
      {#if forgotten}<p role="status">Question and answers forgotten.</p>{/if}
      <p>Choose a question to try on a board from a real game. You can also start from a move in Review.</p>
      {#if book.mode === 'failed'}<p role="status">Practising without saving on this browser.</p>{/if}
      <div class="tr-list">
        {#each PRACTICE_QUESTIONS as q (q)}
          {#if ordinaryLeft(q)}
            <button class="tr-row" disabled={book.busy} onclick={() => start(q)}>
              {label(q)} <svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
            </button>
          {:else}
            <div class="tr-row">{label(q)} <small>Seen all four</small></div>
          {/if}
        {/each}
      </div>
    </section>
  {/if}
  <dialog class="tr-dialog" bind:this={menu} aria-label="Main menu">
    <small role="status" aria-label="Connection">{api.state === 'offline' ? 'Desktop offline' : 'Desktop connected'}</small>
    <nav aria-label="OpenChessCoach">
      <a href="#/">OpenChessCoach</a>
      <a href="#/board" onclick={onutility}>Board</a>
      <a href="#/profile" onclick={onutility}>Player Profile</a>
      <a href="#/settings" onclick={onutility}>Settings</a>
    </nav>
    <form method="dialog" class="tr-actions"><button class="primary">Close menu</button></form>
  </dialog>
</section>
