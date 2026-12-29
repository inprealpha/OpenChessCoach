<script lang="ts">
  // A line of play as one row under the board: whose it is, then its moves, each of which puts the
  // board where it leads. Rows stand under each other, so two lines compare move by move.
  import { moveLabel, turnOf, type PlayedMove } from '@chess-coach/shared/chess';
  import type { Snippet } from 'svelte';
  import type { MoveGrade } from '@chess-coach/shared/grader';
  import { notation } from '../score/score.ts';

  interface Props {
    /** Short enough for a phone: "Game" (only what was really played), "Yours", "Best". */
    name: string;
    /** What a screen reader hears for the row. */
    label: string;
    moves: readonly PlayedMove[];
    /** The move on the board, if it is in this row: its place, from 0. */
    current?: number;
    best?: boolean;
    grades?: readonly (MoveGrade | undefined)[];
    /** "Move", or "Variation move" for a line of the Player's own. */
    kind?: string;
    onpick?: (index: number) => void;
    /** What stands after the moves: the gap where the Player's own move goes. */
    children?: Snippet;
  }
  let { name, label, moves, current, best = false, grades = [], kind = 'Move', onpick, children }: Props = $props();

  let line = $state<HTMLElement>();
  // The move on the board stays in view, in the row's own scrolling place.
  $effect(() => {
    const at = current === undefined ? undefined : (line?.children[current] as HTMLElement | undefined);
    if (!line || !at) return;
    const from = at.offsetLeft - line.offsetLeft;
    if (from < line.scrollLeft || from + at.offsetWidth > line.scrollLeft + line.clientWidth - 20) line.scrollLeft = Math.max(0, from - 24);
  });
</script>

<div class="move-row" class:best>
  <span class="who" aria-hidden="true">{name}</span>
  <span class="line" role="group" aria-label={label} bind:this={line}>
    {#each moves as m, i (i)}
      {@const text = moveLabel(m.fenBefore, m.san)}
      {@const shown = i === 0 || turnOf(m.fenBefore) === 'white' ? text : m.san}
      {#if onpick}
        <button type="button" class:current={current === i} aria-current={current === i ? 'step' : undefined}
          aria-label={`${kind} ${text}${grades[i] ? `, ${grades[i]}` : ''}`} onclick={() => onpick(i)}
          ><span>{shown}{notation(grades[i])}</span></button
        >
      {:else}<span class="gone">{shown}</span>{/if}
    {/each}
    {@render children?.()}
  </span>
</div>

<style>
  .move-row { display: grid; grid-template-columns: minmax(4.1rem, auto) minmax(0, 1fr); align-items: center; min-height: 44px; }
  .move-row + :global(.move-row) { border-top: 1px solid var(--line); }
  .who { align-self: stretch; display: flex; align-items: center; border-right: 1px solid var(--line); font-size: var(--type-15); font-weight: var(--weight-bold); letter-spacing: var(--space-tight); }
  .best .who { color: var(--best-ink); }
  .line { display: flex; align-items: center; min-width: 0; padding: 0 1.2rem 0 0.35rem; overflow-x: auto; overscroll-behavior-x: contain; scrollbar-width: none; mask-image: linear-gradient(to left, transparent, black 1.2rem); font-variant-numeric: proportional-nums; }
  .line > :global(*) { flex: none; }
  button { display: grid; place-items: center; min-width: 44px; min-height: 44px; padding: 0; border-radius: 0; background: none; color: inherit; font-size: var(--type-16); font-weight: var(--weight-medium); letter-spacing: var(--space-tight); }
  button > span { padding: 0.2rem 0.45rem; border-radius: var(--round-chip); }
  button:hover > span { background: var(--inset); }
  button.current > span { background: var(--primary); color: var(--primary-text); font-weight: var(--weight-bold); }
  .best button.current > span { background: var(--best-ink); color: var(--best-text); }
  button:focus-visible { outline-offset: -3px; }
  .gone { padding: 0 0.45rem; color: var(--muted); font-size: var(--type-16); font-weight: var(--weight-medium); letter-spacing: var(--space-tight); }
</style>
