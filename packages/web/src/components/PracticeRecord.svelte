<script lang="ts">
  import type { PracticeRecord } from '@chess-coach/shared/protocol';

  let { record }: { record: PracticeRecord } = $props();
</script>

<details>
  <summary>My Second look record <span class="muted">· {record.considered} with a reply, {record.later} later</span></summary>
  <h3>Before and after a reply</h3>
  {#if record.considered}
    <p>You changed your move {record.changed} {record.changed === 1 ? 'time' : 'times'} in {record.considered} {record.considered === 1 ? 'turn' : 'turns'}.</p>
    {#if record.changed}
      <p>Of those changes, {record.improved} moved into Best or Good, {record.worsened} moved out and {record.changed - record.improved - record.worsened} stayed on the same side of that line.</p>
    {/if}
  {:else}
    <p>No turns with a reply yet.</p>
  {/if}
  {#if record.uncertain}
    <p>Left out because the Engine’s two searches disagreed on {record.uncertain} {record.uncertain === 1 ? 'turn' : 'turns'}.</p>
  {/if}
  <h3>First tries on a later day</h3>
  {#if record.later}
    <p>{record.laterSound} of {record.later} earned Best or Good without a reply prompt.</p>
  {:else}
    <p>No later tries yet.</p>
  {/if}
  <p class="muted">After a day, try a similar turn in a different game when one is available. These counts describe different positions. The sample game stays out.</p>
</details>

<style>
  details { border-top: var(--hair) solid var(--line); }
  summary { color: var(--accent); min-height: var(--tap); cursor: pointer; padding-block: 0.8rem; font-weight: 600; }
  summary span { font-weight: 400; font-size: 0.9rem; }
  h3 { font: bold 1.15rem/1.2 var(--title); margin: 0.4rem 0; }
  p { font-size: 0.92rem; margin: 0 0 0.5rem; }
</style>
