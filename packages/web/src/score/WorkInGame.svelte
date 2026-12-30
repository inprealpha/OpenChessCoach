<script lang="ts">
  // In a game's summary: what this game has in common with the Player's other ones and what to ask before each move, or how
  // it went with that once they said yes. The desktop counts it (backend/src/work.ts), with or without a Coach.
  import type { Snippet } from 'svelte';
  import { WORK } from '@chess-coach/shared/work';
  import KeepWork from '../components/KeepWork.svelte';
  import WentHow from '../components/WentHow.svelte';
  import { gameAt } from '../lib/game-words.ts';
  import { keptWork, workInGame } from '../lib/work.svelte.ts';

  let { link: to, part }: { link: Snippet<[ply: number, name: string, text: string, stop?: string]>; part: Snippet<[name: string]> } = $props();

  const work = $derived(workInGame.now);
  keptWork.follow();
  const moves = $derived(work?.moves ?? []);
</script>

{#snippet named()}{#each moves as m, i (m.ply)}{i ? ' and ' : ''}{@render to(m.ply, m.move, m.move)}{/each}{/snippet}

<!-- It may come in while the summary is read. -->
<section aria-live="polite">
  {#if work}
    {#if work.went || work.uncounted}
      {@render part('You are working on this')}
      <WentHow topic={work.topic} {work} uncounted={!!work.uncounted}>
        {#snippet link(ply, move, stop)}{@render to(ply, move, move, stop)}{/snippet}
      </WentHow>
    {:else}
      {@render part('Not only in this game')}
      <p>
        {#if work.topic === 'taken' && moves.length}{@render named()} left {moves.length === 1 && moves[0]!.role ? `your ${moves[0]!.role}` : 'something'} to be taken.{/if}
        {#if work.before}You also left and lost {work.before.lost} with <a href={gameAt(work.before)}>{work.before.move}</a> against {work.before.opponent}.{:else}{work.costs}{/if}
      </p>
      <p class="ask"><strong>{WORK[work.topic]}</strong></p>
      <KeepWork topic={work.topic} quiet />
    {/if}
  {/if}
</section>

<style>
  /* The first heading in it has no space of its own. */
  section:has(p) { margin-top: 18px; }
  p { margin: 6px 0 14px; line-height: 1.45; text-wrap: pretty; }
  .ask { margin-bottom: 0; }
  /* A finger gets a little more than the line. */
  a { padding: 6px 0; white-space: nowrap; color: var(--accent); text-underline-offset: .15em; }
</style>
