<script lang="ts">
  // On a phone the summary from games.list is enough to reopen the game. Only the
  // wider preview asks for its moves. A blind practice choice hides both previews.
  import { moveLabel, playLine, SIDE_NAMES, turnOf } from '@chess-coach/shared/chess';
  import type { CatalogueItem } from '@chess-coach/shared/content/course';
  import type { GameSummary } from '@chess-coach/shared/protocol';
  import { api } from '../lib/api.svelte.ts';
  import { choiceOf } from '../lib/folds.ts';
  import Diagram from './Diagram.svelte';
  import LessonDiagram from './LessonDiagram.svelte';
  import StudyIcon from './StudyIcon.svelte';

  let { latest, lesson, compact = false }: {
    latest: GameSummary | undefined;
    lesson?: CatalogueItem | undefined;
    compact?: boolean;
  } = $props();

  const game = $derived(latest && choiceOf(`review-first-${latest.id}`, ['practice', 'review'], 'review') === 'review' ? latest : undefined);
  const date = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  const day = $derived(game?.date ? Date.parse(game.date) : NaN);

  async function opening(id: number) {
    try {
      const detail = await api.request('games.get', { gameId: id });
      const last = playLine(detail.startFen, detail.moves.slice(0, 6)).at(-1);
      return { fen: last?.fenAfter ?? detail.startFen, last };
    } catch {
      // A deleted game or dropped connection need not interrupt the menu.
      return undefined;
    }
  }
  const diagram = $derived(!compact && game && api.state === 'online' ? opening(game.id) : undefined);
</script>

{#if game}
  <aside class:compact aria-label="Latest game">
    <header>
      <h2>Latest game</h2>
      {#if Number.isFinite(day)}<span>{date.format(day)}</span>{/if}
    </header>
    <div class="players">
      <span><i aria-label="White" role="img"></i>{game.white}</span>
      <strong>{game.result === '1/2-1/2' ? '½ – ½' : game.result.replace('-', ' – ')}</strong>
      <span>{game.black}<i aria-label="Black" role="img"></i></span>
    </div>
    {#if game.opening}<p class="opening">{game.opening}</p>{/if}
    {#snippet review()}
      <a href={`#/review/${game.id}`}>{game.hasReview ? 'Reopen Review' : 'Review this game'} <StudyIcon name="arrow" size={18} /></a>
    {/snippet}
    {#if compact}
      <div class="links"><span>You had {SIDE_NAMES[game.playerSide]}</span>{@render review()}</div>
    {:else}
      {#await diagram then position}
        {#if position}
          <figure>
            <Diagram fen={position.fen} orientation={game.playerSide} last={position.last?.uci}
              label={`${game.opening || 'Latest game'} with ${SIDE_NAMES[game.playerSide]} at the bottom`} />
            <figcaption>
              <strong>{SIDE_NAMES[turnOf(position.fen)]} to move</strong>
              {#if position.last}<span>After {moveLabel(position.last.fenBefore, position.last.san)}</span>{/if}
            </figcaption>
          </figure>
        {/if}
        <div class="links">
          {@render review()}
          {#if position}
            <a href={`#/board?fen=${encodeURIComponent(position.fen)}`}>Explore position <StudyIcon name="right" size={17} /></a>
          {/if}
        </div>
      {/await}
    {/if}
  </aside>
{:else if lesson && !compact}
  <aside aria-label="Lesson preview">
    <header><h2>Lesson preview</h2></header>
    <p class="opening">{lesson.name}</p>
    <LessonDiagram {lesson} />
  </aside>
{/if}

<style>
  header, figcaption, .links {
    display: flex; justify-content: space-between; align-items: center; gap: 0.2rem 0.5rem; flex-wrap: wrap;
    font-size: 0.875rem; color: var(--muted);
  }
  header { min-height: 2.125rem; }
  h2 { font-size: 1.125rem; font-weight: 700; color: var(--text); margin: 0; letter-spacing: -0.025em; }
  .players {
    display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
    align-items: center; gap: 0.6rem; min-height: 3rem; font-weight: 660; font-size: 1.125rem;
    border-block: 1px solid var(--text); border-bottom-color: var(--line);
  }
  .players > span { display: flex; align-items: center; gap: 0.5rem; line-height: 1.16; padding-block: 0.25rem; }
  .players > span:last-child { justify-content: flex-end; text-align: right; }
  i { flex: none; display: block; width: 0.78rem; height: 0.78rem; background: white; border: 1px solid var(--text); }
  .players > span:last-child i { background: black; }
  strong { color: var(--text); }
  .players strong {
    display: grid; align-self: stretch; place-items: center; border-inline: 1px solid var(--line);
    min-width: 4.65em; font-variant-numeric: tabular-nums;
  }
  .opening { margin: 1rem 0; font-size: 1.2rem; font-weight: 695; line-height: 1.22; letter-spacing: -0.03em; }
  figure { margin: 0; }
  figcaption { min-height: 2.5rem; border-bottom: 1px solid var(--text); }
  .links { min-height: 3.5rem; }
  a {
    display: inline-flex; align-items: center; gap: 0.4rem; min-height: var(--tap);
    text-decoration: none; font-size: 1rem; font-weight: 650;
  }
  a:hover { text-decoration: underline; }
  .compact { padding-block: 0.48rem; border-top: 1px solid var(--text); }
  .compact header { min-height: 1.94rem; }
  .compact h2 { font-size: 1rem; }
  .compact .players { min-height: 2.625rem; font-size: 1.05rem; }
  .compact .opening { margin: 0.45rem 0 0; font-size: 0.94rem; font-weight: 550; letter-spacing: -0.015em; }
  .compact .links { min-height: 0; }
  .compact a { font-size: 0.94rem; }
  @media (max-width: 360px) {
    .compact .players { font-size: 0.94rem; }
  }
</style>
