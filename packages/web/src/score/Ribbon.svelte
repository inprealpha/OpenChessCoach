<script lang="ts">
  import { arrangeStrip } from './strip.ts';
  import { moveLabel, moveNumberOf, turnOf } from '@chess-coach/shared/chess';
  import type { Review } from '@chess-coach/shared/protocol';
  import { notation, type ScoreMove } from './score.ts';
  import Icon from './Icon.svelte';

  let { review, moves, through, current, shownIndex, onstep, onpick }: {
    review: Review; moves: ScoreMove[]; through?: number; current: number; shownIndex: number; onstep: (step: 'previous' | 'next') => void; onpick: (ply: number) => void;
  } = $props();
  let ribbon = $state<HTMLElement>();
  $effect(() => {
    if (ribbon) return arrangeStrip(ribbon, `[data-ply="${current}"]`, true);
  });

  // A dot travels with the move it selects. The track and labels have
  // the same scale and the same hit areas, even on short screens.
  const moments = $derived(new Set(review.moments.map(m => m.ply)));
  const position = $derived(current > shownIndex ? 'Before' : 'After');
</script>

<nav aria-label="Game moves" class="ribbon">
  <button type="button" aria-label="Previous move" class="arrow" disabled={shownIndex === 0} onclick={() => onstep('previous')}><Icon name="left" size={20} /></button>
  <div class="window">
    <div class="moves" bind:this={ribbon}>
      <button type="button" data-ply="0" tabindex={current === 0 ? 0 : -1} aria-current={current === 0 ? 'step' : undefined} onclick={() => onpick(0)}><span>Start</span></button>
      {#each moves.slice(0, through) as move (move.ply)}
        {@const active = current === move.ply}
        <button type="button" aria-label={`Move ${moveLabel(move.fenBefore, move.san)}${move.grade ? `, ${move.grade}` : ''}${active ? `, ${position} this move` : ''}`}
          aria-current={active ? 'step' : undefined} class:moment={moments.has(move.ply)} data-ply={move.ply} tabindex={active ? 0 : -1} onclick={() => onpick(move.ply)}>
          <span>{#if active}<small>{position}</small>&nbsp;{/if}{#if active || turnOf(move.fenBefore) === 'white' || move.ply === 1}{moveNumberOf(move.fenBefore)}{turnOf(move.fenBefore) === 'white' ? '. ' : '… '}{/if}{move.san}{notation(move.grade)}</span>
        </button>
      {/each}
    </div>
  </div>
  <button type="button" aria-label="Next move" class="arrow" disabled={shownIndex === moves.length} onclick={() => onstep('next')}><Icon name="right" size={20} /></button>
</nav>
<style>
  .ribbon { --track: calc(10px + var(--room) * .06); display: grid; grid-template-columns: 44px minmax(0, 1fr) 44px; height: var(--ribbon); box-shadow: inset 0 1px var(--line); }
  .window { position: relative; min-width: 0; }
  .moves button:global([data-cut]):not(:focus-visible) { pointer-events: none; }
  .moves button:global([data-cut]):not(:focus-visible) span,
  .moves button:global([data-cut]):not(:focus-visible)::after { opacity: 0; }
  .moves { display: flex; overflow-x: auto; align-items: stretch; scrollbar-width: none; height: 100%; position: relative; overscroll-behavior-x: contain; }
  button { display: flex; align-items: center; justify-content: center; color: var(--text); background: none; white-space: nowrap; padding: 0; }
  .moves button { font-variant-numeric: proportional-nums; position: relative; flex: none; font-size: var(--ribbon-size); padding-bottom: calc(12px + var(--room) * .034); font-weight: var(--weight-medium); letter-spacing: var(--space-tight); line-height: 1.16; min-width: 44px; }
  .moves button span { padding: 3px 2px; border-radius: var(--round-chip); }
  .moves button[aria-current] span { padding-inline: 4px; background: color-mix(in srgb, var(--text) 13%, transparent); font-weight: var(--weight-bold); }
  small { font-size: var(--type-12); font-weight: var(--weight-medium); }
  .moves button:focus-visible { outline-offset: -2px; }
  .moves button::before { content: ''; position: absolute; bottom: var(--track); height: 1px; left: 0; right: 0; background: var(--line); }
  .moves button:first-child::before { left: 50%; }
  .moves button:last-child::before { right: 50%; }
  .moment::after, button[aria-current]::after { content: ''; position: absolute; width: 7px; height: 7px; bottom: calc(var(--track) - 3px); left: 50%; transform: translateX(-50%); border-radius: 50%; background: var(--line); }
  button[aria-current]::after { width: 8px; height: 8px; bottom: calc(var(--track) - 3.5px); background: var(--text); }
</style>
