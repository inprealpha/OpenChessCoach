<script lang="ts">
  // The choice follows the device. The side and time depend on the position shown.
  import { threatSetting, type ThreatView } from '../lib/threat.svelte.ts';

  let { view }: { view?: ThreatView } = $props();
  const active = $derived(threatSetting.on && view?.finding);

  $effect(() => {
    void threatSetting.load();
  });
</script>

<button
  type="button"
  class="secondary threat-button"
  aria-pressed={threatSetting.on}
  aria-label="Show threat"
  title={(active && active.detail) || 'Show what the other side could do after a pass'}
  onclick={() => threatSetting.toggle()}
>
  {#if active}
    <span class="finding">{active.label}{#if active.threat}<br />{active.threat.san}{:else if active.none}<br />No threat{/if}</span>
  {:else}
    Threat
  {/if}
</button>
<!-- Said on the button itself, so it takes no room beside it; announced here. -->
<span class="visually-hidden" role="status">{(active && active.detail) || ''}</span>

<style>
  /* Its two lines make the button no taller than its name does, or the header grows and pushes the board down. */
  .finding { display: block; margin-block: -0.6rem; font-size: var(--type-13); line-height: 1.1; white-space: nowrap; }
  .threat-button[aria-pressed='true'] {
    background: var(--arrow-threat);
    border-color: var(--arrow-threat);
    color: #fff;
    font-weight: var(--weight-strong);
  }
</style>
