<script lang="ts">
  // Count actual captures, including pieces gained through promotion or taken en passant.
  // A PGN starting from a supplied position may have no history of earlier captures.
  import { otherSide, SIDE_NAMES, turnOf, type PlayedMove, type Side } from '@chess-coach/shared/chess';
  import { readLine } from '@chess-coach/shared/coach/explain';
  import type { GameDetail } from '@chess-coach/shared/protocol';

  let { game, side, moves }: {
    game: GameDetail;
    side: Side;
    moves: readonly PlayedMove[];
  } = $props();
  const rating = $derived(game.pgn.match(side === 'white' ? /^\[WhiteElo "(\d+)"\]/m : /^\[BlackElo "(\d+)"\]/m)?.[1]);
  const icons = { pawn: 'P', knight: 'N', bishop: 'B', rook: 'R', queen: 'Q', king: 'K' };
  const taken = $derived(moves.flatMap((move) => {
    if (!move.san.includes('x') || turnOf(move.fenBefore) !== side) return [];
    const piece = readLine(move.fenBefore, [move.uci])[0]?.captured;
    return piece ? [piece] : [];
  }));
</script>

<span class="player">
  <span class="swatch" class:white={side === 'white'}><span class="visually-hidden">{SIDE_NAMES[side]}</span></span>
  <strong title={game[side]}>{game[side]}</strong>
  {#if rating}<span class="muted">{rating}</span>{/if}
  {#if taken.length}
    <span class="captures" title={`Captured: ${taken.join(', ')}`}>
      {#each taken as role, i (i)}
        <img alt={`${SIDE_NAMES[otherSide(side)]} ${role}`} src={`/pieces/${side === 'white' ? 'b' : 'w'}${icons[role]}.svg`} />
      {/each}
    </span>
  {/if}
</span>

<style>
  .player { display: inline-flex; gap: 0.5rem; align-items: center; min-width: 0; font-size: 1rem; }
  .swatch { width: 0.8rem; height: 0.8rem; background: #171712; border: 1px solid currentColor; flex: none; }
  .white { background: white; }
  strong { text-overflow: ellipsis; white-space: nowrap; overflow: hidden; }
  .muted { font-size: 0.9rem; }
  .captures { display: inline-flex; padding-left: 0.7rem; }
  img { width: 1.2rem; margin-left: -0.34rem; }
  @media (prefers-color-scheme: dark) {
    img { filter: drop-shadow(0 0 1px white); }
  }
  @container (max-width: 36rem) { .captures { display: none; } }
  @container (max-width: 28rem) { .muted { display: none; } }
</style>
