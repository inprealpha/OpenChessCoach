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
  const keptNames = $derived([...(now?.past ?? []), ...(now?.next ?? [])].map((s) => s.name));
  const names = $derived(steps?.map((s) => s.name) ?? keptNames);
  /** An answer from an hour ago may hold the plan they keep. */
  const kept = $derived(!!now && (!steps || JSON.stringify(keptNames) === JSON.stringify(names)));
  const next = $derived(kept ? now?.next[0] : undefined);
  const skip = () => keptPlan.skip().then(() => (failed = false), () => (failed = true));
  const press = () => keptPlan.keep(kept ? null : names).then(() => (failed = false), () => (failed = true));
</script>

{#if names.length}
  <div class="plan">
    <ol>
      {#each names as name, i (i)}
        {@const past = kept ? now!.past[i] : undefined}
        <li class:past aria-current={kept && i === now!.past.length ? 'step' : undefined}><span>{#if next && i === now!.past.length}<a class="now" href={startLink(next.start).href}>{name}</a>{:else}{name}{/if}{#if MEANS[name] && names.indexOf(name) === i}<small>{MEANS[name]}</small>{/if}</span>{#if past?.did}<Icon name="check" size={15} /><span class="visually-hidden">, done</span>{:else if past}<span class="note"><span class="visually-hidden">, </span>skipped</span>{:else if next && i === now!.past.length}<button type="button" class="link" onclick={skip} disabled={api.state !== 'online'} aria-label="Skip this step">Skip</button>{/if}</li>
      {/each}
    </ol>
    <!-- Where they pressed it says what came of it: with the way on above it, four of four thought at first that nothing had happened. -->
    <p>
      <span role="status">{failed ? 'Not saved. Try again.' : !kept ? 'One step for each time you sit down.' : next ? 'On your main menu: one step for each time you sit down.' : 'You have been through it. Ask the Coach for the next one.'}</span>
      <button type="button" class={kept ? 'link' : ''} onclick={press} disabled={api.state !== 'online'}>{kept ? 'Take it off the main menu' : now ? 'Keep this plan instead' : 'Keep this plan'}</button>
    </p>
    {#if next}<a class="button" href={startLink(next.start).href}>{now!.past.length ? 'Next' : 'Begin'}: {next.name} <Icon name="arrow" /></a>{/if}
  </div>
{/if}

<style>
  ol { margin: 6px 0 12px; padding: 0; list-style: none; counter-reset: step; border-top: 1px solid var(--line); }
  li { display: flex; align-items: center; gap: 8px; padding: 9px 0; border-bottom: 1px solid var(--line); counter-increment: step; font-size: var(--type-16); }
  li::before { content: counter(step); min-width: 1.4em; font: 500 var(--type-12) var(--mono); color: var(--muted); }
  small { display: block; font-size: var(--type-14); font-weight: var(--weight-text); color: var(--muted); }
  .now { color: inherit; }
  .past { color: var(--muted); }
  .note { font-size: var(--type-14); }
  li > :first-child { flex: 1; }
  li .link { margin: -9px 0; }
  [aria-current] { font-weight: var(--weight-strong); }
  p { display: flex; flex-wrap: wrap; align-items: center; margin: 0; font-size: var(--type-14); color: var(--muted); }
  [role=status]:not(:empty) { margin-right: 10px; }
  .button { gap: 9px; min-height: var(--tap); margin-bottom: 14px; }
  button { min-height: var(--tap); margin: 4px 0 8px; }
  .link { padding: 0; border: 0; border-radius: 0; background: none; font-size: var(--type-14); font-weight: var(--weight-strong); color: var(--accent); }
  .link:hover { text-decoration: underline; }
</style>
