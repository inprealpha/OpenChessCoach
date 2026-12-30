<script lang="ts">
  // The pieces the Player lost lately because they left them to be taken: what makes the one thing to work on theirs.
  // `lostSays` tells the Coach the same.
  import type { LostPieces } from '@chess-coach/shared/work';
  import { gameAt } from '../lib/game-words.ts';

  /** `also`: beside a game that lost one too. */
  let { lost, also = false }: { lost: LostPieces; also?: boolean } = $props();

  const { of, times, biggest } = $derived(lost);
  const some = $derived(times > biggest.length);
</script>

<!-- No count: readers asked whether five in 20 games is a lot. And "this way" they read twice. -->
{#if some}The biggest pieces you {also ? 'also ' : ''}left and lost in your newest {of} games:{:else}In your newest {of} games you {also ? 'also ' : ''}left and lost{/if}
{#each biggest as b, i (b.gameId)}{i ? (i === biggest.length - 1 ? ' and ' : ', ') : ''}{b.lost} with <a href={gameAt(b)}>{b.move}</a> against {b.opponent}{/each}.

<style>
  /* A finger gets a little more than the line. */
  a { padding: 6px 0; color: var(--accent); text-underline-offset: .15em; }
</style>
