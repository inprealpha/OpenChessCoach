<script lang="ts">
  // The forks that came up in an Engine Game in which the Player practised them, once it is over: which
  // were theirs and which the opponent's, and what became of each. A missed one isn't named: its button
  // shows the position, and the board there is free to try it. Only what happened: one game holds too
  // few forks to say whether the Player is good at them.
  import { moveNumberOf, type PlayedMove } from '@chess-coach/shared/chess';
  import type { MoveGrade } from '@chess-coach/shared/grader';
  import { whatBecameOf, type Fork } from '@chess-coach/shared/practise-forks';
  import { quickLine } from '../lib/engine/engine.svelte.ts';

  let { forks, moves, grades, onshow }: {
    forks: readonly (Fork & { ply: number })[];
    moves: readonly PlayedMove[];
    grades: readonly (MoveGrade | undefined)[];
    /** Shows the position after so many moves. */
    onshow: (cursor: number) => void;
  } = $props();

  const SAYS = {
    played: 'You had a fork, and you played it.',
    missed: 'You had a fork, and you missed it.',
    other: 'You had a fork, and played something as good.',
    stopped: 'Your opponent threatened a fork, and your move dealt with it.',
    allowed: 'Your opponent threatened a fork, and your move let them play it.',
    unrelated: 'Your opponent threatened a fork. Your move was a mistake for another reason.',
    left: 'There was a fork on the board when the game ended.',
  };
  /** The opponent's best reply to the Player's move, where they threatened a fork. */
  let replies = $state<Record<number, string>>({});
  $effect(() => {
    for (const { ply, whose } of forks) {
      const answer = whose === 'theirs' ? moves[ply] : undefined;
      if (answer) void quickLine(answer.fenAfter).then((line) => { if (line?.pv[0]) replies[ply] = line.pv[0]; }, () => {});
    }
  });
  const seen = $derived(forks.flatMap((f) => {
    const answer = moves[f.ply];
    const became = answer ? whatBecameOf(f, answer.uci, grades[f.ply], replies[f.ply]) : 'left';
    return became ? [{ ply: f.ply, number: moveNumberOf(moves[f.ply - 1]!.fenAfter), says: SAYS[became] }] : [];
  }));
</script>

<div class="forks">
  <h2>Forks in this game</h2>
  {#if seen.length}
    <ul>
      {#each seen as f (f.ply)}
        <li><button type="button" class="link" onclick={() => onshow(f.ply)}>Move {f.number}</button> <span>{f.says}</span></li>
      {/each}
    </ul>
  {:else}
    <p class="muted">None came up this time.</p>
  {/if}
</div>

<style>
  .forks { margin-top: 0.75rem; }
  h2 { margin: 0 0 0.25rem; font-size: var(--type-15); }
  ul { margin: 0; padding: 0; list-style: none; }
  li { display: flex; gap: 0.75rem; align-items: baseline; }
  .link { flex: none; min-width: 4.5rem; min-height: var(--tap); padding: 0; border: 0; background: none; font: inherit; text-align: left; color: var(--accent); text-decoration: underline; }
  p { margin: 0; }
</style>
