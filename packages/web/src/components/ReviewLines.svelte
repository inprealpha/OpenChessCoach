<script lang="ts">
  // A saved line is for the mover. Read it from the Player's side, just as
  // the moment does, even when comparing the opponent's replies.
  import { playLine, SIDE_NAMES, type Side } from '@chess-coach/shared/chess';
  import type { Review } from '@chess-coach/shared/protocol';
  import { winningChancesFor } from '@chess-coach/shared/winning-chances';
  import { foldOpen, rememberFold } from '../lib/folds.ts';

  const id = $props.id();
  let { move, side, evals, onplay }: {
    move: Review['moves'][number];
    side: Side;
    evals: boolean;
    onplay: (uci: string, pointer: boolean) => void;
  } = $props();
  const [first, ...rest] = $derived(move.candidates);
</script>

{#snippet line(candidate: (typeof move.candidates)[number])}
  {@const chances = winningChancesFor(candidate.score, move.side, side)}
  {@const continuation = playLine(move.fenBefore, candidate.pv.slice(0, 6)).slice(1)}
  {@const reply = continuation.map((m) => m.san).join(' ')}
  <button type="button" onclick={(e) => onplay(candidate.uci, e.detail > 0)}
    aria-label={`Play ${candidate.san} from Engine lines, ${chances.short}`} aria-describedby={id + candidate.uci}>
    <strong>{chances.short}{#if evals} <small>{chances.evaluation}</small>{/if}</strong>
    <b>{candidate.san}</b>
    <span id={id + candidate.uci}>{reply}</span>
    <svg aria-hidden="true" viewBox="0 0 12 12" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6">
      <path d="M4 2l4 4-4 4" />
    </svg>
  </button>
{/snippet}

{#if first}
  <section aria-label="Engine lines" class="lines">
    <h3>Engine lines <span>{SIDE_NAMES[move.side]} to move</span></h3>
    {@render line(first)}
    {#if rest.length}
      <details open={foldOpen('review-lines', false)} ontoggle={(e) => rememberFold('review-lines', e.currentTarget.open)}>
        <summary>More lines <span>{rest.length === 1 ? '1 line' : rest.length + ' lines'}</span></summary>
        {#each rest as candidate (candidate.uci)}
          {@render line(candidate)}
        {/each}
      </details>
    {/if}
  </section>
{/if}

<style>
  .lines { border-block: var(--hair) solid var(--line); font-variant-numeric: tabular-nums; }
  h3, summary { font-size: 0.9rem; line-height: 2.5rem; font-weight: 600; margin: 0; }
  summary { cursor: pointer; color: var(--accent); border-top: var(--hair) solid var(--line); }
  h3 span, summary span { float: right; font-size: 0.8rem; }
  button {
    display: grid; align-items: baseline; gap: 0.5rem; grid-template-columns: auto minmax(3.3rem, auto) 1fr auto;
    text-align: left; width: 100%; min-height: 2.35rem; padding: 0.45rem 0;
    background: none; color: var(--text); border-radius: 0; border-top: var(--hair) solid var(--line); font-size: 0.9rem;
  }
  button:hover, button:focus-visible { background: var(--soft); }
  button > span { font-size: 0.825rem; }
  span, small { color: var(--muted); font-weight: 400; }
  strong { color: var(--accent); min-width: 2.7rem; }
  small { font-size: 0.75rem; display: block; }
  svg { align-self: center; color: var(--accent); }
  @media (pointer: coarse) { button, summary { min-height: var(--tap); } }
</style>
