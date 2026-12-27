<script lang="ts">
  // One quiet line where the Coach's words will be. The Review is readable without them.
  import { api } from '../lib/api.svelte.ts';

  let { state, about, onretry }: { state?: 'writing' | 'failed'; about: string; onretry: () => void } = $props();
</script>

{#if state === 'writing'}
  <p class="muted">The Coach is writing about {about}…</p>
{:else if state === 'failed' && api.coachReady && api.state === 'online'}
  <p class="muted">The Coach couldn’t write about {about}. <button type="button" class="link" onclick={onretry}>Ask again</button></p>
{/if}

<style>
  p { margin: 0; line-height: 1.45; }
  .link { padding: 0; border: 0; background: none; font: inherit; color: var(--accent); text-decoration: underline; }
</style>
