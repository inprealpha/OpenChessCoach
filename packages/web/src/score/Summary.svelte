<script lang="ts">
  // The whole game on one page: the Coach's overview, every key moment with what it cost, and on a
  // phone all the moves. It opens at the start of the game and over any move. A move picked here
  // takes the board to it.
  import type { GradedMove } from '@chess-coach/shared/analysis';
  import { moveLabel, SIDE_NAMES } from '@chess-coach/shared/chess';
  import { overviewSegments, RAN_OUT_WINNING, ranOutWinning } from '@chess-coach/shared/overview';
  import { negateScore } from '@chess-coach/shared/grader';
  import { goWrongWhereHeld } from '@chess-coach/shared/how-common';
  import type { GameDetail, HeldMove, Review } from '@chess-coach/shared/protocol';
  import { leftToTake, repliesTo } from '@chess-coach/shared/second-chance-why';
  import CoachWriting from '../components/CoachWriting.svelte';
  import GradeBadge from '../components/GradeBadge.svelte';
  import { habitCount, practisesHabit } from '../lib/habit.ts';
  import { profile } from '../lib/profile.svelte.ts';
  import { store } from '../lib/storage.ts';
  import { chances, value, type ScoreMove } from './score.ts';
  import Scores from './Scores.svelte';

  let { game, review, moves, current, through, withMoves, onpick, onskip, onwin, testing, ontesting, held, writing, onwrite }: {
    game: GameDetail; review: Review; moves: ScoreMove[]; current: number; through?: number;
    /** The moves aren't beside the board already. */
    withMoves: boolean;
    onpick: (ply: number) => void;
    /** Opens the key moments from the opponent's side, when they had a choice of replies. */
    onskip?: () => void;
    /** The Player won with no key moment: try the winning move again. */
    onwin?: () => void;
    /** The Player's own move the Review has a question about (ADR 0026), and opens it. */
    testing?: GradedMove; ontesting: () => void;
    /** The hardest move the Player got right (ADR 0027). */
    held?: HeldMove;
    /** Whether the Coach is writing the overview, and asks for it again. */
    writing?: 'writing' | 'failed'; onwrite: () => void;
  } = $props();

  /** The overview's text split at the moves it names, and the moves it names that its text doesn't link. */
  const overview = $derived.by(() => {
    const o = review.overview;
    if (!o) return;
    const segments = overviewSegments(o.text, o.moves);
    const linked = new Set(segments.flatMap((p) => (p.move ? [p.move.ply] : [])));
    return { segments, unlinked: o.moves.filter((m) => !linked.has(m.ply)) };
  });

  let rating = $state<number | null>(null);
  void store.get<number | null>('opponentScaleRating').then((r) => (rating = r ?? null), () => undefined);
  /** How many of the key moments left something to take (ADR 0034): the list right above it. */
  const habit = $derived.by(() => {
    if (!practisesHabit(rating, profile.level)) return '';
    const left = review.moments.filter((m) => {
      const move = review.moves[m.ply - 1];
      return move && leftToTake(move.fenBefore, move.uci, { pv: repliesTo(review.moves, m.ply), score: negateScore(move.playedScore) });
    });
    return habitCount(left.length, review.moments.length, true);
  });

  const heldMove = $derived(held && review.moves[held.ply - 1]);

  /** Fewer moves of the Player's than this make a short game, such as one resigned in the opening. */
  const SHORT_GAME = 10;

  /**
   * What a Review with no key moments says, for how the game ended for the Player. Key moments
   * skip moves played once the game was decided, so the text never claims more than "while the
   * game was still open".
   */
  const none = $derived.by(() => {
    if (game.result === (game.playerSide === 'white' ? '1-0' : '0-1')) return 'A clean game: no mistake or blunder from you while the game was still open.';
    if (review.moves.filter((m) => m.side === game.playerSide).length < SHORT_GAME) return 'A short game, with no key moment to walk through. Step through the moves and ask the Coach about any of them.';
    return 'You made no mistake or blunder while the game was still open, so there is no key moment to walk through. Step through the moves and ask the Coach about any of them.';
  });
</script>

{#snippet link(ply: number, name: string, text: string)}<button type="button" class="link" aria-current={current === ply ? 'step' : undefined}
  aria-label={`Go to move ${name}`} onclick={() => onpick(ply)}>{text}</button>{/snippet}

<!-- On a phone the summary is right under the screen's name, and beside the board under a heading of its own. -->
{#snippet part(name: string)}<svelte:element this={withMoves ? 'h2' : 'h3'} class="part">{name}</svelte:element>{/snippet}

<section aria-label="Game summary">
  {#if ranOutWinning(game, review)}<p>{RAN_OUT_WINNING}</p>{/if}
  {#if overview}
    <p class="overview">{#each overview.segments as part, i (i)}{#if part.move}{@render link(part.move.ply, `${part.move.label}, ${part.move.grade}`, part.text)}{:else}{part.text}{/if}{/each}</p>
    {#if overview.unlinked.length}
      <p>Moves it names: {#each overview.unlinked as m, i (m.ply)}{i ? ', ' : ''}{@render link(m.ply, `${m.label}, ${m.grade}`, m.label)}{/each}</p>
    {/if}
  {:else}
    <div aria-live="polite"><CoachWriting state={writing} about="the whole game" onretry={onwrite} /></div>
  {/if}
  {#if onwin}
    <p>You found a winning combination. Try it again with the next moves hidden.</p>
    <button type="button" onclick={onwin}>Find the win as {SIDE_NAMES[game.playerSide]}</button>
  {/if}
  {#if review.moments.length}
    {@render part('Key moments')}
    <ol>
      {#each review.moments as m (m.ply)}
        {@const before = chances(review, m.ply - 1, game.playerSide)}
        {@const after = chances(review, m.ply, game.playerSide)}
        <li>
          <button type="button" class="moment" aria-current={current === m.ply ? 'step' : undefined} onclick={() => onpick(m.ply)}>
            <strong>{moveLabel(m.fenBefore, m.san)}</strong> <GradeBadge grade={m.grade} />
            {#if before && after}<span>{value(before)} → {value(after)}</span>{/if}
          </button>
        </li>
      {/each}
    </ol>
    {#if habit}<p>{habit}</p>{/if}
  {:else if !onwin}
    <p>{none}</p>
  {/if}
  {#if heldMove && held}
    {@render part('You got this right')}
    <ol>
      <li>
        <button type="button" class="moment" aria-current={current === held.ply ? 'step' : undefined} onclick={() => onpick(held.ply)}>
          <strong>{moveLabel(heldMove.fenBefore, heldMove.san)}</strong> <span class="held">{goWrongWhereHeld(held.danger)}.</span>
        </button>
      </li>
    </ol>
  {/if}
  {#if testing}
    {@render part('A choice between good moves')}
    <ol>
      <li>
        <button type="button" class="moment" aria-current={current === testing.ply ? 'step' : undefined} onclick={ontesting}>
          <strong>{moveLabel(testing.fenBefore, testing.san)}</strong> Which would you least like to face?
        </button>
      </li>
    </ol>
  {/if}
  {#if onskip}
    <button type="button" class="secondary switch" onclick={onskip}>Switch sides</button>
    <span class="muted">Find your opponent’s best reply.</span>
  {/if}
  {#if withMoves}
    {@render part('All moves')}
    <Scores {review} {moves} {game} {current} {through} result="" {onpick} />
  {/if}
</section>

<style>
  section { padding-top: 14px; }
  p { margin: 0 0 14px; line-height: 1.45; text-wrap: pretty; }
  .part { margin: 18px 0 0; font-size: 16px; font-weight: 725; letter-spacing: -.035em; }
  .part:first-child, div:empty + .part { margin-top: 0; }
  ol { list-style: none; margin: 6px 0 14px; padding: 0; border-top: 1px solid var(--text); }
  li { border-bottom: 1px solid var(--line); }
  .moment { display: flex; align-items: center; gap: 8px; width: 100%; min-height: 44px; padding: 0 4px; border-radius: 0; background: none; color: var(--text); text-align: left; }
  .moment:hover { background: var(--inset); }
  .moment:focus-visible { outline-offset: -2px; }
  .moment[aria-current] { background: var(--inset); }
  .moment span:last-child { margin-left: auto; font-variant-numeric: tabular-nums; font-weight: 600; }
  .moment strong { flex: none; }
  .moment span.held { margin: 6px 0; font-weight: 475; line-height: 1.3; }
  /* A move the overview names reads as part of its sentence, marked as something to press. */
  .link { display: inline; padding: 0; border: 0; border-radius: 0; background: none; font: inherit; letter-spacing: inherit; color: var(--accent); text-decoration: underline; text-underline-offset: .15em; }
  .link[aria-current] { font-weight: 650; }
  .switch { margin-right: 8px; }
  @media (pointer: coarse) { .switch { min-height: 44px; } }
  :global(html.page-scrolls) .moment { flex-wrap: wrap; padding-block: 8px; }
</style>
