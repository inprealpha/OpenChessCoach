<script lang="ts">
  // A free board: play moves for both sides, see each Move Grade and the Engine's candidates, and
  // ask the Coach a Why Question about any move or position. The Player can set up any position
  // from a FEN, or a game from its PGN, and #/board?fen=… opens on a position. A move played after
  // stepping back, where the line goes on, starts a variation, so the rest of the line is kept.
  // The panel's tabs follow the guidelines' Board recipe (#52): Lines (the Engine's lines, each move
  // a button that previews it on the board; the best line's first move drawn as the green arrow),
  // Moves (with variations) and Coach (the conversation, with the Ask box docked under every tab).
  import { tick, untrack } from 'svelte';
  import type { GradedMove } from '@chess-coach/shared/analysis';
  import type { Analysis } from '@chess-coach/shared/engine';
  import { INITIAL_FEN, moveLabel, otherSide, outcomeOf, playUci, SIDE_NAMES, turnOf, type Side } from '@chess-coach/shared/chess';
  import type { MoveGrade } from '@chess-coach/shared/grader';
  import { readPosition, type SetUpPosition } from '@chess-coach/shared/setup';
  import TestPlan from './TestPlan.svelte';
  import { PlanVisit } from '../lib/plan-visit.svelte.ts';
  import { titleFrom } from '../lib/page-title.svelte.ts';
  import { planStart } from '../lib/plan.ts';
  import GameRecord from '../components/GameRecord.svelte';
  import LayoutChoice from '../components/LayoutChoice.svelte';
  import Material from '../components/Material.svelte';
  import OpeningPositions from '../components/OpeningPositions.svelte';
  import CandidateMoves from '../components/CandidateMoves.svelte';
  import { DesktopLayout } from '../lib/desktop-layout.svelte.ts';
  import Board from '../components/Board.svelte';
  import CoachPanel from '../components/CoachPanel.svelte';
  import ConfirmDialog from '../components/ConfirmDialog.svelte';
  import FlipButton from '../components/FlipButton.svelte';
  import EngineLines from '../components/EngineLines.svelte';
  import { BOARD_SIDE, type LinePreview } from '@chess-coach/shared/engine-lines';
  import PanelTabs from '../components/PanelTabs.svelte';
  import MoveList from '../components/MoveList.svelte';
  import SheetHandle from '../components/SheetHandle.svelte';
  import SheetStrip from '../components/SheetStrip.svelte';
  import StepButtons from '../components/StepButtons.svelte';
  import ThreatButton from '../components/ThreatButton.svelte';
  import VariationBar from '../components/VariationBar.svelte';
  import { bestLineArrow, threatArrows } from '../lib/arrows.ts';
  import { gradeMark } from '../lib/grades.ts';
  import WinningChancesBar from '../components/WinningChancesBar.svelte';
  import { CoachThread } from '../lib/coach.svelte.ts';
  import { analyse, gradeMove, threat } from '../lib/engine/engine.svelte.ts';
  import { Line } from '../lib/game.svelte.ts';
  import { router } from '../lib/router.svelte.ts';
  import { threatSetting, ThreatView } from '../lib/threat.svelte.ts';
  import { scoreFromAnalysis } from '../lib/position-score.ts';
  import { stepLine, Variation, type Step } from '../lib/variation.svelte.ts';
  import { choiceOf, foldOpen, rememberChoice } from '../lib/folds.ts';
  import { askAbout } from '../lib/ask.ts';
  import { narrow } from '../lib/narrow.svelte.ts';
  import { sheet } from '../lib/sheet.svelte.ts';

  /** A FEN to open on, from #/board?fen=…. */
  let { fen: openAt }: { fen?: string } = $props();
  /** The link the Board last opened, until it drops it from the address. */
  let opened = untrack(() => openAt);

  let questionDraft = $state('');
  const plans = new PlanVisit();
  const planning = $derived(plans.shown);
  titleFrom(() => planning ? 'Test a plan' : null);
  const display = new DesktopLayout('board');
  let board = $state<ReturnType<typeof Board>>();
  const line = new Line();
  const coach = new CoachThread();
  /** Moves played from an earlier position of the line, which keeps its own moves. */
  const variation = new Variation();
  const from = $derived(planStart(line, variation, line.cursor));
  /** The position on the board: the line's, or the variation's. */
  const boardFen = $derived(variation.active ? variation.fen : line.fen);
  const shownLast = $derived(variation.active ? variation.line.lastMove : line.lastMove);
  let orientation = $state<Side>('white');
  /** The side the Player last turned the board to, which New board keeps; a set-up turns it on its own. */
  let chosenOrientation: Side = 'white';
  type Tab = 'lines' | 'moves' | 'coach';
  const TABS = [
    { id: 'lines', name: 'Lines' },
    { id: 'moves', name: 'Moves' },
    { id: 'coach', name: 'Coach' },
  ] as const satisfies readonly { id: Tab; name: string }[];
  /** The panel's tab, remembered on the device; Lines for a Player who had the Engine lines open before the tabs. */
  let tab = $state<Tab>(
    choiceOf<Tab>(
      'board-tab',
      TABS.map((t) => t.id),
      foldOpen('board-lines', false) ? 'lines' : 'moves',
    ),
  );
  /** An Engine line's moves the board shows while the Player points at one. */
  let preview = $state<LinePreview | null>(null);
  const previewLast = $derived(preview?.moves.at(-1));
  let confirmingNew = $state(false);
  let newButton = $state<HTMLButtonElement>();
  let analysis = $state<Analysis | null>(null);
  let graded = $state<(GradedMove | undefined)[]>([]);
  /** Counts new boards: each gets a fresh Board, so its start position shows at once rather than sliding. */
  let boards = $state(0);
  const grades = $derived(graded.map((g) => g?.grade as MoveGrade | undefined));
  /** The Move Grade of the move that reached the position on the board, on the square it landed on. */
  const mark = $derived(variation.active ? variation.mark : gradeMark(line.lastMove, grades[line.cursor - 1]));
  /** The browser Engine's verdict on the position shown, for the Winning Chances bar (ADR 0007). */
  const position = $derived(scoreFromAnalysis(boardFen, analysis));
  /** The move already sent to the Engine at each ply, so each move is graded once. */
  const asked: string[] = [];

  /**
   * How long the Player stays on a position before the Engine is asked about it. The Engine searches
   * one position at a time and can't drop a search it was given, so stepping through a game asks
   * only where the Player stops.
   */
  const SETTLE_MS = 200;
  /**
   * What the Board asks the Engine about without waiting: what it asked before, which the Engine's
   * cache answers at once, and the positions of a move the Player just played.
   */
  // A plain set, not state: nothing renders from it.
  // eslint-disable-next-line svelte/prefer-svelte-reactivity
  const known = new Set<string>();

  /** Asks once the Player has stayed `SETTLE_MS` on the position, or at once if all of `keys` are known; returns the effect's cleanup. */
  function whenSettled(keys: readonly string[], ask: () => void): () => void {
    if (keys.every((k) => known.has(k))) {
      ask();
      return () => undefined;
    }
    const timer = setTimeout(() => {
      for (const k of keys) known.add(k);
      ask();
    }, SETTLE_MS);
    return () => clearTimeout(timer);
  }

  let settingUp = $state(false);
  let setupText = $state('');
  let setupError = $state('');
  /** What the last set-up put on the board, for a screen reader: the board changes out of sight. */
  let setupNote = $state('');
  let setupBox = $state<HTMLTextAreaElement>();
  let setupButton = $state<HTMLButtonElement>();

  const threats = new ThreatView(threat);
  /**
   * The board's arrows: the threat, then the Lines tab's Engine's best or, on the other tabs, the
   * Coach's, never both, so at most one green arrow shows (guidelines, Arrows and marks). None over
   * a previewed line, which isn't the position they belong to.
   */
  const shownArrows = $derived(preview ? [] : [...threatArrows(threats.threat), ...(tab === 'lines' ? bestLineArrow(boardFen, analysis) : coach.arrows)]);

  /** What ends the game in the position shown: the free board has nobody else to say so. */
  const result = $derived.by(() => {
    const o = outcomeOf(boardFen);
    if (!o) return '';
    if (o.winner) return `Checkmate. ${SIDE_NAMES[o.winner]} wins.`;
    if (o.reason === 'stalemate') return 'Stalemate. It’s a draw.';
    // Moves can still be played here, but the Engine has no move to grade them against.
    const ungraded = 'Moves played from here get no Move Grade.';
    if (o.reason === 'insufficient') return `A draw: neither side has enough pieces left to mate. ${ungraded}`;
    return `A draw by the fifty-move rule. ${ungraded}`;
  });

  $effect(() => {
    const fen = boardFen;
    analysis = null;
    // Only this run writes, so a search for a position the Player has left can't overwrite the one shown.
    let current = true;
    const cancel = whenSettled([fen], () => {
      void analyse(fen, (partial) => {
        if (current) analysis = partial;
      }).then((a) => {
        if (current) analysis = a;
      });
    });
    return () => {
      current = false;
      cancel();
    };
  });

  // Each move gets its Move Grade once the Player is on it: as it is played, or, in a set-up
  // game, when they stop on it, so a long PGN costs the Engine nothing until it is looked at.
  $effect(() => {
    const ply = line.cursor;
    const m = line.lastMove;
    if (!m || graded[ply - 1]) return;
    // A move from a position whose game is over has nothing to be graded against: the Result says so.
    if (outcomeOf(m.fenBefore)) return;
    const key = `${m.fenBefore} ${m.uci}`;
    if (asked[ply - 1] === key) return;
    return whenSettled([m.fenBefore, m.fenAfter], () => {
      asked[ply - 1] = key;
      gradeMove(ply, m.fenBefore, m.uci, m.fenAfter).then(
        (g) => {
          // Dropped if the line no longer has this move there: a new set-up, or another move played.
          const now = line.moves[ply - 1];
          if (now?.fenBefore !== m.fenBefore || now.uci !== m.uci) return;
          const next = [...graded];
          next[ply - 1] = g;
          graded = next;
        },
        // The move stays ungraded; an Engine that can't start says so itself.
        () => undefined,
      );
    });
  });

  // After the position's own search, so the bar and the lines come first.
  $effect(() => {
    const fen = threatSetting.on ? boardFen : null;
    // The threat shown belongs to the position left; the new one's comes once the Player stays.
    if (!fen || !known.has(`threat ${fen}`)) threats.follow(null);
    if (fen) return whenSettled([`threat ${fen}`], () => threats.follow(fen));
  });

  function onmove(uci: string): void {
    const m = playUci(boardFen, uci);
    if (!m) return;
    known.add(m.fenBefore).add(m.fenAfter);
    coach.clearAnnotations();
    // The line's own next move steps to it, as on Lichess, so a set-up game keeps the rest of its
    // moves; from the variation's first position too, which leaves it.
    const to = variation.gameStep(m.uci, line.moves, line.cursor);
    if (to !== null) {
      variation.leave();
      line.goTo(to);
      return;
    }
    // Another move where the line goes on starts a variation, rather than deleting the rest of the line.
    if (variation.active || !line.atEnd) {
      variation.play(uci, { cursor: line.cursor, fen: line.fen });
      return;
    }
    const ply = line.cursor + 1;
    line.play(uci);
    graded = graded.slice(0, ply - 1);
    asked.length = Math.min(asked.length, ply - 1);
  }

  /** Steps through the variation while the board shows one, otherwise through the line. */
  function step(where: Step): void {
    const l = variation.active ? variation.line : line;
    const before = l.cursor;
    stepLine(l, where);
    if (l.cursor !== before) coach.clearAnnotations();
  }

  /** A move picked in the variation's row of the move list. */
  function pickVariationMove(cursor: number): void {
    if (variation.line.cursor !== cursor) coach.clearAnnotations();
    variation.line.goTo(cursor);
  }

  /** A move picked in the line's move list: the board leaves any variation for it. */
  function pickMove(cursor: number): void {
    if (variation.active || line.cursor !== cursor) coach.clearAnnotations();
    variation.leave();
    line.goTo(cursor);
  }

  function backToLine(): void {
    variation.leave();
    coach.clearAnnotations();
  }

  async function why(question: string): Promise<void> {
    // The answer takes the Coach tab's room; the tab the Player picked stays their choice next time.
    tab = 'coach';
    if (variation.active) {
      // Only the moves go: the desktop's Engine works out the facts (ADR 0007).
      const { label, ...asked } = variation.question(line.moves);
      await coach.ask({ job: 'why', ...asked, chancesSide: BOARD_SIDE, ...(question ? { question } : {}) }, question || label);
      return;
    }
    const cursor = line.cursor;
    const move = line.moves[cursor - 1];
    if (move) {
      const grade = graded[cursor - 1]?.grade;
      await coach.ask(
        {
          job: 'why',
          // The Coach quotes White's Winning Chances, as the bar and the lines show them (#52).
          chancesSide: BOARD_SIDE,
          fen: move.fenBefore,
          recentMoves: line.moves.slice(0, cursor - 1).map((m) => m.san),
          moveUci: move.uci,
          ...(question ? { question } : {}),
        },
        question || (grade ? `Why is ${move.san} graded ${grade}?` : `Why ${move.san}?`),
      );
    } else {
      await coach.ask({ job: 'why', fen: line.fen, recentMoves: [], chancesSide: BOARD_SIDE, ...(question ? { question } : {}) }, question || 'What are the options in this position?');
    }
  }

  /** A fresh line from a start position and its moves, shown from its first position on a fresh Board, so it doesn't slide. */
  function start(p: SetUpPosition = { startFen: INITIAL_FEN, moves: [] }): void {
    boards++;
    variation.leave();
    line.reset(p.startFen, p.moves);
    line.goTo(0);
    graded = [];
    asked.length = 0;
    coach.reset();
  }

  function flip(): void {
    orientation = chosenOrientation = otherSide(orientation);
  }

  /** Drops a link's ?fen= from the address once the board no longer shows it, so a reload doesn't bring it back. */
  function leaveLink(): void {
    if (!openAt) return;
    opened = undefined;
    router.replace('board');
  }

  /** New board asks first when it would clear moves, as New game does in an Engine Game. */
  function askNewBoard(): void {
    if (line.moves.length) confirmingNew = true;
    else newBoard();
  }

  async function keepBoard(): Promise<void> {
    confirmingNew = false;
    await tick();
    newButton?.focus();
  }

  // A setup form or a confirmation needs more than the short panel above
  // Ask. Return the board to its previous size when the question closes.
  $effect(() => {
    if (!settingUp && !confirmingNew) return;
    if (!sheet.on || untrack(() => sheet.full)) return;
    sheet.pullUp();
    return () => { sheet.full = false; };
  });

  let panelBody = $state<HTMLDivElement>();

  /** Opens a tab at its top: the panel may have scrolled through another tab's longer content. */
  function pickTab(to: Tab): void {
    if (tab !== to && panelBody) panelBody.scrollTop = 0;
    tab = to;
    rememberChoice('board-tab', to);
  }

  /**
   * An Engine line's moves, up to the one the Player picked, tried on the board as a variation, as
   * any move played there would be: the game's own next move steps to it instead.
   */
  function playLine(ucis: string[]): void {
    preview = null;
    coach.clearAnnotations();
    for (const uci of ucis) {
      const to = variation.gameStep(uci, line.moves, line.cursor);
      if (to !== null) {
        variation.leave();
        line.goTo(to);
      } else if (!variation.play(uci, { cursor: line.cursor, fen: line.fen })) return;
    }
  }

  /** The candidate button goes away as the position changes. Continue from its square. */
  async function playCandidate(uci: string, pointer: boolean): Promise<void> {
    onmove(uci);
    await tick();
    board?.focusSquare(uci.slice(2, 4), pointer);
  }

  // Append to a matching start only. Never overwrite a continuation,
  // reassess older moves or clear a question when adding the next few.
  const canStart = $derived(line.atEnd && line.moves.length < 5 && !variation.active && !settingUp && line.startFen === INITIAL_FEN);
  async function startOpening(moves: string[]): Promise<void> {
    if (!canStart) return;
    for (const uci of moves) onmove(uci);
    pickTab('moves');
    await tick();
    document.querySelector<HTMLButtonElement>('.record .current button')?.focus({ preventScroll: true });
  }

  function newBoard(): void {
    confirmingNew = false;
    start();
    orientation = chosenOrientation;
    setupNote = '';
    leaveLink();
  }

  /** Sets up a pasted FEN or PGN; on a mistake, says what's wrong and leaves the board as it was. */
  function setUp(text: string): boolean {
    let p: SetUpPosition;
    try {
      p = readPosition(text);
    } catch (e) {
      setupError = e instanceof Error ? e.message : String(e);
      return false;
    }
    start(p);
    // A position is seen from the side to move, as a Puzzle is; a game from White's side.
    orientation = p.moves.length ? 'white' : turnOf(p.startFen);
    setupError = '';
    settingUp = false;
    const n = p.moves.length;
    setupNote = n
      ? `Game set up at its first position: step through its ${n} move${n === 1 ? '' : 's'} with → and ←.`
      : `Position set up: ${SIDE_NAMES[turnOf(p.startFen)]} to move.`;
    return true;
  }

  async function openSetUp(): Promise<void> {
    settingUp = !settingUp;
    setupError = '';
    await tick();
    setupBox?.focus();
  }

  /** Closes the form and puts focus back on the button that opened it, as the app's other dialogs do. */
  async function closeSetUp(): Promise<void> {
    settingUp = false;
    await tick();
    setupButton?.focus();
  }

  async function submitSetUp(): Promise<void> {
    if (!setUp(setupText)) return;
    leaveLink();
    await closeSetUp();
  }

  /** Opens a link's FEN, or the form with it and its error, focused, when it can't be read. */
  async function openLink(fen: string): Promise<void> {
    if (setUp(fen)) return;
    settingUp = true;
    setupText = fen;
    await tick();
    setupBox?.focus();
  }

  // The link the Board opened with, then each address the Player goes to while it is shown, as if
  // the Board opened afresh: another link opens its position, and #/board (Back) a new board.
  if (opened) void openLink(opened);
  $effect(() => {
    const fen = openAt;
    if (fen === opened) return;
    opened = fen;
    untrack(() => (fen ? void openLink(fen) : newBoard()));
  });
</script>

{#snippet moves()}
  <MoveList
    moves={line.moves}
    {grades}
    cursor={line.cursor}
    ongoto={pickMove}
    variation={variation.active
      ? { from: variation.from ?? 0, moves: variation.line.moves, grades: variation.grades, cursor: variation.line.cursor, ongoto: pickVariationMove }
      : undefined}
  />
{/snippet}

{#snippet controls(part: 'back' | 'on')}
  <StepButtons only={part} onfirst={() => step('first')} onprevious={() => step('previous')} onnext={() => step('next')} onlast={() => step('last')} />
{/snippet}

{#if planning}
  <TestPlan start={planning.start} draft={planning.draft} back="Board" onback={() => plans.close()} />
{:else}
<section class="screen board-screen board-free" class:analysis={display.analysis} class:sheet-full={sheet.shown}>
  <header class="frame-head">
    <h1>Board</h1>
    <p class="head-line" class:previewing={preview}>
      {#if preview}Engine line: {preview.text}{:else}{#if outcomeOf(boardFen)}Game over{:else}<span class="turn" class:white={turnOf(boardFen) === 'white'}></span>{SIDE_NAMES[turnOf(boardFen)]} <span class="suffix">to move</span>{/if}{/if}
    </p>
    <div class="frame-tools">
      <LayoutChoice {display} name="Board" />
      {#if variation.active}<VariationBar place="header" back="Back to the main line" onback={backToLine} />{/if}
      <!-- "Set up" and "New" on a phone, where the header line is short of room; the names stay whole. -->
      <button type="button" class="secondary board-action" aria-label="Set up a position" aria-expanded={settingUp} onclick={openSetUp} bind:this={setupButton}
        >Set up <span class="wide">a position</span></button
      >
      <button type="button" class="secondary board-action" aria-label="New board" onclick={askNewBoard} aria-expanded={confirmingNew} bind:this={newButton}
        >New <span class="wide">board</span></button
      >
      <ThreatButton view={threats} />
      <FlipButton onflip={flip} />
    </div>
  </header>
  <div class="board-layout" data-size={display.width}>
    <div class="board-col">
      <div class="board-and-bar">
        <SheetStrip />
        <div class="with-bar">
          <WinningChancesBar score={position?.score ?? null} pov={position?.pov ?? 'white'} {orientation} names={BOARD_SIDE} />
          {#key boards}
            <!-- An Engine line the Player points at shows on the board for that moment, with none of
                 the arrows or marks that belong to the position itself. -->
            <Board
              bind:this={board}
              fen={previewLast?.fenAfter ?? boardFen}
              {orientation}
              movable="both"
              lastMove={previewLast
                ? { from: previewLast.uci.slice(0, 2), to: previewLast.uci.slice(2, 4) }
                : shownLast
                  ? { from: shownLast.uci.slice(0, 2), to: shownLast.uci.slice(2, 4) }
                  : undefined}
              arrows={shownArrows}
              highlights={preview ? [] : coach.highlights}
              gradeMark={preview ? undefined : mark}
              {onmove}
            />
          {/key}
        </div>
      </div>
      <p class="visually-hidden" role="status">{setupNote}</p>
      <p class="visually-hidden" role="status">{preview ? `On the board: ${preview.text}` : ''}</p>
      <p class="result" role="status" aria-label="Result">{result}</p>
      {#if display.analysis}
        <div class="thumb-row transport" role="group" aria-label="Step through moves">
          <!-- Keep the return action one Tab after the board, ahead of the four step buttons. -->
          {#if variation.active}<VariationBar place="transport" back="Back to the main line" onback={backToLine} />{/if}
          {@render controls('back')}
          <span>
            {#if variation.active}<small>Your own line</small>{/if}
            {shownLast ? moveLabel(shownLast.fenBefore, shownLast.san) : 'Starting position'}
          </span>
          {@render controls('on')}
        </div>
      {/if}
    </div>
    {#if display.analysis}
      <GameRecord panel={tab} title={canStart && !line.moves.length ? 'Start from an opening' : 'Move list'}>
        {@render moves()}
        {#if canStart}
          <OpeningPositions played={line.moves.map((move) => move.uci)} onstart={startOpening} />
        {:else if !line.moves.length && !variation.active}
          <p class="muted setup-intro">Moves from your position will appear here.</p>
        {/if}
        {#snippet foot()}<Material fen={boardFen} />{/snippet}
      </GameRecord>
    {/if}
    <div class="side panel">
      <SheetHandle />
      {#if variation.active && !display.analysis}<VariationBar place="panel" back="Back to the main line" onback={backToLine} />{/if}
      <div class="panel-body" {@attach sheet.gestures} bind:this={panelBody}>
        <PanelTabs label="Board" current={tab} onpick={pickTab} tabs={TABS} action={settingUp || confirmingNew ? undefined : plans.action(from)} />
        {#if confirmingNew}
          <ConfirmDialog
            id="new-board"
            title="Clear this board?"
            detail="Its moves are not saved anywhere."
            keepLabel="Keep this board"
            confirmLabel="Yes, a new board"
            onkeep={keepBoard}
            onconfirm={newBoard}
          />
        {/if}
        {#if settingUp}
          <form class="card setup" aria-label="Set up a position" onsubmit={(e) => { e.preventDefault(); void submitSetUp(); }}>
            <label for="setup-text">Paste a FEN for one position, or a PGN to step through its moves.</label>
            <textarea id="setup-text" rows="3" bind:value={setupText} bind:this={setupBox} spellcheck="false" placeholder={'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1\nor 1. e4 e5 2. Nf3 …'}></textarea>
            {#if setupError}<p class="error" role="alert">{setupError}</p>{/if}
            <div class="actions">
              <button type="submit">Set up</button>
              <button type="button" class="secondary" onclick={closeSetUp}>Cancel</button>
            </div>
          </form>
        {/if}
        <div id="panel-lines" role="tabpanel" aria-labelledby="tab-lines" hidden={tab !== 'lines'} class="tab-panel">
          {#if tab === 'lines'}<EngineLines {analysis} fen={boardFen} onpreview={(p) => (preview = p)} onplay={playLine} />{/if}
        </div>
        <div id="panel-moves" role="tabpanel" aria-labelledby="tab-moves" hidden={tab !== 'moves'} class="tab-panel">
          <!-- Drawn when shown, so it opens scrolled to the current move. -->
          {#if tab === 'moves'}
            {#if !from && !outcomeOf(boardFen)}
              <p class="muted none">This position has come up three times. Step back to test a plan before the draw.</p>
            {/if}
            {#if display.analysis && !settingUp}
              <CandidateMoves {analysis} fen={boardFen} onplay={playCandidate} onlines={() => pickTab('lines')} />
            {:else if !display.analysis}
              {@render moves()}
            {/if}
            {#if !display.analysis && !line.moves.length && !variation.active && !settingUp}
              <div class="empty">
                <p>Drag a piece or select two squares.</p>
                <p class="muted">Use <strong>Set up</strong> to paste a position or game.</p>
              </div>
            {/if}
          {/if}
        </div>
      </div>
      <!-- The Coach is docked under every tab; on the Coach tab it is that tab's panel and takes the panel's room. -->
      <CoachPanel
        fill={tab === 'coach' && !settingUp && !confirmingNew}
        tab={{ panel: 'panel-coach', ...(tab === 'coach' ? { selected: 'tab-coach' } : {}) }}
        empty={tab === 'coach' && !settingUp && !confirmingNew ? 'Ask the Coach why below: its answers show here.' : undefined}
        thread={coach}
        bind:question={questionDraft}
        onwhy={why}
        placeholder={!shownLast && narrow.on ? 'Ask the Coach' : askAbout(shownLast ?? undefined, narrow.on)}
      >
        {#snippet steps(part: 'back' | 'on')}
          {#if !display.analysis}{@render controls(part)}{/if}
        {/snippet}
      </CoachPanel>
    </div>
  </div>
</section>
{/if}

<style>
  @media (max-width: 820px), (max-height: 559px) { .wide { display: none; } }
  @container board-tools (max-width: 68rem) {
    .analysis .wide { display: none; }
  }
  @container board-tools (max-width: 64rem) {
    .analysis .frame-tools :global(.flip .words) { display: none; }
  }
  @container board-tools (max-width: 53rem) {
    .wide { display: none; }
  }
  @container board-tools (max-width: 44rem) {
    .frame-tools :global(.flip .words) { display: none; }
  }
  @container board-tools (max-width: 25rem) {
    .suffix { display: none; }
    .head-line { display: flex; align-items: center; gap: 0.25rem; }
    .turn { flex: none; width: 0.8rem; height: 0.8rem; border: 1px solid #fff; background: #131f1d; border-radius: 50%; }
    .turn.white { background: #fff; }
  }
  @container board-tools (max-width: 19.75rem) {
    .board-free .frame-head .head-line:has(.turn) { font-size: 0; min-width: 0.8rem; }
    .frame-tools .board-action { padding-inline: 0.3rem; }
  }
  @container board-tools (max-width: 16.5rem) {
    .frame-tools .board-action { font-size: 0.75rem; padding-inline: 0.15rem; }
    .frame-tools .board-action:first-child { max-width: 2.35rem; line-height: 1.1; padding-block: 0; }
  }
  /* On a short phone the board gives up a little more, so the sheet at rest keeps the tabs and the
     top Engine line whole (44 px moves) above the Ask box. */
  .board-free { --phone-reserve: 19.25rem; }
  .board-free.analysis { --under-board: 5rem; }
  .board-free.analysis .transport span:has(small) { padding-inline: 0.25rem; line-height: 1.25; color: var(--text); }
  .transport small { display: block; font-size: 0.8rem; font-weight: 500; color: var(--muted); }
  .board-free.analysis:has(.result:not(:empty)) { --under-board: 9rem; }
  .analysis :global(.record .moves:has(+ nav)) { flex: none; }
  .setup-intro { padding: 0.75rem; margin: 0; font-size: 0.825rem; }
  @media (max-width: 88em) {
    .analysis .frame-tools:has(> :global(.back)) .wide { display: none; }
  }
  /* A phone's header line with Back to the main line in it: Set up and New wait until the Player is back. */
  @media (max-width: 820px) { .frame-tools:has(> :global(.back)) > .board-action { display: none; } }
  .tab-panel { display: flex; flex-direction: column; gap: 0.6rem; }
  .tab-panel[hidden] { display: none; }
  .none { margin: 0; font-size: 0.925rem; }
  .empty { display: grid; gap: 0.5rem; font-size: 0.925rem; }
  .empty p { margin: 0; }
  /* An Engine line on the board for a moment: the header line says so, in the accent colour. */
  .head-line.previewing { color: var(--accent); font-weight: 600; }
  /* On the Coach tab the panel's body is its tabs, and the conversation takes the room below them. */
  .side:has(> :global(.coach.fill)) > .panel-body { flex: 0 1 auto; padding-bottom: 0; }
  .result { margin: 0.5rem 0 0; text-align: center; font-weight: 600; }
  .result:empty { margin: 0; }
  .setup { display: grid; gap: 0.5rem; }
  .setup label { font-size: 0.9rem; }
  .setup textarea { width: 100%; box-sizing: border-box; font-family: ui-monospace, monospace; font-size: 0.85rem; }
  /* A FEN in the message has no spaces to wrap at on a phone. */
  .setup .error { margin: 0; font-size: 0.9rem; overflow-wrap: anywhere; }
  .setup .actions { display: flex; gap: 0.5rem; }
</style>
