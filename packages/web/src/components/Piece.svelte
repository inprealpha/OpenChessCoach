<script module lang="ts">
  import { MediaQuery } from 'svelte/reactivity';
  import type { BoardPiece } from '@chess-coach/shared/chess';
  import { PIECES } from '../lib/pieces.ts';

  // Only the masthead and navigation omit the side.
  const dark = new MediaQuery('(prefers-color-scheme: dark)');

  // Centre and square extent in the artwork's native coordinates. Both rows share
  // the same silhouettes. One local image covers every diagram, drag and promotion. The
  // shadow is in it: as a filter it took WebKit most of the time to draw a board.
  const crops = {
    king: [228, 187, 363],
    queen: [595, 202, 345],
    bishop: [936, 200, 342],
    knight: [1276, 198, 345],
    rook: [1622, 211, 325],
    pawn: [1964, 211, 350],
  } as const;
</script>

<script lang="ts">
  let { role, color }: { role: BoardPiece['role']; color?: BoardPiece['color'] } = $props();
  const ivory = $derived(color ? color === 'white' : dark.current);
  const [x, y, size] = $derived(crops[role]);
  // Keep the full square for move animations and inset just the drawing.
  const inset = $derived(['rook', 'king', 'pawn'].includes(role) ? 2 : 3);
</script>

<svg class="piece" aria-hidden="true" viewBox="0 0 100 100">
  <svg x={inset} y={inset} width={100 - 2 * inset} height={100 - 2 * inset} overflow="hidden" viewBox={`${x - size / 2} ${y - size / 2 + (ivory ? 356 : 0)} ${size} ${size}`}>
    <!-- Drawn with its board: a browser decodes a picture this large later, anew for each size, and the board stood empty meanwhile. -->
    <image href={PIECES} width="2172" height="744" {...{ decoding: 'sync' }} />
  </svg>
</svg>

<style>
  .piece {
    display: block;
    width: 100%;
    height: 100%;
    pointer-events: none;
    overflow: hidden;
  }
</style>
