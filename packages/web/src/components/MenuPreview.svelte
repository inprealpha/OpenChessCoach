<script lang="ts">
  // A compact diagram for the wide menu. A bundled Lesson can still be
  // previewed when the desktop is unavailable. Never show a continuation
  // from a game the player chose to practise blind.
  import { moveLabel, playLine, SIDE_NAMES, turnOf, type Side } from '@chess-coach/shared/chess';
  import type { CatalogueItem } from '@chess-coach/shared/content/course';
  import type { GameSummary } from '@chess-coach/shared/protocol';
  import { api } from '../lib/api.svelte.ts';
  import { loadLesson } from '../lib/content.ts';
  import { choiceOf } from '../lib/folds.ts';
  import Diagram from './Diagram.svelte';
  import StudyIcon from './StudyIcon.svelte';

  let { latest, lesson }: { latest: GameSummary | undefined; lesson: CatalogueItem | undefined } = $props();
  interface Preview {
    title: string;
    caption: string;
    fen: string;
    side: Side;
    last?: { label: string; uci: string } | undefined;
    game?: GameSummary;
  }
  let diagram = $state<Preview>();

  async function preview(game: GameSummary | undefined, next: CatalogueItem | undefined): Promise<Preview | undefined> {
    if (game && choiceOf(`review-first-${game.id}`, ['practice', 'review'], 'review') !== 'practice') {
      try {
        const detail = await api.request('games.get', { gameId: game.id });
        const last = playLine(detail.startFen, detail.moves.slice(0, 6)).at(-1);
        return {
          game,
          title: game.opening || `Against ${game.opponent}`,
          caption: `You had ${SIDE_NAMES[game.playerSide]} · vs ${game.opponent} · ${game.result === '1/2-1/2' ? '½–½' : game.result}`,
          fen: last?.fenAfter ?? detail.startFen,
          side: game.playerSide,
          last: last && { label: moveLabel(last.fenBefore, last.san), uci: last.uci },
        };
      } catch {
        // A deleted game or dropped connection need not interrupt the menu.
      }
    }
    if (!next) return;
    const part = (await loadLesson(next.id))?.parts[0];
    if (!part) return;
    return { title: next.name, caption: next.goal, fen: part.fen, side: part.side };
  }

  $effect(() => {
    let active = true;
    void preview(api.state === 'online' ? latest : undefined, lesson).then((result) => {
      if (active) diagram = result;
    }, () => {
      if (active) diagram = undefined;
    });
    return () => { active = false; };
  });
</script>

{#if diagram}
  {@const game = diagram.game}
  <aside class="card" aria-label={game ? 'Latest game' : 'Lesson preview'}>
    <div>
      <p class="eyebrow">{game ? 'Latest game' : 'Lesson preview'}</p>
      <h2>{diagram.title}</h2>
      {#if game}<p class="muted">{diagram.caption}</p>{/if}
    </div>
    <figure>
      <Diagram fen={diagram.fen} orientation={diagram.side} last={diagram.last?.uci}
        label={`${diagram.title} with ${SIDE_NAMES[diagram.side]} at the bottom`} />
      <figcaption>
        <strong>{SIDE_NAMES[turnOf(diagram.fen)]} to move</strong>
        {#if diagram.last}<span>After {diagram.last.label}</span>{/if}
      </figcaption>
    </figure>
    {#if game}
      <div class="links">
        <a href={`#/review/${game.id}`}>{game.hasReview ? 'Reopen Review' : 'Review this game'} <StudyIcon name="right" size={17} /></a>
        <a href={`#/board?fen=${encodeURIComponent(diagram.fen)}`}>Explore position <StudyIcon name="right" size={17} /></a>
      </div>
    {:else}
      <p class="muted goal">{diagram.caption}</p>
    {/if}
  </aside>
{/if}

<style>
  aside { display: grid; gap: 1rem; align-content: start; padding: 1.2rem; }
  h2 { font: bold 1.45rem/1.15 var(--title); letter-spacing: -0.015em; margin: 0.35rem 0 0.25rem; }
  p, figure { margin: 0; }
  .muted { font-size: 0.875rem; line-height: 1.45; }
  figcaption, .links { display: flex; align-items: center; justify-content: space-between; gap: 0.4rem; flex-wrap: wrap; }
  figcaption { font-size: 0.825rem; margin-top: 0.65rem; color: var(--muted); }
  .links, .goal { border-top: var(--hair) solid var(--line); padding-top: 0.5rem; }
  a {
    display: inline-flex; align-items: center; gap: 0.25rem; min-height: var(--tap);
    text-decoration: none; font-size: 0.85rem; font-weight: 600;
  }
  a:hover { text-decoration: underline; }
  @media (max-width: 68rem) {
    aside { padding: 1rem; }
    a { font-size: 0.8rem; gap: 0.1rem; }
  }
</style>
