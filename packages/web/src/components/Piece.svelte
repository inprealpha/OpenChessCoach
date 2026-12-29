<script module lang="ts">
  import { MediaQuery } from 'svelte/reactivity';
  import type { BoardPiece } from '@chess-coach/shared/chess';
  import { pictureOf } from '../lib/pieces.ts';

  // Only the masthead and navigation omit the side.
  const dark = new MediaQuery('(prefers-color-scheme: dark)');
</script>

<script lang="ts">
  let { role, color = dark.current ? 'white' : 'black' }: { role: BoardPiece['role']; color?: BoardPiece['color'] } = $props();
</script>

<!-- The shadow is in the picture: as a filter it took WebKit most of the time to draw a board. -->
<img class="piece" src={pictureOf(`${color}-${role}`)} alt="" decoding="sync" draggable="false" />

<style>
  .piece {
    display: block;
    width: 100%;
    height: 100%;
    pointer-events: none;
  }
</style>
