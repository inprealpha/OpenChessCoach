<script lang="ts">
  // Under what the Player has just answered, when that was the next step of the plan they keep: practice has no end of its
  // own, and two of two who followed a plan only saw on the main menu that they had done the step.
  import { onDestroy } from 'svelte';
  import { keptPlan } from '../lib/plan.svelte.ts';
  /** Practice goes on after it, so it stands in the line of the verdict: under the reasons it was below the edge, unseen. Told of the next step there, they would stop at the first of five. */
  let { beside = false }: { beside?: boolean } = $props();
  onDestroy(() => (keptPlan.justDone = undefined));
  const done = $derived(keptPlan.justDone);
</script>

{#if done && beside}<strong class="beside">Plan: step {done.past.length} done.</strong>{:else if done}<p class="step-done"><strong>Step {done.past.length} of your plan is done.</strong> {done.next[0] ? `Next time: ${done.next[0].name}.` : 'That was the last one.'}</p>{/if}

<style>
  .beside { font-size: var(--type-14); letter-spacing: normal; white-space: nowrap; }
</style>
