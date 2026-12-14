<script lang="ts">
  // The compact note and the full score use the same two consequences.
  // Only on desktop does the first line double as the moment's toggle.
  import type { Snippet } from 'svelte';
  import { moveLabel, turnOf, type PlayedMove } from '@chess-coach/shared/chess';
  import type { MoveGrade } from '@chess-coach/shared/grader';
  import type { reviewTrade } from '../lib/review-score.ts';

  let { played, response, best, reply, grade, detail, side, row, odds }: {
    played: PlayedMove;
    response?: PlayedMove;
    best: PlayedMove;
    reply?: PlayedMove;
    grade: MoveGrade;
    detail: NonNullable<ReturnType<typeof reviewTrade>>;
    side: string;
    row?: Snippet<[Snippet]>;
    odds: Snippet<[boolean]>;
  } = $props();
</script>

{#snippet entry(isGame: boolean)}
  {@const move = isGame ? played : best}
  {@const next = isGame ? response : reply}
  {@const text = isGame ? detail.played : detail.better}
  {#snippet facts()}
    <span class="facts">
      <strong>{moveLabel(move.fenBefore, move.san)}</strong>
      <span class="grade" class:mistake={isGame} title={'Move Grade: ' + (isGame ? grade : 'Best')}>{isGame ? grade : 'Best'}</span>
      {#if row}<span class="reply">{next ? (turnOf(next.fenBefore) === 'black' ? '…' : '') + next.san : '—'}</span>{/if}
      {@render odds(isGame)}
    </span>
  {/snippet}
  <div class="choice">
    {#if isGame && row}{@render row(facts)}{:else}{@render facts()}{/if}
    <p>
      {#each text.split(/(…\S+)/) as part, i (i)}
        {#if part.startsWith('…')}<span class="san">{part}</span>{:else}{part}{/if}
      {/each}
    </p>
  </div>
{/snippet}

<section class:desktop={!!row} aria-label={side + '’s winning chances after each move'}>
  {#if row}
    <div class="heading" aria-hidden="true"><span>Move</span><span>Grade</span><span>Reply</span><span>{side} after the move</span></div>
  {:else}
    <div class="measure" aria-hidden="true">{side}’s winning chances after each move</div>
  {/if}
  {@render entry(true)}
  {@render entry(false)}
</section>

<style>
  section { --columns: 25% 23% minmax(0, 1fr); padding-inline: 0.375rem; font-variant-numeric: tabular-nums; }
  .heading, .facts {
    display: grid; align-items: center; grid-template-columns: var(--columns); width: 100%;
    min-height: 1.875rem; line-height: 1.25; font-size: 0.925rem; letter-spacing: -0.015em; font-weight: 525;
  }
  strong { font-size: 1.0625rem; letter-spacing: -0.022em; font-weight: 750; overflow-wrap: anywhere; }
  .grade { color: var(--accent); font-size: 0.875rem; font-weight: 650; }
  .grade.mistake { color: var(--branch); }
  .measure { display: none; }
  @container notes (min-height: 16.5rem) and (min-width: 20rem) {
    .measure { display: block; padding-block: 0.25rem; font-size: 0.8125rem; font-weight: 550; color: var(--muted); }
  }
  p { margin: 0; line-height: 1.32; font-size: 1rem; text-wrap: balance; letter-spacing: -0.017em; }
  .san { white-space: nowrap; }
  .choice { padding-bottom: 0.75rem; }
  .choice + .choice { border-top: var(--hair) solid var(--line); }
  .desktop { --columns: 20% 18% 16% minmax(0, 1fr); border-top: 1px solid var(--text); }
  .desktop .facts { min-height: var(--tap); font-size: 1rem; }
  .desktop .heading { color: var(--muted); font-size: 0.825rem; border-bottom: var(--hair) solid var(--line); }
  .desktop strong { font-size: 1.25rem; }
  .desktop p { line-height: 1.45; font-size: 1.0625rem; }
  .desktop .choice { padding-bottom: 1.25rem; }
  .desktop .choice:last-child { padding-bottom: 1.75rem; }
  @container (max-width: 30rem) {
    .desktop { --columns: 24% 23% 17% minmax(0, 1fr); }
    .desktop strong { font-size: 1rem; }
    .desktop .facts, .desktop p { font-size: 0.925rem; }
  }
  @container (max-width: 22rem) {
    .desktop { --columns: 1fr 1fr 1fr; }
    .desktop .heading { display: none; }
    .desktop .reply { display: none; }
    .facts { font-size: 0.875rem; }
    strong { font-size: 0.96rem; }
    p { font-size: 0.9375rem; }
  }
  @container (max-width: 19rem) {
    section { --columns: 30% 32% minmax(0, 1fr); }
    .grade { font-size: 0.8125rem; }
    .choice { padding-bottom: 0.5rem; }
  }
  @container (max-width: 17rem) {
    section { --columns: 1fr auto; }
    .grade { grid-column: 1; grid-row: 2; }
    .facts { padding-block: 0.25rem; }
    .desktop { --columns: 1fr 1fr; }
    .desktop .reply { display: block; }
    .facts :global(.score) { grid-column: 2; grid-row: 1; }
  }
  @container (max-width: 13rem) {
    .facts, .grade { font-size: 0.675rem; }
    strong, p { font-size: 0.8125rem; }
  }
  @container notes (max-height: 16.5rem) and (min-width: 20rem) {
    .facts { min-height: 1.5rem; }
    p { font-size: 0.9rem; line-height: 1.23; }
    .choice { padding-bottom: 0.25rem; }
  }
  @container notes (min-height: 22rem) and (min-width: 20rem) {
    .measure { display: flex; align-items: center; min-height: 2.5rem; font-size: 0.925rem; border-bottom: var(--hair) solid var(--line); }
  }
  @container notes (min-height: 22rem) {
    .facts { min-height: 2.625rem; }
    p { font-size: 1.0625rem; line-height: 1.45; }
    .choice { padding-bottom: 1.125rem; }
  }
</style>
