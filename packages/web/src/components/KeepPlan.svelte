<script lang="ts">
  // A plan of the Coach's under its answer, for the Player to keep, or the one they keep.
  import type { PlanStep } from '@chess-coach/shared/plan';
  import Icon from '../score/Icon.svelte';
  import { api } from '../lib/api.svelte.ts';
  import { keptPlan } from '../lib/plan.svelte.ts';
  import { startLink } from '../lib/starts.ts';

  /** Those of an answer. Without them it is the plan they keep. */
  let { steps }: { steps?: PlanStep[] } = $props();
  keptPlan.follow();
  let failed = $state(false);

  /** The names that don't say what they are: four of four who read a plan asked what Safe moves is. */
  const MEANS: Record<string, string> = {
    'Safe moves': 'Which moves lose something? In other people’s games.',
    'Second chances': 'Your own mistakes, to play again.',
  };
  const now = $derived(keptPlan.shown);
  const names = $derived(steps?.map((s) => s.name) ?? [...(now?.done ?? []), ...(now?.next ?? []).map((s) => s.name)]);
  /** An answer from an hour ago may hold the plan they keep. */
  const kept = $derived(!!now && (!steps || JSON.stringify([...now.done, ...now.next.map((s) => s.name)]) === JSON.stringify(names)));
  const next = $derived(kept ? now?.next[0] : undefined);
  const press = () => keptPlan.keep(kept ? null : names).then(() => (failed = false), () => (failed = true));
</script>

{#if names.length}
  <div class="plan">
    <ol>
      {#each names as name, i (i)}
        {@const done = kept && i < now!.done.length}
        <li class:done aria-current={kept && i === now!.done.length ? 'step' : undefined}><span>{name}{#if MEANS[name] && names.indexOf(name) === i}<small>{MEANS[name]}</small>{/if}</span>{#if done}<Icon name="check" size={15} /><span class="visually-hidden">, done</span>{/if}</li>
      {/each}
    </ol>
    <!-- Where they pressed it says what came of it: with the way on above it, four of four thought at first that nothing had happened. -->
    <p>
      <span role="status">{failed ? 'Not saved. Try again.' : !kept ? 'One step for each time you sit down.' : next ? 'On your main menu: one step for each time you sit down.' : 'You have been through it. Ask the Coach for the next one.'}</span>
      <button type="button" class={kept ? 'link' : ''} onclick={press} disabled={api.state !== 'online'}>{kept ? 'Take it off the main menu' : now ? 'Keep this plan instead' : 'Keep this plan'}</button>
    </p>
    {#if next}<a class="button" href={startLink(next.start).href} onclick={() => void keptPlan.begin().catch(() => undefined)}>{now!.done.length ? 'Next' : 'Begin'}: {next.name} <Icon name="arrow" /></a>{/if}
  </div>
{/if}

<style>
  ol { margin: 6px 0 12px; padding: 0; list-style: none; counter-reset: step; border-top: 1px solid var(--line); }
  li { display: flex; align-items: center; gap: 8px; padding: 9px 0; border-bottom: 1px solid var(--line); counter-increment: step; font-size: var(--type-16); }
  li::before { content: counter(step); min-width: 1.4em; font: 500 var(--type-12) var(--mono); color: var(--muted); }
  small { display: block; font-size: var(--type-14); font-weight: var(--weight-text); color: var(--muted); }
  .done { color: var(--muted); }
  [aria-current] { font-weight: var(--weight-strong); }
  p { display: flex; flex-wrap: wrap; align-items: center; margin: 0; font-size: var(--type-14); color: var(--muted); }
  [role=status]:not(:empty) { margin-right: 10px; }
  a { gap: 9px; min-height: var(--tap); margin-bottom: 4px; }
  button { min-height: var(--tap); margin: 4px 0 8px; }
  .link { padding: 0; border: 0; border-radius: 0; background: none; font-size: var(--type-14); font-weight: var(--weight-strong); color: var(--accent); }
  .link:hover { text-decoration: underline; }
</style>
