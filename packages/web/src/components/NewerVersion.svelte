<script lang="ts">
  // Says that a newer version is out, with the line that updates the desktop (issue 428).
  import { api } from '../lib/api.svelte.ts';
  import { onPhoneOrTablet } from '../lib/this-device.ts';
  import CopyLine from './CopyLine.svelte';
</script>

{#if api.newer}
  <section aria-labelledby="newer-title">
    <h2 id="newer-title">Version {api.newer.version} is out</h2>
    {#if onPhoneOrTablet}
      <p>Open the main menu on your desktop to update.</p>
    {:else}
      <p>To update, paste this line in {api.newer.where} on your desktop. Your games stay.</p>
      <CopyLine text={api.newer.line} label="Copy the line" />
    {/if}
  </section>
{/if}

<style>
  section { border-top: 1px solid var(--line); padding: 14px 0; font-size: var(--type-14); line-height: 1.35; max-width: 45rem; }
  h2 { font-size: var(--type-16); font-weight: var(--weight-bold); letter-spacing: var(--space-tight); margin: 0 0 4px; }
  p { margin: 0; }
</style>
