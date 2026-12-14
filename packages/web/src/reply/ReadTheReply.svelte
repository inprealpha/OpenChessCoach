<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { api } from '../lib/api.svelte.ts';
  import { Notebook } from './notebook.svelte.ts';
  import { expose, offer, startRecord } from './practice.ts';
  import { exercise } from './positions.ts';
  import Episode from './Episode.svelte';
  import Record from './Record.svelte';
  import './reply.css';

  const book = new Notebook();
  let current = $state.raw<ReturnType<typeof offer>>();
  const removed = $derived(book.practice.entries.some(e => e.id === current?.id && e.opened === undefined));
  let record = $state(false);
  let pending = $state<string>();
  let confirm = $state(false);
  let toggle = $state<HTMLButtonElement>();
  let menu = $state<HTMLDialogElement>();
  let alive = true;

  onMount(() => {
    void loadRecord();
    return () => { alive = false; };
  });

  // A conflict can arrive with the menu covering the study or the record.
  // Discard the open attempt and leave the recovery controls accessible.
  $effect(() => {
    if (book.mode === 'changed') {
      menu?.close();
      record = false;
      current = undefined;
      pending = undefined;
    }
  });

  async function loadRecord() {
    await book.open();
    if (alive && !book.problem) await next();
  }

  async function next() {
    if (!alive || book.busy) return;
    const now = Date.now();
    const selected = offer(book.practice, now);
    if (selected && !await book.save(expose(book.practice, selected.id, now, selected.followUp))) return;
    pending = undefined;
    current = selected;
  }

  async function reset(local: boolean) {
    record = false;
    current = undefined;
    if (local) book.continueUnsaved();
    else if (!await book.save(startRecord(), 'forget')) return;
    confirm = false;
    await next();
  }

  async function view(show: boolean) {
    if (!await book.current() || !alive) return;
    record = show;
    await tick();
    toggle?.focus({ preventScroll: true });
  }
</script>

<svelte:window onfocus={() => void book.current()} onpageshow={e => { if (e.persisted) void book.current(); }} onkeydown={e => {
  if (record && !menu?.open && e.key === 'Escape' && !book.busy) void view(false);
}} />
<svelte:document onvisibilitychange={() => { if (!document.hidden) void book.current(); }} />

<section class="reply-root" class:rr-long={record || !current || book.problem} aria-busy={book.busy}>
  <header class="rr-bar">
    <a href="#/learn">
      <svg width="16" height="16" viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <path d="M13 2 5 10l8 8" stroke="currentColor" stroke-width="2"/>
      </svg> Learn
    </a>
    <h1>
      <button class="rr-menu" onclick={() => menu?.showModal()} aria-haspopup="dialog">
        {record ? 'Practice record' : 'Read the reply'}
        <svg width="14" height="14" viewBox="0 0 22 22" aria-hidden="true">
          <path d="M4 7l7 7 7-7" stroke="currentColor" stroke-width="2" fill="none"/>
        </svg>
      </button>
    </h1>
    {#if !book.problem}
      <button bind:this={toggle} aria-expanded={record} disabled={book.busy || book.mode === 'loading'}
        onclick={() => view(!record)}>{record ? 'Back' : 'Record'}</button>
    {/if}
  </header>
  {#if book.problem}
    <div class="rr-record" role="alert">
      {#if book.mode === 'unreadable'}
        <h2>We couldn’t read this record.</h2>
        <p>Your saved answers haven’t been replaced. You can practise without saving, or forget this record and start again.</p>
        {#if confirm}
          <p>Delete all saved practice answers in this browser?</p>
          <div class="rr-actions">
            <button onclick={() => confirm = false}>Cancel</button>
            <button disabled={book.busy} onclick={() => reset(false)}>Forget everything</button>
          </div>
        {:else}
          <button class="rr-link" onclick={() => confirm = true}>Forget this record</button>
        {/if}
      {:else}
        <h2>Check the saved record.</h2>
        <p>This tab can’t save changes. The record or pairing may have changed, or storage may be full. Reload to see what’s saved.</p>
        <button class="rr-link" onclick={loadRecord}>Reload record</button>
      {/if}
      <button class="rr-primary" disabled={book.busy} onclick={() => reset(true)}>Continue without saving</button>
    </div>
  {:else if book.mode === 'loading' || (!current && book.busy)}
    <p class="rr-record" role="status">Preparing the board…</p>
  {:else}
    {#if record}
      <Record {book} {pending} onclear={async () => {
        current = undefined;
        await next();
        await view(false);
      }}/>
    {/if}
    {#if current}
      <!-- Removing this answer drops its sketch, feedback and variations. Keep
           both public lines to explore without making it a new first attempt. -->
      {#key removed ? 'removed' : current.id}
        <Episode q={exercise(current.id)} {removed} {book} hidden={record}
          onnext={next} onrecord={() => view(true)} onpending={value => pending = value}/>
      {/key}
    {:else if !record}
      <div class="rr-record">
        <h2>You’ve seen every position.</h2>
        <p>Your first answers are in Record. You can review those answers or move on to another activity.</p>
        <a href="#/learn">Back to Learn</a>
      </div>
    {/if}
  {/if}
  <dialog class="rr-dialog rr-nav" aria-label="Main menu" bind:this={menu}>
    <span role="status" aria-label="Connection">{api.state === 'offline' ? 'Desktop offline' : 'Desktop connected'}</span>
    <nav aria-label="OpenChessCoach">
      <a href="#/">OpenChessCoach</a>
      <a href="#/board">Board</a>
      <a href="#/profile">Player Profile</a>
      <a href="#/settings">Settings</a>
    </nav>
    <form method="dialog"><button class="rr-primary">{record ? 'Back to record' : 'Back to practice'}</button></form>
  </dialog>
  {#if api.state === 'offline'}<span class="visually-hidden" role="status">Desktop offline. You can keep practising here.</span>{/if}
</section>
