<script lang="ts">
  // The Player says yes to one piece of work: it stands on the main menu until they change it or drop it.
  import type { PlayTopic } from '@chess-coach/shared/traits';
  import { WORK } from '@chess-coach/shared/work';
  import { api } from '../lib/api.svelte.ts';
  import { keptPlan } from '../lib/plan.svelte.ts';
  import { MAKE_PLAN } from '../lib/starts.ts';
  import { keptWork } from '../lib/work.svelte.ts';

  /** `quiet`: what it is stands right above. A question with a button, as nobody pressed the link that stood here first. It says what follows, because of “It goes on your main menu” all eight readers asked what would. */
  let { topic, quiet = false }: { topic: PlayTopic; quiet?: boolean } = $props();
  let failed = $state(false);
  keptPlan.follow();

  const kept = $derived(keptWork.now?.topic === topic);
  const says = $derived(failed ? 'Not saved. Try again.' : kept ? (quiet ? '' : `On your main menu: “${WORK[topic]}”`) : `${quiet ? '' : `“${WORK[topic]}” `}Work on this${keptWork.now ? ' instead' : ''}? The app then checks it in each new game.`);
  // One button for both, so that the focus stays on it.
  const press = () => keptWork.keep(kept ? null : topic).then(() => (failed = false), () => (failed = true));
</script>

{#if keptWork.now !== undefined && (quiet || kept || !keptWork.agreedHere)}
  <p class="keep">
    <span role="status" class:said={says}>{says}</span>
    <button type="button" class={kept ? 'link' : 'secondary'} onclick={press} disabled={api.state !== 'online'}>{kept ? 'Take it off the main menu' : 'Yes, work on it'}</button>
    <!-- Nobody who didn't type “plan” found out that there are plans. -->
    {#if kept && keptPlan.wanted}<a class="button" href={MAKE_PLAN}>Make me a plan for it</a>{/if}
  </p>
{/if}

<style>
  .keep { display: flex; flex-wrap: wrap; align-items: center; margin: 0; font-size: var(--type-14); color: var(--muted); }
  .said { margin-right: 10px; }
  button { min-height: var(--tap); font-size: var(--type-14); }
  .secondary { margin-top: 6px; }
  .button { order: -1; min-height: var(--tap); margin: 6px 14px 0 0; }
  .said + button + .button { order: 0; margin: 6px 0 0; }
  .link { padding: 0; border: 0; border-radius: 0; background: none; font-weight: var(--weight-strong); color: var(--accent); }
  .link:hover { text-decoration: underline; }
</style>
