<script lang="ts">
  // The free Board already analyses the position. The Moves tab lets a
  // player compare first moves, while Lines can step through every reply.
  import type { Analysis } from '@chess-coach/shared/engine';
  import { SIDE_NAMES, turnOf } from '@chess-coach/shared/chess';
  import { engineLineView } from '@chess-coach/shared/engine-lines';
  import { profile } from '../lib/profile.svelte.ts';
  import StudyIcon from './StudyIcon.svelte';

  const id = $props.id();
  let { analysis, fen, onplay, onlines }: {
    analysis: Analysis | null;
    fen: string;
    onplay: (uci: string, pointer: boolean) => void;
    onlines: () => void;
  } = $props();

  const views = $derived(analysis?.fen === fen ? analysis.lines.map((l) => engineLineView(fen, l)) : null);
</script>

<section class="choices" aria-label="Candidate moves">
  <header>
    <h2>Moves for {SIDE_NAMES[turnOf(fen)]}</h2>
    {#if views && analysis}<span>Depth {analysis.depth}</span>{/if}
  </header>
  {#if !views}
    <p class="muted">The Engine is thinking…</p>
  {:else if !views.length}
    <p class="muted">The game is over in this position.</p>
  {:else}
    <p class="note">White’s winning chances after each move</p>
    {#each views as view, i (i)}
      {@const [move, ...reply] = view.moves}
      {@const continuation = reply.map((m) => m.label).join(' ')}
      {#if move}
        <button type="button" class="candidate" onclick={(e) => onplay(move.uci, e.detail > 0)}
          aria-label={`Play ${move.label}, ${view.chances.text}`} aria-describedby={id + move.uci}>
          <strong>{move.label}</strong>
          <span class="percent">{view.chances.short}{#if profile.showsEvaluations} <small>{view.chances.evaluation}</small>{/if}</span>
          <small class="reply" id={id + move.uci}>{continuation}</small>
          <StudyIcon name="right" size={17} />
        </button>
      {/if}
    {/each}
    <button type="button" class="link" onclick={onlines}>Step through Engine lines <StudyIcon name="arrow" size={16} /></button>
  {/if}
</section>

<style>
  .choices { font-variant-numeric: tabular-nums; }
  header { display: flex; align-items: baseline; justify-content: space-between; gap: 0.5rem; flex-wrap: wrap; }
  h2 { margin: 0; font: bold 1.55rem/1.2 var(--title); letter-spacing: -0.015em; }
  .note, header span, small { font-size: 0.825rem; font-weight: 400; color: var(--muted); }
  .note { margin: 0.2rem 0 0.75rem; }
  .candidate {
    display: grid; grid-template-columns: 1fr auto auto; text-align: left;
    gap: 0.25rem 0.8rem; align-items: center;
    width: 100%; min-height: var(--tap); padding: 0.7rem 0.35rem;
    background: none; color: var(--text); border-radius: 0; border-top: var(--hair) solid var(--line);
    font-size: 0.9rem;
  }
  .candidate:hover, .candidate:focus-visible { background: var(--soft); }
  .reply { grid-column: 1 / 3; }
  .reply:empty { display: none; }
  .percent small { display: inline-block; min-width: 3rem; text-align: right; }
  .candidate :global(svg) { grid-area: 1 / 3 / 3 / 4; color: var(--accent); }
  .candidate:first-of-type, .link { color: var(--accent); }
  .link {
    display: flex; align-items: center; justify-content: space-between; min-height: var(--tap);
    background: none; border-radius: 0; font-size: 0.825rem; width: 100%; padding-inline: 0.35rem;
    border-top: var(--hair) solid var(--line);
  }
  .link:hover { background: var(--soft); }
</style>
