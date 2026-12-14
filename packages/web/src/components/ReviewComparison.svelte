<script lang="ts">
  // Keep the side fixed across both rows even when the board is flipped.
  import { moveLabel, SIDE_NAMES, type PlayedMove } from '@chess-coach/shared/chess';
  import type { WinningChances } from '@chess-coach/shared/winning-chances';

  let { played, response, after, best, reply, estimate, stacked = false }: {
    played: PlayedMove;
    response?: PlayedMove;
    after: WinningChances;
    best: PlayedMove;
    reply?: PlayedMove;
    estimate: WinningChances;
    stacked?: boolean;
  } = $props();
  const side = $derived(SIDE_NAMES[after.side]);
</script>

{#snippet comparison(label: string, move: PlayedMove, next: PlayedMove | undefined, chances: WinningChances)}
  <div class="entry" class:played={label === 'Played'}>
    <strong>{label}</strong>
    <span class="move">{stacked ? move.san : moveLabel(move.fenBefore, move.san)}</span>
    <span class="reply">{next?.san ?? '—'}</span>
    <span class="score" title={chances.text}>
      {#if chances.mate}{chances.short}
      {:else}
        <span class="number">{#if !stacked}<span class="side">{side}&nbsp;</span>{/if}{chances.short}</span>
        <span class="track" aria-hidden="true"><span style:width={chances.percent + '%'}></span></span>
      {/if}
    </span>
  </div>
{/snippet}

<section class:stacked class="comparison" aria-label={side + '’s winning chances after each move'}>
  {#if stacked}<h3>{side} chances</h3>
  {:else}
    <div class="heading" aria-hidden="true"><span></span><span>Move</span><span class="reply">Reply</span><span>{side}</span></div>
  {/if}
  {@render comparison('Played', played, response, after)}
  {@render comparison('Best', best, reply, estimate)}
</section>

<style>
  .comparison { border-block: 1px solid var(--text); font-variant-numeric: tabular-nums; }
  .heading, .entry {
    display: grid; grid-template-columns: 16% 23% 19% 1fr; gap: 0.2rem; align-items: center;
    padding-inline: 0.6rem; font-size: 1rem; min-height: 2.65rem; line-height: 1.2;
  }
  .heading { font-size: 0.875rem; color: var(--muted); font-weight: 600; min-height: 1.85rem; border-bottom: 1px solid var(--text); }
  .entry + .entry { border-top: 1px solid var(--line); }
  .move, .score { font-weight: 650; }
  .score { display: flex; align-items: center; gap: 0.7rem; }
  .number { flex: none; min-width: 2.4em; }
  .side { display: none; }
  .track { flex: 1 1 auto; background: color-mix(in srgb, var(--text) 16%, var(--bg)); height: 0.62rem; }
  .track > span { display: block; height: 100%; background: var(--accent); }
  .played .track > span { background: var(--branch); }
  @media (max-width: 820px), (max-height: 559px) {
    .comparison { margin-top: 0.3rem; border-bottom-color: var(--line); }
    .heading, .reply { display: none; }
    .entry {
      grid-template-columns: 20% 29% 1fr; font-size: 0.925rem; min-height: 1.4rem;
      padding-inline: 0.5rem 0.3rem;
    }
    .score { gap: 0.45rem; }
    .side { display: inline; margin-right: 0.1rem; }
    .move { font-weight: 550; }
  }
  @container (max-width: 25rem) {
    .entry, .heading { font-size: 0.875rem; }
  }
  @container (max-width: 19rem) {
    .entry { padding-inline: 0.15rem; font-size: 0.825rem; }
  }
  /* At large text sizes keep the player and the value. The bar is redundant. */
  @container (max-width: 16rem) {
    .entry { grid-template-columns: 3.5em 1fr auto; font-size: 0.8rem; padding-inline: 0; }
    .track { display: none; }
  }
  @container (max-width: 13rem) {
    .entry { font-size: 0.7rem; gap: 0.12rem; }
  }
  .stacked { border: none; }
  .stacked h3 { font-size: 0.925rem; margin: 0; border-bottom: 1px solid var(--text); padding-bottom: 0.35rem; }
  .stacked .entry { display: flex; flex-direction: column; align-items: stretch; padding: 0.4rem 0; }
  .stacked .entry strong { font-weight: 500; }
  .stacked .entry .move { font-weight: 700; font-size: 1.125rem; }
  .stacked .reply { display: none; }
  @container (max-width: 6.75rem) {
    .stacked h3 { font-size: 0.8rem; }
    .stacked .entry { padding: 0.15rem 0; }
    .stacked .entry .move { font-size: 0.925rem; }
  }
</style>
