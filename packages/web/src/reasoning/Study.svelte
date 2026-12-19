<script lang="ts">
  import { tick } from 'svelte';
  import { moveLabel, otherSide, outcomeOf, outcomeOfLine, SIDE_NAMES, turnOf, type PlayedMove } from '@chess-coach/shared/chess';
  import Board from '../components/Board.svelte';
  import FlipButton from '../components/FlipButton.svelte';
  import { Line } from '../lib/game.svelte.ts';
  import type { Card, Choice, Prompt } from './positions.ts';
  import { explain, replayText, squares } from './answer.ts';

  let { prompt, choices, board, later, revisiting, answer, busy, canSave, unsaved, kept, more, forgotten, hidden, onchoose, onanswer, onkeep, onnext }: {
    prompt: Prompt;
    choices?: Choice;
    board?: Card;
    later?: boolean;
    revisiting?: 'resume' | 'replay';
    answer?: string;
    busy: boolean;
    canSave: boolean;
    unsaved: boolean;
    kept: boolean;
    more: boolean;
    forgotten: boolean;
    hidden: boolean;
    onchoose: (prompt?: Prompt) => void;
    onanswer: (answer: string) => Promise<void>;
    onkeep: () => void;
    onnext: () => void;
  } = $props();

  let flipped = $state(false);
  let notice = $state('');
  let source = $state<HTMLDialogElement>();
  let note = $state<HTMLDivElement>();
  const variation = new Line();
  let ownIdea = $state(false);
  const exploring = $derived(ownIdea || variation.moves.length > 0);
  const feedback = $derived(answer && !choices ? explain(prompt, answer) : undefined);
  let replay = $state.raw<PlayedMove>();
  const step = $derived(replay ?? feedback?.shown ?? prompt.last);
  const selected = $derived(replay && feedback?.steps.find(s => s.move === replay));
  const comment = $derived(feedback && replayText(prompt, step));
  const current = $derived(variation.lastMove ?? step);
  const fen = $derived(current.fenAfter);
  // A correct answer can move the board along a line nobody played.
  const inGame = $derived(!prompt.alternative && [prompt.last, ...prompt.played].some(
    m => m.fenBefore === current.fenBefore && m.uci === current.uci,
  ));
  const ended = $derived(exploring ? outcomeOfLine(variation.startFen, variation.moves) : outcomeOf(fen));
  const marks = $derived(feedback && current === prompt.last ? feedback.marks : []);
  const orientation = $derived(flipped ? otherSide(prompt.side) : prompt.side);
  const move = $derived(moveLabel(current.fenBefore, current.san));

  function resetReading() {
    notice = '';
    note?.scrollTo(0, 0);
  }

  async function submit(value: string) {
    if (busy || answer || choices) return;
    await onanswer(value);
    await tick();
    resetReading();
    if (document.activeElement === document.body || document.activeElement?.matches(':focus-visible')) {
      note?.querySelector<HTMLElement>('[data-focus]')?.focus({ preventScroll: true });
    }
  }

  function explore(uci: string) {
    if ((!feedback && !choices) || ended || busy) return;
    if (!variation.moves.length) variation.reset(step.fenAfter);
    variation.play(uci);
    resetReading();
  }

  async function changeView(free: boolean) {
    ownIdea = free;
    variation.reset();
    resetReading();
    await tick();
    note?.querySelector<HTMLElement>('[data-focus]')?.focus({ preventScroll: true });
  }

  function show(played: PlayedMove) {
    replay = played;
    resetReading();
  }
</script>

{#if !hidden}<FlipButton keysOnly onflip={() => flipped = !flipped} />{/if}

{#snippet next()}
  <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
{/snippet}

<div class="tr-study" class:tr-choose={choices} class:tr-after={feedback} {hidden}>
  <div class="tr-game">
    <div class="tr-track">
      <button aria-label={'After ' + move + ', position source'} onclick={() => source?.showModal()}>After {move}</button>
      <strong>{ended ? ended.reason === 'checkmate' ? 'Checkmate' : 'Draw' : SIDE_NAMES[turnOf(fen)] + ' to play'}</strong>
      <button aria-label="Flip board" title="Flip board (F)" aria-keyshortcuts="F" onclick={() => flipped = !flipped}>
        <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M2 7h19m-14-5L2 7l5 5M22 17H3m14-5l5 5-5 5" /></svg>
      </button>
    </div>
    <div class="tr-board">
      <Board label="Practice board" {fen} {orientation} lastMove={squares(current)} highlights={marks}
        bind:message={notice} movable={ended ? 'none' : 'both'}
        refusal={ended ? 'This line is over. Go back to try another move.' : ''}
        onsketch={choices || feedback ? undefined : submit} onmove={explore} />
    </div>
  </div>
  <div class="tr-panel">
    <div class="tr-note" bind:this={note}>
      {#if notice}<p class="tr-warning" aria-hidden="true">{notice}</p>{/if}
      {#if choices && !exploring}
        <h2 data-focus tabindex="-1">What did you count on?</h2>
        {#if forgotten}<p role="status">Question and answers forgotten.</p>{/if}
        <div class="tr-list">
          {#each choices.prompts as p (p.question)}
            <button class="tr-row" onclick={() => onchoose(p)}>
              <span>{p.claim}</span>
              {#if choices.suggested === p}<span class="tr-pick">Coach’s pick</span>{/if}
              {@render next()}
            </button>
          {/each}
          <button type="button" class="tr-row" onclick={() => changeView(true)}>
            <span>Something else</span><span class="tr-aside">Play both sides</span>{@render next()}
          </button>
        </div>
      {:else if exploring}
        <h2 data-focus tabindex="-1">Your line</h2>
        <p>{choices ? 'Play both sides. This line won’t go in your record.' : 'Play either side. Your first answer won’t change.'}</p>
        <p class="tr-line">{#if choices}<span>{moveLabel(step.fenBefore, step.san)}</span> {/if}{variation.sansUntilCursor().join(' ')}</p>
      {:else if feedback}
        <div class="tr-caption">
          <strong>{selected?.caption ?? feedback.status}</strong>
          {#if canSave && more}
            <button onclick={() => onchoose()}>Change question {@render next()}</button>
          {/if}
        </div>
        <h2 class="tr-wide">{step !== prompt.last ? 'After ' + moveLabel(current.fenBefore, current.san) : prompt.text}</h2>
        <h2 tabindex="-1" data-focus aria-live="polite">{comment?.heading ?? feedback.heading}</h2>
        <p aria-live="polite">{comment?.reason ?? ((feedback.attempt ? feedback.attempt + ' ' : '') + feedback.reason)}</p>
        <div class="tr-replay" role="group" aria-label="Show on the board">
          <button aria-pressed={step === prompt.last} onclick={() => show(prompt.last)}>
            <span class="tr-wide">Start</span><small class="tr-wide">{step === prompt.last ? 'On the board' : 'Question'}</small>
            <span class="tr-narrow">{prompt.last.san}</span><small class="tr-narrow">Start</small>
          </button>
          {#each feedback.steps as item (item.move.fenAfter)}
            <button aria-pressed={step.uci === item.move.uci && step.fenBefore === item.move.fenBefore}
              onclick={() => show(item.move)}>
              {item.move.san}<small class="tr-wide">{item.caption}</small><small class="tr-narrow">{item.short}</small>
            </button>
          {/each}
        </div>
        {#if ended}
          <p>Choose an earlier position to keep playing.</p>
        {:else}
          <p>{feedback.steps.length ? 'Pick a move to see it. Then play either side.' : 'Try a move for either side.'}</p>
        {/if}
        {#if unsaved}<p role="status">Practising without saving on this browser.</p>
        {:else if revisiting === 'resume'}<p>Saved as a resumed try.</p>
        {:else if revisiting}<p>Trying this again won’t change your record.</p>
        {:else if kept}<p>You saved this question. Only practice boards go in your record.</p>{/if}
        {#if !more}<p>You’ve opened all four practice boards for this question.</p>{/if}
      {:else}
        <div class="tr-caption">
          <strong>{revisiting === 'resume' ? 'Resume' : revisiting ? 'Try again' : later ? 'For another day' : board ? 'Practice' : prompt.alternative ? 'Another line' : 'In this game'}</strong>
          <button disabled={busy} onclick={() => onchoose()}>Change question {@render next()}</button>
        </div>
        <h2 data-focus tabindex="-1">{prompt.text}</h2>
        <p>{revisiting === 'resume' ? 'You’ve opened this board before. This try is saved separately.' : revisiting ? 'You’ve opened this board before. Your record won’t change.' : 'Try a move. “Show me” counts as help.'}</p>
        <p class="tr-help">Choose a piece, then a square. You can try the move even if you’re unsure it’s legal.</p>
        {#if later}<p>You saved this question for another day. The answer can be different here.</p>{/if}
        {#if unsaved}<p role="status">Practising without saving on this browser.</p>{/if}
        <div class="tr-wide tr-tips">
          <h3>Try it on the board</h3>
          <p>Choose a piece and its destination, even if you’re unsure the move is legal. Choose “No such move” if you think it can’t be done.</p>
          <p>You’re checking what’s legal. A move that works here might still cost material.</p>
        </div>
      {/if}
    </div>
    {#if !choices || exploring}
      <div class="tr-actions">
        {#if exploring}
          <button disabled={!variation.moves.length} onclick={() => variation.takeBack()}>Take back</button>
          <button class="primary" onclick={() => changeView(false)}>{choices ? 'Back to questions' : 'Back to answer'}</button>
        {:else if !feedback}
          <button disabled={busy} onclick={() => submit('none')}>No such move</button>
          <button disabled={busy} onclick={() => submit('help')}>Show me</button>
        {:else}
          {#if canSave}
            <button disabled={busy} onclick={onkeep}>For another day</button>
          {:else if more}
            <button onclick={() => onchoose()}>Change question</button>
          {/if}
          {#if more}
            <button class="primary" disabled={busy} onclick={onnext}>
              Another board
              <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12h18M14 5l7 7-7 7" /></svg>
            </button>
          {:else}
            <button class="primary" onclick={() => onchoose()}>Other questions</button>
          {/if}
        {/if}
      </div>
    {/if}
  </div>
  <dialog class="tr-dialog" bind:this={source} aria-labelledby="tr-source">
    <h2 id="tr-source">Position source</h2>
    {#if exploring}
      <p>You’re trying your own line on the practice board.</p>
    {:else if board}
      <p>{inGame ? 'This move was played in the original game.' : 'This is another way to play the position.'}</p>
    {:else}
      <p>{inGame ? 'This move was played in your game.' : 'A possible line from your Review.'}</p>
    {/if}
    {#if board}<p>The starting position comes from a rated Lichess game in January 2013 · CC0.</p>{/if}
    <p>“After” names the last move on the board. A cross (+) means check. An x means a capture.</p>
    <p>The rules decide which moves answer the question. There’s no Move Grade here.</p>
    <form method="dialog" class="tr-actions"><button class="primary">Back to the board</button></form>
  </dialog>
</div>
