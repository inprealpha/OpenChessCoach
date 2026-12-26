<script lang="ts">
  import Icon from '../score/Icon.svelte';

  let { onback }: { onback: () => void } = $props();
</script>

<button type="button" class="review-return" aria-label="Back to Review" onclick={onback}>
  <Icon name="left" size={19} /> Review
</button>

<style>
  .review-return {
    display: inline-flex; align-items: center; justify-content: start; flex: none;
    min-height: 44px; gap: 3px; padding: 0 6px 0 0; border: 0;
    background: none; color: var(--text); font-size: var(--type-15); font-weight: var(--weight-medium); letter-spacing: var(--space-tight);
  }
  .review-return:hover { background: var(--inset); }
  .review-return:focus-visible { outline-offset: -2px; }
</style>
