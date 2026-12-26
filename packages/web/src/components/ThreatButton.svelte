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
    <svg class="t-icon" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M12 4l9 15.5H3z M12 10v4.5 M12 17.2v.3" /></svg>
    <span class="words-long">Show threat</span><span class="words-short">Threat</span>
  {/if}
</button>
<!-- Said on the button itself, so it takes no room beside it; announced here. -->
<span class="visually-hidden" role="status">{(active && active.detail) || ''}</span>

<style>
  /* "Threat", as in the sketches, where a phone's bar is short of room (app.css). */
  .words-short { display: none; }
  .finding { font-size: var(--type-13); line-height: 1.1; white-space: nowrap; }
  /* The icon stands in for the words in a phone's header line (app.css). */
  .t-icon { display: none; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
  .threat-button[aria-pressed='true'] {
    background: var(--arrow-threat);
    border-color: var(--arrow-threat);
    color: #fff;
    font-weight: var(--weight-strong);
  }
</style>
