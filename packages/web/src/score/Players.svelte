<script lang="ts">
  import { otherSide, SIDE_NAMES, type Side } from '@chess-coach/shared/chess';
  import type { GameDetail } from '@chess-coach/shared/protocol';
  import Piece from '../components/Piece.svelte';
  import type { gameInfo, material } from './score.ts';

  let { game, side, info, taken, turn, before, trying }: {
    game: GameDetail;
    side: Side;
    info: ReturnType<typeof gameInfo>;
    taken: ReturnType<typeof material>;
    turn?: string;
    before?: number;
    trying?: Side | 'both';
  } = $props();

  const count = $derived(taken.balance * (side === 'white' ? 1 : -1));
  const captures = $derived(taken[side]);
  const label = $derived(SIDE_NAMES[side]);
</script>

<div class="player" aria-label={label} role="group">
  <span class="token" class:white={side === 'white'}></span>
  {#if trying}
    <strong>{trying === side ? 'You · ' : ''}{label}</strong>
  {:else}
    <strong title={game[side]}>{game[side]}</strong>
    {#if info[side]}<span class="rating">{info[side]}</span>{/if}
  {/if}
  {#if captures.length || count > 0}
    <div class="pieces" role="img" aria-label={`${label}${captures.length ? ' took ' + captures.join(', ') : ''}${count > 0 ? ' +' + count + ' in material' : ''}`}>
      {#each captures as role, i (i)}
        <span class="taken"><Piece {role} color={otherSide(side)} /></span>
      {/each}
      {#if count > 0}<b>+{count}</b>{/if}
    </div>
  {/if}
  {#if turn}
    <span role="status" class="turn">{#if before}<span class="visually-hidden">Before {before} · </span>{/if}{turn}</span>
  {:else if !trying}
    <div class="event">{game.source === 'sample' ? 'Sample game' : info.event?.replace(/ https?:\S+/, '') /* Lichess ends a tournament's name with its address. */}</div>
  {/if}
</div>
<style>
  .player { container-type: inline-size; display: flex; height: var(--bar); align-items: center; gap: 8px; min-width: 0; font-weight: var(--weight-medium); }
  strong, .event { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  strong { font-size: var(--type-16); letter-spacing: var(--space-tight); font-weight: var(--weight-heavy); }
  .token { background: #211f1e; border-radius: 50%; width: 13px; height: 13px; flex: none; box-shadow: inset 0 0 0 1px var(--muted); }
  .token.white { background: #fffdf8; }
  .rating, .event { color: var(--muted); font-size: var(--type-13); }
  .event { margin-left: auto; max-width: 35%; }
  .pieces { display: flex; margin-left: 8px; align-items: center; max-width: 35%; gap: 0; flex: 0 1 auto; font-size: var(--type-13); }
  .taken { flex: 1 1 19px; width: 19px; height: 20px; min-width: 0; }
  .taken :global(.piece) { width: 20px; display: block; filter: drop-shadow(.25px .5px .6px #35251199); }
  @media (prefers-color-scheme: dark) {
    /* Filter outside the SVG so WebKit can outline the entire silhouette. */
    .player:has(.token.white) .taken { filter: drop-shadow(0 0 1.35px #fff) drop-shadow(0 0 1px #eee); }
    .taken :global(.piece) { filter: none; }
  }
  b { margin-left: 6px; flex: none; }
  .turn { flex: none; margin-left: auto; border-radius: 30px; font-size: var(--type-13); font-weight: var(--weight-medium); line-height: 1.32; padding: 3px 11px; background: var(--primary); color: var(--primary-text); }
  @media (max-width: 979px), (max-height: 559px), (max-width: 1139px) and (orientation: portrait) {
    .player { padding-inline: var(--edge); gap: 6px; }
    .pieces { margin-left: auto; }
    .event { display: none; }
    .turn { padding: 2px 11px; font-size: var(--type-12); font-weight: var(--weight-medium); }
    .pieces + .turn { margin-left: 7px; }
    @media (max-height: 720px), (max-width: 359px) {
      strong { font-size: var(--type-14); }
      .turn { font-size: var(--type-12); padding-inline: 8px; line-height: 1.23; }
      .token { height: 12px; width: 12px; }
      .pieces { font-size: var(--type-12); }
      .taken { max-width: 15px; height: 16px; }
      .taken :global(.piece) { width: 16px; }
    }
    @media (max-width: 359px) {
      .pieces { max-width: 22%; }
      .player:has(.turn) .rating { display: none; }
    }
  }
  @container (max-width: 345px) {
    .turn { font-size: var(--type-11); padding-inline: 6px; }
    .event, .player:has(.turn) .rating { display: none; }
    .pieces { max-width: 20%; }
  }
  @container (max-width: 251px) { .pieces, .rating { display: none; } }
  /* Large text needs the line for the names. The rating is in the Games list too. */
  :global(html.page-scrolls) .player {
    height: auto; min-height: var(--bar); padding-block: 4px; flex-wrap: wrap;
    .rating, .pieces { display: none; }
  }
</style>
