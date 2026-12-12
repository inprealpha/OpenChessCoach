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

  let pending = $state(false);
  let checking = $state('');
  let result = $state<NextTurnComparison | null>(null);
  let failed = $state(false);

  export function showingComparison(): boolean {
    return !!result && 'lines' in result;
  }

  async function compare(): Promise<void> {
    pending = true;
    checking = 'Finding two sound moves on your desktop…';
    failed = false;
    try {
      result = await api.request('engine.nextTurn', { startFen, moves }, undefined, (done, total) => {
        checking = `Checking replies for line ${done + 1} of ${total}…`;
      });
    } catch {
      failed = true;
    } finally {
      pending = false;
    }
  }
</script>

{#if result && 'lines' in result}
  <section aria-label="Next turn">
    <p role="status">{result.kind === 'ranked' ? 'Both are sound. The first looks easier to follow up.' : 'Too close to call. Try either line.'}</p>
    {#each result.lines as line, i (line.move)}
      {@const pair = [line.move, line.reply]}
      <button class="secondary line" type="button" onclick={() => ontry(pair)}>
        <strong>{numberedMoves(fen, pair).map((m) => m.label).join(' ')}</strong>
        <span>{result.kind === 'unclear' ? 'Try this line' : i === 0 ? 'Practical choice' : 'Practise this line'}</span>
      </button>
    {/each}
    <p class="muted">{result.sample ? 'Preview with sample moves. Pick a line to play on.' : 'Maia estimates how often a natural follow-up is Best or Good after strong and likely replies.'}</p>
    <button type="button" class="secondary" onclick={() => (result = null)}>Back to Engine lines</button>
  </section>
{:else}
  {@render children()}
  <div class="compare">
    <button type="button" class="secondary" disabled={pending || api.state !== 'online'} onclick={compare}>
      {pending ? 'Checking replies…' : 'Compare next turns'}
    </button>
    <p class="muted" role="status">
      {#if api.state !== 'online'}Connect to your desktop to compare lines.
      {:else if failed}The comparison didn’t finish. Try again.
      {:else if result?.kind === 'unavailable'}The move predictor isn’t ready on your desktop yet.
      {:else if result?.kind === 'insufficient'}The Engine couldn’t confirm two sound lines to compare here.
      {:else if pending}{checking}
      {:else}Which line looks easier? Takes a few seconds.{/if}
    </p>
  </div>
{/if}

<style>
  section { display: grid; gap: 0.3rem; justify-items: start; font-size: 0.9rem; }
  .compare { display: flex; flex-wrap: wrap; align-items: center; gap: 0.6rem; margin-top: 0.4rem; }
  .compare button { font-size: 0.85rem; }
  .line { width: 100%; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.25rem; }
  p { margin: 0; }
  .muted { font-size: 0.85rem; }
</style>
