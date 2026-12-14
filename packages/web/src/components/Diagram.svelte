<script lang="ts">
  // A static diagram for choosing a side or revisiting a game. There is no
  // second interactive board or duplicate set of keyboard stops.
  import { piecesOf, type BoardPiece, type Side } from '@chess-coach/shared/chess';

  let { fen, orientation, last, label }: {
    fen: string;
    orientation: Side;
    last?: string | undefined;
    label: string;
  } = $props();

  const roles: Record<BoardPiece['role'], string> = { pawn: 'P', knight: 'N', bishop: 'B', rook: 'R', queen: 'Q', king: 'K' };
  const squares = Array.from({ length: 64 }, (_, i) => 'abcdefgh'.charAt(i % 8) + (8 - Math.floor(i / 8)));
  const order = $derived(orientation === 'white' ? squares : [...squares].reverse());
  const pieces = $derived(new Map(piecesOf(fen).map((p) => [p.square, p])));
</script>

<span class="diagram" role="img" aria-label={label}>
  {#each order as square, i (square)}
    {@const p = pieces.get(square)}
    <span class="square" class:light={(i + Math.floor(i / 8)) % 2 === 0} class:marked={last?.slice(0, 2) === square || last?.slice(2, 4) === square}>
      {#if p}
        <img src={`/pieces/${p.color === 'white' ? 'w' : 'b'}${roles[p.role]}.svg`} alt="" draggable="false" />
      {/if}
    </span>
  {/each}
</span>

<style>
  .diagram {
    display: grid; grid-template-columns: repeat(8, minmax(0, 1fr));
    grid-template-rows: repeat(8, minmax(0, 1fr));
    aspect-ratio: 1; overflow: hidden; border-radius: var(--control);
    box-shadow: 0 0 0 var(--hair) var(--line);
  }
  .square { display: grid; place-items: center; background: var(--square-dark); }
  .light { background: var(--square-light); }
  .marked { background: #b8b864; }
  .marked.light { background: #fae694; }
  img { display: block; width: 97%; height: 97%; }
</style>
