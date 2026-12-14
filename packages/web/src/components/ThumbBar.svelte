<script lang="ts">
  // At the panel's foot when there's no Ask box. A short line, the current
  // stage or a game control can sit between the two sets of steps.
  import type { Snippet } from 'svelte';
  let { steps, children }: { steps: Snippet<['back' | 'on']>; children?: Snippet } = $props();
</script>

<div class="thumb-bar" class:split={!!children}>
  <div class="thumb-row">
    {@render steps('back')}
    {#if children}<div class="middle">{@render children()}</div>{/if}
    {@render steps('on')}
  </div>
</div>

<style>
  .split {
    container: controls / inline-size;
    flex: none;
    background: transparent;
    padding: 0.4375rem 0.75rem 0.5rem;
  }
  .split .thumb-row { gap: 0.25rem; }
  .middle { display: flex; flex: 1; min-width: 0; justify-content: center; align-items: center; }
  .split .thumb-row > :global(.step) {
    flex: none; min-width: var(--tap); min-height: var(--tap);
    background: var(--inset); border-radius: 0.8rem; padding: 0;
  }
  .split .thumb-row > :global(.step:active) { color: var(--primary-text); background: var(--primary); }
  @media (hover: hover) {
    .split .thumb-row > :global(.step:hover) { color: var(--primary-text); background: var(--primary); }
  }
  @media (max-width: 820px) {
    .split .thumb-row > :global(.step) { width: clamp(var(--tap), 15cqw, 3.5rem); }
  }
  @container controls (max-width: 285px) {
    .split .thumb-row { gap: 0; }
  }
</style>
