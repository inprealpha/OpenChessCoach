<script lang="ts">
  // First choose an order to interrupt, then play for the opponent. Keep the second board's
  // answer out of the line (including the step keys) until the Player tries the reply again.
  import { tick } from 'svelte';
  import { moveLabel, moveNumberOf, otherSide, SIDE_NAMES, type PlayedMove } from '@chess-coach/shared/chess';
  import { moveOrderExample, type MoveOrder } from '@chess-coach/shared/move-order';
  import PracticeSteps from '../components/PracticeSteps.svelte';
  import PositionHistory from '../components/PositionHistory.svelte';
  import Board from '../components/Board.svelte';
  import CoachPanel from '../components/CoachPanel.svelte';
  import FlipButton from '../components/FlipButton.svelte';
  import MoveList from '../components/MoveList.svelte';
  import SheetHandle from '../components/SheetHandle.svelte';
  import SheetStrip from '../components/SheetStrip.svelte';
  import StepButtons from '../components/StepButtons.svelte';
  import ThumbBar from '../components/ThumbBar.svelte';
  import VariationBar from '../components/VariationBar.svelte';
  import type { BoardArrow } from '../lib/arrows.ts';
  import { askAbout } from '../lib/ask.ts';
  import { CoachThread } from '../lib/coach.svelte.ts';
  import { foldOpen, rememberFold } from '../lib/folds.ts';
  import { Line } from '../lib/game.svelte.ts';
  import { difference, feedback, firstMove, interruption, replayMoves, replyLater, type Plan } from '../lib/move-order-practice.ts';
  import { narrow } from '../lib/narrow.svelte.ts';
  import { sheet } from '../lib/sheet.svelte.ts';
  import { stepLine, Variation, type Step } from '../lib/variation.svelte.ts';

  let { fromReview, onback }: { fromReview?: MoveOrder; onback?: () => void } = $props();
  let sample = $state<'bishop' | 'mate'>('bishop');
  const order = $derived(fromReview ?? moveOrderExample(sample));
  const start = $derived(order.played[0].fenBefore);
  const theirs = $derived(SIDE_NAMES[order.side]);
  const side = $derived(otherSide(order.side));
  const ours = $derived(SIDE_NAMES[side]);
  const later = $derived(replyLater(order));
  const answer = $derived('answer' in order.contrast ? order.contrast.answer : undefined);
  // The first button should give nothing away.
  function shuffled(): Plan[] {
    return Math.random() < 0.5 ? ['played', 'swapped'] : ['swapped', 'played'];
  }
  let choices = $state(shuffled());
  let plan = $state<Plan>('played');
  const other = $derived(plan === 'played' ? 'swapped' : 'played');
  let phase = $state<'pick' | 'try' | 'miss' | 'interrupted' | 'repeat' | 'compare'>('pick');
  let interrupt = $state(true);
  let flipped = $state(false);
  let panel = $state<HTMLElement>();
  const line = new Line();
  const variation = new Variation();
  const shown = $derived(variation.active ? variation.line : line);
  const fen = $derived(phase === 'pick' ? start : shown.fen);
  const last = $derived(shown.lastMove);
  const comparing = $derived(phase === 'compare');
  const waiting = $derived(phase === 'try' || phase === 'repeat');
  const mate = $derived(last?.san.endsWith('#'));
  const refusal = $derived.by(() => {
    if (phase === 'pick') return 'Choose an order, then play a reply.';
    if (mate) return comparing ? 'That’s checkmate. Step back to try another move.' : 'That’s checkmate. Try the other order.';
    if (comparing || (waiting && line.atEnd)) return '';
    if (!line.atEnd) return 'Step to the end of the line to continue.';
    return phase === 'miss' ? 'Use the button below to try again.' : 'Try the other order to compare.';
  });
  let coach = $state(new CoachThread());
  let variationMark = 0;

  function setLine(moves: PlayedMove[]): void {
    line.reset(start, moves.map(m => m.uci));
    sheet.full = false;
    void tick().then(() => panel?.scrollTo(0, 0));
  }

  function choose(choice: Plan): void {
    plan = choice;
    phase = 'try';
    setLine([order[plan][0]]);
  }

  function showReply(): void {
    plan = 'swapped';
    phase = 'interrupted';
    setLine([order.swapped[0], order.reply]);
  }

  function repeat(): void {
    if (!later) return compare('played', true);
    plan = 'played';
    phase = 'repeat';
    setLine(order.played);
  }

  function compare(choice: Plan, withReply: boolean): void {
    coach.settle(0, { includeStreaming: true });
    phase = 'compare';
    plan = choice;
    interrupt = withReply;
    setLine(replayMoves(order, choice, withReply));
  }

  function play(uci: string): void {
    if (comparing) {
      const to = variation.gameStep(uci, line.moves, line.cursor);
      if (to !== null) return go(to);
      if (!variation.active) variationMark = coach.mark();
      coach.settle(variationMark, { includeStreaming: true });
      variation.play(uci, { cursor: line.cursor, fen: line.fen });
    } else if (phase === 'repeat' && later && uci === later.uci) {
      compare('played', true);
      // Show the second attempt and let the Player make the recapture on the board.
      if (answer) line.back();
    } else if (phase === 'try' && plan === 'swapped' && uci === order.reply.uci) {
      showReply();
    } else if (waiting && line.play(uci)) {
      phase = 'miss';
    }
  }

  function go(to: number | Step): void {
    const back = variation.active && typeof to === 'number';
    if (back) {
      variation.leave();
      coach.settle(variationMark, { includeStreaming: true });
    }
    const before = shown.cursor;
    if (typeof to === 'number') line.goTo(to);
    else stepLine(shown, to);
    if (before !== shown.cursor) coach.settle(variation.active ? variationMark : 0, { includeStreaming: true });
  }

  function stepVariation(to: number): void {
    if (variation.line.cursor === to) return;
    variation.line.goTo(to);
    coach.settle(variationMark, { includeStreaming: true });
  }

  function another(): void {
    sample = sample === 'bishop' ? 'mate' : 'bishop';
    phase = 'pick';
    choices = shuffled();
    coach = new CoachThread();
    flipped = false;
    setLine([]);
  }

  async function why(question: string): Promise<void> {
    const { label, ...move } = variation.active
      ? variation.question(line.moves)
      : {
          fen: last?.fenBefore ?? start,
          recentMoves: line.moves.slice(0, Math.max(0, line.cursor - 1)).map(m => m.san),
          moveUci: last?.uci,
          label: last ? `Why ${last.san}?` : 'What are the options in this position?',
        };
    const history = order.history.moves.map(m => m.san);
    await coach.ask({
      job: 'why', ...move, recentMoves: [...history, ...move.recentMoves], playerSide: side,
      hideWinningChances: true, ...(question ? { question } : {}),
    }, question || label);
  }

  // Draw only what applies to this position. On the second board the new defender is a
  // possible reply, never described as forced. Its arrow turns to ink once it has played.
  const early = $derived((phase === 'interrupted' || (comparing && interrupt && plan === 'swapped')) && line.cursor === 2);
  const defended = $derived(comparing && interrupt && plan === 'played');
  const canAnswer = $derived(defended && answer && line.cursor === 4);
  function arrow(move: PlayedMove, kind: 'reply' | 'played'): BoardArrow {
    return {
      from: move.uci.slice(0, 2), to: move.uci.slice(2, 4), kind,
      label: `${kind === 'reply' ? 'Possible reply' : 'Move played'}: ${move.san}`,
    };
  }
  const clues = $derived.by(() => {
    if (variation.active || coach.arrows.length || coach.highlights.length) return { arrows: coach.arrows, highlights: coach.highlights };
    const arrows: BoardArrow[] = [];
    const highlights: string[] = [];
    if (early && order.contrast.kind !== 'moved') {
      highlights.push(order.contrast.kind === 'escaped' ? order.contrast.square : order.played[0].uci.slice(0, 2));
    }
    if (canAnswer && answer) arrows.push(arrow(answer, 'reply'));
    if (defended && line.atEnd && 'square' in order.contrast) {
      highlights.push(order.contrast.square);
      if (order.contrast.kind === 'moved') highlights.push(order.played[0].uci.slice(2, 4));
    }
    if (last && (early || (defended && line.cursor >= 4))) arrows.push(arrow(last, 'played'));
    return { arrows, highlights };
  });
</script>

{#snippet steps(part: 'back' | 'on')}
  <StepButtons only={part} onfirst={() => go('first')} onprevious={() => go('previous')} onnext={() => go('next')} onlast={() => go('last')} />
{/snippet}

<section class="screen board-screen order" class:sheet-full={sheet.shown}>
  <header class="frame-head">
    <h1>Move order</h1>
    <p class="head-line"><span class="side-intro">Play as</span> {ours}</p>
    <div class="frame-tools">
      {#if variation.active}
        <VariationBar place="header" back="Back to replay" onback={() => go(line.cursor)} />
      {:else if onback}
        <button type="button" class="secondary" onclick={onback} aria-label="Back to Review"><span class="long">Back to</span> Review</button>
      {:else}
        <a href="#/learn" aria-label="Back to Learn"><span class="long">Back to</span> Learn</a>
      {/if}
      <FlipButton onflip={() => (flipped = !flipped)} />
    </div>
  </header>
  <div class="board-layout">
    <div class="board-col">
      <div class="board-and-bar">
        <SheetStrip />
        <Board
          label="Move order board"
          {fen}
          orientation={flipped ? order.side : side}
          movable={refusal ? 'none' : comparing ? 'both' : side}
          {refusal}
          lastMove={last ? { from: last.uci.slice(0, 2), to: last.uci.slice(2, 4) } : undefined}
          arrows={clues.arrows}
          highlights={clues.highlights}
          gradeMark={variation.active ? variation.mark : undefined}
          onmove={play}
        />
      </div>
    </div>
    <div class="side panel">
      <SheetHandle />
      {#if variation.active}<VariationBar place="panel" back="Back to replay" onback={() => go(line.cursor)} />{/if}
      <div class="panel-body" bind:this={panel} {@attach sheet.gestures}>
        {#if !variation.active}
          <PracticeSteps labels={['Order', 'Reply', 'Compare']} current={phase === 'pick' ? 0 : comparing ? 2 : 1} />
        {/if}
        {#if phase === 'pick'}
          <div>
            <p class="context source">{fromReview ? 'Your game' : 'Learn example'} · {theirs}’s move {moveNumberOf(start)}</p>
            <h2>Where can you interrupt?</h2>
            <p>Both orders reach the same position if you play the middle move. Pick one to test.</p>
          </div>
          <div class="plans" role="group" aria-label={`${theirs}’s plans`}>
            {#each choices as choice (choice)}
              <button type="button" class="secondary plan" onclick={() => choose(choice)}>
                <strong>{firstMove(order, choice)}</strong>
                {#each order[choice] as move, i (i)}
                  <span class:middle={i === 1}>{move.san}</span>
                {/each}
                <span class="chevron" aria-hidden="true">›</span>
              </button>
            {/each}
          </div>
          <details class="notation muted" open={foldOpen('order-notation', false)} ontoggle={(e) => rememberFold('order-notation', e.currentTarget.open)}>
            <summary>How moves are written · Quick guide</summary>
            <p>Read left to right. K means king, Q queen, R rook, B bishop and N knight. Pawns have no letter. The last square tells you where the piece lands.</p>
            <p>× or x means a capture, + means check and # means checkmate.</p>
          </details>
          {#if !narrow.on}<PositionHistory moves={order.history.moves} />{/if}
        {:else if variation.active}
          <MoveList moves={line.moves} cursor={line.cursor} ongoto={go}
            variation={{ from: line.cursor, moves: variation.line.moves, grades: variation.grades, cursor: variation.line.cursor, ongoto: stepVariation }} />
        {:else}
          <div aria-live="polite">
            {#if !comparing && !line.atEnd}
              <h2>{line.cursor ? 'Looking back' : 'Starting position'}</h2>
            {:else if phase === 'try'}
              <h2>How would you interrupt?</h2>
              <p>{theirs} plans to play <strong>{order[plan][2].san}</strong> next. Play a reply as {ours}.</p>
            {:else if phase === 'miss' && last}
              {#if line.cursor === 4}
                <h2>Try the same move again</h2>
                <p>You played a different reply this time. Try moving from {order.reply.uci.slice(0, 2)} to {order.reply.uci.slice(2, 4)}.</p>
              {:else}
                <h2>{plan === 'played' ? 'This order holds up' : 'Another idea?'}</h2>
                <p>{feedback(order, plan, last)}</p>
              {/if}
            {:else if early}
              <h2>One way to stop the plan</h2>
              <p>{interruption(order)}</p>
            {:else if phase === 'repeat'}
              <h2>Try the same reply now</h2>
              <p>The order has changed. Play from <strong>{order.reply.uci.slice(0, 2)}</strong> to <strong>{order.reply.uci.slice(2, 4)}</strong> again.</p>
            {:else if defended && (canAnswer || line.atEnd)}
              <h2>
                {#if canAnswer}
                  {order.contrast.kind === 'mate' && last?.san.endsWith('+') ? 'The mate becomes a check' : 'The same move is still legal'}
                {:else if order.contrast.kind === 'moved'}Move out of danger first
                {:else if order.contrast.kind === 'escaped'}Take the piece before it escapes
                {:else}Guard the square first{/if}
              </h2>
              <p>{difference(order, line.atEnd)}</p>
            {:else if !interrupt && line.atEnd}
              <h2>Same position, {ours} to move</h2>
              <p>Switch orders to compare. The pieces and legal moves match.</p>
            {:else if comparing}
              <h2>{line.cursor ? 'What would you play?' : 'Starting position'}</h2>
              <p>Step through the moves or try your own idea on the board.</p>
            {/if}
          </div>

          {#if !comparing && !line.atEnd}
            <button type="button" onclick={() => go('last')}>Back to the latest move</button>
          {:else if phase === 'try'}
            <button type="button" class="secondary" onclick={() => choose(other)}>Switch the order</button>
          {:else if phase === 'miss'}
            <div class="row">
              {#if line.cursor === 4}
                <button type="button" onclick={repeat}>Try again</button>
              {:else if plan === 'played'}
                <button type="button" onclick={() => choose('swapped')}>Try {order.swapped[0].san} first</button>
              {:else}
                <button type="button" onclick={() => choose(plan)}>Try again</button>
                <button type="button" class="secondary" onclick={showReply}>Show a reply</button>
              {/if}
            </div>
          {:else if phase === 'interrupted'}
            <button type="button" onclick={repeat}>Try {order.played[0].san} first</button>
          {:else if comparing}
            {#if canAnswer && answer}
              <button type="button" class="secondary recapture" onclick={() => go('next')}>Play the recapture</button>
            {/if}
            <div class="row" role="group" aria-label="Compare orders">
              {#each choices as choice (choice)}
                <button type="button" class="secondary" aria-pressed={plan === choice} onclick={() => compare(choice, interrupt)}>{firstMove(order, choice)}</button>
              {/each}
            </div>
            {#if fromReview && !canAnswer}
              <p class="context">{plan === 'played' ? 'The order you played' : 'Your moves in reverse order'}</p>
            {/if}
          {/if}

          <div class="row moves-row" role="group" aria-label="Replay moves">
            <button type="button" class="secondary" aria-current={line.cursor === 0 ? 'step' : undefined} onclick={() => go(0)}>Start</button>
            {#each line.moves as move, i (i)}
              <button type="button" class="secondary" aria-current={line.cursor === i + 1 ? 'step' : undefined} aria-label={moveLabel(move.fenBefore, move.san)} onclick={() => go(i + 1)}>{move.san}</button>
            {/each}
          </div>
          {#if comparing}
            <div class="row options">
              <button type="button" class="secondary" onclick={() => compare(plan, !interrupt)}>
                {interrupt ? 'Compare both plans' : 'Show the interruption'}
              </button>
              {#if !fromReview}
                <button type="button" class="secondary" onclick={another}>Try as {theirs}</button>
              {/if}
            </div>
          {/if}
        {/if}
      </div>
      {#if comparing}
        <CoachPanel thread={coach} onwhy={why} placeholder={askAbout(last, narrow.on)} {steps} />
      {:else if phase !== 'pick'}
        <ThumbBar {steps} />
      {/if}
    </div>
  </div>
</section>

<style>
  .order { --phone-reserve: 21rem; }
  p, h2 { margin: 0; }
  h2 { font: bold 1.55rem/1.18 var(--title); letter-spacing: -0.015em; }
  .side.panel button { min-height: var(--tap); }
  .source { font-size: 0.8rem; font-weight: 600; color: var(--accent); }
  .plan { border-color: var(--field-line); }
  .plan span:not(.chevron) { padding-block: 0.3rem; }
  .plan:hover { border-color: var(--accent); }
  .plan .middle { color: var(--accent); background: var(--soft); border-radius: 5px; }
  .row [aria-pressed='true'], .row [aria-current], .recapture { background: var(--soft); }
  .notation { border-top: var(--hair) solid var(--line); }
  .notation summary { font-weight: 600; color: var(--accent); }
  @media (min-width: 821px) and (min-height: 560px) {
    .plans { margin-block: 0.3rem; }
    .plan strong { font: bold 1.1rem var(--title); }
  }
  h2 + p, .notation p { margin-top: 0.35rem; }
  .frame-tools a { font-size: 0.9rem; padding-inline: 0.4rem; }
  .context { color: var(--muted); font-size: 0.9em; margin-bottom: 0.25rem; }
  .notation { font-size: 0.9em; }
  .notation summary { line-height: var(--tap); cursor: pointer; }
  .plans { display: grid; gap: 0.55rem; }
  .plan {
    display: grid; grid-template-columns: minmax(6em, 1.5fr) repeat(3, minmax(max-content, 1fr)) auto;
    align-items: center; gap: 0.3rem; padding: 0.75rem; font-variant-numeric: tabular-nums;
  }
  .plan strong { text-align: left; }
  .chevron { font-size: 1.35em; line-height: 1; color: var(--accent); }
  .row { display: flex; align-items: stretch; gap: 0.45rem; flex-wrap: wrap; }
  .row button { flex: 1; }
  .options button { flex: 1 0 auto; }
  button.secondary:hover { background: var(--bg); }
  .row [aria-pressed='true'], .row [aria-current], .recapture { color: var(--accent); border-color: currentColor; box-shadow: inset 0 0 0 1px; font-weight: 700; }
  .moves-row button { padding-inline: 0.25rem; min-width: var(--tap); flex: 1 0 auto; }
  @media (min-width: 821px) and (max-width: 1024px) {
    .order { --board-cap: calc(100vw - 29rem); }
  }
  @media (max-width: 820px), (max-height: 559px) {
    h2 { font-size: 1.3rem; }
    .plan span:not(.chevron) { padding-block: 0.12rem; }
    .panel-body, .row, .plans { gap: 0.4rem; }
    .plan { padding: 0.5rem; grid-template-columns: minmax(7em, 1.8fr) repeat(3, minmax(max-content, 1fr)) auto; }
  }
  @media (max-width: 420px) {
    .long { display: none; }
  }
  @media (max-width: 360px) {
    h2 { font-size: 1.2rem; }
    .side-intro { display: none; }
    .frame-tools a, .frame-tools button { padding-inline: 0.2rem; }
    .row button { padding-inline: 0.4rem; }
    .moves-row { gap: 0.18rem; }
    .moves-row button { padding-inline: 0.08rem; }
    .plan { gap: 0.1rem; }
  }
  @media (max-width: 820px) and (max-height: 725px) {
    .source { order: 1; margin: 0; }
    .panel-body > div:has(> .source) { display: contents; }
    .panel-body > div:has(> .source) p { margin-top: 0; }
    .notation { order: 2; }
  }
</style>
