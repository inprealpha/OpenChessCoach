<script lang="ts">
  // Keep the side fixed across both rows even when the board is flipped.
  import type { Snippet } from 'svelte';
  import { moveLabel, SIDE_NAMES, type PlayedMove } from '@chess-coach/shared/chess';
  import type { MoveGrade } from '@chess-coach/shared/grader';
  import type { WinningChances } from '@chess-coach/shared/winning-chances';
  import type { reviewTrade } from '../lib/review-score.ts';
  import ReviewTrade from './ReviewTrade.svelte';

  let { played, response, after, best, reply, estimate, stacked = false, expanded, detail, grade, row, change }: {
    played: PlayedMove;
    response?: PlayedMove;
    after: WinningChances;
    best: PlayedMove;
    reply?: PlayedMove;
    estimate: WinningChances;
    stacked?: boolean;
    expanded?: boolean;
    detail?: ReturnType<typeof reviewTrade>;
    grade?: MoveGrade;
    row?: Snippet<[Snippet]>;
    change?: Snippet;
  } = $props();
  const side = $derived(SIDE_NAMES[after.side]);
</script>

{#snippet odds(isGame: boolean)}
  {@const chances = isGame ? after : estimate}
  <span class="score" class:played={isGame} class:trade={expanded} title={chances.text}>
    <span class="number">
      {#if !stacked && !chances.mate}<span class="side">{side}&nbsp;</span>{/if}
      {#if isGame && change}{@render change()}{:else}{chances.short}{/if}
    </span>
    {#if !chances.mate}
      <span class="track" aria-hidden="true"><span style:width={chances.percent + '%'}></span></span>
    {/if}
  </span>
{/snippet}

{#snippet comparison(label: string, move: PlayedMove, next: PlayedMove | undefined)}
  <div class="entry">
    <strong>{label}</strong>
    <span class="move">{stacked ? move.san : moveLabel(move.fenBefore, move.san)}</span>
    <span class="reply">{next?.san ?? '—'}</span>
    {@render odds(label === 'Played')}
  </div>
{/snippet}

{#if expanded && detail && grade}
  <ReviewTrade {played} {response} {best} {reply} {grade} {detail} {side} {row} {odds} />
{:else}
  <section class:stacked class:percentages={!stacked && !after.mate && !estimate.mate}
    class="comparison" aria-label={side + '’s winning chances after each move'}>
    {#if stacked}<h3>{side} chances</h3>
    {:else}
      <div class="heading" aria-hidden="true"><span></span><span>Move</span><span class="reply">Reply</span><span>{side} after the move</span></div>
      <span class="measure" aria-hidden="true">{side}’s <br>winning chances</span>
    {/if}
    {@render comparison('Played', played, response)}
    {@render comparison('Best', best, reply)}
  </section>
{/if}

<style>
  .comparison { border-block: 1px solid var(--text); font-variant-numeric: tabular-nums; }
  /* Both bars share a start even for a long promotion or a three-digit turn. */
  .comparison:not(.stacked) {
    display: grid; grid-template-columns: 14% minmax(21%, max-content) 18% minmax(0, 1fr);
    column-gap: 0.2rem; padding-inline: 0.375rem;
  }
  .heading, .entry {
    display: grid; grid-column: 1 / -1; grid-template-columns: subgrid; align-items: center;
    font-size: 1rem; min-height: 2.5rem; line-height: 1.2;
  }
  .heading { font-size: 0.825rem; color: var(--muted); font-weight: 550; min-height: 1.75rem; border-bottom: var(--hair) solid var(--line); }
  .entry strong { font-size: 0.925em; font-weight: 675; color: var(--branch); }
  .entry + .entry strong { color: var(--review-best); }
  .entry + .entry { border-top: var(--hair) solid var(--line); }
  .move, .score { font-weight: 650; }
  .score { display: flex; align-items: center; gap: 0.7rem; }
  .number { flex: none; min-width: 3.5em; }
  .trade .number { text-align: right; min-width: 6.5rem; max-width: 100%; }
  .measure, .side { display: none; }
  .track { flex: 1 1 auto; background: color-mix(in srgb, var(--text) 16%, var(--bg)); height: 0.5rem; }
  .track > span { display: block; height: 100%; background: var(--review-best); }
  .played .track > span { background: var(--branch); }
  @media (max-width: 820px), (max-height: 559px) {
    .comparison:not(.stacked) {
      grid-template-columns: 19% minmax(26%, max-content) 1fr;
      padding-block: 0.22rem; border-top: 0; border-bottom: var(--hair) solid var(--line);
    }
    .heading, .reply { display: none; }
    .entry { font-size: 0.925rem; min-height: 1.3125rem; }
    .entry strong { font-size: 1em; }
    .entry + .entry { border: 0; }
    .score { gap: 0.625rem; font-weight: 700; }
    .number { min-width: 0; text-align: right; }
    .side { display: inline; margin-right: 0.15rem; font-weight: 500; font-size: 0.925em; color: var(--muted); }
    .move { font-weight: 525; }
    .track { height: 0.375rem; }
    .comparison:not(.stacked) .number, .trade .number { min-width: min(5.75rem, 51%); }
    /* The two percentages share a point of view, even on a flipped board. */
    @container (min-width: 21rem) {
      .comparison.percentages { grid-template-columns: 15% minmax(21%, max-content) auto minmax(0, 1fr); }
      .percentages .entry { grid-row: 1; }
      .percentages .entry + .entry { grid-row: 2; }
      .percentages .measure {
        display: block; grid-row: 1 / 3; grid-column: 3; align-self: center; text-align: right;
        font-size: 0.8rem; line-height: 1.25; font-weight: 510; letter-spacing: -0.02em;
        color: var(--muted); padding-inline: 0.35rem; border-left: var(--hair) solid var(--line);
      }
      .percentages .score { grid-column: 4; gap: 0.5rem; }
      .comparison.percentages .number { min-width: 2.55rem; }
      .percentages .side { position: absolute; width: 1px; height: 1px; clip-path: inset(50%); overflow: hidden; }
    }
  }
  @container (max-width: 25rem) {
    .entry, .heading { font-size: 0.875rem; }
  }
  @container score-sheet (min-height: 20rem) {
    .entry { min-height: 1.65rem; font-size: 0.9375rem; }
  }
  @container (max-width: 19rem) {
    .comparison:not(.stacked) { padding-inline: 0.15rem; }
    .entry { font-size: 0.825rem; }
    .trade .track { display: none; }
    .trade { justify-content: flex-end; }
  }
  /* At large text sizes keep the player and the value. The bar is redundant. */
  @container (max-width: 16rem) {
    .comparison:not(.stacked) { grid-template-columns: auto 1fr auto; padding-inline: 0; }
    .entry { font-size: 0.8rem; }
    .track, .heading, .reply { display: none; }
    .side { display: inline; }
  }
  @container (max-width: 13rem) {
    .comparison:not(.stacked) { column-gap: 0.18rem; }
    .entry { font-size: 0.7rem; min-height: 1.5em; }
    .comparison:not(.stacked) .number, .trade .number { min-width: 0; }
  }
  @container (max-width: 10rem) {
    .entry { font-size: 0.625rem; }
  }
  @container notes (max-height: 9rem) {
    .comparison:not(.stacked) { padding-block: 0; }
    .entry { min-height: 1.35em; }
  }
  .stacked { border: none; }
  .stacked h3 { font-size: 0.925rem; margin: 0; border-bottom: 1px solid var(--text); padding-bottom: 0.35rem; }
  .stacked .entry { display: flex; flex-direction: column; align-items: stretch; padding: 0.4rem 0; font-size: 0.8125rem; }
  .stacked .number { text-align: left; }
  .stacked .entry strong { font-weight: 500; }
  .stacked .entry .move { font-weight: 700; font-size: 1.125rem; }
  .stacked .reply { display: none; }
  @container (max-width: 6.75rem) {
    .stacked h3 { font-size: 0.8rem; }
    .stacked .entry { padding: 0.15rem 0; }
    .stacked .entry .move { font-size: 0.925rem; }
  }
</style>
