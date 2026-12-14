<script lang="ts">
  import { layouts, widths, type DesktopLayout } from '../lib/desktop-layout.svelte.ts';

  let { display, name }: { display: DesktopLayout; name: string } = $props();
</script>

{#if display.wide}
  <div class="layouts" role="group" aria-label={name + ' layout'}>
    {#each layouts as mode (mode)}
      <button type="button" aria-pressed={display.layout === mode} onclick={() => display.pick(mode)}
        title={mode === 'Analysis' ? 'Show the detailed view' : 'Keep the board and one panel'}>
        <svg aria-hidden="true" viewBox="0 0 20 20" width="17" height="17" stroke="currentColor" stroke-width="1.6" fill="none">
          <rect x="1.5" y="3" width="17" height="14" rx="1.5" />
          <path d={mode === 'Analysis' ? 'M9 3v14m4.5-14v14' : 'M11 3v14'} />
        </svg>
        {mode}
      </button>
    {/each}
  </div>
  {#if display.analysis}
    <select aria-label="Panel size" value={display.width} onchange={(e) => display.resize(e.currentTarget.selectedIndex)}>
      {#each widths as size (size)}
        <option value={size}>{size === 'Balanced' ? size : 'Wider ' + size}</option>
      {/each}
    </select>
  {/if}
{/if}

<style>
  .layouts {
    display: inline-flex; align-items: stretch; padding: 0; border: 1px solid var(--line);
    background: var(--panel); border-radius: var(--control);
  }
  button, select {
    font-size: 0.825rem; padding-inline: 0.7rem; font-weight: 600; min-height: var(--tap);
  }
  button {
    display: inline-flex; gap: 0.4rem; align-items: center; background: none; color: var(--muted);
    padding-block: 0.35rem; border-radius: 6px; outline-offset: -3px;
  }
  button:hover { color: var(--accent); }
  button[aria-pressed='true'] { background: var(--soft); color: var(--accent); box-shadow: inset 0 0 0 3px var(--panel); }
  select { min-height: 44px; border-color: var(--line); }
</style>
