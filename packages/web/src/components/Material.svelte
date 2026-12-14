<script lang="ts">
  // Count pieces in the position itself. Pasted FENs have no capture
  // history, and promoted pieces can change the starting totals.
  import { piecesOf, SIDE_NAMES, type BoardPiece, type Side } from '@chess-coach/shared/chess';

  let { fen }: { fen: string } = $props();
  const pieces = $derived(piecesOf(fen));
  const roles = [
    ['queen', 'Q'], ['rook', 'R'], ['bishop', 'B'], ['knight', 'N'], ['pawn', 'P'],
  ] as const satisfies ReadonlyArray<readonly [BoardPiece['role'], string]>;
  const sides: Side[] = ['white', 'black'];
</script>

<section aria-label="Material" class="material">
  <h3>Material</h3>
  {#each sides as side (side)}
    <div class="pieces">
      <strong>{SIDE_NAMES[side]}</strong>
      {#each roles as [role, letter] (role)}
        {@const count = pieces.filter((p) => p.color === side && p.role === role).length}
        <span title={count + ' ' + role + (count === 1 ? '' : 's')} class:missing={!count}>
          <img alt="" width="21" height="21" src={`/pieces/${side === 'white' ? 'w' : 'b'}${letter}.svg`} />
          {count}<span class="visually-hidden">{' ' + role + (count === 1 ? '' : 's')}</span>
        </span>
      {/each}
    </div>
  {/each}
</section>

<style>
  .material {
    margin-top: auto; border-top: var(--hair) solid var(--line); padding: 0.65rem;
    flex: none; container-type: inline-size;
  }
  h3 { margin: 0 0 0.35rem; color: var(--muted); font-size: 0.8rem; font-weight: 600; }
  .pieces {
    display: grid; align-items: center; grid-template-columns: 3rem repeat(5, 1fr);
    font-size: 0.775rem; min-height: 1.8rem; font-variant-numeric: tabular-nums;
  }
  .pieces > span { display: inline-flex; justify-content: center; align-items: center; }
  .missing { color: var(--muted); }
  .missing img { opacity: 0.45; }
  @media (prefers-color-scheme: dark) {
    img { background: var(--square-light); border-radius: 4px; margin-right: 0.12rem; }
  }
  @container (max-width: 14rem) {
    .pieces { grid-template-columns: 2.7rem repeat(5, 1fr); }
    img { width: 18px; height: 18px; }
  }
</style>
