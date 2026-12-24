<script lang="ts">
  import ReviewReturn from './ReviewReturn.svelte';
  import type { GradedMove } from '@chess-coach/shared/analysis';
  import { moveLabel, otherSide, playUci, SIDE_NAMES, type PlayedMove } from '@chess-coach/shared/chess';
  import type { KeyMoment, ResponseBody } from '@chess-coach/shared/protocol';
  import { profile } from '../lib/profile.svelte.ts';
  import { winningChancesFor } from '@chess-coach/shared/winning-chances';
  import { api, ApiError } from '../lib/api.svelte.ts';
  import Board from './Board.svelte';
  import FlipButton from './FlipButton.svelte';
  import GradeBadge from './GradeBadge.svelte';

  let { gameId, moments, moves, index = $bindable(0), onplay, onback }: {
    gameId: number;
    moments: KeyMoment[];
    moves: GradedMove[];
    /** Which key moment is open: kept when the Player comes back from playing on. */
    index?: number;
    onplay: (ply: number, uci: string) => void;
    onback: () => void;
  } = $props();

  let flipped = $state(false);
  let attempt = $state<PlayedMove>();
  let result = $state<ResponseBody<'review.reply'>>();
  let error = $state('');
  const moment = $derived(moments[index]!);
  const reply = $derived(moves[moment.ply]!);
  const side = $derived(SIDE_NAMES[reply.side]);
  const last = $derived(attempt ?? moment);

  async function tryReply(uci: string): Promise<void> {
    if (attempt) return;
    attempt = playUci(reply.fenBefore, uci);
    if (!attempt) return;
    error = '';
    try {
      result = await api.request('review.reply', { gameId, ply: moment.ply, uci });
    } catch (err) {
      attempt = undefined;
      error = err instanceof ApiError ? err.message : 'The Engine couldn’t check your reply. Try again.';
    }
  }

  function next(to: number): void {
    index = to;
    attempt = undefined;
    result = undefined;
    error = '';
    flipped = false;
  }
</script>

<section class="screen board-screen">
  <header class="frame-head">
    <ReviewReturn {onback} />
    <h1>Switch sides</h1>
    <p class="head-line"><span class="visually-hidden">Moment </span>{index + 1} of {moments.length}</p>
    <div class="frame-tools">
      <FlipButton onflip={() => (flipped = !flipped)} />
    </div>
  </header>
  <div class="board-layout">
    <div class="board-col">
      <div class="board-and-bar">
        <Board
          label="Switch sides board"
          fen={attempt?.fenAfter ?? reply.fenBefore}
          orientation={flipped ? otherSide(reply.side) : reply.side}
          movable={attempt ? 'none' : reply.side}
          refusal={result ? 'Choose a reply to play on from your own side.' : 'The Engine is checking your reply.'}
          lastMove={{ from: last.uci.slice(0, 2), to: last.uci.slice(2, 4) }}
          onmove={tryReply}
        />
      </div>
    </div>
    <div class="side panel">
      <div class="panel-body">
        <p class="muted">After your move <strong>{moveLabel(moment.fenBefore, moment.san)}</strong></p>
        {#if result && attempt}
          <h2 role="status">{result.replies[0]?.uci === attempt.uci ? 'You found the Engine’s first choice.' : 'How does your reply compare?'}</h2>
          <p>{side}’s winning chances after each reply:</p>
          <ul>
            {#each result.replies as move, i (move.uci)}
              <li>
                <div>
                  <strong>{move.san}</strong>
                  <GradeBadge grade={move.grade} />
                  <span>{winningChancesFor(move.score, reply.side, reply.side, { rating: profile.lichessRating, before: reply.candidates[0]?.score }).short}</span>
                  {#if move.uci === attempt.uci}<strong>Your reply</strong>{/if}
                  {#if move.uci === result.maiaFirst}
                    <span class="muted">Maia’s prediction</span>
                  {:else if i === 1}
                    <span class="muted">{result.comparisonSource === 'maia' ? 'Maia’s second prediction' : 'Engine’s second choice'}</span>
                  {/if}
                </div>
                <button type="button" class:secondary={i !== 0} onclick={() => onplay(moment.ply, move.uci)} aria-label={`Play on after ${move.san}`}>Play on</button>
              </li>
            {/each}
          </ul>
          {#if result.maiaFirst}
            <p class="muted">Maia predicts what people might play. The Engine judges strength.</p>
          {/if}
          <p>Play on as {SIDE_NAMES[otherSide(reply.side)]} and ask the Coach why.</p>
        {:else if attempt}
          <p role="status">The Engine is checking your reply…</p>
        {:else}
          <h2>Find {side}’s best reply.</h2>
          <p>What would you least like to face? Look for a quiet defence as well as checks and captures. Play one move on the board.</p>
          {#if error}<p role="alert" class="error">{error}</p>{/if}
        {/if}
        <div class="actions">
          {#if result}<button type="button" class="secondary" onclick={() => next(index)}>Try again</button>{/if}
          {#if moments.length > 1}
            <button type="button" class="secondary" disabled={!!attempt && !result} onclick={() => next((index + 1) % moments.length)}>Next moment</button>
          {/if}
        </div>
      </div>
    </div>
  </div>
</section>

<style>
  h2 { font-size: 1.15rem; }
  p, h2, ul { margin: 0; }
  ul { list-style: none; padding: 0; }
  li, li div, .actions { display: flex; align-items: center; gap: 0.4rem 0.65rem; }
  li { justify-content: space-between; padding-block: 0.5rem; border-bottom: 1px solid var(--line); font-variant-numeric: tabular-nums; }
  li div { flex-wrap: wrap; }
  li button { flex-shrink: 0; }
  li strong:not(:first-child) { color: var(--accent); }
</style>
