<script lang="ts">
  // Only the moves already played before the exercise. No continuation,
  // move grades or reference to the solution.
  import { moveNumberOf, turnOf, type PlayedMove } from '@chess-coach/shared/chess';

  let { moves }: { moves: readonly PlayedMove[] } = $props();
  const recent = $derived(moves.slice(-8));
</script>

{#if recent.length}
  <section aria-label="Recent moves">
    <h3>Recent moves</h3>
    <ol>
      {#each recent as move, i (i)}
        {@const side = turnOf(move.fenBefore)}
        <li class:black={side === 'black'}>
          {#if side === 'white' || i === 0}
            <small>{moveNumberOf(move.fenBefore)}{side === 'white' ? '.' : '…'}</small>
          {/if}
          {move.san}
        </li>
      {/each}
    </ol>
  </section>
{/if}

<style>
  section { margin-top: auto; }
  h3 { margin: 0 0 0.45rem; font-size: 0.8rem; color: var(--muted); }
  ol {
    display: grid; grid-template-columns: 1fr 1fr; padding: 0; list-style: none; margin: 0;
    font-variant-numeric: tabular-nums; font-size: 0.85rem;
  }
  li { display: flex; align-items: baseline; padding: 0.5rem; border-top: var(--hair) solid var(--line); font-weight: 600; }
  li.black { grid-column: 2; }
  small { color: var(--muted); min-width: 2.25rem; font-weight: 400; font-size: 0.825rem; }
  @media (max-width: 820px), (max-height: 620px) { section { display: none; } }
</style>
