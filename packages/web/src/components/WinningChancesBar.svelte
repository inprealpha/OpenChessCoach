<script lang="ts">
  // The Winning Chances bar beside the board: White and Black fill it in proportion to the
  // position's Winning Chances, with each side's percentage at its end. The side at the bottom of
  // the board fills it from the bottom, or from the left where the bar lies above the board on a
  // phone. Its value comes from the shared formatter, so it agrees with the Engine lines. Its name and value are the side `names` says: White's on the Board,
  // whoever is at the bottom or to move, as its Engine lines and Lichess show them (#52); the side
  // at the bottom where a screen doesn't say, which is the Player's in a Review and an Engine Game.
  import { otherSide, type Side } from '@chess-coach/shared/chess';
  import type { Score } from '@chess-coach/shared/engine';
  import { winningChancesFor } from '@chess-coach/shared/winning-chances';
  import { profile } from '../lib/profile.svelte.ts';

  interface Props {
    /** The position's evaluation, or null while there is none yet. */
    score: Score | null;
    /** The side whose point of view `score` is from. */
    pov: Side;
    /** The side at the bottom of the board. */
    orientation: Side;
    /** The side whose Winning Chances the bar names and reads out; the side at the bottom unless given. */
    names?: Side;
  }

  let { score, pov, orientation, names }: Props = $props();

  const at = $derived({ rating: profile.lichessRating });
  /** The last evaluation stays in sight while the Engine thinks: without it the bar blinked after every move. */
  let last: { score: Score; pov: Side } | undefined;
  const seen = $derived.by(() => {
    if (score) last = { score, pov };
    return last;
  });
  /** The bottom side's share, which fills the bar from its end. */
  const bottom = $derived(seen && winningChancesFor(seen.score, seen.pov, orientation, at));
  /** What the bar says: the named side's Winning Chances. */
  const named = $derived(score ? winningChancesFor(score, pov, names ?? orientation, at) : null);
  /** Each side's percentage at its own end, top first; a mate shows only at the winner's end ("M3"). */
  const labels = $derived.by(() => {
    if (!seen || !bottom) return [];
    const ends: Side[] = [otherSide(orientation), orientation];
    if (bottom.mate) {
      const { winner, moves } = bottom.mate;
      return [{ side: winner, label: moves === 0 ? '#' : `M${moves}` }];
    }
    return ends.map((side) => ({ side, label: winningChancesFor(seen.score, seen.pov, side, at).short }));
  });
  const name = $derived(`Winning Chances bar: ${named ? named.text : 'the Engine is thinking'}`);
</script>

<div
  class="wc-bar"
  class:waiting={!score}
  role={named ? 'meter' : 'status'}
  aria-label={name}
  aria-valuemin={named ? 0 : undefined}
  aria-valuemax={named ? 100 : undefined}
  aria-valuenow={named ? Math.round(named.percent) : undefined}
  aria-valuetext={named?.text}
  data-orientation={orientation}
>
  <div class="track {otherSide(orientation)}">
    <div class="fill {orientation}" data-testid="bar-fill" data-side={orientation} style:--share={`${bottom?.percent ?? 50}%`}></div>
    {#each labels as l (l.side)}
      <span class="percent {l.side}" class:start={l.side === orientation} data-testid="bar-percent" data-side={l.side} aria-hidden="true">{l.label}</span>
    {/each}
  </div>
</div>

<style>
  .wc-bar {
    /* Beside the board: as tall as the board, which is as wide as its column (see app.css). */
    width: 100%;
    height: min(var(--board-max, 560px), 92vw, calc(100cqw - var(--wc-bar-width) - var(--wc-bar-gap)));
  }
  .track {
    position: relative;
    width: 100%;
    height: 100%;
    border-radius: var(--round-chip);
    overflow: hidden;
    /* A thin ring keeps the bar's edge visible where a side's colour is close to the page's. */
    box-shadow: 0 0 0 1px rgb(0 0 0 / 15%), 0 2px 10px rgb(0 0 0 / 30%);
  }
  /* White and Black occupy fixed ends of the bar in every contrast theme. */
  @media (forced-colors: active) {
    .track { forced-color-adjust: none; outline: 1px solid CanvasText; outline-offset: -1px; }
  }
  @media (prefers-color-scheme: dark) {
    .track { box-shadow: 0 0 0 1px rgb(255 255 255 / 30%), 0 2px 10px rgb(0 0 0 / 30%); }
  }
  .white { background: #f4f4f1; color: #262421; --halo: #f4f4f1; }
  .black { background: #3a3835; color: #f4f4f1; --halo: #3a3835; }
  .fill {
    position: absolute;
    left: 0;
    bottom: 0;
    width: 100%;
    height: var(--share);
    transition: height 0.4s ease, width 0.4s ease;
  }
  /* Most answers come sooner than this, and need no sign that they are awaited. */
  .waiting .track > * { opacity: 0.7; transition: opacity 0.2s 0.5s; }
  .percent {
    position: absolute;
    left: 0;
    right: 0;
    top: 0.25rem;
    background: none;
    text-align: center;
    font-size: var(--type-11);
    font-weight: var(--weight-bold);
    font-variant-numeric: tabular-nums;
    line-height: 1;
    /* Readable where its own side's share is too small to hold it. */
    text-shadow: 0 0 2px var(--halo), 0 0 2px var(--halo);
  }
  .percent.start { top: auto; bottom: 0.25rem; }

  /* Above the board on a phone: a horizontal bar, the bottom side filling from the left. */
  @media (max-width: 820px) {
    .wc-bar {
      width: min(var(--board-max, 560px), 100cqw);
      height: 0.8rem;
      justify-self: center;
      /* Above the board, so the board keeps the full width and the bar reads before it: a thin
         band flush with the board's top edge, its two numbers small inside it. */
      order: -1;
      margin-bottom: 0;
    }
    .track { border-radius: 0; box-shadow: none; }
    .fill { height: 100%; width: var(--share); }
    .percent { top: 50%; transform: translateY(-50%); left: auto; right: 0.35rem; width: auto; }
    .percent.start { top: 50%; bottom: auto; right: auto; left: 0.35rem; }
  }
</style>
