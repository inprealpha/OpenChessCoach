<script lang="ts">
  import { moveNumberOf, turnOf, type PlayedMove } from '@chess-coach/shared/chess';
  let { moves, ply, onpick }: { moves: PlayedMove[]; ply: number; onpick: (cursor: number) => void } = $props();

  // A PGN may start with Black, or with a move number other than one.
  const columns = $derived.by(() => {
    const focus = moves[ply - 1];
    if (!focus) return [];
    const number = moveNumberOf(focus.fenBefore);
    const white = ply - (turnOf(focus.fenBefore) === 'black' ? 1 : 0);
    return [-1, 0, 1].map(offset => ({ number: number + offset, white: white + offset * 2 }))
      .filter(c => c.white + 1 >= 1 && c.white <= moves.length);
  });
</script>

<table aria-label="Game around this move">
  <thead><tr><th>Move</th>{#each columns as c (c.number)}<th scope="col">{c.number}</th>{/each}</tr></thead>
  <tbody>
    {#each ['White', 'Black'] as side, i (side)}
      <tr>
        <th scope="row">{side}</th>
        {#each columns as c (c.number)}
          {@const cursor = c.white + i}
          {@const move = moves[cursor - 1]}
          <td>
            {#if move}
              <button type="button" aria-current={cursor === ply ? 'step' : undefined}
                aria-label={`View ${side} move ${c.number}, ${move.san}`} onclick={() => onpick(cursor)}>{move.san}</button>
            {/if}
          </td>
        {/each}
      </tr>
    {/each}
  </tbody>
</table>

<style>
  table { width: 100%; border-collapse: collapse; table-layout: fixed; margin: 0.35rem 0 0.6rem; border-block: 1px solid var(--text); }
  th, td { padding: 0; text-align: center; border-bottom: 1px solid var(--line); }
  th { font-size: 0.85rem; line-height: 1.7; }
  th:first-child { text-align: left; width: 18%; }
  th + th, td { border-left: 1px solid var(--line); }
  tr:last-child > * { border-bottom: 0; }
  button { background: none; color: inherit; border-radius: 0; width: 100%; padding: 0; font: 500 0.98rem var(--notation); }
  button[aria-current] { background: var(--signal); color: var(--signal-text); font-weight: 800; }
  @media (hover: hover) { button:hover { box-shadow: inset 0 0 0 2px var(--text); } }
  @container (height < 14.5rem) { table { display: none; } }
</style>
