<script lang="ts">
  // In a game's summary: what this game has in common with the Player's other ones and what to ask before each move, or how
  // it went with that once they said yes. The desktop counts it (backend/src/work.ts), with or without a Coach.
  import type { Snippet } from 'svelte';
  import type { GameDetail, ResponseBody } from '@chess-coach/shared/protocol';
  import { WORK } from '@chess-coach/shared/work';
  import KeepWork from '../components/KeepWork.svelte';
  import { api } from '../lib/api.svelte.ts';
  import { gameAt } from '../lib/game-words.ts';
  import { keptWork } from '../lib/work.svelte.ts';

  let { game, link, part }: { game: GameDetail; link: Snippet<[ply: number, name: string, text: string]>; part: Snippet<[name: string]> } = $props();

  let work = $state.raw<ResponseBody<'play.workIn'>>(null);
  keptWork.follow();
  // On a first evening the desktop is still at the Player's games when the Review opens. Once it says something, that stays.
  $effect(() => {
    void api.playerPicture;
    const gameId = game.id;
    if (api.state === 'online' && !work) void api.request('play.workIn', { gameId }).then((w) => { if (gameId === game.id) work ??= w; }, () => undefined);
  });
  /** More of one game make a list. */
  const SHOWN = 2;
  const moves = $derived(work?.moves.slice(0, SHOWN) ?? []);
  const an = (role: string) => `a ${role}`;
</script>

{#snippet named()}{#each moves as m, i (m.ply)}{i ? ' and ' : ''}{@render link(m.ply, m.move, m.move)}{/each}{/snippet}

<!-- It may come in while the summary is read. -->
<section aria-live="polite">
  {#if work}
    {#if work.went}
      {@render part('You are working on this')}
      <p><strong>{WORK[work.topic]}</strong> In this game you {work.went}{#if moves.length}&#58; {@render named()}{/if}.</p>
    {:else}
      {@render part('Not only in this game')}
      <p>
        {#if work.topic === 'taken' && moves.length}{@render named()} left {moves.length === 1 && moves[0]!.role ? `your ${moves[0]!.role}` : 'something'} to be taken.{/if}
        {#if work.before.length}In your last {work.of} games you also lost {#each work.before as b, i (b.gameId)}{i ? (i === work.before.length - 1 ? ' and ' : ', ') : ''}{an(b.role)} to {b.opponent} (<a href={gameAt(b)}>{b.move}</a>){/each}.{:else}{work.costs}{/if}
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
  a { color: var(--accent); text-underline-offset: .15em; }
</style>
