<script lang="ts">
  // What the Coach knows of the Player besides their games: what they say is so about them, and what the two talked
  // about. The one place to see it, put it right and have it forgotten. What it counts in their games stands above.
  import { tick } from 'svelte';
  import type { Settings, Talk } from '@chess-coach/shared/protocol';
  import { api, ApiError, isOffline } from '../lib/api.svelte.ts';
  import { talkBoard } from '../lib/talk-board.svelte.ts';
  import { landIfLost } from '../lib/screen-focus.ts';
  import type { CoachThread } from '../lib/coach.svelte.ts';
  import ConfirmDialog from './ConfirmDialog.svelte';
  import OwnLines from './OwnLines.svelte';

  /** `thread`: the conversation on this page, which the Coach forgets with the rest. */
  let { thread }: { thread: CoachThread } = $props();

  let talks = $state.raw<Talk[]>();
  let settings = $state.raw<Settings>();
  let problem = $state('');
  let confirming = $state(false);
  let heading = $state<HTMLElement>();

  const kept = $derived(thread.entries.filter(({ offer }) => offer?.state === 'kept').length);
  $effect(() => {
    void kept;
    // An answer that has just come in is remembered as well, and what the Player had it keep.
    if (api.state !== 'online' || thread.busy) return;
    void Promise.all([api.request('coach.remembered', {}), api.request('settings.get', {})]).then(([r, s]) => {
      talks = r.talks;
      settings = s;
    }, (err) => { if (!isOffline(err)) problem = 'Your desktop couldn’t show this. Open the Player Profile again to retry.'; });
  });

  /** The newest are in view: they are what the Coach is reminded of first. */
  const SHOWN = 3;
  const day = (at: string) => new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

  async function attempt(change: () => Promise<void>): Promise<boolean> {
    problem = '';
    try {
      await change();
      return true;
    } catch (err) {
      problem = err instanceof ApiError ? err.message : 'Could not save.';
      return false;
    }
  }
  /** The heading, or the page's once the last line has gone and this with it. */
  async function land(): Promise<void> {
    await tick();
    if (heading) heading.focus({ preventScroll: true });
    else await landIfLost();
  }
  async function keep(corrections: string[]): Promise<boolean> {
    const kept = await attempt(async () => { settings = await api.request('settings.update', { corrections }); });
    if (!corrections.length) await land();
    return kept;
  }

  async function forget(gone: readonly Talk[], id: number | 'all'): Promise<void> {
    await attempt(async () => {
      ({ talks } = await api.request('coach.forget', { talk: id }));
      for (const { said } of gone) {
        // “Another one” under its board would go on from what is forgotten.
        if (thread.forget(said).some((e) => e.board)) talkBoard.close();
      }
    });
    // Not before: the button to forget them would come back for a moment.
    confirming = false;
    await land();
  }

  export function show(): void {
    heading?.scrollIntoView({ block: 'start' });
    heading?.focus({ preventScroll: true });
  }
</script>

{#snippet list(of: readonly Talk[])}
  <ul>
    {#each of as talk (talk.id)}
      <li>
        <div>
          <p class="muted">{day(talk.at)}{talk.about ? `, about ${talk.about}` : ''}</p>
          <p>“{talk.said}”</p>
          <!-- Folded: the newest answer stands in full a little above. -->
          {#if talk.answer}<details><summary>What the Coach said</summary><p class="muted">{talk.answer}</p></details>{/if}
        </div>
        <button type="button" class="secondary" aria-label="Forget “{talk.said}”" disabled={api.state !== 'online' || thread.busy} onclick={() => forget([talk], talk.id)}>Forget</button>
      </li>
    {/each}
  </ul>
{/snippet}

<!-- Nothing yet, nothing here: whoever wants to tell the Coach something says it in the conversation, which offers to keep it. -->
{#if settings && talks && (talks.length || settings.corrections.length)}
  <section aria-label="What the Coach remembers">
    <h2 tabindex="-1" bind:this={heading}>What the Coach remembers</h2>
    <p class="muted">Did it get you wrong, or should it know something? Say how it is, and it goes by that when you ask about your play.</p>
    <OwnLines lines={settings.corrections} label="What the Coach should know about you" placeholder="Such as: I resign when I have to go" {keep} {heading} disabled={api.state !== 'online'} />
    <p class="muted">The numbers on this page come from your games alone. To leave a game out, delete it under <a href="#/games">Games</a>.</p>
    {#if settings.wishes.length}<p class="muted">How you asked to be taught is in <a href="#/settings">Settings</a>.</p>{/if}
    {#if talks.length}
      <h3>What you talked about</h3>
      {@render list(talks.slice(0, SHOWN))}
      {#if talks.length > SHOWN}
        <details>
          <summary>{talks.length - SHOWN} older</summary>
          {@render list(talks.slice(SHOWN))}
        </details>
      {/if}
      {#if confirming}
        <ConfirmDialog id="forget" title="Forget all you talked about?" detail="It can’t be brought back. What you told the Coach above stays." keepLabel="Keep it" confirmLabel="Forget all" onkeep={() => (confirming = false)} onconfirm={() => forget(talks ?? [], 'all')} />
      {:else if talks.length > 1}
        <button type="button" class="secondary all" disabled={api.state !== 'online' || thread.busy} onclick={() => (confirming = true)}>Forget all {talks.length}</button>
      {/if}
    {/if}
    {#if problem}<p class="error" role="alert">{problem}</p>{/if}
  </section>
{/if}

<style>
  h2 { scroll-margin-top: calc(var(--tap) + 18px); }
  h3 { margin: 18px 0 0; font: 500 var(--type-12) var(--mono); color: var(--muted); letter-spacing: var(--space-wide); text-transform: uppercase; }
  p { margin: 10px 0 0; font-size: var(--type-15); }
  .muted { font-size: var(--type-14); line-height: 1.4; }
  ul { margin: 0; padding: 0; list-style: none; }
  li { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; padding: 10px 0; border-bottom: 1px solid var(--line); }
  li div { min-width: 0; overflow-wrap: anywhere; }
  li p { margin: 0 0 2px; line-height: 1.4; }
  li summary { margin-bottom: -10px; }
  li details[open] summary { margin-bottom: 0; }
  li button { flex: none; margin: 0; }
  a { font-weight: var(--weight-strong); color: var(--accent); }
  summary { display: flex; align-items: center; min-height: var(--tap); font-size: var(--type-14); font-weight: var(--weight-strong); color: var(--accent); cursor: pointer; }
  .all { margin-top: 12px; }
</style>
