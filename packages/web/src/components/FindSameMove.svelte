<script lang="ts">
  // Only a tap starts a search. The Review unmounts this button on a different board or
  // tab, so an old answer can't replace the new screen or queue more Engine work.
  import { onDestroy, tick } from 'svelte';
  import type { GradedMove } from '@chess-coach/shared/analysis';
  import type { Side } from '@chess-coach/shared/chess';
  import { checkSameMove, sameMoveCandidates, type SameMove } from '@chess-coach/shared/same-move';
  import { api } from '../lib/api.svelte.ts';
  import { reveal } from '../lib/reveal.ts';
  import StudyIcon from './StudyIcon.svelte';

  let { moves, side, onfound }: {
    moves: GradedMove[];
    side: Side;
    onfound: (comparison: SameMove | 'example') => void;
  } = $props();

  let phase = $state<'ready' | 'checking' | 'none' | 'failed'>('ready');
  let run = 0;
  let control = $state<HTMLButtonElement>();
  let message = $state<HTMLParagraphElement>();
  export function focus(): void {
    control?.focus({ preventScroll: true });
  }
  onDestroy(() => { run++; });

  async function find(): Promise<void> {
    if (phase === 'checking') {
      run++;
      phase = 'ready';
      return;
    }
    const id = ++run;
    phase = 'checking';
    try {
      const leads = sameMoveCandidates(moves, side);
      const pair = await checkSameMove(leads, (fen) => {
        if (run !== id) throw new Error('Stopped checking');
        return api.request('engine.analyse', { fen });
      });
      if (run !== id) return;
      if (pair) onfound(pair);
      else phase = 'none';
    } catch {
      if (run === id) phase = 'failed';
    }
    await tick();
    const pane = message?.closest<HTMLElement>('.record-tools, .panel-body');
    if (run === id && pane && message) reveal(pane, message, 'nearest');
  }
</script>

<button type="button" class="find-same-move" bind:this={control} onclick={find}
  title={phase === 'checking' ? 'Cancel the comparison' : 'Find a move that works after a different reply'}>
  {#if phase === 'checking'}
    Stop checking
  {:else}
    <StudyIcon name="decision" size={18} />
    Would you still play it?
    <StudyIcon name="right" size={16} />
  {/if}
</button>
{#if phase === 'checking'}
  <span role="status" class="visually-hidden">The Engine is comparing your moves…</span>
{:else if phase !== 'ready'}
  <p role="status" class="muted" bind:this={message}>
    {#if phase === 'none'}
      No clear comparison found. We looked for a move that works after a different reply.
    {:else}
      The Engine couldn’t check this game. Try again when your desktop is connected.
    {/if}
    <button type="button" class="link" onclick={() => onfound('example')}>Try the Learn example</button>
  </p>
{/if}

<style>
  .find-same-move {
    grid-column: 1 / -1; width: 100%; display: flex; align-items: center; justify-content: center; gap: 0.35rem;
    background: none; color: var(--accent); border-top: var(--hair) solid var(--line);
    min-height: var(--tap); border-radius: 0; padding: 0.4rem; outline-offset: -3px;
    font-size: inherit;
  }
  .find-same-move:first-child { border: 0; }
  .find-same-move:hover { background: var(--soft); }
  p { grid-column: 1 / -1; font-size: 0.825rem; margin: 0; padding: 0.6rem 0.75rem 0.2rem; background: var(--soft); }
  p button { display: block; min-height: var(--tap); color: var(--accent); text-decoration: underline; }
</style>
