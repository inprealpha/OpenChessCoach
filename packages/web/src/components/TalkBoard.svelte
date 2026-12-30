<script lang="ts">
  // The board beside a conversation about the Player's own chess (lib/talk-board.svelte.ts): in How you play, and in
  // the place of the Review's own while the Coach shows something.
  import { moveNumberOf, SIDE_NAMES } from '@chess-coach/shared/chess';
  import { ANOTHER } from '@chess-coach/shared/coach/types';
  import { coachArrows } from '../lib/arrows.ts';
  import { gameAt } from '../lib/game-words.ts';
  import { gradeMark } from '../lib/grades.ts';
  import { landIfLost } from '../lib/screen-focus.ts';
  import { pastSecondTap } from '../lib/second-tap.ts';
  import type { TalkBoard } from '../lib/talk-board.svelte.ts';
  import { stepLine } from '../lib/variation.svelte.ts';
  import Board from './Board.svelte';
  import StepButtons from './StepButtons.svelte';

  let { board, onclose, onanother, fetching = false, here }: {
    board: TalkBoard; onclose: () => void;
    /** Asks the Coach for the next move to find, once this one is out. Undefined while it can't answer. */
    onanother?: (() => void) | undefined;
    /** The Coach is looking for it. */
    fetching?: boolean;
    /** The game whose Review this stands in, and how to go to one of its moves there. */
    here?: { gameId: number; go: (ply: number) => void };
  } = $props();

  const shown = $derived(board.shown!);
  const line = $derived(board.line);
  const own = $derived(!!here && shown.gameId === here.gameId);
  const mark = $derived(board.line.cursor === board.base + 1 ? gradeMark(line.lastMove, board.tried?.uci === line.lastMove?.uci ? board.tried?.grade : undefined) : undefined);
  const missed = $derived(board.looking && !board.atBase);
  /** The part of the line after the Coach's position, for the caption. */
  const ahead = $derived(line.moves.length - board.base);
  const caption = $derived(board.says || (board.looking ? `Find ${SIDE_NAMES[shown.side]}’s move.` : ahead > 0 ? `Step through ${ahead === 1 ? 'the move' : `the ${ahead} moves`} with the arrows, or try your own.` : 'You can try moves here.'));

  // Each of these buttons goes once it is pressed.
  /** "Show the move" takes the place of "Try again": a second tap there would give the move away. */
  let justBack = $state(false);
  const tryAgain = () => {
    board.tryAgain();
    justBack = true;
    void pastSecondTap().then(() => (justBack = false));
    void landIfLost();
  };
  const tell = async () => { await board.tell(); await landIfLost(); };
</script>

<section class="talk-board" class:just-back={justBack} aria-label="The Coach’s board">
  <header>
    <h3>{own ? 'This game' : shown.title}</h3>
    {#if board.looking || shown.gameId === undefined}
      <!-- Nothing to open, or it would tell. -->
    {:else if own}<button type="button" class="link" onclick={() => here!.go(board.base + 1)}>Go to move {moveNumberOf(line.moves[board.base]?.fenBefore ?? line.fen)}</button>
    {:else}<a href={gameAt({ gameId: shown.gameId, ply: board.base + 1 })}>Open game</a>{/if}
    <button type="button" class="link" onclick={onclose}>{here ? 'Back' : 'Close'}<span class="visually-hidden">{here ? ' to the Review' : ' the board'}</span></button>
  </header>
  <Board fen={line.fen} orientation={shown.side} lastMove={line.lastMove} arrows={coachArrows(board.arrows, undefined, 'aims')} gradeMark={mark} movable={board.busy || missed ? 'none' : board.looking ? shown.side : 'both'} refusal={missed ? 'Press “Try again” first.' : 'One moment…'} onmove={(uci) => board.play(uci)} />
  <p class="says" class:asked={board.asked} role="status">{caption}</p>
  <div class="steps">
    {#if board.looking}
      {#if missed}<button type="button" disabled={board.busy} onclick={tryAgain}>Try again</button>{/if}
      <button type="button" class="secondary" disabled={board.busy} onclick={tell}>Show the move</button>
    {:else}
      <StepButtons scrolls onfirst={() => stepLine(line, 'first')} onprevious={() => stepLine(line, 'previous')} onnext={() => stepLine(line, 'next')} onlast={() => stepLine(line, 'last')} />
    {/if}
  </div>
  {#if board.asked && !board.looking}<div class="another"><button type="button" disabled={!onanother || board.busy} onclick={onanother}>{fetching ? 'One moment…' : ANOTHER}</button></div>{/if}
</section>

<style>
  .talk-board { scroll-margin-top: 8px; }
  /* Beside the conversation, what is said under the board and its buttons stay in the first screen. */
  @media (min-width: 920px) { .talk-board { max-width: max(20rem, calc(100dvh - 21rem)); } }
  header { display: flex; align-items: center; gap: 14px; min-height: var(--tap); }
  h3 { flex: 1; margin: 0; font-size: var(--type-16); line-height: 1.24; letter-spacing: var(--space-text); }
  header :is(a, button) { padding: 0; border: 0; background: none; display: inline-flex; align-items: center; min-height: var(--tap); font-size: var(--type-14); font-weight: var(--weight-strong); color: var(--accent); text-decoration: none; }
  header :is(a, button):hover { text-decoration: underline; }
  /* What comes of a move mostly takes two lines: the buttons under it stay where they are. */
  .says.asked { min-height: 2lh; }
  .says { margin: 4px 0 8px; font-size: var(--type-15); line-height: 1.4; }
  /* As in a Review on a phone. What an arrow stands for is said, and a line of its own would come and go above the buttons. */
  @media (max-width: 820px) {
    .talk-board :global(.legend) { position: absolute; clip-path: inset(50%); }
    .talk-board :global(.under) { margin-top: 0; }
  }
  .steps { display: flex; gap: 8px; }
  .just-back .steps { pointer-events: none; }
  .steps > :global(button) { flex: 1; }
  .another { margin-top: 8px; }
  .another button { width: 100%; }
</style>
