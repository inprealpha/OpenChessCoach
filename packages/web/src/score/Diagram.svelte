<script lang="ts">
  // A link to the position, not a second interactive board on the home page.
  import { piecesOf, type Side } from '@chess-coach/shared/chess';
  import Piece from '../components/Piece.svelte';

  let { fen, side }: { fen: string | undefined; side: Side } = $props();
  const pieces = $derived(new Map(fen ? piecesOf(fen).map((p) => [p.square, p]) : []));
  const files = $derived(side === 'white' ? 'abcdefgh' : 'hgfedcba');
  const ranks = $derived(side === 'white' ? '87654321' : '12345678');
</script>

<div class="position" aria-hidden="true">
  {#each ranks as r, i (r)}
    {#each files as f, j (f)}
      {@const piece = pieces.get(f + r)}
      <span class:dark={(i + j) % 2}>
        {#if piece}<Piece role={piece.role} color={piece.color} />{/if}
        {#if !j}<b>{r}</b>{/if}
        {#if i === 7}<b class="file">{f}</b>{/if}
      </span>
    {/each}
  {/each}
</div>

<style>
  .position { position: relative; isolation: isolate; display: grid; grid-template-columns: repeat(8, 1fr); grid-template-rows: repeat(8, 1fr); width: 100%; aspect-ratio: 1; background: var(--light-square); }
  span { position: relative; min-width: 0; min-height: 0; }
  .position::after { content: ''; position: absolute; inset: 0; background: var(--board-light); }
  .position :global(.piece), b { position: relative; z-index: 1; }
  .dark { background: var(--dark-square); }
  b { position: absolute; font-size: var(--type-11); line-height: 1; font-weight: var(--weight-medium); top: 2px; left: 2px; color: #191919; }
  .file { inset: auto 2px 2px auto; }
  @media (max-width: 760px) { b { display: none; } }
</style>
