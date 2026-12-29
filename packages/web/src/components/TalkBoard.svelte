<script lang="ts">
  // The board beside a conversation about the Player's own chess (lib/talk-board.svelte.ts).
  import { tick } from 'svelte';
  import { SIDE_NAMES } from '@chess-coach/shared/chess';
  import { coachArrows } from '../lib/arrows.ts';
  import { gameAt } from '../lib/game-words.ts';
  import { gradeMark } from '../lib/grades.ts';
  import { landIfLost } from '../lib/screen-focus.ts';
  import { pastSecondTap } from '../lib/second-tap.ts';
  import { talkBoard as board } from '../lib/talk-board.svelte.ts';
  import { stepLine } from '../lib/variation.svelte.ts';
  import Board from './Board.svelte';
  import StepButtons from './StepButtons.svelte';

  const shown = $derived(board.shown!);
  const { line } = board;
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
  const close = async () => {
    board.close();
    await tick();
    document.querySelector<HTMLElement>('[aria-label="How you play"] h2')?.focus({ preventScroll: true });
  };
</script>

<section class="talk-board" aria-label="The Coach’s board">
  <header>
    <h3>{shown.title}</h3>
    {#if shown.gameId !== undefined && !board.looking}<a href={gameAt({ gameId: shown.gameId, ply: board.base + 1 })}>Open game</a>{/if}
    <button type="button" class="link" onclick={close}>Close<span class="visually-hidden"> the board</span></button>
  </header>
  <Board fen={line.fen} orientation={shown.side} lastMove={line.lastMove} arrows={coachArrows(board.arrows, undefined, 'aims')} gradeMark={mark} movable={board.busy || missed ? 'none' : board.looking ? shown.side : 'both'} refusal={missed ? 'Press “Try again” first.' : 'One moment…'} onmove={(uci) => board.play(uci)} />
  <p class="says" role="status">{caption}</p>
  <div class="steps">
    {#if board.looking}
      {#if missed}<button type="button" disabled={board.busy} onclick={tryAgain}>Try again</button>{/if}
      <button type="button" class="secondary" disabled={board.busy} onclick={() => justBack || tell()}>Show the move</button>
    {:else}
      <StepButtons scrolls onfirst={() => stepLine(line, 'first')} onprevious={() => stepLine(line, 'previous')} onnext={() => stepLine(line, 'next')} onlast={() => stepLine(line, 'last')} />
    {/if}
  </div>
</section>

<style>
  .talk-board { scroll-margin-top: 8px; }
  /* Beside the conversation, what is said under the board and its buttons stay in the first screen. */
  @media (min-width: 920px) { .talk-board { max-width: max(20rem, calc(100dvh - 21rem)); } }
  header { display: flex; align-items: center; gap: 14px; min-height: var(--tap); }
  h3 { flex: 1; margin: 0; font-size: var(--type-16); line-height: 1.24; letter-spacing: var(--space-text); }
  header :is(a, button) { padding: 0; border: 0; background: none; display: inline-flex; align-items: center; min-height: var(--tap); font-size: var(--type-14); font-weight: var(--weight-strong); color: var(--accent); text-decoration: none; }
  header :is(a, button):hover { text-decoration: underline; }
  .says { margin: 4px 0 10px; font-size: var(--type-15); line-height: 1.4; }
  .steps { display: flex; gap: 8px; }
  .steps > :global(button) { flex: 1; }
</style>
