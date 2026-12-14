<script lang="ts">
  // The score pairs both sides by turn. A short phone has room for three adjacent plies instead.
  import { moveLabel, SIDE_NAMES, turnOf, type PlayedMove, type Side } from '@chess-coach/shared/chess';
  import { scoreTurns } from '../lib/review-score.ts';

  let { moves, ply, short, ongoto }: {
    moves: readonly PlayedMove[];
    ply: number;
    short: boolean;
    ongoto: (ply: number, keyboard: boolean) => void;
  } = $props();
  const id = $props.id();
  const sides: Side[] = ['white', 'black'];
  let width = $state(0);
  const turns = $derived(scoreTurns(moves, ply, width >= 490 ? 5 : 3));
  const first = $derived(Math.max(1, Math.min(ply - 1, moves.length - 2)));
  let focus = $state<number>();
  const selected = $derived(focus && (short
    ? focus >= first && focus < first + 3
    : turns.some((turn) => turn.white === focus || turn.black === focus)) ? focus : ply);

  // One Tab stop. The arrows move through the table, leaving the board
  // on the moment until the Player chooses a cell.
  function chooseKey(event: KeyboardEvent, cursor: number, side: Side): void {
    if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
    const offset: Record<string, number> = {
      ArrowLeft: short ? -1 : -2, ArrowRight: short ? 1 : 2,
      ArrowUp: !short && side === 'black' ? -1 : 0, ArrowDown: !short && side === 'white' ? 1 : 0,
    };
    const step = offset[event.key];
    if (step === undefined) return;
    event.preventDefault();
    const table = (event.currentTarget as HTMLElement).closest('table');
    table?.querySelector<HTMLButtonElement>(`button[data-cursor="${cursor + step}"]`)?.focus();
  }
</script>

{#snippet cell(cursor: number, move: PlayedMove, side: Side)}
  <button type="button" data-cursor={cursor} tabindex={cursor === selected ? 0 : -1}
    onfocus={() => (focus = cursor)} onkeydown={(event) => chooseKey(event, cursor, side)}
    aria-current={cursor === ply ? 'step' : undefined}
    aria-label={`See position after ${moveLabel(move.fenBefore, move.san)}`}
    onclick={(event) => ongoto(cursor, event.detail === 0)}>
    {#if short}<span>{SIDE_NAMES[side]} {moveLabel(move.fenBefore, '').trimEnd()}</span>{/if}{move.san}
  </button>
{/snippet}

<span id={id} hidden>Choose a move with the arrow keys, then press Enter to see the position.</span>
<table class:short aria-label="Moves around this moment" aria-describedby={id} bind:clientWidth={width}>
  {#if short}
    <tbody>
      <tr>
        {#each moves.slice(first - 1, first + 2) as move, i (first + i)}
          <td>{@render cell(first + i, move, turnOf(move.fenBefore))}</td>
        {/each}
      </tr>
    </tbody>
  {:else}
    <thead>
      <tr>
        <td></td>
        {#each turns as turn (turn.number)}
          <th scope="col" class:current={turn.white === ply || turn.black === ply}>{turn.number}</th>
        {/each}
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
              {#if cursor && move}{@render cell(cursor, move, side)}{/if}
            </td>
          {/each}
        </tr>
      {/each}
    </tbody>
  {/if}
</table>

<style>
  table {
    width: 100%; border-collapse: collapse; table-layout: fixed;
    line-height: 1.12; font-size: 1rem; font-variant-numeric: tabular-nums;
  }
  /* Fractional collapsed borders can disappear in WebKit. Keep the inner
     rules a full CSS pixel and lighten the ink instead. */
  table { border-block: 1px solid var(--text); --rule: 1px solid color-mix(in srgb, var(--line) 80%, var(--bg)); }
  thead { border-bottom: 1px solid var(--text); }
  tbody tr + tr { border-top: var(--rule); }
  th, td { padding: 0; }
  th:not(:first-child), td:not(:first-child) { border-left: var(--rule); }
  thead th { height: 1.8rem; font-size: 0.825rem; font-weight: 600; color: var(--muted); text-align: center; }
  thead th.current { color: var(--text); font-weight: 750; }
  thead td { width: 5.5rem; }
  tbody th { text-align: left; padding-left: 0.375rem; font-size: 0.925em; font-weight: 675; }
  td button {
    background: none; color: inherit; border-radius: 0; width: 100%; min-height: var(--tap);
    padding: 0.2rem 0; font-weight: 525; outline-offset: -3px; overflow-wrap: anywhere;
  }
  @media (hover: hover) { td button:hover { background: var(--soft); } }
  td button[aria-current] {
    background: var(--branch); color: var(--branch-text); outline-color: var(--branch-text); font-weight: 750;
  }
  .short { border-block: 0; box-shadow: inset 0 1px var(--text), 0 1px var(--text); }
  .short td:not(:first-child) { border: 0; }
  .short button { padding: 0; font-weight: 575; }
  .short button span { display: block; font-size: 0.75rem; line-height: 1.2; font-weight: 550; margin-bottom: 2px; }
  .short button:not([aria-current]) span { color: var(--muted); }
  @media (max-width: 820px), (max-height: 559px) {
    thead th { height: 1.2rem; }
    thead td { width: 20%; }
  }
  @container score-sheet (min-height: 20rem) {
    thead th { height: 1.75rem; }
    td button { min-height: 3rem; }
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
