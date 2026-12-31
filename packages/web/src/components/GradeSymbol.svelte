<script lang="ts">
  // A Move Grade symbol in the top-right corner of the square a move landed on, as on Lichess and
  // chess.com: `?!`, `?`, `??`, or a star for Best. Good moves get nothing, so sound moves don't
  // clutter the board. Its own layer over the board, named like "Mistake on f7".
  import type { Side } from '@chess-coach/shared/chess';
  import Icon from '../score/Icon.svelte';
  import { GRADE_LOOK, type GradeMark } from '../lib/grades.ts';

  let { mark, orientation }: { mark: GradeMark; orientation: Side } = $props();

  const FILES = 'abcdefgh';
  const look = $derived(GRADE_LOOK[mark.grade]);
  /** The square's top-left corner, in squares from the board's top-left. */
  const corner = $derived.by(() => {
    const f = FILES.indexOf(mark.square[0] as string);
    const r = Number(mark.square[1]) - 1;
    return orientation === 'white' ? { x: f, y: 7 - r } : { x: 7 - f, y: r };
  });
</script>

{#if mark.grade !== 'Good'}
  <!-- A square is 100 units: at a font size below 1, Safari draws the symbol above the middle
       of its circle. -->
  <svg class="grade-symbols" viewBox="0 0 800 800">
    <g role="img" aria-label={`${mark.grade} on ${mark.square}`} data-grade={mark.grade} transform={`translate(${corner.x * 100 + 75} ${corner.y * 100 + 25})`}>
      <circle r="23" fill={look.dark} stroke="#fff" stroke-width="3" />
      {#if 'icon' in look}
        <g transform="translate(-15 -15)" style:color={look.light}><Icon name={look.icon} size={30} /></g>
      {:else}
        <text
          y="1"
          text-anchor="middle"
          dominant-baseline="central"
          fill={look.light}
          font-size={look.symbol.length > 1 ? 23 : 29}
          font-weight="800"
          letter-spacing="-1"
        >{look.symbol}</text>
      {/if}
    </g>
  </svg>
{/if}

<style>
  .grade-symbols {
    /* Over the piece and the arrows: under a rook only half of a `??` could be read. */
    z-index: 4;
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
    overflow: visible;
    filter: drop-shadow(0 1px 1px rgb(0 0 0 / 35%));
  }
</style>
