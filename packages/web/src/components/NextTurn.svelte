<script lang="ts">
  import type { Snippet } from 'svelte';
  import { numberedMoves } from '@chess-coach/shared/engine-lines';
  import type { NextTurnComparison } from '@chess-coach/shared/protocol';
  import { api } from '../lib/api.svelte.ts';

  let { startFen, moves, fen, ontry, children }: {
    startFen: string;
    moves: string[];
    fen: string;
    ontry: (moves: string[]) => void;
    children: Snippet;
  } = $props();

  type Feedback = NextTurnComparison | { kind: 'failed' } | { kind: 'checking'; message: string };
  let result = $state<Feedback | null>(null);

  export function showingComparison(): boolean {
    return result !== null;
  }

  async function compare(): Promise<void> {
    result = { kind: 'checking', message: 'Finding two sound moves on your desktop…' };
    try {
      result = await api.request('engine.nextTurn', { startFen, moves }, undefined, (done, total) => {
        result = { kind: 'checking', message: `Checking replies for line ${done + 1} of ${total}…` };
      });
    } catch {
      result = { kind: 'failed' };
    }
  }
</script>

{#if result}
  <section aria-label="Next turn">
    <p role="status">
      {#if result.kind === 'checking'}{result.message}
      {:else if result.kind === 'failed'}The comparison didn’t finish. Try again.
      {:else if result.kind === 'unavailable'}The move predictor isn’t ready on your desktop yet.
      {:else if result.kind === 'insufficient'}The Engine couldn’t confirm two sound lines to compare here.
      {:else if result.kind === 'ranked'}Both are sound. The first looks easier to follow up.
      {:else}Too close to call. Try either line.{/if}
    </p>
    {#if 'lines' in result}
      {#each result.lines as line, i (line.move)}
        {@const pair = [line.move, line.reply]}
        <button class="secondary line" type="button" onclick={() => ontry(pair)}>
          <strong>{numberedMoves(fen, pair).map((m) => m.label).join(' ')}</strong>
          <span>{result.kind === 'unclear' ? 'Try this line' : i === 0 ? 'Practical choice' : 'Practise this line'}</span>
        </button>
      {/each}
      <p class="muted">{result.sample ? 'Preview with sample moves. Pick a line to play on.' : 'Maia estimates the share of Best or Good moves.'}</p>
    {/if}
    {#if result.kind !== 'checking'}
      <button type="button" class="secondary" onclick={() => (result = null)}>Back to Engine lines</button>
    {/if}
  </section>
{:else}
  {#if api.state !== 'online'}
    <p class="muted" role="status">Connect to your desktop to compare lines.</p>
  {/if}
  {@render children()}
  {#if api.state === 'online'}
    <div class="compare">
      <button type="button" class="secondary" onclick={compare}>Compare next turns</button>
      <p class="muted">Takes a few seconds.</p>
    </div>
  {/if}
{/if}

<style>
  section { display: grid; gap: 0.3rem; justify-items: start; font-size: 0.9rem; }
  .compare { display: flex; flex-wrap: wrap; align-items: center; gap: 0.6rem; margin-top: 0.4rem; }
  .compare button { font-size: 0.85rem; }
  .line { width: 100%; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.25rem; }
  p { margin: 0; }
  .muted { font-size: 0.85rem; }
</style>
