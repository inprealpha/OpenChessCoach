<script lang="ts">
  // The first position is enough to recognise a Lesson. No continuation or hint appears here.
  import { SIDE_NAMES } from '@chess-coach/shared/chess';
  import { TRACK_NAMES, type CatalogueItem } from '@chess-coach/shared/content/course';
  import { loadLesson } from '../lib/content.ts';
  import Diagram from './Diagram.svelte';

  let { lesson }: { lesson: CatalogueItem } = $props();
</script>

{#await loadLesson(lesson.id) then data}
  {@const part = data?.parts[0]}
  {#if part}
    <figure>
      <Diagram fen={part.fen} orientation={part.side}
        label={`${lesson.name} with ${SIDE_NAMES[part.side]} at the bottom`} />
      <figcaption><strong>{SIDE_NAMES[part.side]} to move</strong> {TRACK_NAMES[lesson.track].name}</figcaption>
    </figure>
  {/if}
{:catch}
  <!-- A preview can be unavailable while offline. The links must still work. -->
{/await}

<style>
  figure { margin: 0; }
  figcaption {
    display: flex; align-items: baseline; flex-wrap: wrap; justify-content: space-between; gap: 0.25rem;
    padding-block: 0.32rem 0.6rem; font-size: 0.875rem; color: var(--muted);
  }
  strong { color: var(--text); font-weight: 650; }
</style>
