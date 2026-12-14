<script lang="ts">
  import { otherSide, SIDE_NAMES, type Side } from '@chess-coach/shared/chess';
  import { cluePairs } from '@chess-coach/shared/content/change-one-clue';
  import Board from '../components/Board.svelte';
  import CoachPanel from '../components/CoachPanel.svelte';
  import FlipButton from '../components/FlipButton.svelte';
  import SheetHandle from '../components/SheetHandle.svelte';
  import SheetStrip from '../components/SheetStrip.svelte';
  import StepButtons from '../components/StepButtons.svelte';
  import VariationBar from '../components/VariationBar.svelte';
  import { askAbout } from '../lib/ask.ts';
  import { clueDue, finishClue } from '../lib/clue-practice.ts';
  import { CoachThread } from '../lib/coach.svelte.ts';
  import { Line } from '../lib/game.svelte.ts';
  import { narrow } from '../lib/narrow.svelte.ts';
  import { sheet } from '../lib/sheet.svelte.ts';
  import { stepLine, Variation, type Step } from '../lib/variation.svelte.ts';

  const labels = ['Board A', 'Board B'] as const;
  type Index = 0 | 1;
  const choices = ['Works', 'Fails'] as const;
  type Answer = typeof choices[number];
  let side = $state<Side>(clueDue() ? 'white' : 'black');
  let danger = $state<Index>(Math.random() < 0.5 ? 0 : 1);
  let index = $state<Index>(0);
  let answers = $state<Answer[]>([]);
  let revealed = $state(false);
  let flipped = $state(false);
  const twin = $derived(cluePairs[side][index === danger ? 0 : 1]);
  const line = new Line();
  const variation = new Variation();
  const shown = $derived(variation.active ? variation.line : line);
  const fen = $derived(revealed ? shown.fen : twin.fen);
  const last = $derived(revealed ? shown.lastMove : undefined);
  const replayMove = $derived(line.lastMove ?? line.moves[0]);
  const askedMove = $derived(variation.active ? last : replayMove);
  let coach = $state(new CoachThread());
  let explained = $state<string>();
  let variationMark = 0;

  function show(board: Index): void {
    index = board;
    sheet.full = false;
    variation.leave();
    if (revealed) {
      line.reset(twin.fen, twin.replay);
      line.goTo(0);
      coach = new CoachThread();
      explained = undefined;
    }
  }

  function block(): void {
    replay(0);
    explore(twin.block);
  }

  function compare(): void {
    revealed = true;
    finishClue(side === 'white');
    show(danger);
  }

  function switchSides(): void {
    side = otherSide(side);
    danger = Math.random() < 0.5 ? 0 : 1;
    answers = [];
    revealed = false;
    flipped = false;
    show(0);
  }

  function explore(uci: string): void {
    const to = variation.gameStep(uci, line.moves, line.cursor);
    if (to !== null) return replay(to);
    if (!variation.active) variationMark = coach.mark();
    variation.play(uci, { cursor: line.cursor, fen: line.fen });
  }

  function replay(to: number | Step): void {
    const before = replayMove;
    if (typeof to === 'number') line.goTo(to);
    else stepLine(line, to);
    if (variation.active || before !== replayMove) {
      coach.settle(before === replayMove ? variationMark : 0, { includeStreaming: true });
      variation.leave();
      explained = undefined;
    }
  }

  function step(where: Step): void {
    if (variation.active) stepLine(variation.line, where);
    else replay(where);
  }

  async function why(question: string): Promise<void> {
    const history = twin.history.map((m) => m.san);
    const { label, ...move } = variation.active
      ? variation.question(line.moves)
      : {
          fen: askedMove!.fenBefore,
          recentMoves: line.moves.slice(0, Math.max(0, line.cursor - 1)).map((m) => m.san),
          moveUci: askedMove!.uci,
          label: `Why ${askedMove!.san}?`,
        };
    explained = fen;
    await coach.ask({
      job: 'why', ...move, recentMoves: [...history, ...move.recentMoves], playerSide: side,
      hideWinningChances: true, ...(question ? { question } : {}),
    }, question || label);
  }
</script>

<section class="screen board-screen" class:sheet-full={sheet.shown}>
  <header class="frame-head">
    <h1>Change one clue</h1>
    <p class="head-line"><span>Play as</span> {SIDE_NAMES[side]}</p>
    <div class="frame-tools">
      {#if variation.active}<VariationBar place="header" back="Back to replay" onback={() => replay(line.cursor)} />{/if}
      <FlipButton onflip={() => (flipped = !flipped)} />
    </div>
  </header>
  <div class="board-layout">
    <div class="board-col">
      <div class="board-and-bar">
        <SheetStrip />
        <Board
          {fen}
          label={labels[index]}
          orientation={flipped ? otherSide(side) : side}
          movable={revealed ? 'both' : 'none'}
          refusal="Decide on both boards first, then try your own moves."
          lastMove={last ? { from: last.uci.slice(0, 2), to: last.uci.slice(2) } : undefined}
          highlights={explained === fen ? coach.highlights : revealed && !variation.active && !line.cursor ? [twin.bishop, twin.target] : []}
          arrows={explained === fen ? coach.arrows : []}
          gradeMark={variation.active ? variation.mark : undefined}
          onmove={explore}
        />
      </div>
    </div>
    <div class="side panel">
      <SheetHandle />
      {#if variation.active}<VariationBar place="panel" back="Back to replay" onback={() => replay(line.cursor)} />{/if}
      <div class="panel-body" {@attach sheet.gestures}>
        <div class="row" role="group" aria-label="Compare boards">
          {#each [0, 1] as i (i)}
            <button type="button" class="secondary" aria-pressed={index === i} onclick={() => show(i as Index)}>
              {labels[i]}{revealed ? (i === danger ? ' · Mate' : ' · Safe') : answers[i] && i !== index ? ' · Chosen' : ''}
            </button>
          {/each}
        </div>
        {#if !revealed}
          <h2>Can you safely chase the queen with your knight from {twin.knight.slice(0, 2)} to {twin.knight.slice(2)}?</h2>
          <p class="muted">Picture their next move. Decide on both boards before you see the replies.</p>
          <div class="row" role="group" aria-label={`Your decision on ${labels[index]}`}>
            {#each choices as answer (answer)}
              <button type="button" class="secondary" aria-pressed={answers[index] === answer} onclick={() => (answers[index] = answer)}>{answer}</button>
            {/each}
          </div>
          {#if answers[0] && answers[1]}
            <button type="button" onclick={compare}>Compare answers</button>
          {:else if answers[index]}
            <button type="button" onclick={() => show(index === 0 ? 1 : 0)}>Next board</button>
          {/if}
        {:else}
          <div aria-live="polite">
            <h2>You chose “{answers[index]}” — {answers[index] === (twin.mate ? 'Fails' : 'Works') ? 'right' : 'not quite'}.</h2>
            {#if twin.mate}
              <p>The bishop on {twin.bishop} guards {twin.target}. Your knight attacks the queen, but she can take that pawn with checkmate. Block her path with the g-pawn first.</p>
            {:else}
              <p>From {twin.bishop} the bishop no longer guards {twin.target}. Your knight attacks the queen. If she takes that pawn now, your king can take her.</p>
            {/if}
          </div>
          <div class="row moves-row" role="group" aria-label="Replay the capture">
            <button type="button" class="secondary" aria-current={!variation.active && !line.cursor ? 'step' : undefined} onclick={() => replay(0)}>Start</button>
            {#each line.moves as move, i (move.uci)}
              <button type="button" class="secondary" aria-current={!variation.active && line.cursor === i + 1 ? 'step' : undefined} onclick={() => replay(i + 1)}>{move.san}</button>
            {/each}
          </div>
          {#if twin.mate && !variation.active}
            <button type="button" class="secondary" onclick={block}>Try {twin.block.slice(2)} instead</button>
          {/if}
          <p class="score">Danger spotted: <strong>{answers[danger] === 'Fails' ? 'Yes' : 'No'}</strong> · Safe move recognised: <strong>{answers[1 - danger] === 'Works' ? 'Yes' : 'No'}</strong></p>
          <div class="row">
            <button type="button" class="secondary" onclick={switchSides}>Try as {SIDE_NAMES[otherSide(side)]}</button>
            <a href="#/learn">Back to Learn</a>
          </div>
        {/if}
      </div>
      {#if revealed}
        {#key coach}
          <CoachPanel thread={coach} onwhy={why} placeholder={askAbout(askedMove, narrow.on)}>
            {#snippet steps(part: 'back' | 'on')}
              <StepButtons only={part} onfirst={() => step('first')} onprevious={() => step('previous')} onnext={() => step('next')} onlast={() => step('last')} />
            {/snippet}
          </CoachPanel>
        {/key}
      {/if}
    </div>
  </div>
</section>

<style>
  @media (max-width: 388px) { .head-line span { display: none; } }
  h2 { font: bold 1.4rem/1.15 var(--title); margin: 0; }
  h2 + p { margin-top: 0.4rem; }
  p { margin: 0; }
  .row { display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap; }
  .row button { flex: 1; min-height: var(--tap); }
  .row[aria-label="Compare boards"] { padding: 0.25rem; background: var(--bg); border-radius: var(--control); }
  .row[aria-label="Compare boards"] button { border: 0; padding-inline: 0.4rem; }
  .row[aria-label="Compare boards"] [aria-pressed="true"] { background: var(--felt); color: white; box-shadow: none; }
  .row a { display: inline-flex; align-items: center; padding-inline: 0.5rem; min-height: var(--tap); }
  .row [aria-pressed='true'], .row [aria-current] { color: var(--accent); border-color: currentColor; box-shadow: inset 0 0 0 1px; font-weight: 700; }
  .moves-row button { padding-inline: 0.4rem; }
  .score { font-size: 0.9rem; border-top: 1px solid var(--line); padding-top: 0.65rem; }
</style>
