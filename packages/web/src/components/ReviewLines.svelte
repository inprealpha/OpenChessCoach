<script lang="ts">
  import { playLine, SIDE_NAMES, type Side } from '@chess-coach/shared/chess';
  import type { Review } from '@chess-coach/shared/protocol';
  import { winningChancesFor } from '@chess-coach/shared/winning-chances';

  // Saved candidate scores are for the mover. Show every row from the Player's
  // perspective, as on the moment and the graph, including on the opponent's turn.
  let { move, side, evals, onplay }: {
    move: Review['moves'][number];
    side: Side;
    evals: boolean;
    onplay: (uci: string) => void;
  } = $props();
</script>

{#if move.candidates.length}
  <section aria-label="Engine lines" class="lines">
    <h3>Engine lines <small>{SIDE_NAMES[move.side]} to move</small></h3>
    {#each move.candidates as candidate (candidate.uci)}
      {@const chances = winningChancesFor(candidate.score, move.side, side)}
      {@const continuation = playLine(move.fenBefore, candidate.pv.slice(0, 6)).slice(1)}
      <button type="button" onclick={() => onplay(candidate.uci)} aria-label={`Play ${candidate.san} from Engine lines, ${chances.short}`}>
        <strong>{chances.short}{#if evals} {chances.evaluation}{/if}</strong>
        <b>{candidate.san}</b>
        <span>{continuation.map((m) => m.san).join(' ')}</span>
      </button>
    {/each}
  </section>
{/if}

<style>
  .lines { margin-top: 0.8rem; border-top: 1px solid var(--line); font-variant-numeric: tabular-nums; }
  h3 { font-size: 1rem; margin: 0.65rem 0 0.35rem; display: flex; align-items: baseline; justify-content: space-between; }
  small, span { font-weight: 400; color: var(--muted); }
  button { display: flex; gap: 0.7rem; width: 100%; align-items: baseline; text-align: left; padding: 0.5rem 0.25rem; background: transparent; border-bottom: 1px solid var(--line); border-radius: 0; color: inherit; font-size: 0.9rem; }
  button:hover { background: var(--bg); }
  strong { color: var(--accent); min-width: 2.5rem; }
  b { min-width: 3.5rem; }
  span { font: 0.85rem/1.5 monospace; }
</style>
