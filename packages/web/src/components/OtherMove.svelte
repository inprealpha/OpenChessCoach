<script lang="ts">
  // An unlisted move deserves its own check, not a wrong-answer label. As with
  // variations, this uses the local Engine and never sends a Coach request.
  import type { PlayedMove } from '@chess-coach/shared/chess';
  import type { SameMoveStart } from '@chess-coach/shared/same-move';
  import { gradeMove } from '../lib/engine/engine.svelte.ts';
  import GradeBadge from './GradeBadge.svelte';

  let { move, start, after = [] }: {
    move: PlayedMove;
    start: SameMoveStart;
    after?: PlayedMove[];
  } = $props();

  const result = $derived(gradeMove(start.moves.length + after.length + 1, move.fenBefore, move.uci, move.fenAfter,
    { startFen: start.startFen, moves: [...start.moves, ...after] }));
</script>

<p role="status">
  {#await result}
    The Engine is checking your move…
  {:then checked}
    <GradeBadge grade={checked.grade} />
    {#if checked.grade === 'Best' || checked.grade === 'Good'}
      The Engine likes your move too.
    {:else}
      The Engine found a stronger move.
    {/if}
  {:catch}
    Your move is legal. The Engine couldn’t check it.
  {/await}
</p>

<style>
  p { margin: 0; font-size: 0.9em; }
</style>
