<script lang="ts">
  // Move first, then look for trouble. Keep every grade off the board until
  // the Player has made the final decision. Record the turn only when it is complete.
  import { untrack } from 'svelte';
  import { moveLabel, otherSide, outcomeOfLine, playLine, SIDE_NAMES, turnOf } from '@chess-coach/shared/chess';
  import type { PracticeAnswer, PracticeAttempt, PracticeTurn } from '@chess-coach/shared/protocol';
  import Board from './Board.svelte';
  import CoachPanel from './CoachPanel.svelte';
  import FlipButton from './FlipButton.svelte';
  import GradeBadge from './GradeBadge.svelte';
  import PracticeRecord from './PracticeRecord.svelte';
  import SheetHandle from './SheetHandle.svelte';
  import SheetStrip from './SheetStrip.svelte';
  import StepButtons from './StepButtons.svelte';
  import ThumbBar from './ThumbBar.svelte';
  import { api, ApiError } from '../lib/api.svelte.ts';
  import { askAbout } from '../lib/ask.ts';
  import { CoachThread } from '../lib/coach.svelte.ts';
  import { Line } from '../lib/game.svelte.ts';
  import { gradeMark } from '../lib/grades.ts';
  import { narrow } from '../lib/narrow.svelte.ts';
  import { compare, decision, preview, replays, type Replay } from '../lib/second-look.ts';
  import { sheet } from '../lib/sheet.svelte.ts';
  import { stepLine, Variation, type Step } from '../lib/variation.svelte.ts';

  let { turn, onnext }: { turn: PracticeTurn; onnext: () => void } = $props();
  // A new turn always gets a new board.
  const { gameId, ply, followUpOf, startFen, moves, sample } = untrack(() => turn);
  const solo = followUpOf !== null;
  const history = playLine(startFen, moves);
  const previous = history.at(-1)!;
  const fen = previous.fenAfter;
  const side = turnOf(fen);
  const us = SIDE_NAMES[side];
  const them = SIDE_NAMES[otherSide(side)];
  const line = new Line(fen);
  const coach = new CoachThread();
  const variation = new Variation();
  let flipped = $state(false);
  let changing = $state(false);
  let pending = $state.raw<PracticeAttempt>();
  let answer = $state.raw<PracticeAnswer>();
  let error = $state('');
  let stale = $state(false);
  let panel = $state<HTMLDivElement>();
  let selected = $state.raw<Replay>();
  const rows = $derived(answer ? replays(answer) : []);
  const primary = $derived(rows.filter((r) => ['first', 'reply', 'change'].includes(r.id)));
  const other = $derived(rows.filter((r) => !primary.includes(r)));
  const insight = $derived(answer && compare(answer, history));
  const first = $derived(line.moves[0]);
  const reply = $derived(line.moves[1]);
  const phase = $derived(!first ? 'Move' : !reply ? 'Reply' : 'Decide');
  const shown = $derived(variation.active ? variation.line : line);
  const last = $derived(shown.lastMove);
  const reached = $derived(last ?? (!variation.active ? previous : undefined));
  const path = $derived([...history, ...line.moves.slice(0, variation.from ?? line.cursor),
    ...(variation.active ? variation.line.moves.slice(0, variation.line.cursor) : [])]);
  const end = $derived(outcomeOfLine(startFen, path));
  const mark = $derived(variation.active ? variation.mark :
    selected && selected.moves.length === line.cursor ? gradeMark(last, selected.grade) : undefined);
  const blocked = $derived.by(() => {
    if (pending) return error || 'The Engine is checking your moves.';
    if (answer) return end ? 'Game over. Step back to try another move.' : '';
    if (changing) return line.cursor ? 'Go back to your first decision to try a different move.' : '';
    if (reply) return 'Choose whether to keep your move or change it.';
    if (!line.atEnd) return 'Step forward to try a reply.';
    return '';
  });

  function focus(): void {
    sheet.full = false;
    panel?.scrollTo(0, 0);
    coach.settle(0, { includeStreaming: true });
  }
  function step(where: Step): void {
    if (pending) return;
    stepLine(shown, where);
    focus();
  }
  function show(row: Replay): void {
    variation.leave();
    selected = row;
    line.reset(fen, preview(startFen, history, row).map((m) => m.uci));
    line.goTo(row.moves.length);
    focus();
  }
  function play(uci: string): void {
    if (blocked) return;
    if (answer) {
      const to = variation.gameStep(uci, line.moves, line.cursor);
      if (to !== null) {
        variation.leave();
        line.goTo(to);
      } else variation.play(uci, { cursor: line.cursor, fen: line.fen });
      focus();
      return;
    }
    if (changing) return void submit(uci);
    const played = line.play(uci);
    if (!played) return;
    focus();
    if (line.moves.length === 1 && (solo || outcomeOfLine(startFen, [...history, played]))) void submit(played.uci);
  }
  async function submit(final: string): Promise<void> {
    if (!first || (pending && !error)) return;
    const attempt = pending ?? { gameId, ply, followUpOf, first: first.uci, reply: reply?.uci ?? null, final };
    pending = attempt;
    error = '';
    line.reset(fen, [attempt.final]);
    focus();
    try {
      const checked = await api.request('practice.check', attempt);
      answer = checked;
      pending = undefined;
      const target = checked.revised ? 'change' : 'first';
      show(rows.find((r) => r.id === target)!);
    } catch (err) {
      error = err instanceof ApiError ? err.message : 'The Engine couldn’t check your move.';
      stale = err instanceof ApiError && (err.code === 'bad-request' || err.code === 'not-found');
    }
  }
  async function why(question: string): Promise<void> {
    if (!answer) return;
    if (!question && last && !variation.active) {
      const move = last.fenBefore === fen ? answer.first : answer.reply;
      const other = move === answer.first ? answer.revised ?? move.candidates[0] : move?.candidates[0];
      if (move && move.fenBefore === last.fenBefore) {
        const compare = move.uci === last.uci ? other : move;
        if (compare && compare.uci !== last.uci) question = `What if ${SIDE_NAMES[turnOf(last.fenBefore)]} played ${compare.san} instead of ${last.san}?`;
      }
    }
    await coach.ask({
      job: 'why', gameId, playerSide: side, fen: last?.fenBefore ?? shown.fen, moveUci: last?.uci,
      recentMoves: (last ? path.slice(0, -1) : path).map((m) => m.san), hideWinningChances: true,
      ...(question ? { question } : {}),
    }, question || (last ? `Why ${last.san}?` : 'What are the options here?'));
  }
</script>

{#snippet option(row: Replay)}
  {@const played = playLine(fen, row.moves)}
  <button type="button" class="secondary choice" aria-pressed={row === selected} onclick={() => show(row)}>
    <span>{row.label}</span>
    <strong>{row.grade ? played.at(-1)?.san : played.map((m) => m.san).join(' ')}</strong>
    {#if row.grade}<GradeBadge grade={row.grade} />{/if}
  </button>
{/snippet}

{#snippet steps(part: 'back' | 'on')}
  <StepButtons only={part} onfirst={() => step('first')} onprevious={() => step('previous')} onnext={() => step('next')} onlast={() => step('last')} />
{/snippet}

<section class="screen board-screen second" class:sheet-full={sheet.shown} class:playing={!answer}>
  <header class="frame-head">
    <h1>Second look</h1>
    {#if first}
      <p class="head-line">{end ? 'Game over' : SIDE_NAMES[turnOf(shown.fen)]}<span class="wide">{end ? '' : ' to move'}</span></p>
    {/if}
    <div class="frame-tools">
      {#if variation.active}
        <button type="button" class="secondary" aria-label="Back to choices" onclick={() => { variation.leave(); focus(); }}><span class="wide">Back to</span><span class="short" aria-hidden="true">←</span> Choices</button>
      {:else}
        <a class="button secondary" href="#/games" aria-label="Back to games"><span class="wide">Back to</span><span class="short" aria-hidden="true">←</span> Games</a>
      {/if}
      <FlipButton onflip={() => (flipped = !flipped)} />
    </div>
  </header>
  <div class="board-layout">
    <div class="board-col">
      <div class="board-and-bar">
        <SheetStrip />
        <Board label="Second look board" fen={shown.fen} orientation={flipped ? otherSide(side) : side}
          movable={blocked ? 'none' : 'both'} refusal={blocked}
          lastMove={reached ? { from: reached.uci.slice(0, 2), to: reached.uci.slice(2, 4) } : undefined}
          gradeMark={answer ? mark : undefined} arrows={coach.arrows} highlights={coach.highlights} onmove={play} />
      </div>
    </div>
    <div class="side panel">
      <SheetHandle />
      <div class="panel-body" bind:this={panel} {@attach sheet.gestures}>
        {#if error}
          <p role="alert" class="error">{error}</p>
          {#if !stale && pending}
            <button type="button" disabled={api.state !== 'online'} onclick={() => submit(pending!.final)}>Check again</button>
          {:else}
            <button type="button" onclick={onnext}>Try another turn</button>
          {/if}
        {:else if pending}
          <p role="status">The Engine is checking your {pending.reply ? 'moves' : 'move'}…</p>
        {:else if !answer}
          <div aria-live="polite" class="prompt">
            {#if !first}
              <p class="position"><strong>{us} to play</strong> <span>after {moveLabel(previous.fenBefore, previous.san)}</span></p>
              <h2 class="question">What would you play?</h2>
              <p>{sample ? 'Sample game. ' : ''}{solo ? 'One move this time. The Engine will check it.' : 'Move a piece. Try the reply that worries you, then decide whether to change your move.'}</p>
            {:else if !reply}
              <h2>Play as {them}.</h2>
              <p>You played <strong>{first.san}</strong>. Which reply would you least like to face?</p>
              {#if !line.atEnd}
                <button type="button" onclick={() => step('last')}>Back to the reply</button>
              {/if}
            {:else if changing}
              <h2>Play a different move as {us}.</h2>
              <p>Your first idea was <strong>{first.san}</strong>. You tried <strong>{reply.san}</strong>.</p>
              {#if line.cursor}
                <button type="button" onclick={() => step('first')}>Back to the decision</button>
              {/if}
              <button type="button" class="secondary" onclick={() => { changing = false; step('last'); }}>See the reply again</button>
            {:else}
              <h2>Still want to play {first.san}?</h2>
              <p>As {them} you tried <strong>{reply.san}</strong>. Make your final choice.</p>
              <div class="actions">
                <button type="button" onclick={() => submit(first!.uci)}>Keep {first.san}</button>
                <button type="button" class="secondary" onclick={() => { changing = true; step('first'); }}>Change my move</button>
              </div>
            {/if}
          </div>
        {:else if variation.active}
          <h2>Your own line</h2>
          <div class="actions">
            {#each variation.line.moves as m, i (i)}
              <button type="button" class="secondary" aria-current={shown.cursor === i + 1 ? 'step' : undefined} onclick={() => { shown.goTo(i + 1); focus(); }}>{m.san}</button>
            {/each}
          </div>
          {#if variation.shownGrade}<div><GradeBadge grade={variation.shownGrade.grade} /></div>{/if}
          <p>{end ? 'Game over. Step back to play another move.' : 'Play on or go back to compare your choices.'}</p>
        {:else}
          <div class="result">
            <h2 role="status">{decision(answer)}</h2>
            <button type="button" class="secondary" onclick={onnext}>Next turn</button>
          </div>
          {#if insight}
            <p class="insight">{insight.note}</p>
            {#if insight.lines.length}
              <div class="actions" role="group" aria-label="Try the same reply">
                {#each insight.lines as option (option.label)}
                  <button type="button" class="secondary pair" aria-pressed={option === selected} onclick={() => show(option)}>{option.label}</button>
                {/each}
              </div>
            {/if}
          {/if}
          <div class="tiles" role="group" aria-label="Your choices">
            {#each primary as row (row.id)}{@render option(row)}{/each}
          </div>
          <div class="choices" role="group" aria-label="Compare moves">
            {#each other as row (row.id)}{@render option(row)}{/each}
          </div>
          {#if selected && selected.id !== 'compare' && selected.id !== 'game'}
            <div class="actions replay" role="group" aria-label="Replay moves">
              {#each line.moves as m, i (i)}
                <button type="button" class="secondary" aria-current={line.cursor === i + 1 ? 'step' : undefined}
                  aria-label={moveLabel(m.fenBefore, m.san)} onclick={() => { line.goTo(i + 1); focus(); }}>{m.san}</button>
              {/each}
            </div>
            {#if line.moves.length > selected.moves.length}
              <p class="muted small">After {line.moves[selected.moves.length - 1]?.san} the Engine shows one possible continuation.</p>
            {/if}
          {/if}
          {#if solo}
            <p>One move today. Like an earlier turn, this one {answer.situation === 'check' ? 'started in check' : answer.situation === 'capture' ? 'followed a capture' : 'followed a move without check or capture'}.</p>
          {/if}
          {#if sample}<p>The sample game doesn’t count in your record.</p>{/if}
          <PracticeRecord record={answer.record} />
        {/if}
      </div>
      {#if answer}
        <CoachPanel thread={coach} onwhy={why} placeholder={askAbout(last, narrow.on)} {steps} />
      {:else if !solo && !pending}
        <ThumbBar {steps}>
          <ol class="phase" aria-label="Second look steps">
            {#each ['Move', 'Reply', 'Decide'] as name (name)}
              <li aria-current={phase === name ? 'step' : undefined}>{name}</li>
            {/each}
          </ol>
        </ThumbBar>
      {:else}
        <ThumbBar {steps} />
      {/if}
    </div>
  </div>
</section>

<style>
  h2, p { margin: 0; }
  h2 { font-size: 1.14rem; line-height: 1.25; }
  .frame-tools a {
    display: inline-flex; align-items: center; gap: 0.35rem; min-height: var(--tap);
    padding-inline: 0.45rem; text-decoration: none; font-weight: 600; font-size: 0.93rem;
  }
  .frame-tools a:hover { text-decoration: underline; text-underline-offset: 0.2em; }
  .prompt { display: grid; align-content: start; gap: 0.5rem; font-size: 1rem; line-height: 1.33; }
  .prompt h2:not(.question), .position strong { font-size: 1.25rem; letter-spacing: -0.045em; line-height: 1.2; }
  .position { display: flex; align-items: baseline; flex-wrap: wrap; gap: 0.1em 0.5em; }
  .position span { color: var(--muted); }
  .prompt .question { font-size: 1em; font-weight: 610; letter-spacing: -0.025em; }
  .question + p { margin-top: -0.15em; text-wrap: pretty; }
  .phase {
    display: flex; align-items: center; list-style: none; padding: 0; margin: 0;
    font: 500 0.75rem/1.4 var(--mono); text-transform: uppercase; letter-spacing: 0.025em; color: var(--muted);
  }
  .phase li[aria-current] { color: var(--text); font-weight: 700; }
  .phase li + li::before {
    content: ''; display: inline-block; width: 0.32em; height: 0.32em; color: var(--muted);
    border: solid; border-width: 1px 1px 0 0; transform: rotate(45deg);
    margin: 0 1.15em 0.14em 0.9em;
  }
  .actions, .result { display: flex; align-items: center; gap: 0.4rem; }
  .actions { flex-wrap: wrap; }
  .actions button { flex: 1 1 auto; }
  .result { justify-content: space-between; }
  .result button { white-space: nowrap; }
  .tiles, .choices { display: grid; gap: 0.25rem; }
  .tiles { grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); }
  .choice { display: grid; align-items: center; gap: 0.22rem; padding: 0.42rem 0.55rem; }
  .tiles .choice { justify-items: center; padding-inline: 0; }
  .tiles .choice strong { font-size: 1.14rem; }
  .tiles .choice :global(.grade) { justify-self: center; }
  .choices .choice { grid-template-columns: 1fr auto; text-align: left; }
  .choices .choice:has(:global(.grade)) { grid-template-columns: 1fr auto minmax(5.5rem, auto); }
  .short { display: none; }
  @media (max-width: 365px) {
    .tiles .choice :global(.grade) { font-size: 0.72rem; padding-inline: 0.25rem; }
  }
  .choice :global(.grade) { justify-self: end; }
  .choice strong { font-weight: 700; }
  .choice span { font-weight: 500; }
  .replay button { padding-inline: 0.3rem; min-width: var(--tap); }
  .pair[aria-pressed='true'], .choice[aria-pressed='true'], button[aria-current] { border-color: var(--accent); color: var(--accent); box-shadow: inset 0 0 0 1px; }
  .insight { line-height: 1.4; }
  .small { font-size: 0.9rem; }
  @media (max-width: 820px) {
    .second { --phone-reserve: 23.2rem; }
    .second.playing { --phone-reserve: 19.2rem; }
    .second .frame-head { padding-left: 0.25rem; }
    .second .frame-head h1 { flex: none; font-size: 1.1rem; }
    .second .frame-tools { margin-left: auto; }
    .second .board-layout > .side.panel {
      --panel-pad: 1rem; box-shadow: none; border-radius: 0;
    }
    .second.playing .side.panel > .panel-body { padding-top: 0.25rem; }
    .phase { font-size: 0.7rem; }
    .prompt button { font-size: 0.93rem; border-radius: 0.85rem; }
    .short { display: inline; }
    .wide { display: none; }
    .panel-body { gap: 0.5rem; }
    .result button { padding-inline: 0.6rem; }
    .choices .choice { padding-inline: 0.45rem; }
    .actions button { padding-inline: 0.5rem; }
  }
  @media (min-width: 821px) {
    .second { --board-max: min(var(--board-cap), var(--frame-h), calc(var(--usable-width) - 25rem)); }
    .second .side.panel > :global(.coach), .second .side.panel > :global(.thumb-bar) { flex-shrink: 0; }
    .second.playing .side.panel > .panel-body { padding: 1.5rem 1.25rem; }
    .prompt { gap: 0.85rem; font-size: 1.1rem; }
    .prompt h2:not(.question), .position strong { font-size: 1.6rem; }
    .prompt button { min-height: var(--tap); }
  }
  @media (min-height: 740px) and (max-width: 820px) and (max-aspect-ratio: 1/2) {
    .second.playing .side.panel > .panel-body { padding: 1rem 1.25rem; }
    .prompt { font-size: 1.075rem; line-height: 1.4; gap: 0.8rem; }
    .prompt h2:not(.question), .position strong { font-size: 1.45rem; }
  }
  @media (max-width: 360px), (max-height: 589px) {
    .prompt { font-size: 0.925rem; gap: 0.38rem; }
    .prompt h2:not(.question), .position strong { font-size: 1.15rem; }
    .second .frame-tools > button { padding-inline: 0.25rem; }
    .phase li + li::before { margin-inline: 0.65em 0.85em; }
  }
  @media (min-width: 540px) and (max-width: 820px) and (max-height: 559px) {
    .second .board-layout {
      --height: calc(var(--usable-height) - var(--app-head) - 3.35rem);
      --board-max: min(42vw, var(--height));
      height: var(--height); grid-template-columns: var(--board-max) minmax(0, 1fr); align-items: stretch;
    }
    .second .board-col { margin: 0; border-bottom: 0; }
    .second .board-layout > .side.panel { --panel-pad: 0.7rem; gap: 0; padding-top: 0; min-height: 0; }
    .second .panel-body { flex: 1 1 auto; min-height: 0; overflow-y: auto; }
    .second .side.panel > :global(.coach) { flex-shrink: 0; margin-inline: 0; box-shadow: none; max-height: 70%; overflow-y: auto; }
    .second .side.panel > :global(.thumb-bar) { flex: none; }
  }
</style>
