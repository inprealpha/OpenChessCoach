<script lang="ts" module>
  /**
   * What the summary of this game had when it first opened. What comes later would push the key moments from under a finger:
   * the Coach's words have room from the start, and the goal comes below them. It is the same on the way back from a move.
   */
  let first = { gameId: 0, awaited: false, above: false };
</script>

<script lang="ts">
  // The whole game on one page: the Coach's overview, every key moment with what it cost, and on a
  // phone all the moves. It opens at the start of the game and over any move. A move picked here
  // takes the board to it.
  import { flushSync, untrack } from 'svelte';
  import type { GradedMove } from '@chess-coach/shared/analysis';
  import { moveLabel, SIDE_NAMES } from '@chess-coach/shared/chess';
  import { lostTwice, overviewSegments, whatWonIt, wonButNotWon } from '@chess-coach/shared/overview';
  import { endingMove } from '@chess-coach/shared/how-it-ended';
  import { resignedEarly } from '@chess-coach/shared/resigning';
  import { noMoments } from '@chess-coach/shared/key-moments';
  import { goWrongWhereHeld } from '@chess-coach/shared/how-common';
  import type { GameDetail, HeldMove, KeyMoment, Review } from '@chess-coach/shared/protocol';
  import { api } from '../lib/api.svelte.ts';
  import { letGoHere, workInGame } from '../lib/work.svelte.ts';
  import CoachWriting from '../components/CoachWriting.svelte';
  import GradeBadge from '../components/GradeBadge.svelte';
  import { playOnLink, winItLink } from '../lib/play-on.ts';
  import { change, ranOutWith, resignedWith, value, type ScoreMove } from './score.ts';
  import Scores from './Scores.svelte';
  import WorkInGame from './WorkInGame.svelte';
  import Icon from './Icon.svelte';

  let { game, review, way, onall, moves, current, through, withMoves, onpick, onwin, held, writing, onwrite }: {
    game: GameDetail; review: Review;
    /** The key moments the Review leads through, in its order, and what asks for the others. */
    way: readonly KeyMoment[]; onall: () => void;
    moves: ScoreMove[]; current: number; through?: number;
    /** The moves aren't beside the board already. */
    withMoves: boolean;
    onpick: (ply: number) => void;
    /** The Player won with no key moment: try the winning move again. */
    onwin?: () => void;
    /** The hardest move the Player got right. */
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

  function layoutNow(): typeof first {
    if (first.gameId !== game.id) first = { gameId: game.id, awaited: !review.overview && !!review.overviewPending && api.coachReady, above: !!workInGame.now };
    return first;
  }
  const { awaited, above } = untrack(layoutNow);

  let list = $state<HTMLOListElement>();
  /** The button goes, so the keyboard goes on at the first key moment it brought. */
  function showAll(): void {
    const at = way.length;
    onall();
    flushSync();
    list?.querySelectorAll('button')[at]?.focus({ preventScroll: true });
  }

  const heldMove = $derived(held && review.moves[held.ply - 1]);

  const letGo = $derived(letGoHere.now);
  const stopped = $derived(ranOutWith(game, review) ?? wonButNotWon(game, review)?.text);
  const resigned = $derived(resignedWith(game, review));
  const ending = $derived(endingMove(review));
  /** Unless the Coach's overview tells it. */
  const won = $derived.by(() => {
    const it = whatWonIt(game, review);
    return it && !review.overview?.moves.some((m) => m.ply === it.slip.ply) ? it : undefined;
  });

  /** The story of a lost game that the Coach's overview tells, where no Coach writes one. */
  const twice = $derived(!review.overview && !writing && !awaited ? lostTwice(review) : undefined);

  /** What a Review with no key moments says, unless the Coach's overview is there to say it. */
  const none = $derived(noMoments(review.moves, game.playerSide, game.result === (game.playerSide === 'white' ? '1-0' : '0-1'), game.takenBack));
</script>

{#snippet named(m: GradedMove)}{@const name = moveLabel(m.fenBefore, m.san)}{@render link(m.ply, name, name)}{/snippet}

{#snippet link(ply: number, name: string, text: string)}<button type="button" class="link" aria-current={current === ply ? 'step' : undefined}
  aria-label={`Go to move ${name}`} onclick={() => onpick(ply)}>{text}</button>{/snippet}

<!-- On a phone the summary is right under the screen's name, and beside the board under a heading of its own. -->
{#snippet part(name: string)}<svelte:element this={withMoves ? 'h2' : 'h3'} class="part">{name}</svelte:element>{/snippet}

<section aria-label="Game summary">
  {#if stopped || game.onTime}<p>{[stopped, game.onTime].filter(Boolean).join(' ')}</p>{/if}
  {#if ending || resigned}
    <p>{#if ending}{@render link(ending.ply, ending.label, ending.label)} {[ending.did, resigned].filter(Boolean).join(' ')}{:else}{resigned}{/if}</p>
  {/if}
  {#if won}
    <p>What won it: {@render named(won.answer)} after {@render named(won.slip)}.</p>
  {/if}
  {#if twice}
    <p>{@render named(twice.lost)} lost it, {@render named(twice.back)} let you back in, and {@render named(twice.again)} lost it again.</p>
  {/if}
  {#if resignedEarly(game, review)}
    <div class="play-on"><a class="button secondary" href={playOnLink(game, game.playerSide, 'resigned')}>Play on from where you resigned</a></div>
  {:else if letGo}
    <!-- A draw has said it already. -->
    {#if !stopped}<p>Before {@render link(letGo.ply, letGo.move, letGo.move)} you were winning.</p>{/if}
    <div class="play-on"><a class="button secondary" href={winItLink(letGo)}>Win it this time</a></div>
  {/if}
  <div class:awaited>
  {#if overview}
    <p class="overview">{#each overview.segments as part, i (i)}{#if part.move}{@render link(part.move.ply, `${part.move.label}, ${part.move.grade}`, part.text)}{:else}{part.text}{/if}{/each}</p>
    {#if overview.unlinked.length}
      <p>Moves it names: {#each overview.unlinked as m, i (m.ply)}{i ? ', ' : ''}{@render link(m.ply, `${m.label}, ${m.grade}`, m.label)}{/each}</p>
    {/if}
  {:else}
    <div aria-live="polite"><CoachWriting state={writing} about="the whole game" onretry={onwrite} /></div>
  {/if}
  </div>
  {#if above}<WorkInGame {link} {part} />{/if}
  {#if onwin}
    <p>You found a winning combination. Try it again with the next moves hidden.</p>
    <button type="button" onclick={onwin}>Find the win as {SIDE_NAMES[game.playerSide]}</button>
  {/if}
  {#if review.moments.length}
    {@render part('Key moments')}
    <ol bind:this={list}>
      {#each way as m (m.ply)}
        {@const [before, after] = change(review, m.ply)}
        <li>
          <button type="button" class="moment" aria-current={current === m.ply ? 'step' : undefined} onclick={() => onpick(m.ply)}>
            <strong>{moveLabel(m.fenBefore, m.san)}</strong> <GradeBadge grade={m.grade} />
            {#if before && after}<span>{value(before)} <span class="to"><Icon name="arrow" size={12} /><span class="visually-hidden">to</span></span> {value(after)}</span>{/if}
          </button>
        </li>
      {/each}
    </ol>
    {#if way.length < review.moments.length}
      <button type="button" class="moment rest" onclick={showAll}>{review.moments.length - way.length} more</button>
    {/if}
  {:else if !onwin && !review.overview}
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
  {#if !above}<WorkInGame {link} {part} />{/if}
  {#if withMoves}
    {@render part('All moves')}
    <Scores {review} {moves} {game} {current} {through} result="" {onpick} />
  {/if}
</section>

<style>
  .to > :global(svg) { display: inline-block; vertical-align: -.05em; }
  section { padding-top: 14px; }
  p { margin: 0 0 14px; line-height: 1.45; text-wrap: pretty; }
  /* The two or three sentences it writes. */
  .awaited { display: flow-root; min-height: 6lh; line-height: 1.45; }
  .play-on { margin-bottom: 14px; }
  .part { margin: 18px 0 0; font-size: var(--type-16); font-weight: var(--weight-heavy); letter-spacing: var(--space-tighter); }
  .part:first-child, div:not(.awaited, :has(p)) + .part { margin-top: 0; }
  ol { list-style: none; margin: 6px 0 14px; padding: 0; border-top: 1px solid var(--text); }
  li { border-bottom: 1px solid var(--line); }
  ol:has(+ .rest) { margin-bottom: 0; }
  .moment.rest { margin-bottom: 14px; border-bottom: 1px solid var(--line); color: var(--accent); }
  .moment { display: flex; align-items: center; gap: 8px; width: 100%; min-height: 44px; padding: 0 4px; border-radius: 0; background: none; color: var(--text); text-align: left; }
  .moment:hover { background: var(--inset); }
  .moment:focus-visible { outline-offset: -2px; }
  .moment[aria-current] { background: var(--inset); }
  .moment span:last-child { margin-left: auto; font-variant-numeric: tabular-nums; font-weight: var(--weight-strong); }
  .moment strong { flex: none; }
  .moment span.held { margin: 6px 0; font-weight: var(--weight-text); line-height: 1.3; }
  /* A move the overview names reads as part of its sentence, marked as something to press. */
  .link { display: inline; padding: 0; border: 0; border-radius: 0; background: none; font: inherit; letter-spacing: inherit; color: var(--accent); text-decoration: underline; text-underline-offset: .15em; }
  .link[aria-current] { font-weight: var(--weight-bold); }
  :global(html.page-scrolls) .moment { flex-wrap: wrap; padding-block: 8px; }
</style>
