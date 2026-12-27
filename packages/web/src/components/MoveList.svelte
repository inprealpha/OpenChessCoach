<script lang="ts">
  // The moves played so far, each with its Move Grade, clickable to revisit a position: two columns,
  // White's move and Black's, with the move number before White's, as on Lichess.
  // A variation the Player is trying shows on a row of its own, indented under the move it branches from.
  import type { MoveGrade } from '@chess-coach/shared/grader';
  import { moveNumberOf, turnOf, type PlayedMove } from '@chess-coach/shared/chess';
  import GradeBadge from './GradeBadge.svelte';
  import { reveal } from '../lib/reveal.ts';
  import { arrangeStrip } from '../score/strip.ts';

  interface Props {
    moves: PlayedMove[];
    grades?: (MoveGrade | undefined)[];
    cursor: number;
    ongoto?: (cursor: number) => void;
    /** The Player's variation: the game's cursor it branches from, its moves and Move Grades, and the move shown in it. */
    variation?: { from: number; moves: PlayedMove[]; grades: (MoveGrade | undefined)[]; cursor: number; ongoto: (cursor: number) => void } | undefined;
    /** The panel around the list scrolls to keep the current move in view (the default). */
    followInPanel?: boolean;
    /** One line of moves that slides sideways, as under a Review's board: for a phone, where rows would hide the newest move. */
    strip?: boolean;
  }
  let { moves, grades = [], cursor, ongoto, variation, followInPanel = true, strip = false }: Props = $props();
  let list = $state<HTMLOListElement>();

  // Keep the current move in view: the list scrolls in its own box, never the page, and jumps
  // rather than glides, so reduced motion needs nothing more. It looks again when the current
  // move's Move Grade arrives, since the badge widens the move and can wrap it onto a new row.
  function keepInView(el: HTMLOListElement): void {
    // A list on a tab that isn't shown has no box to scroll to: leave the panel where it is.
    if (el.getClientRects().length === 0) return;
    const item = variation ? el.querySelector('.variation .current') ?? el.querySelector('.variation') : el.querySelector(`[data-ply="${cursor}"]`);
    if (!item) {
      el.scrollTop = 0;
      return;
    }
    reveal(el, item, 'nearest');
    // The panel around the list may scroll too, as a phone's short panel does: the move stays in its
    // view as well, clear of the tabs stuck at the panel's top. Not where the screen keeps the panel
    // for something the Player must read first (the Engine Game's choice to take a move back).
    const panel = followInPanel ? el.closest<HTMLElement>('.panel-body') : null;
    if (panel && panel.scrollHeight > panel.clientHeight) reveal(panel, item, 'nearest');
  }
  $effect(() => {
    if (!list || strip || moves.length === 0) return;
    void grades[cursor - 1];
    void variation?.cursor;
    void variation?.grades[variation.cursor - 1];
    keepInView(list);
  });
  // And when the list's box shrinks, as when the Coach's answer grows beside it.
  $effect(() => {
    const el = list;
    if (!el || strip) return;
    const watch = new ResizeObserver(() => keepInView(el));
    watch.observe(el);
    return () => watch.disconnect();
  });
  $effect(() => {
    if (!list || !strip) return;
    void moves.length;
    return arrangeStrip(list, `[data-ply="${cursor}"] button`);
  });

  /**
   * Where the variation's row goes: after the game's move it replaces, as on Lichess ("11. Bxf7+
   * (11. axb4 …)"), or after the last move when it carries on from the end. None while there is none.
   */
  const anchor = $derived(variation ? Math.min(variation.from + 1, moves.length) : -1);

  /** "11." for White, "11…" for Black, from the position the move was played in, so a game set up from a position keeps its numbers. */
  function label(m: PlayedMove): string {
    return `${moveNumberOf(m.fenBefore)}${turnOf(m.fenBefore) === 'white' ? '.' : '…'}`;
  }
</script>

{#snippet branch(v: NonNullable<Props['variation']>)}
  <li class="variation">
    <ol aria-label={`Variation from ${v.from === 0 ? 'the start' : `move ${label(moves[v.from - 1] as PlayedMove)} ${moves[v.from - 1]?.san}`}`}>
      {#each v.moves as m, i (i)}
        <li class:current={v.cursor === i + 1}>
          <button type="button" onclick={() => v.ongoto(i + 1)} aria-label={`Variation move ${label(m)} ${m.san}${v.grades[i] ? `, ${v.grades[i]}` : ''}`}>
            <span class="no">{label(m)}</span>
            <span class="said"><span class="san">{m.san}</span>
            {#if v.grades[i]}<GradeBadge grade={v.grades[i] as MoveGrade} />{/if}</span>
          </button>
        </li>
      {/each}
    </ol>
  </li>
{/snippet}

{#if moves.length || variation}
<ol class="moves" class:strip class:exploring={variation} aria-label="Moves" bind:this={list}>
  {#if anchor === 0 && variation}{@render branch(variation)}{/if}
  {#each moves as m, i (i)}
    {@const white = turnOf(m.fenBefore) === 'white'}
    <!-- Black's move opens its own row, in Black's column, at the start of a game set up with Black to move and after a variation. -->
    <li class:current={cursor === i + 1} data-ply={i + 1} class:white class:black={!white} class:opens-black={!white && (i === 0 || anchor === i)}>
      <button type="button" onclick={() => ongoto?.(i + 1)} aria-label={`Move ${label(m)} ${m.san}${grades[i] ? `, ${grades[i]}` : ''}`}>
        <span class="no" aria-hidden="true">{label(m)}</span>
        <span class="said"><span class="san">{m.san}</span>
        {#if grades[i]}<GradeBadge grade={grades[i] as MoveGrade} />{/if}</span>
      </button>
    </li>
    {#if variation && anchor === i + 1}{@render branch(variation)}{/if}
  {/each}
</ol>
{/if}

<style>
  .moves {
    list-style: none;
    padding: 0;
    margin: 0;
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: 0;
    max-height: min(40vh, 18rem);
    overflow-y: auto;
  }
  .moves:empty { display: none; }
  /* A game set up with Black to move opens in Black's column. */
  .opens-black { grid-column: 2; }
  button {
    width: 100%;
    display: flex;
    gap: 0.3rem;
    align-items: baseline;
    border: 1px solid transparent;
    background: none;
    color: inherit;
    border-radius: var(--round-chip);
    padding: 0.2rem 0.4rem;
    font: inherit;
    font-size: var(--type-14);
    text-align: left;
  }
  .moves > li { border-bottom: 1px solid var(--line); padding-block: 2px; }
  .moves > .variation { border: 0; }
  .moves > .white { padding-right: 4px; }
  button:hover { background: var(--inset); }
  .current button { background: color-mix(in srgb, var(--text) 11%, transparent); }
  .current .san { font-weight: var(--weight-heavy); }
  /* The game's move stays marked, less strongly, while the board shows the variation. */
  .exploring > .current > button { border: 1px dashed var(--line); background: none; }
  .variation { grid-column: 1 / -1; }
  .variation ol {
    list-style: none;
    margin: 0 0 0 1rem;
    padding: 0.2rem 0 0.2rem 0.6rem;
    border-left: 3px solid var(--line);
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem;
  }
  .variation .no { min-width: 0; }
  /* Where a move and its grade don't fit beside each other, the grade goes under it. */
  .said { display: flex; flex-wrap: wrap; align-items: center; gap: 0 0.3rem; min-width: 0; }
  .no { color: var(--muted); min-width: 1.6rem; font-variant-numeric: tabular-nums; }
  /* The number shows once per row, before White's move; Black's keeps it for a screen reader only. */
  .black:not(.opens-black) .no { visibility: hidden; width: 0; min-width: 0; }
  .san { font-weight: var(--weight-strong); }
  /* One line, with the chosen move in the middle. A label cut by the edge could read as another move, so it waits. */
  /* The end's pixel: a strip scrolls by whole pixels, which would shave the newest move. */
  .strip { display: flex; position: relative; max-height: none; padding-inline-end: 1px; overflow: auto hidden; scrollbar-width: none; overscroll-behavior-x: contain; border-block: 1px solid var(--line); }
  .strip > li { flex: none; border: 0; padding: 0; }
  .strip > .white { padding: 0; }
  .strip button { align-items: center; width: auto; min-width: 44px; min-height: 42px; justify-content: center; gap: 0; padding: 0 5px; border: 0; background: none; white-space: nowrap; font-size: var(--type-16); letter-spacing: var(--space-tight); }
  .strip .no { min-width: 0; margin-right: 3px; color: inherit; font-weight: var(--weight-medium); }
  .strip .san { font-weight: var(--weight-medium); padding-block: 3px; }
  .strip .current button { background: none; font-weight: var(--weight-bold); }
  .strip .current button .san { font-weight: var(--weight-heavy); box-shadow: 0 2px var(--text); }
  .strip button:focus-visible { outline-offset: -2px; }
  .strip button:global([data-cut]):not(:focus-visible) { opacity: 0; pointer-events: none; }
</style>
