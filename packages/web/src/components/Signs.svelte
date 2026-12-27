<script lang="ts">
  // The one list of what moves, Move Grades and percentages mean, in plain words for a beginner.
  import type { MoveGrade } from '@chess-coach/shared/grader';
  import Icon from '../score/Icon.svelte';
  import { GRADE_LOOK } from '../lib/grades.ts';

  const GRADES: [MoveGrade, string][] = [
    ['Best', 'nothing is better here'],
    ['Good', 'about as good as the best move'],
    ['Inaccuracy', 'a little worse than the best move'],
    ['Mistake', 'clearly worse than the best move'],
    ['Blunder', 'far worse, and often a piece or the game is gone'],
  ];
</script>

<p>
  A square is named by a letter and a number, such as e4. The letters a to h are the files: the columns, from White’s left. The
  numbers 1 to 8 are the ranks: the rows, counted from White’s side.
</p>
<dl>
  <dt>K Q R B N</dt>
  <dd>king, queen, rook, bishop, knight. A pawn has no letter: e4 is a pawn moving to e4.</dd>
  <dt>x</dt>
  <dd>takes: Nxe5 is a knight taking on e5</dd>
  <dt>Rdd1</dt>
  <dd>when two pieces of the same kind could go there, a letter or number says which: the rook on the d-file goes to d1</dd>
  <dt>+</dt>
  <dd>check</dd>
  <dt>#</dt>
  <dd>checkmate</dd>
  <dt>O-O</dt>
  <dd>castles kingside, on the king’s side of the board</dd>
  <dt>O-O-O</dt>
  <dd>castles queenside, on the queen’s side of the board</dd>
  <dt>=Q</dt>
  <dd>a pawn reaches the last rank and becomes a queen</dd>
  <dt>12.</dt>
  <dd>White’s 12th move</dd>
  <dt>12...</dt>
  <dd>Black’s 12th move</dd>
  {#each GRADES as [grade, means] (grade)}
    {@const look = GRADE_LOOK[grade]}
    <dt>{#if 'icon' in look}<Icon name={look.icon} size={15} /><span class="visually-hidden">{look.icon === 'star' ? 'Star' : 'Check mark'}</span>{:else}{look.symbol}{/if}</dt>
    <dd>{grade}: {means}</dd>
  {/each}
  <dt>62%</dt>
  <dd>winning chances: players of your level get about 62 points out of 100 games from here, with half a point for a draw</dd>
  <dt>6 in 10</dt>
  <dd>how many players at a level go wrong in a position: estimated from similar positions, not counted in this one</dd>
  <dt>M7</dt>
  <dd>checkmate can be forced in 7 moves</dd>
</dl>

<style>
  p { margin: 0.4rem 0; }
  dl { display: grid; grid-template-columns: max-content 1fr; gap: 0.15rem 0.7rem; margin: 0; }
  dt { font-weight: var(--weight-bold); white-space: nowrap; }
  dd { margin: 0; }
</style>
