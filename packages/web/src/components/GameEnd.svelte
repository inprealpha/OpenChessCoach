<script lang="ts">
  // How an Engine Game ended, on its end-of-game card: the result, then one line with the moves
  // played and the Move Grades that need a look ("12 moves · 1 Mistake, 1 Inaccuracy"), short
  // enough that the card's actions stay in a phone's first screen. It only counts the Move Grades
  // the game already has: a move that never got one isn't counted, and nothing is judged
  // anew. It sits in the status region; the card's actions (Review this game, New game) follow it
  // outside, in EngineGame.svelte.
  import type { MoveGrade } from '@chess-coach/shared/grader';

  let {
    headline,
    moves,
    grades,
    takenBack = [],
  }: {
    headline: string;
    /** Full moves played, as a game's move numbers count them. */
    moves: number;
    grades: (MoveGrade | undefined)[];
    /** The Move Grades of the moves the Player took back: played all the same, but the game's list of moves doesn't have them. */
    takenBack?: MoveGrade[];
  } = $props();

  /** The Move Grades worth a look, the worst first. */
  const KINDS: { grade: MoveGrade; one: string; many: string }[] = [
    { grade: 'Blunder', one: 'Blunder', many: 'Blunders' },
    { grade: 'Mistake', one: 'Mistake', many: 'Mistakes' },
    { grade: 'Inaccuracy', one: 'Inaccuracy', many: 'Inaccuracies' },
  ];
  const count = (of: readonly (MoveGrade | undefined)[]): string =>
    KINDS.map((k) => ({ ...k, n: of.filter((g) => g === k.grade).length }))
      .filter((k) => k.n)
      .map((k) => `${k.n} ${k.n === 1 ? k.one : k.many}`)
      .join(', ');
  const kept = $derived(count(grades));
  const back = $derived(count(takenBack));
  /** Counted apart: in one sum the Player looked for all of them among the moves, and the Coach found fewer. */
  const tally = $derived([kept, back && `${back} taken\u00a0back`].filter(Boolean).join(' · ') || 'no Mistakes');
</script>

<p class="headline">{headline}</p>
<p class="muted">{moves} {moves === 1 ? 'move' : 'moves'} · {tally}</p>

<style>
  p { margin: 0; }
  .headline { font-size: var(--type-20); font-weight: var(--weight-bold); line-height: 1.25; }
  /* On a phone the card shares the first screen with the board: the result a little smaller. */
  @media (max-width: 820px) {
    .headline { font-size: var(--type-18); line-height: 1.2; }
  }
</style>
