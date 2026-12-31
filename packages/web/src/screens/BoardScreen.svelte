<script lang="ts">
  // A free board: play moves for both sides, see each Move Grade and the Engine's candidates, and
  // ask the Coach a Why Question about any move or position. The Player can set up any position
  // from a FEN or a picture of a board, or a game from its PGN. A move played after
  // stepping back, where the line goes on, starts a variation, so the rest of the line is kept.
  // The panel's tabs follow the guidelines' Board recipe (#52): Lines (the Engine's lines, each move
  // a button that previews it on the board; the best line's first move drawn as the green arrow),
  // Moves (with variations) and Coach (the conversation, with the Ask box docked under every tab).
  import { tick } from 'svelte';
  import { keepConversation, keepDraft, keptConversation, readDraft } from '../lib/board-draft.ts';
  import type { Analysis } from '@chess-coach/shared/engine';
  import { INITIAL_FEN, otherSide, outcomeOf, playUci, SIDE_NAMES, turnOf, type Side } from '@chess-coach/shared/chess';
  import { GRADE_WORDS, MOVE_GRADES, type MoveGrade } from '@chess-coach/shared/grader';
  import { readPosition, type SetUpPosition } from '@chess-coach/shared/setup';
  import Board from '../components/Board.svelte';
  import BoardBar from '../components/BoardBar.svelte';
  import FromPicture from '../components/FromPicture.svelte';
  import CoachPanel from '../components/CoachPanel.svelte';
  import ConfirmDialog from '../components/ConfirmDialog.svelte';
  import Mast from '../components/Mast.svelte';
  import EngineLines from '../components/EngineLines.svelte';
  import { BOARD_SIDE, type LinePreview } from '@chess-coach/shared/engine-lines';
  import PanelTabs from '../components/PanelTabs.svelte';
  import MoveList from '../components/MoveList.svelte';
  import StepButtons from '../components/StepButtons.svelte';
  import ThreatButton from '../components/ThreatButton.svelte';
  import VariationBar from '../components/VariationBar.svelte';
  import { bestLineArrow, threatArrows } from '../lib/arrows.ts';
  import { askAbout } from '../lib/ask.ts';
  import { takeBrought } from '../lib/picture/brought.ts';
  import { pictureIn } from '../lib/picture/read-picture.ts';
  import { narrow } from '../lib/narrow.svelte.ts';
  import { gradeMark } from '../lib/grades.ts';
  import WinningChancesBar from '../components/WinningChancesBar.svelte';
  import { CoachThread, type WhyAsk } from '../lib/coach.svelte.ts';
  import { analyse, gradeMove, threat } from '../lib/engine/engine.svelte.ts';
  import { Line } from '../lib/game.svelte.ts';
  import { threatSetting, ThreatView } from '../lib/threat.svelte.ts';
  import { scoreFromAnalysis } from '../lib/position-score.ts';
  import { stepLine, stepShowing, Variation, type Step } from '../lib/variation.svelte.ts';
  import { choiceOf, rememberChoice } from '../lib/folds.ts';

  let questionDraft = $state('');
  const line = new Line();
  /** What was said on this Board before the Player left it. */
  const left = keptConversation();
  const coach = left?.thread ?? new CoachThread();
  /** Moves played from an earlier position of the line, which keeps its own moves. */
  const variation = new Variation();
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
  /** The panel's tab, remembered on the device. */
  let tab = $state<Tab>(
    TABS.find((t) => t.id === left?.tab)?.id ?? choiceOf<Tab>(
      'board-tab',
      TABS.map((t) => t.id),
      'moves',
    ),
  );
  /** An Engine line's moves the board shows while the Player points at one. */
  let preview = $state<LinePreview | null>(null);
  const previewLast = $derived(preview?.moves.at(-1));
  let confirmingNew = $state(false);
  let newButton = $state<HTMLButtonElement>();
  let mast = $state<ReturnType<typeof Mast>>();
  let analysis = $state<Analysis | null>(null);
  let grades = $state<(MoveGrade | undefined)[]>([]);
  let tabOnly = $state(false);
  /** Counts new boards: each gets a fresh Board, so its start position shows at once rather than sliding. */
  let boards = $state(0);
  /** The Move Grade of the move that reached the position on the board, on the square it landed on. */
  const mark = $derived(variation.active ? variation.mark : gradeMark(line.lastMove, grades[line.cursor - 1]));
  /** The browser Engine's verdict on the position shown, for the Winning Chances bar. */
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
  /** The picture the position is read from, in place of a FEN or a PGN. */
  let picture = $state.raw<File>();
  /** Whether the Board shows it by now: a question before that would be about the position it replaces. */
  let pictureShown = $state(false);
  let pictureInput = $state<HTMLInputElement>();
  let setupForm = $state<HTMLFormElement>();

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
    if (!m || grades[ply - 1]) return;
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
          const next = [...grades];
          next[ply - 1] = g.grade;
          grades = next;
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
    grades = grades.slice(0, ply - 1);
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

  /** The move on the board, or the position before any. The Coach quotes White's Winning Chances, as the bar and the lines show them (#52). */
  function whyAbout(): WhyAsk {
    if (variation.active) return { ...variation.question(line.moves), chancesSide: BOARD_SIDE };
    const cursor = line.cursor;
    const move = line.moves[cursor - 1];
    if (!move) return { fen: line.fen, recentMoves: [], chancesSide: BOARD_SIDE, label: 'What are the options in this position?' };
    const grade = grades[cursor - 1];
    return {
      fen: move.fenBefore,
      recentMoves: line.moves.slice(0, cursor - 1).map((m) => m.san),
      moveUci: move.uci,
      chancesSide: BOARD_SIDE,
      label: grade ? `Why is ${move.san} ${GRADE_WORDS[grade]}?` : `Why ${move.san}?`,
    };
  }

  async function why(question: string): Promise<void> {
    // The answer takes the Coach tab's room; the tab the Player picked stays their choice next time.
    tab = 'coach';
    settingUp = false;
    picture = undefined;
    await coach.why(whyAbout(), question);
  }

  /** A fresh line from a start position and its moves, shown from its first position on a fresh Board, so it doesn't slide. */
  function start(p: SetUpPosition = { startFen: INITIAL_FEN, moves: [] }): void {
    boards++;
    variation.leave();
    line.reset(p.startFen, p.moves);
    line.goTo(0);
    grades = [];
    questionDraft = '';
    asked.length = 0;
  }

  function flip(): void {
    orientation = chosenOrientation = otherSide(orientation);
  }

  /** New board asks first when it would clear moves, as New game does in an Engine Game. */
  function askNewBoard(): void {
    if (line.moves.length || variation.active || questionDraft.trim()) confirmingNew = true;
    else newBoard();
  }

  async function keepBoard(): Promise<void> {
    confirmingNew = false;
    await tick();
    (newButton ?? mast)?.focus();
  }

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

  /** A line the Coach checked, played out from the position the question was asked in. */
  function showChecked(fen: string, moves: string[]): void {
    const tried = variation.active ? stepShowing(variation.line, fen) : undefined;
    if (tried !== undefined) variation.line.goTo(tried);
    else {
      const at = stepShowing(line, fen);
      if (at === undefined) return;
      variation.leave();
      line.goTo(at);
    }
    playLine(moves);
  }

  function newBoard(): void {
    confirmingNew = false;
    coach.reset();
    start();
    orientation = chosenOrientation;
    setupNote = '';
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
    coach.reset();
    start(p);
    // A position is seen from the side to move, as a Puzzle is; a game from White's side.
    orientation = p.moves.length ? 'white' : turnOf(p.startFen);
    setupError = '';
    settingUp = false;
    const n = p.moves.length;
    setupNote = n
      ? `Game set up at its first position. Step through its ${n} move${n === 1 ? '' : 's'} with Next move, or the right arrow key.`
      : `Position set up: ${SIDE_NAMES[turnOf(p.startFen)]} to move.`;
    return true;
  }

  async function openSetUp(): Promise<void> {
    settingUp = !settingUp;
    picture = undefined;
    setupError = '';
    await tick();
    // On a phone the text box would bring the keyboard over the button for a picture.
    if (narrow.on) setupForm?.focus({ preventScroll: true });
    else setupBox?.focus();
  }

  /** Closes the form and puts focus back on the button that opened it, as the app's other dialogs do. */
  async function closeSetUp(): Promise<void> {
    settingUp = false;
    picture = undefined;
    await tick();
    (setupButton ?? mast)?.focus();
  }

  /** Pasted or dropped anywhere on this screen, or chosen in the form. */
  async function usePicture(file: File): Promise<void> {
    settingUp = true;
    setupError = '';
    picture = file;
    pictureShown = false;
    await tick();
    if (panelBody) panelBody.scrollTop = 0;
    setupForm?.focus();
  }

  function takePicture(e: Event, data: DataTransfer | null): void {
    const file = pictureIn(data);
    if (!file) return;
    e.preventDefault();
    void usePicture(file);
  }

  /** Shown as the picture is, so the two are easy to compare. */
  function setUpFromPicture(fen: string, bottom: Side): void {
    // Typed for this picture, often before it was pasted.
    const question = questionDraft;
    coach.reset();
    start({ startFen: fen, moves: [] });
    questionDraft = question;
    pictureShown = true;
    orientation = bottom;
    setupNote = `Position set up: ${SIDE_NAMES[turnOf(fen)]} to move.`;
  }

  async function submitSetUp(): Promise<void> {
    if (setUp(setupText)) await closeSetUp();
  }

  function resume(): void {
    const draft = readDraft();
    if (draft) {
      try {
        // Recreate the line by legal moves. Never trust stored positions or a
        // saved grade as input to the desktop's Engine or to a Why Question.
        const { startFen } = readPosition(draft.startFen);
        start({ startFen, moves: draft.moves });
        if (line.moves.length !== draft.moves.length) throw new Error('Incomplete line');
        line.goTo(draft.cursor);
        grades = draft.grades.slice(0, line.moves.length).map((g) => g && MOVE_GRADES.includes(g) ? g : undefined);
        questionDraft = draft.question;
        orientation = draft.orientation === 'black' ? 'black' : 'white';
        chosenOrientation = draft.chosen === 'black' ? 'black' : 'white';
        if (draft.variation && Number.isInteger(draft.variation.cursor)) {
          variation.begin({ cursor: line.cursor, fen: line.fen, analyzeLater: true });
          variation.line.reset(line.fen, draft.variation.moves);
          variation.line.goTo(draft.variation.cursor);
          variation.analyze();
        }
        return;
      } catch {
        coach.reset();
        start();
      }
    }
    newBoard();
  }
  resume();
  const brought = takeBrought();
  if (brought) {
    questionDraft = brought.question;
    void usePicture(brought.picture);
  }
  $effect(() => {
    if (settingUp && setupError) return;
    const moves = (l: Line) => ({ moves: l.moves.map((m) => m.uci), cursor: l.cursor });
    const stored = keepDraft({
      startFen: line.startFen, ...moves(line), grades, question: questionDraft,
      orientation, chosen: chosenOrientation, variation: variation.active ? moves(variation.line) : undefined,
    });
    keepConversation({ thread: coach, tab });
    tabOnly = !stored && Boolean(line.moves.length || variation.active || questionDraft);
  });
</script>

{#snippet items()}
  <button type="button" role="menuitem" onclick={openSetUp}>Set up a position</button>
  <button type="button" role="menuitem" onclick={askNewBoard}>New board</button>
{/snippet}

{#snippet steps(part: 'back' | 'on')}
  <StepButtons only={part} onfirst={() => step('first')} onprevious={() => step('previous')} onnext={() => step('next')} onlast={() => step('last')} />
{/snippet}

<svelte:window
  onpaste={(e) => takePicture(e, e.clipboardData)}
  ondragover={(e) => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault(); }}
  ondrop={(e) => takePicture(e, e.dataTransfer)}
/>

<section class="screen board-screen board-free">
  <Mast bind:this={mast} title="Board" back={{ href: '#/games', text: 'Games' }} menu={{ label: 'Board options' }} items={narrow.on ? items : undefined} onflip={flip}>
    {#snippet line()}
      <p class="head-line" class:previewing={preview}>
        {#if preview}Engine line: {preview.text}{:else}{result && !narrow.on ? result : outcomeOf(boardFen) ? 'Game over' : `${SIDE_NAMES[turnOf(boardFen)]} to move`}{/if}
      </p>
    {/snippet}
    {#snippet tools()}
      {#if variation.active}<VariationBar place="header" back="Undo" label="Back to the main line" onback={backToLine} />{/if}
      {#if !narrow.on}
        <button type="button" class="secondary" aria-expanded={settingUp} onclick={openSetUp} bind:this={setupButton}>Set up a position</button>
        <button type="button" class="secondary" onclick={askNewBoard} aria-expanded={confirmingNew} bind:this={newButton}>New board</button>
      {/if}
      {#if narrow.on}<ThreatButton view={threats} />{/if}
    {/snippet}
  </Mast>
  <div class="board-layout">
    <div class="board-col">
      <BoardBar onflip={flip} onstep={step} {threats} />
      <div class="board-and-bar">
        <div class="with-bar">
          <WinningChancesBar score={position?.score ?? null} pov={position?.pov ?? 'white'} {orientation} names={BOARD_SIDE} />
          {#key boards}
            <!-- An Engine line the Player points at shows on the board for that moment, with none of
                 the arrows or marks that belong to the position itself. -->
            <Board
              fen={previewLast?.fenAfter ?? boardFen}
              {orientation}
              movable="both"
              lastMove={previewLast ?? shownLast}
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
      <!-- On a desktop the header line shows it: under the board stands its bar. -->
      <p class="result" class:visually-hidden={!narrow.on} role="status" aria-label="Result">{result}</p>
    </div>
    <div class="side panel">
      {#if variation.active}<VariationBar place="panel" back="Back to the main line" onback={backToLine} />{/if}
      <div class="panel-body" bind:this={panelBody}>
        <PanelTabs label="Board" current={tab} onpick={pickTab} tabs={TABS} />
        {#if confirmingNew}
          <ConfirmDialog
            id="new-board"
            title="Clear this board?"
            detail="This clears your moves and any unsent question in this tab."
            keepLabel="Keep this board"
            confirmLabel="Yes, a new board"
            onkeep={keepBoard}
            onconfirm={newBoard}
          />
        {/if}
        {#if tabOnly}<p class="error" role="status">Device storage is unavailable. Reloading will clear this Board.</p>{/if}
        {#if settingUp}
          <form class="card setup" aria-label="Set up a position" tabindex="-1" bind:this={setupForm} onsubmit={(e) => { e.preventDefault(); void submitSetUp(); }}>
            <input
              type="file" accept="image/*" hidden bind:this={pictureInput}
              onchange={(e) => {
                const file = e.currentTarget.files?.[0];
                // The same picture can be chosen again.
                e.currentTarget.value = '';
                if (file) void usePicture(file);
              }}
            />
            {#if picture}
              {#key picture}
                <FromPicture {picture} onposition={setUpFromPicture} onanother={() => pictureInput?.click()} ondone={closeSetUp} />
              {/key}
            {:else}
              <label for="setup-text">Paste a screenshot, a FEN of a position, or a PGN.</label>
              <!-- First: a phone has a screenshot more often than a FEN, and shows little below the board. -->
              <div class="actions"><button type="button" class="secondary" onclick={() => pictureInput?.click()}>Choose a picture</button></div>
              <textarea id="setup-text" rows="3" bind:value={setupText} bind:this={setupBox} spellcheck="false" placeholder={'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1\nor 1. e4 e5 2. Nf3 …'}></textarea>
              {#if setupError}<p class="error" role="alert">{setupError}</p>{/if}
              <div class="actions">
                <button type="submit">Set up</button>
                <button type="button" class="secondary" onclick={closeSetUp}>Cancel</button>
              </div>
            {/if}
          </form>
        {/if}
        <div id="panel-lines" role="tabpanel" aria-labelledby="tab-lines" hidden={tab !== 'lines'} class="tab-panel">
          {#if tab === 'lines'}<EngineLines {analysis} fen={boardFen} onpreview={(p) => (preview = p)} onplay={playLine} />{/if}
        </div>
        <div id="panel-moves" role="tabpanel" aria-labelledby="tab-moves" hidden={tab !== 'moves'} class="tab-panel">
          <!-- Drawn when shown, so it opens scrolled to the current move. -->
          {#if tab === 'moves'}
            <MoveList
              moves={line.moves}
              {grades}
              cursor={line.cursor}
              ongoto={pickMove}
              variation={variation.active
                ? { from: variation.from ?? 0, moves: variation.line.moves, grades: variation.grades, cursor: variation.line.cursor, ongoto: pickVariationMove }
                : undefined}
            />
            {#if !line.moves.length && !variation.active}<p class="muted none">Play a move on the board, or set up a position, and its moves list here.</p>{/if}
          {/if}
        </div>
      </div>
      <!-- The Coach is docked under every tab; on the Coach tab it is that tab's panel and takes the panel's room. -->
      <CoachPanel
        fill={tab === 'coach' && !settingUp}
        tab={{ panel: 'panel-coach', ...(tab === 'coach' ? { selected: 'tab-coach' } : {}) }}
        empty={tab === 'coach' && !settingUp ? 'Ask the Coach why below: its answers show here.' : undefined}
        thread={coach}
        bind:question={questionDraft}
        closed={picture && !pictureShown ? 'Your picture comes first' : undefined}
        onwhy={why}
        {whyAbout}
        online={showChecked}
        placeholder={askAbout(shownLast, narrow.on)}
        steps={narrow.on ? steps : undefined}
      />
    </div>
  </div>
</section>

<style>
  .tab-panel { display: flex; flex-direction: column; gap: 0.6rem; }
  .tab-panel[hidden] { display: none; }
  .none { margin: 0; font-size: var(--type-14); }
  /* An Engine line on the board for a moment: the header line says so, in the accent colour. */
  .head-line.previewing { color: var(--accent); font-weight: var(--weight-strong); }
  /* On the Coach tab the panel's body is its tabs, and the conversation takes the room below them. */
  .side:has(> :global(.coach.fill)) > .panel-body { flex: 0 1 auto; padding-bottom: 0; mask-image: none; }
  .result { margin: 0.5rem 0 0; text-align: center; font-weight: var(--weight-strong); }
  .result:empty { margin: 0; }
  .setup { display: grid; gap: 0.5rem; }
  .setup label { font-size: var(--type-14); }
  .setup textarea { width: 100%; box-sizing: border-box; font-family: var(--mono); font-size: var(--type-14); }
  /* A FEN in the message has no spaces to wrap at on a phone. */
  .setup .error { margin: 0; font-size: var(--type-14); overflow-wrap: anywhere; }
  .setup .actions { display: flex; flex-wrap: wrap; gap: 0.5rem; }
</style>
