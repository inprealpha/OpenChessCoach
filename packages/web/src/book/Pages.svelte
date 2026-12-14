<script lang="ts">
  import Icon from '../components/StudyIcon.svelte';
  import { examples } from './decision.ts';

  let { index, gameId, compact = false }: { index: number; gameId?: number; compact?: boolean } = $props();
  const at = (offset: number) => examples[(index + offset + examples.length) % examples.length]!.name;
</script>

<div class="pages" class:compact>
  {#if gameId}
    <a href={`#/review/${gameId}`} class="back"><span><Icon name="arrow" size={18} /></span> Review</a>
  {:else}
    {#if !compact}<strong>Example {index + 1} of {examples.length}</strong>{/if}
    <a href={'#/book/' + at(-1)} aria-label="Previous example" class="previous"><Icon name="right" size={21} /></a>
    {#if compact}<span>{index + 1}/{examples.length}</span>{/if}
    <a href={'#/book/' + at(1)} aria-label="Next example"><Icon name="right" size={21} /></a>
  {/if}
</div>

<style>
  .pages, a { display: flex; align-items: center; color: var(--text); font-weight: 720; }
  .pages { gap: 0.25rem; font-size: 1.1rem; height: 100%; letter-spacing: -0.04em; }
  .compact { gap: 0; font-size: 0.9375rem; letter-spacing: -0.02em; }
  strong { font-weight: inherit; margin-right: auto; }
  a { min-height: var(--tap); min-width: var(--tap); justify-content: center; text-decoration: none; }
  a:last-child:not(.back) { margin-right: -0.62rem; }
  a:hover { color: var(--accent); }
  .previous :global(svg), .back span { transform: rotate(180deg); }
  .back { gap: 0.375rem; }
  .back span { display: flex; }
</style>
