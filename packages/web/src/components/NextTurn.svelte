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
  let backPoint: { x: number; y: number } | null = null;

  function back(e: MouseEvent): void {
    backPoint = { x: e.clientX, y: e.clientY };
    result = null;
  }

  function checkMovement(e: PointerEvent): void {
    // WebKit replays a mouse move at Back's coordinates when a line replaces it.
    if (backPoint && e.clientX === backPoint.x && e.clientY === backPoint.y) e.stopPropagation();
    else backPoint = null;
  }

  export function showingComparison(): boolean {
    return result !== null;
  }

  async function compare(): Promise<void> {
    result = { kind: 'checking', message: 'Finding two moves…' };
    try {
      result = await api.request('engine.nextTurn', { startFen, moves }, undefined, (done, total) => {
        result = { kind: 'checking', message: `Checking move ${done + 1} of ${total}…` };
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
      {:else if result.kind === 'failed'}Couldn’t compare moves. Try again.
      {:else if result.kind === 'unavailable'}Move predictions aren’t ready yet.
      {:else if result.kind === 'insufficient'}Couldn’t find two good moves to compare.
      {:else if result.kind === 'repetition'}
        {result.at === 'board' ? 'Draw. This position has come up three times.' : 'One line can end in a draw by repetition.'}
      {:else if result.kind === 'ranked'}{result.sample ? 'Preview with sample moves' : `Estimate for ${result.rating} Lichess blitz`}
      {:else}Too close to call. Try either line.{/if}
    </p>
    {#if 'lines' in result}
      {#each result.lines as line, i (line.move)}
        {@const pair = [line.move, line.reply]}
        <button class="secondary line" type="button" onclick={() => ontry(pair)}>
          <strong>{numberedMoves(fen, pair).map((m) => m.label).join(' ')}</strong>
          {#if result.kind === 'ranked'}<span>{i === 0 ? 'Easier next move' : 'For practice'}</span>{/if}
        </button>
      {/each}
      {#if result.sample && result.kind === 'unclear'}<p class="muted">Preview with sample moves</p>{/if}
    {/if}
    {#if result.kind !== 'checking'}
      <button type="button" class="secondary" onclick={back}>Back to Engine lines</button>
    {/if}
  </section>
{:else}
  {#if api.state !== 'online'}
    <p class="muted" role="status">Connect to your desktop to compare moves.</p>
  {/if}
  <div role="presentation" onpointermovecapture={checkMovement} onpointerleave={() => (backPoint = null)}>
    {@render children()}
  </div>
  {#if api.state === 'online'}
    <button type="button" class="secondary compare" onclick={compare}>Compare next turns</button>
  {/if}
{/if}

<style>
  section { display: grid; gap: 0.3rem; justify-items: start; font-size: 0.9rem; }
  .compare { margin-top: 0.4rem; font-size: 0.85rem; }
  .line { width: 100%; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.25rem; }
  p { margin: 0; }
  .muted { font-size: 0.85rem; }
</style>
