<script lang="ts">
  // Two known choices from a saved Review. Keep the game, its grades and the Coach's
  // explanation off screen until the Player decides. A retry never counts as a new game.
  import type { GradedMove } from '@chess-coach/shared/analysis';
  import { otherSide, playUci, SIDE_NAMES, type PlayedMove } from '@chess-coach/shared/chess';
  import Board from './Board.svelte';
  import FlipButton from './FlipButton.svelte';
  import GradeBadge from './GradeBadge.svelte';

  let { move, previous, reply, reviewUrl }: {
    move: GradedMove;
    previous: GradedMove | undefined;
    reply: string | undefined;
    reviewUrl: string;
  } = $props();

  let flipped = $state(false);
  let attempt = $state<PlayedMove>();
  let other = $state('');
  const best = $derived(move.candidates[0]!);
  // Stable on a reload, without always putting the answer first.
  const choices = $derived([best, move].sort((a, b) => a.uci.localeCompare(b.uci)));
  const last = $derived(attempt ?? previous);

  function choose(uci: string): void {
    if (attempt) return;
    const played = playUci(move.fenBefore, uci);
    if (!played) return;
    if (!choices.some((c) => c.uci === uci)) {
      other = `${played.san} isn’t one of the two choices. Try either move shown here.`;
      return;
    }
    other = '';
    attempt = played;
  }
</script>

<section class="screen board-screen">
  <header class="frame-head">
    <h1>From your game</h1>
    <div class="frame-tools">
      <a href="#/learn">Back to Learn</a>
      <FlipButton onflip={() => (flipped = !flipped)} />
    </div>
  </header>
  <div class="board-layout">
    <div class="board-col">
      <div class="board-and-bar">
        <Board
          label="Practice board"
          fen={attempt?.fenAfter ?? move.fenBefore}
          orientation={flipped ? otherSide(move.side) : move.side}
          movable={attempt ? 'none' : move.side}
          refusal="Open the Review to play on."
          lastMove={last ? { from: last.uci.slice(0, 2), to: last.uci.slice(2, 4) } : undefined}
          onmove={choose}
        />
      </div>
    </div>
    <div class="side panel">
      <div class="panel-body">
        {#if attempt}
          <div role="status">
            <h2>{attempt.uci === best.uci ? 'You found the stronger move.' : 'That’s the move you played.'}</h2>
            <p>In the game <strong>{move.san}</strong> <GradeBadge grade={move.grade} /></p>
            <p>Stronger move <strong>{best.san}</strong> <GradeBadge grade="Best" /></p>
            {#if reply}<p>After {move.san}, the Engine’s first reply is <strong>{reply}</strong>.</p>{/if}
          </div>
          <div class="actions">
            <a class="button" href={reviewUrl}>See the Review</a>
            <button type="button" class="secondary" onclick={() => (attempt = undefined)}>Try again</button>
          </div>
        {:else}
          <h2>Which move would you play?</h2>
          <p>{SIDE_NAMES[move.side]} to move{previous ? ` after ${previous.san}` : ''}. Choose one of these moves on the board or below.</p>
          <div class="actions">
            {#each choices as choice (choice.uci)}
              <button type="button" class="secondary choice" onclick={() => choose(choice.uci)}>{choice.san}</button>
            {/each}
          </div>
          {#if other}<p role="status">{other}</p>{/if}
        {/if}
      </div>
    </div>
  </div>
</section>

<style>
  h2 { font-size: 1.15rem; margin: 0; }
  p { margin: .55rem 0; }
  a { display: inline-flex; align-items: center; min-height: var(--tap); }
  .frame-tools a { font-size: .9rem; }
  .actions { display: flex; flex-wrap: wrap; gap: .55rem; }
  .choice { flex: 1; font-weight: 650; min-height: var(--tap); }
  .button { padding: .5rem .9rem; background: var(--accent); color: var(--accent-text); border-radius: 8px; text-decoration: none; }
  .button:hover { text-decoration: underline; }
</style>
