<script lang="ts">
  // Only a tap starts a search. The Review unmounts this button on a different board or
  // tab, so an old answer can't replace the new screen or queue more Engine work.
  import { onDestroy } from 'svelte';
  import type { GradedMove } from '@chess-coach/shared/analysis';
  import type { Side } from '@chess-coach/shared/chess';
  import { checkSameMove, sameMoveCandidates, type SameMove } from '@chess-coach/shared/same-move';
  import { api } from '../lib/api.svelte.ts';

  let { moves, side, onfound }: {
    moves: GradedMove[];
    side: Side;
    onfound: (comparison: SameMove | 'example') => void;
  } = $props();

  let state = $state<'ready' | 'checking' | 'none' | 'failed'>('ready');
  let run = 0;
  onDestroy(() => { run++; });

  async function find(): Promise<void> {
    if (state === 'checking') return;
    const id = ++run;
    state = 'checking';
    try {
      const leads = sameMoveCandidates(moves, side);
      const pair = await checkSameMove(leads, (fen) => {
        if (run !== id) throw new Error('Stopped checking');
        return api.request('engine.analyse', { fen });
      });
      if (run !== id) return;
      if (pair) onfound(pair);
      else state = 'none';
    } catch {
      if (run === id) state = 'failed';
    }
  }
</script>

{#if state === 'checking'}
  <button type="button" class="secondary" onclick={() => { run++; state = 'ready'; }}>Stop checking</button>
  <span role="status" class="muted">The Engine is comparing your moves…</span>
{:else}
  <button type="button" class="secondary find-same-move" title="Find a move that works after a different reply" onclick={find}>Would you still play it?</button>
  {#if state !== 'ready'}
    <p role="status" class="muted">
      {#if state === 'none'}
        No clear comparison found. We looked for a move that works after a different reply.
      {:else}
        The Engine couldn’t check this game. Try again when your desktop is connected.
      {/if}
      <button type="button" class="secondary" onclick={() => onfound('example')}>Try the Learn example</button>
    </p>
  {/if}
{/if}

<style>
  [role='status'] { font-size: 0.9em; margin: 0; }
  p button { display: block; margin-top: 0.4rem; }
  @media (max-width: 420px) { button { padding-inline: 0.65rem; } }
</style>
