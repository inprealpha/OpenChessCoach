<script lang="ts">
  // Under what the Player has just answered, when that was the next step of the plan they keep: practice has no end of its
  // own, and two of two who followed a plan only saw on the main menu that they had done the step.
  import { onDestroy } from 'svelte';
  import { keptPlan } from '../lib/plan.svelte.ts';
  onDestroy(() => (keptPlan.justDone = undefined));
  const done = $derived(keptPlan.justDone);
</script>

{#if done}<p class="step-done"><strong>Step {done.past.length} of your plan is done.</strong> {done.next[0] ? `Next time: ${done.next[0].name}.` : 'That was the last one.'}</p>{/if}
