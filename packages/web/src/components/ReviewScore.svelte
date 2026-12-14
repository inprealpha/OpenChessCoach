<script lang="ts">
  // Keep both sides' moves in the same column. A cell steps to the position after that move.
  import { moveLabel, SIDE_NAMES, type PlayedMove, type Side } from '@chess-coach/shared/chess';
  import { scoreTurns } from '../lib/review-score.ts';

  let { moves, ply, ongoto }: {
    moves: readonly PlayedMove[];
    ply: number;
    ongoto: (ply: number, keyboard: boolean) => void;
  } = $props();
  const id = $props.id();
  const sides: Side[] = ['white', 'black'];
  let width = $state(0);
  const turns = $derived(scoreTurns(moves, ply, width >= 490 ? 5 : 3));
  let focus = $state<number>();
  const selected = $derived(focus && turns.some((turn) => turn.white === focus || turn.black === focus) ? focus : ply);

  // One Tab stop. The arrows move through the table, leaving the board
  // on the moment until the Player chooses a cell.
  function chooseKey(event: KeyboardEvent, cursor: number, side: Side): void {
    if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
    const offset: Record<string, number> = {
      ArrowLeft: -2, ArrowRight: 2, ArrowUp: side === 'black' ? -1 : 0, ArrowDown: side === 'white' ? 1 : 0,
    };
    const step = offset[event.key];
    if (step === undefined) return;
    event.preventDefault();
    const table = (event.currentTarget as HTMLElement).closest('table');
    table?.querySelector<HTMLButtonElement>(`button[data-cursor="${cursor + step}"]`)?.focus();
  }
</script>

<span id={id} hidden>Choose a move with the arrow keys, then press Enter to see the position.</span>
<table aria-label="Moves around this moment" aria-describedby={id} bind:clientWidth={width}>
  <thead>
    <tr>
      <td></td>
      {#each turns as turn (turn.number)}<th scope="col">{turn.number}</th>{/each}
    </tr>
  </thead>
  <tbody>
    {#each sides as side (side)}
      <tr>
        <th scope="row">{SIDE_NAMES[side]}</th>
        {#each turns as turn (turn.number)}
          {@const cursor = turn[side]}
          {@const move = cursor ? moves[cursor - 1] : null}
          <td>
            {#if cursor && move}
              <button type="button" data-cursor={cursor} tabindex={cursor === selected ? 0 : -1}
                onfocus={() => (focus = cursor)} onkeydown={(event) => chooseKey(event, cursor, side)}
                aria-current={cursor === ply ? 'step' : undefined}
                aria-label={`See position after ${moveLabel(move.fenBefore, move.san)}`}
                onclick={(event) => ongoto(cursor, event.detail === 0)}>{move.san}</button>
            {/if}
          </td>
        {/each}
      </tr>
    {/each}
  </tbody>
</table>

<style>
  table {
    width: 100%; border-collapse: collapse; table-layout: fixed;
    line-height: 1.12; font-size: 1rem; font-variant-numeric: tabular-nums;
  }
  tr { border-block: 1px solid var(--text); }
  th, td { padding: 0; }
  th:not(:first-child), td:not(:first-child) { border-left: 1px solid var(--line); }
  thead th { height: 1.9rem; font-size: 0.9rem; text-align: center; }
  thead td { width: 5.5rem; }
  tbody th { text-align: left; padding-left: 0.6rem; }
  td button {
    background: none; color: inherit; border-radius: 0; width: 100%; min-height: var(--tap);
    padding: 0.2rem 0; font-weight: 500; outline-offset: -3px; overflow-wrap: anywhere;
  }
  @media (hover: hover) { td button:hover { background: var(--soft); } }
  td button[aria-current] {
    background: var(--branch); color: var(--branch-text); outline-color: var(--branch-text); font-weight: 750;
  }
  @media (max-width: 820px), (max-height: 559px) {
    thead th { height: 1.2rem; }
    thead td { width: 20%; }
  }
  @container (max-width: 21rem) {
    table { font-size: 0.9rem; }
    tbody th { padding-left: 0.25rem; }
  }
  @container (max-width: 16rem) {
    table { font-size: 0.8rem; }
    thead td { width: 25%; }
    tbody th { padding-left: 0; }
  }
</style>
