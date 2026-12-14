<script lang="ts">
  // A Review of one game: the desktop's Engine grades every move (ADR 0007), the desktop picks the
  // key moments, and the Coach writes an overview of the whole game (unless Settings turn it off),
  // then explains each key moment, streamed as it's written. Saved Reviews reopen with no Coach call.
  // The board frame (docs/design/interface-guidelines.md): the header line says whose side the
  // Player had and how it ended, the board stays in view, and the panel is one card with three tabs,
  // Moments (one line per key moment, the open one expanded), Moves and Overview, with the Ask box
  // docked at its foot. On a phone the panel is a sheet under the board: pulled up, the board
  // shrinks to a strip beside its bar, and a tap on the strip brings it back.
  // The board is free: a move on it starts a variation, which Back to the game drops.
  import { onDestroy, tick, untrack } from 'svelte';
  import { moveLabel, moveNumberOf, otherSide, SIDE_NAMES, turnOf, type Side } from '@chess-coach/shared/chess';
  import type { MoveGrade } from '@chess-coach/shared/grader';
  import { checkMoveOrder, moveOrderCandidates, type MoveOrder as Order } from '@chess-coach/shared/move-order';
  import { scoreAfterPly } from '@chess-coach/shared/position-score';
  import { winningChancesFor, type WinningChances } from '@chess-coach/shared/winning-chances';
  import { overviewSegments } from '@chess-coach/shared/overview';
  import { sideOf } from '@chess-coach/shared/pgn';
  import type { GameDetail, GameSummary, KeyMoment, OverviewMove, Review } from '@chess-coach/shared/protocol';
  import TestPlan from './TestPlan.svelte';
  import { PlanVisit } from '../lib/plan-visit.svelte.ts';
  import { planStart } from '../lib/plan.ts';
  import GameRecord from '../components/GameRecord.svelte';
  import LayoutChoice from '../components/LayoutChoice.svelte';
  import ReviewLines from '../components/ReviewLines.svelte';
  import { DesktopLayout } from '../lib/desktop-layout.svelte.ts';
  import Board from '../components/Board.svelte';
  import CoachPanel from '../components/CoachPanel.svelte';
  import type { SameMove as Comparison } from '@chess-coach/shared/same-move';
  import FindSameMove from '../components/FindSameMove.svelte';
  import FlipButton from '../components/FlipButton.svelte';
  import GradeBadge from '../components/GradeBadge.svelte';
  import MoveList from '../components/MoveList.svelte';
  import SheetHandle from '../components/SheetHandle.svelte';
  import SheetStrip from '../components/SheetStrip.svelte';
  import StepButtons from '../components/StepButtons.svelte';
  import StudyIcon from '../components/StudyIcon.svelte';
  import SwitchSides from '../components/SwitchSides.svelte';
  import ThreatButton from '../components/ThreatButton.svelte';
  import VariationBar from '../components/VariationBar.svelte';
  import PanelTabs from '../components/PanelTabs.svelte';
  import WinningChancesBar from '../components/WinningChancesBar.svelte';
  import WinningChancesGraph from '../components/WinningChancesGraph.svelte';
  import MoveOrder from './MoveOrder.svelte';
  import SameMove from './SameMove.svelte';
  import { api, ApiError } from '../lib/api.svelte.ts';
  import { coachArrows, reviewArrows, threatArrows } from '../lib/arrows.ts';
  import { CoachThread } from '../lib/coach.svelte.ts';
  import { threatOnDesktop } from '../lib/engine/engine.svelte.ts';
  import { Line } from '../lib/game.svelte.ts';
  import { keptGames } from '../lib/kept-games.ts';
  import { desktopBack, droppedConnection, runningReview, startReview, type ReviewRun } from '../lib/review-runs.svelte.ts';
  import { router } from '../lib/router.svelte.ts';
  import { threatSetting, ThreatView } from '../lib/threat.svelte.ts';
  import { reveal } from '../lib/reveal.ts';
  import { choiceOf, foldFromNextVisit, foldOpen, rememberChoice, renameFold } from '../lib/folds.ts';
  import { GRADE_LOOK, gradeMark } from '../lib/grades.ts';
  import { askAbout } from '../lib/ask.ts';
  import { narrow } from '../lib/narrow.svelte.ts';
  import { titleFrom } from '../lib/page-title.svelte.ts';
  import { stepLine, Variation, type Step } from '../lib/variation.svelte.ts';
  import { profile } from '../lib/profile.svelte.ts';
  import { sheet } from '../lib/sheet.svelte.ts';

  type Tab = 'moments' | 'moves' | 'overview';

  let { gameId }: { gameId: number } = $props();

  let game = $state<GameDetail | null>(null);
  let board = $state<ReturnType<typeof Board>>();
  let details = $state<HTMLDialogElement>();
  /** The game as this device kept it, shown while the desktop can't be reached. */
  let kept = $state<GameSummary | null>(null);
  let review = $state<Review | null>(null);
  /** The Review being made, which goes on if the Player leaves this screen. */
  let run = $state<ReviewRun | null>(null);
  let phase = $state<'loading' | 'ready' | 'running' | 'done'>('loading');
  let practiseFirst = $state(false);
  const plans = new PlanVisit();
  const planning = $derived(plans.shown);
  let practising = $state(false);
  const preparingPractice = $derived(practiseFirst && phase === 'ready');
  // The move after each key moment holds the opponent's Engine lines. Skip forced replies.
  const defences = $derived(review?.moments.filter((m) => (review?.moves[m.ply]?.candidates.length ?? 0) > 1) ?? []);
  // Search only on request. Keep the result with this Review, including a search that found nothing.
  let order = $state.raw<Order | 'checking' | 'none' | 'failed'>();
  let showOrder = $state(false);
  let disposed = false;
  onDestroy(() => { disposed = true; });
  let error = $state('');
  let selected = $state<number | null>(null);
  /** The key moment whose explanation is open on the board: the position before it, with the Coach's arrows. */
  let open = $state<number | null>(null);
  /** The key moment whose row is expanded in the panel: the last one the Player opened. */
  let expanded = $state<number | null>(null);
  /** The panel's tab. */
  let tab = $state<Tab>('moments');
  /** A key moment's better move the Player is trying on the board, from that moment's position. */
  let trying = $state<{ ply: number; uci: string } | null>(null);
  /** The open key moment shows all the Coach's arrows, not only the move played and the best. */
  let allArrows = $state(false);
  /** The panel's tab when the Player started a variation, which Back to the game returns to. */
  let tabBeforeVariation: Tab = 'moments';
  /** Where the Coach's messages about the variation begin: Back to the game puts those away. */
  let variationMark = 0;
  /** The side at the bottom of the board: the Player's, until they flip it. */
  let flipped = $state(false);
  /** Whether the overview is new to the Player: the first visit to this game's Review. */
  let overviewNew = $state(true);
  const display = new DesktopLayout('review');
  const analysis = $derived(display.analysis && !!review && !practising);
  const line = new Line();
  const coach = new CoachThread();
  let questionDraft = $state('');
  let comparison = $state.raw<Comparison | 'example'>();
  let panel = $state<HTMLElement>();
  let findButton = $state<ReturnType<typeof FindSameMove>>();
  let scrollTop = 0;
  let pulledUp = false;
  let moreMoves = false;
  let prompts = false;
  const restoring = new WeakSet<HTMLDetailsElement>();

  // Leave the Review's line, open moment, thread and unsent question exactly where they are.
  function compare(found: Comparison | 'example'): void {
    scrollTop = panel?.scrollTop ?? 0;
    pulledUp = sheet.shown;
    moreMoves = !!panel?.querySelector('details.more[open]');
    prompts = !!panel?.querySelector('details.reflection[open]');
    comparison = found;
  }

  async function backToReview(): Promise<void> {
    comparison = undefined;
    await tick();
    if (pulledUp) sheet.pullUp();
    // Opening the two disclosures normally reveals the first choice. Here the
    // saved scroll position takes priority, including when the sheet is down.
    for (const list of panel?.querySelectorAll<HTMLDetailsElement>('details.more, details.reflection') ?? []) {
      if (list.classList.contains('more') ? moreMoves : prompts) {
        restoring.add(list);
        list.open = true;
      }
    }
    await tick();
    panel?.scrollTo(0, scrollTop);
    // Analysis keeps practice beside the panel. In Focus it is inside it.
    findButton?.focus();
  }
  /** The Player's own moves from a position of the game, graded by the browser's Engine; the game's line never changes. */
  const variation = new Variation();

  const grades = $derived((review?.moves ?? []).map((g) => g.grade as MoveGrade | undefined));
  titleFrom(() => planning ? 'Test a plan' : showOrder ? 'Move order · Review' : comparison ? 'Would you still play it? · Review' : game && `Review: ${game.white} vs ${game.black}`);

  // Loads the game once per game id. Only the id: a connection that drops and comes back must not
  // reload the screen, which would send the board to the start and close the open key moment.
  $effect(() => {
    const id = gameId;
    untrack(() => void load(id));
  });
  // Back or Forward to the Review puts back the Player's place once the game has loaded.
  const contentShown = router.loadsLater();
  $effect(() => {
    if (phase !== 'loading' || error) contentShown();
  });

  async function load(id: number): Promise<void> {
    phase = 'loading';
    error = '';
    game = null;
    kept = null;
    run = null;
    for (;;) {
      try {
        if (api.state !== 'online') kept = (await keptGames())?.games.find((g) => g.id === id) ?? null;
        await api.whenOnline();
        // Don't expose the game line until we know whether to resume blind practice.
        const detail = await api.request('games.get', { gameId: id });
        const reply = await api.request('review.get', { gameId: id });
        game = detail;
        // A game reviewed before the overview had its own tab was seen under the old fold's name.
        renameFold(`review-overview-${id}`, seenKey(id));
        overviewNew = foldOpen(seenKey(id), true);
        line.reset(game.startFen, game.moves);
        line.goTo(0);
        review = reply.review;
        practiseFirst = choiceOf(`review-first-${id}`, ['practice', 'review'], 'review') === 'practice';
        if (review) {
          phase = 'done';
          practising = practiseFirst && defences.length > 0;
        } else {
          // Started on this device before the Player left the screen: follow it rather than offer
          // Start. Started by a request this device no longer holds, before a reload or in a tab
          // since closed: the desktop is still making it, and asking for it joins it.
          const running = runningReview(id) ?? (reply.beingMade ? startReview(id, line.moves.length) : undefined);
          if (running) void follow(running);
          else phase = 'ready';
        }
        return;
      } catch (err) {
        // The connection dropped while loading: load again once the desktop is back.
        if (droppedConnection(err)) {
          await desktopBack();
          continue;
        }
        error = err instanceof ApiError ? err.message : 'This game couldn’t be loaded.';
        return;
      }
    }
  }

  function start(): void {
    if (!game || run) return;
    rememberChoice(`review-first-${game.id}`, practiseFirst ? 'practice' : 'review');
    void follow(startReview(game.id, line.moves.length));
  }

  function finishPractice(): void {
    if (practiseFirst) rememberChoice(`review-first-${gameId}`, 'review');
    practiseFirst = false;
    practising = false;
  }

  async function findOrder(): Promise<void> {
    if (!game || !review || order === 'checking') return;
    if (analysis) pickTab('moments');
    if (typeof order !== 'object') {
      order = 'checking';
      try {
        const options = moveOrderCandidates(review.moves, game.playerSide);
        order = await checkMoveOrder(options, (fen) => {
          if (disposed) throw new Error('Left the Review');
          return api.request('engine.analyse', { fen });
        }) ?? 'none';
      } catch {
        order = 'failed';
      }
    }
    // A result arriving while the Player is elsewhere can wait for their next tap.
    if (typeof order === 'object' && !comparison && !planning && !practising && !variation.active && tab === 'moments') showOrder = true;
  }

  /** Shows a Review being made until it is done, then opens its first key moment. */
  async function follow(r: ReviewRun): Promise<void> {
    run = r;
    error = '';
    phase = 'running';
    try {
      const made = await r.done;
      if (run !== r) return;
      review = made;
      phase = 'done';
      const first = review.moments[0];
      if (practiseFirst && defences.length) practising = true;
      else if (first) jump(first);
    } catch (err) {
      if (run !== r) return;
      error = droppedConnection(err)
        ? 'The Review stopped because your desktop couldn’t be reached. Start it again once it is back.'
        : err instanceof ApiError
          ? err.message
          : 'The Review couldn’t be finished.';
      phase = 'ready';
    } finally {
      if (run === r) run = null;
    }
  }

  /** Even the reply played in the game stays a variation: stepping on mustn't reveal the continuation. */
  function playAgainst(ply: number, uci: string): void {
    finishPractice();
    flipped = false;
    goto(ply);
    // The last answer belongs to the original move, even if it's still arriving.
    coach.settle(0, { includeStreaming: true });
    variationMark = coach.mark();
    tabBeforeVariation = tab;
    tab = 'moves';
    variation.play(uci, { cursor: ply, fen: line.fen });
    practising = true;
  }

  function leaveVariation(): void {
    practising = false;
    variation.leave();
  }

  /** Opens a key moment's explanation on the board, or closes it when it is already open. */
  function jump(m: KeyMoment): void {
    coach.clearAnnotations();
    allArrows = false;
    selected = m.ply;
    const exploring = variation.active;
    leaveVariation();
    if (momentOpen && open === m.ply && !exploring) {
      open = null;
      expanded = null;
      return;
    }
    open = m.ply;
    expanded = m.ply;
    line.goTo(m.ply);
    // Keep the position in view. A swipe on the explanation pulls the sheet up for more room.
    void tick().then(() => revealMoment(m.ply));
  }

  // The header can step straight from one key position to the next, without the
  // Player having to scroll past each explanation first.
  const momentIndex = $derived(review?.moments.findIndex((m) => m.ply === expanded) ?? -1);

  async function showMoment(m: KeyMoment): Promise<void> {
    pickTab('moments');
    if (variation.active || openMoment?.ply !== m.ply) jump(m);
    await tick();
    revealMoment(m.ply);
    document.querySelector<HTMLButtonElement>(`.moment[data-ply="${m.ply}"] .row`)?.focus({ preventScroll: true });
  }

  function stepMoment(delta: 1 | -1): void {
    const moment = review?.moments[momentIndex + delta];
    if (moment) jump(moment);
  }

  /** A key moment's better move, played on the board as a variation from the position before it. */
  function tryBetter(m: KeyMoment, uci: string): void {
    // The move plays on the board, so a phone's board comes back full size to show it.
    sheet.full = false;
    if (!(momentOpen && open === m.ply) || variation.active) {
      // A direct switch to another option leaves the last answer with the line it described.
      if (variation.active) coach.settle(variationMark, { includeStreaming: true });
      else coach.clearAnnotations();
      leaveVariation();
      selected = m.ply;
      open = m.ply;
      expanded = m.ply;
      line.goTo(m.ply);
    }
    trying = { ply: m.ply, uci };
    explore(uci, { keepTab: true });
    // The moment's row and its Trying line show under the tabs, above all in a phone's short panel.
    void tick().then(() => revealMoment(m.ply));
  }

  /**
   * Scrolls the panel so an opened key moment's row is at its top, under the tabs: closing the one
   * above can leave the panel scrolled past it, above all in a phone's short panel.
   */
  function revealMoment(ply: number): void {
    const row = document.querySelector<HTMLElement>(`.moment[data-ply="${ply}"]`);
    const body = row?.closest<HTMLElement>('.panel-body');
    if (!row || !body) return;
    reveal(body, row, 'start');
  }

  /**
   * The Trying line, once it shows: its moment's row goes to the panel's top, so the line reads
   * under the tabs in a phone's short sheet, whatever moved the panel while the move was played.
   */
  function keepTryingInView(el: HTMLElement): void {
    requestAnimationFrame(() => {
      const row = el.closest<HTMLElement>('.moment');
      const body = el.closest<HTMLElement>('.panel-body');
      if (!row || !body) return;
      reveal(body, row, 'start');
      reveal(body, el, 'nearest');
    });
  }

  /** A move the overview names: the board goes to the position after it, as the move list does. */
  function showMove(m: OverviewMove): void {
    goto(m.ply);
  }

  // The overview has its own tab. On the first visit to its Review, the key moments open under its
  // first sentence, one tap from the rest; after that, the tab alone
  // (docs/design/interface-guidelines.md, Collapsing and density).
  $effect(() => {
    if (game && review?.overview) foldFromNextVisit(seenKey(game.id));
  });

  /**
   * Remembers that the Player has seen a game's overview. Not the old fold's key, which a Player
   * who opened the fold left at "open" and would bring the first sentence back on every visit.
   */
  function seenKey(id: number): string {
    return `review-overview-seen-${id}`;
  }

  function pickTab(to: Tab): void {
    tab = to;
    if (to === 'overview') overviewNew = false;
  }

  /** The overview's text split at the moves it names, and the moves it names that its text doesn't link. */
  const overview = $derived.by(() => {
    const o = review?.overview;
    if (!o) return null;
    const segments = overviewSegments(o.text, o.moves);
    const linked = new Set(segments.flatMap((p) => (p.move ? [p.move.ply] : [])));
    return { segments, unlinked: o.moves.filter((m) => !linked.has(m.ply)) };
  });

  /** A move picked in the move list. */
  function pickMove(cursor: number): void {
    goto(cursor);
  }

  /** How the game ended for the Player: "Won 1-0", "Lost 0-1", "Drew ½-½". */
  function outcome(g: Pick<GameSummary, 'result' | 'playerSide'>): string {
    if (g.result === '1/2-1/2') return 'Drew ½-½';
    if (g.result !== '1-0' && g.result !== '0-1') return g.result;
    return `${(g.result === '1-0') === (g.playerSide === 'white') ? 'Won' : 'Lost'} ${g.result}`;
  }

  /** The header line: the Player's side, how it ended, the opponent, the opening and the date. */
  function summaryOf(g: Pick<GameSummary, 'white' | 'black' | 'result' | 'opening' | 'date' | 'playerSide'>): string {
    const opponent = g.playerSide === 'white' ? g.black : g.white;
    return [`You had ${SIDE_NAMES[g.playerSide]}`, outcome(g), `vs ${opponent}`, g.opening, g.date?.slice(0, 10)].filter(Boolean).join(' · ');
  }

  /** Fewer moves of the Player's than this make a short game, such as one resigned in the opening. */
  const SHORT_GAME = 10;

  /**
   * What a Review with no key moments says, for how the game ended for the Player. Key moments
   * skip moves played once the game was decided, so the text never claims more than "while the
   * game was still open".
   */
  function noMoments(g: GameDetail): string {
    const won = (g.result === '1-0' && g.playerSide === 'white') || (g.result === '0-1' && g.playerSide === 'black');
    if (won) return 'A clean game: none of your moves was graded Inaccuracy or worse while the game was still open.';
    const moves = review?.moves.filter((m) => m.side === g.playerSide).length ?? 0;
    if (moves < SHORT_GAME) return 'A short game, with no key moment to walk through: step through the moves and ask the Coach why about any of them.';
    return 'None of your moves was graded Inaccuracy or worse while the game was still open, so there is no key moment to walk through. Step through the moves and ask the Coach why about any of them.';
  }

  function goto(cursor: number): void {
    const from = line.cursor;
    const exploring = variation.active;
    leaveVariation();
    line.goTo(cursor);
    open = null;
    // When the scoresheet and moments are visible together, the explanation
    // and its Engine lines must never describe a position we have left.
    if (analysis) expanded = null;
    // The Coach's arrows belong to the move it was asked about.
    if (line.cursor !== from || exploring) coach.clearAnnotations();
    selected = review?.moments.some((m) => m.ply === line.cursor) ? line.cursor : null;
  }

  /**
   * A move on the board: the game's own next move steps to it, as on Lichess; any other starts a
   * variation from the position shown, or carries on the one shown. The Coach's arrows belong to
   * the position they were drawn on.
   */
  function explore(uci: string, { keepTab = false } = {}): void {
    const to = variation.gameStep(uci, line.moves, shownIndex);
    if (to !== null) {
      // Playing the moment's own move closes it and replaces the board below. A keyboard move
      // should still leave focus on its destination so the next arrow stays on the board.
      const restore = momentFen && document.activeElement?.matches('[data-square]:focus-visible');
      goto(to);
      if (restore) void tick().then(() => board?.focusSquare(uci.slice(2, 4)));
    } else {
      const starting = !variation.active;
      if (!variation.play(uci, { cursor: shownIndex, fen: boardFen })) return;
      coach.clearAnnotations();
      // A new variation shows in the move list, so the panel turns to it; Back to the game turns it back.
      // A better move tried from its key moment stays with the moment, which says what is tried.
      if (starting) {
        variationMark = coach.mark();
        tabBeforeVariation = tab;
        if (!keepTab) tab = 'moves';
      }
    }
  }

  /** Steps through the variation while the board shows one, otherwise through the game. */
  function step(where: Step): void {
    if (!variation.active) {
      goto({ first: 0, previous: shownIndex - 1, next: shownIndex + 1, last: line.moves.length }[where]);
      return;
    }
    showVariationMove(where);
  }

  /** Moves through the variation: a step, or a move picked in its row of the move list. */
  function showVariationMove(to: Step | number): void {
    const before = variation.line.cursor;
    if (typeof to === 'number') variation.line.goTo(to);
    else stepLine(variation.line, to);
    if (variation.line.cursor !== before) coach.clearAnnotations();
  }

  /** Drops the variation: the board shows the game where the Player left it, an open key moment too. */
  function backToGame(): void {
    leaveVariation();
    // The Coach's answers about the variation are put away behind "Earlier", with their arrows; what
    // was said about the game before it stays, and a reply still arriving lands.
    coach.settle(variationMark);
    tab = tabBeforeVariation;
    // The key moment the variation started from comes back into view.
    const at = open;
    if (at !== null) void tick().then(() => revealMoment(at));
  }

  const reflections = [
    'Did I attack too soon?',
    'How could I spot their reply?',
    'I rushed. What did I miss?',
  ];

  /** Opening either questions or More moves brings the choices into reach on a short phone. */
  async function revealQuestions(list: HTMLDetailsElement): Promise<void> {
    if (restoring.delete(list)) return;
    const body = list.closest<HTMLElement>('.panel-body');
    const first = list.querySelector('button');
    if (!list.open || !body || !first) return;
    // Keep a collapsible panel open when leaving the Ask box restores the board.
    body.parentElement?.querySelector<HTMLButtonElement>('.sheet-handle[aria-expanded="false"]')?.click();
    await tick();
    reveal(body, list, 'nearest');
    // If the panel can't fit both the heading and a choice, start at the first choice.
    reveal(body, first, 'start');
  }

  // A linked account can identify another player's game, or a Review following the other side.
  const reviewingOwnSide = $derived.by(() => {
    if (!game || game.source === 'sample' || !profile.profile) return false;
    const account = profile.profile.ratingSource;
    if (!account || game.source !== account.site) return true;
    return sideOf({ White: game.white, Black: game.black }, account.username) === game.playerSide;
  });

  async function why(question: string): Promise<void> {
    if (variation.active && game) {
      // Only the moves go, and the desktop's Engine works out the facts (ADR 0007). No gameId: the
      // Review has no score for a position the game never reached.
      const { label, ...asked } = variation.question(line.moves);
      await coach.ask({ job: 'why', ...asked, playerSide: game.playerSide, opening: game.opening, ...(question ? { question } : {}) }, question || label);
      return;
    }
    const cursor = line.cursor;
    const move = line.moves[cursor - 1];
    if (!move || !game) return;
    const grade = review?.moves[cursor - 1]?.grade;
    await coach.ask(
      {
        job: 'why',
        fen: move.fenBefore,
        recentMoves: line.moves.slice(0, cursor - 1).map((m) => m.san),
        playerSide: game.playerSide,
        moveUci: move.uci,
        opening: game.opening,
        // The desktop quotes the Winning Chances this Review shows, from its graded moves.
        gameId: game.id,
        ...(question ? { question } : {}),
      },
      question || (grade ? `Why is ${move.san} graded ${grade}?` : `Why ${move.san}?`),
    );
  }

  /**
   * The Player's Winning Chances before and after a key moment's move, as the bar and the graph
   * show those positions, and after each better option, from the Review's own graded moves: no
   * new data and no Engine run.
   */
  function chancesOf(m: KeyMoment): { before: WinningChances; after: WinningChances; options: Map<string, WinningChances> } | null {
    const graded = review?.moves[m.ply - 1];
    const before = review ? scoreAfterPly(review.moves, m.ply - 1) : null;
    const after = review ? scoreAfterPly(review.moves, m.ply) : null;
    if (!graded || !before || !after || !game) return null;
    const side = game.playerSide;
    return {
      before: winningChancesFor(before.score, before.pov, side),
      after: winningChancesFor(after.score, after.pov, side),
      options: new Map(graded.candidates.map((c) => [c.uci, winningChancesFor(c.score, graded.side, side)])),
    };
  }

  const orientation = $derived<Side>(game ? (flipped ? otherSide(game.playerSide) : game.playerSide) : 'white');
  /** Evaluations show beside the percentages at the club level only. */
  const evals = $derived(profile.showsEvaluations);
  /** The move the Ask box asks about: the one on the board. */
  const askedMove = $derived(variation.active ? variation.line.lastMove : line.moves[line.cursor - 1]);
  /** The variation as the move list shows it, under the move it branches from. */
  const shownVariation = $derived(
    variation.active
      ? { from: variation.from ?? 0, moves: variation.line.moves, grades: variation.grades, cursor: variation.line.cursor, ongoto: showVariationMove }
      : undefined,
  );

  // The threat in the position on the board, from the desktop's Engine that graded the game (ADR 0007).
  const threats = new ThreatView(threatOnDesktop);
  const momentOpen = $derived(open !== null && line.cursor === open);
  const openMoment = $derived(momentOpen ? review?.moments.find((m) => m.ply === open) : undefined);
  /** The Coach is explaining on the board: an open key moment, or a Why Question's answer. */
  const coachExplains = $derived(Boolean(openMoment) || coach.arrows.length > 0);
  // One set of arrows at a time: the Coach's while it explains, otherwise the move played and the
  // Engine's best from the Review's graded moves, with the threat when Threat is on.
  // The move played is ink in the Coach's arrows too, as everywhere. A variation has no Review
  // arrows: only the threat, and the Coach's once it answers about it.
  /**
   * An open key moment's arrows: at most two by default, the move played and the best, as the
   * guidelines ask; the rest when the Player asks for them.
   */
  const momentArrows = $derived(coachArrows(openMoment?.arrows ?? [], line.moves[line.cursor - 1]?.uci));
  /**
   * The moment's arrows: the move played and the best one, unless the Player asked for all. A moment
   * whose arrows are neither shows them all, so its explanation never points at an empty board.
   */
  const momentArrowsShown = $derived.by(() => {
    const main = momentArrows.filter((a) => a.kind === 'played' || a.kind === 'best');
    return allArrows || main.length === 0 ? momentArrows : main;
  });
  const shownArrows = $derived(
    variation.active
      ? coach.arrows.length ? coachArrows(coach.arrows, variation.line.lastMove?.uci) : threatArrows(threats.threat)
      : coachExplains
        ? coach.arrows.length ? coachArrows(coach.arrows, line.moves[line.cursor - 1]?.uci) : momentArrowsShown
        : [...threatArrows(threats.threat), ...reviewArrows(review?.moves[line.cursor - 1])],
  );
  /** The better move being tried from the open key moment, while the board shows its variation. */
  const tried = $derived(
    trying && variation.active && variation.from === trying.ply - 1 && variation.line.moves[0]?.uci === trying.uci ? trying : null,
  );
  const momentFen = $derived(openMoment ? openMoment.fenBefore : null);
  /** An open key moment shows the position before its move; any other cursor, the position after it. */
  const shownIndex = $derived(momentFen ? line.cursor - 1 : line.cursor);
  const next = $derived(analysis && !variation.active ? review?.moves[shownIndex] : undefined);
  // Focus allows the last explanation to remain open as the player steps.
  // Do not carry that old position into the side-by-side view on resize.
  $effect(() => {
    if (analysis && !momentOpen) expanded = null;
  });

  /** A saved line starts at the shown position. If it is also one of the
   * open moment's alternatives, keep its original comparison in sight. */
  async function playLine(uci: string, pointer: boolean): Promise<void> {
    if (tab === 'moments' && openMoment?.betterOptions.some((option) => option.uci === uci)) tryBetter(openMoment, uci);
    else explore(uci);
    await tick();
    board?.focusSquare(uci.slice(2, 4), pointer);
  }

  /** The Move Grade of the move that reached the position on the board, on the square it landed on. */
  const mark = $derived(variation.active ? variation.mark : gradeMark(line.moves[shownIndex - 1], grades[shownIndex - 1]));
  /**
   * The Winning Chances bar's facts, from the Review's graded moves: no new data and no Engine run.
   * In a variation, from the browser Engine's Move Grade of the move shown, and at its first
   * position, the game's.
   */
  const position = $derived.by(() => {
    if (!variation.active) return review ? scoreAfterPly(review.moves, shownIndex) : null;
    const v = variation.line;
    if (v.cursor === 0) return review ? scoreAfterPly(review.moves, variation.from ?? 0) : null;
    const g = variation.shownGrade;
    return g ? scoreAfterPly([g], 1) : null;
  });
  /** What the bar says while it has no score: a variation's move waits for the browser's Engine, unless it can't be graded. */
  const barWaiting = $derived(
    variation.active && variation.line.cursor > 0
      ? variation.shownGrade === null
        ? 'not graded in this variation'
        : 'the Engine is thinking'
      : review
        ? 'not graded in this Review'
        : 'shown once the Review is done',
  );
  const gameFen = $derived(momentFen ?? line.fen);
  const boardFen = $derived(variation.active ? variation.fen : gameFen);
  /** The move that reached the position on the board: none on an open key moment, which shows the position before its move. */
  const shownLast = $derived(variation.active ? variation.line.lastMove : momentFen ? undefined : line.lastMove);

  $effect(() => {
    threats.follow((!practising || variation.active) && !preparingPractice && threatSetting.on ? boardFen : null);
  });
</script>

{#snippet practice()}
  {#if game && review && !variation.active && (defences.length || reviewingOwnSide)}
    <div class="practice" role="group" aria-label="Review practice">
      {#if defences.length}
        <button type="button" class="secondary" onclick={() => (practising = true)} title="Find your opponent’s best reply">Switch sides</button>
        {#if !reviewingOwnSide}<span class="muted small">Find your opponent’s best reply.</span>{/if}
      {/if}
      {#if reviewingOwnSide}
        {#if order === 'checking'}
          <span class="muted small" role="status">The Engine is checking move orders…</span>
        {:else if order !== 'none'}
          <button type="button" class="secondary" onclick={findOrder} aria-label="Check move order">{analysis ? 'Move order' : 'Check move order'}</button>
        {/if}
        {#if order !== 'checking' && tab === 'moments'}
          {#key `${boardFen} ${open}`}
            <FindSameMove bind:this={findButton} moves={review.moves} side={game.playerSide} onfound={compare} />
          {/key}
        {/if}
      {/if}
    </div>
    {#if reviewingOwnSide && (order === 'none' || order === 'failed')}
      <p class="muted small" role="status">
        {#if order === 'none'}
          No clear example found in your moves. We looked for two orders that reach the same position but let your opponent interrupt one of them.
        {:else}
          The Engine couldn’t check this game. Try again when your desktop is connected.
        {/if}
        <button type="button" class="link sample" onclick={() => (showOrder = true)}>Try an example from Learn</button>
      </p>
    {/if}
  {/if}
  {#if practiseFirst && !defences.length}
    <p class="muted small">No key moment has two replies to compare.</p>
  {/if}
{/snippet}

{#snippet savedLines()}
  {#if game && next}
    <ReviewLines move={next} side={game.playerSide} {evals} onplay={playLine} />
  {/if}
{/snippet}

{#snippet controls(part: 'back' | 'on')}
  <!-- Steps from the position on the board: an open key moment shows the one before its move. -->
  <StepButtons only={part} onfirst={() => step('first')} onprevious={() => step('previous')} onnext={() => step('next')} onlast={() => step('last')} />
{/snippet}

{#if planning}
  <TestPlan start={planning.start} draft={planning.draft} back="Review" onback={() => plans.close()} />
{:else if showOrder}
  <MoveOrder fromReview={typeof order === 'object' ? order : undefined} onback={() => (showOrder = false)} />
{:else if comparison}
  <SameMove fromReview={comparison === 'example' ? undefined : comparison} onback={backToReview} />
{:else if practising && !variation.active && review && game}
  <SwitchSides {gameId} moments={defences} moves={review.moves} onplay={playAgainst} onback={finishPractice} />
{:else if practiseFirst && phase === 'running' && run}
  <section class="screen">
    <h1>Switch sides</h1>
    <p role="status">
      {#if run.interrupted}The Review will continue when your desktop reconnects.
      {:else if run.phase === 'grading'}Grading move {run.progress.done} of {run.progress.total}…
      {:else}The Coach is preparing your Review. The answers will stay hidden.{/if}
    </p>
    <button type="button" class="secondary" onclick={finishPractice}>Skip practice</button>
  </section>
{:else}

<section class="screen board-screen review" class:analysis class:reviewed={review} class:sheet-full={sheet.shown}>
  <header class="frame-head" class:ready={phase === 'ready'}>
    {#if game}
      <h1>
        <button type="button" aria-haspopup="dialog" title="Review details" onclick={() => details?.showModal()}>
          Review <span aria-hidden="true"><StudyIcon name="right" size={16} /></span>
        </button>
      </h1>
      <dialog id="game-details" aria-label="Game details" closedby="any" bind:this={details}>
        <p class="eyebrow">Game details</p>
        <h2>{game.opening || 'Review'}</h2>
        <p>You had {SIDE_NAMES[game.playerSide]} · {outcome(game)}</p>
        <p class="muted">vs {game.playerSide === 'white' ? game.black : game.white}{game.date ? ' · ' + game.date.slice(0, 10) : ''}</p>
        <button type="button" class="secondary" onclick={() => details?.close()}>Close</button>
      </dialog>
      <p class="head-line" data-testid="review-summary" title={summaryOf(game)}>
        You had {SIDE_NAMES[game.playerSide]} · {outcome(game)} · vs {game.playerSide === 'white' ? game.black : game.white}
        {#if game.opening}
          {@const opening = game.opening.split(':')[0] ?? ''}
          <span class="opening">{' · ' + opening}<span class="detail-text">{game.opening.slice(opening.length)}</span></span>
        {/if}
        {#if game.date}<span class="detail-text">{' · ' + game.date.slice(0, 10)}</span>{/if}
      </p>
      {#if !review || !review.moments.length || tab !== 'moments'}
        <span class="compact-summary">{SIDE_NAMES[game.playerSide]}<span> · {outcome(game)}</span></span>
      {/if}
    {:else}
      <h1>Review</h1>
      {#if kept}<p class="head-line">{summaryOf(kept)}</p>{/if}
    {/if}
    {#if game}
      <div class="frame-tools">
        {#if review && !practising}<LayoutChoice {display} name="Review" />{/if}
        {#if !preparingPractice}
          {#if variation.active}
            <VariationBar place="header" back="Back to the game" onback={backToGame} />
          {:else if review && review.moments.length && tab === 'moments'}
            <div class="browse" role="group" aria-label="Key moment navigation">
              <!-- Keep the keyboard on the arrow when it reaches the first or last moment. -->
              <button type="button" aria-label="Previous key moment" title={momentIndex <= 0 ? 'No earlier key moment' : 'Previous key moment'}
                aria-disabled={momentIndex <= 0} onclick={() => stepMoment(-1)}><StudyIcon name="right" size={20} /></button>
              <span class="count" aria-hidden="true">{momentIndex + 1} / {review.moments.length}</span>
              <span class="visually-hidden" aria-live="polite" aria-atomic="true">
                {#if momentIndex < 0}No key moment selected{:else}Key moment {momentIndex + 1} of {review.moments.length}{/if}
              </span>
              <button type="button" aria-label="Next key moment" title={momentIndex + 1 >= review.moments.length ? 'Last key moment' : 'Next key moment'}
                aria-disabled={momentIndex + 1 >= review.moments.length} onclick={() => stepMoment(1)}><StudyIcon name="right" size={20} /></button>
            </div>
          {/if}
          <ThreatButton view={threats} />
        {/if}
        <FlipButton onflip={() => (flipped = !flipped)} />
      </div>
    {/if}
  </header>
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  {#if game}
    <div class="board-layout" data-size={display.width}>
      <div class="board-col">
        {#if preparingPractice}
          <Board label="Review board" fen={game.startFen} {orientation} movable="none" refusal="Start the Review to practise your opponent’s reply." />
        {:else}
        <div class="board-and-bar">
          <SheetStrip />
          <div class="with-bar">
            <WinningChancesBar
              score={position?.score ?? null}
              pov={position?.pov ?? 'white'}
              {orientation}
              waiting={barWaiting}
            />
            <!-- Opening or closing a key moment is not a move: a fresh Board shows it at once. -->
            {#key momentFen}
              <Board
                bind:this={board}
                fen={boardFen}
                {orientation}
                movable="both"
                lastMove={shownLast ? { from: shownLast.uci.slice(0, 2), to: shownLast.uci.slice(2, 4) } : undefined}
                arrows={shownArrows}
                highlights={coach.highlights}
                gradeMark={mark}
                label="Review board"
                onmove={explore}
              />
            {/key}
          </div>
        </div>
        {/if}
        <!-- The game's graph steps aside while the Player tries a variation: its cursor is the game's,
             not the line on the board. -->
        {#if analysis}
          <div class="thumb-row transport" role="group" aria-label="Step through moves">
            {@render controls('back')}
            <span>
              {#if !variation.active && shownIndex === line.moves.length}End of game · {outcome(game)}
              {:else}Move {moveNumberOf(boardFen)} · {SIDE_NAMES[turnOf(boardFen)]} to move{/if}
            </span>
            {@render controls('on')}
          </div>
          {#if review?.moments.length}
            <nav class="index" aria-label="Jump to a key moment">
              <strong>Key moments</strong>
              {#each review.moments as m (m.ply)}
                {@const label = moveLabel(m.fenBefore, m.san)}
                {@const look = GRADE_LOOK[m.grade]}
                <button type="button" aria-label={`Jump to ${label}, ${m.grade}`} aria-pressed={openMoment?.ply === m.ply}
                  title={m.grade} onclick={() => showMoment(m)}>
                  {label}<span style:color={look.dark} style:background={look.light} aria-hidden="true">{look.symbol}</span>
                </button>
              {/each}
            </nav>
          {/if}
        {:else if review && !narrow.on && !variation.active}
          <WinningChancesGraph moves={review.moves} cursor={variation.from ?? shownIndex} ongoto={goto} compact />
        {/if}
      </div>
      {#if analysis && review}
        <GameRecord panel={tab} detail={game.result === '1/2-1/2' ? '½–½' : game.result}>
          <MoveList moves={line.moves} {grades} cursor={variation.from ?? line.cursor} ongoto={pickMove}
            variation={shownVariation} followInPanel={false} />
          {#snippet foot()}
            {#if review && !variation.active}
              <WinningChancesGraph moves={review.moves} cursor={shownIndex} ongoto={goto} />
              <div class="record-tools">{@render practice()}</div>
            {/if}
          {/snippet}
        </GameRecord>
      {/if}
      <div class="side panel">
        <SheetHandle />
        {#if variation.active}<VariationBar place="panel" back="Back to the game" onback={backToGame} />{/if}
        <div class="panel-body" bind:this={panel} {@attach sheet.gestures}>
          {#if phase === 'ready'}
            <div class="card start">
              <div class="intro">
                {#if game.opening}<p class="eyebrow">Opening</p>{/if}
                <h2>{game.opening || 'Your game'}</h2>
              </div>
              <label class="practice">
                <input type="checkbox" bind:checked={practiseFirst} onchange={(e) => { if (e.currentTarget.checked && variation.active) backToGame(); }} />
                Switch sides first
              </label>
              <button type="button" onclick={start} disabled={api.state !== 'online'}>Start the Review</button>
            </div>
          {:else if phase === 'running' && run?.interrupted}
            <div class="card" role="status">
              <p>The connection to your desktop dropped. The Review goes on once it is back.</p>
            </div>
          {:else if phase === 'running' && run?.phase === 'grading'}
            <div class="card" role="status">
              <label for="grading">Grading move {run.progress.done} of {run.progress.total}…</label>
              <progress id="grading" max={run.progress.total} value={run.progress.done}></progress>
            </div>
          {:else if phase === 'running' && run?.phase === 'explaining'}
            <div class="card" role="status" aria-live="polite">
              <!-- The overview comes first when Settings have it on: the desktop says so as it starts on it. -->
              <p>{run.overviewFirst && !run.streaming.length ? 'The Coach is writing an overview of the game…' : 'The Coach is explaining the key moments…'}</p>
              {#if run.overview}<p class="stream" data-testid="overview-stream">{run.overview}</p>{/if}
              {#each run.streaming as text, i (i)}{#if text}<p class="stream">{text}</p>{/if}{/each}
            </div>
          {/if}

          {#if review}
            {@const tabs = (overview ? ['moments', 'moves', 'overview'] : ['moments', 'moves']) as Tab[]}
            {@const names = { moments: 'Moments', moves: 'Moves', overview: 'Overview' }}
            <PanelTabs
              label="Review"
              action={practising ? undefined : plans.action(planStart(line, variation, shownIndex))}
              current={tab}
              onpick={pickTab}
              tabs={tabs.map((t) => ({ id: t, name: names[t], ...(t === 'overview' && overviewNew ? { label: 'Overview, not read yet', dot: true } : {}) }))}
            />
            <div id="panel-moments" role="tabpanel" aria-labelledby="tab-moments" hidden={tab !== 'moments'} class="tab-panel rows">
              <section aria-label="Key moments">
                <h2 class="visually-hidden">Key moments</h2>
                {#if review.moments.length === 0}
                  <p class="muted none">{noMoments(game)}</p>
                {/if}
                <ol class="moments">
                  {#each review.moments as m (m.ply)}
                    {@const chances = chancesOf(m)}
                    {@const label = moveLabel(m.fenBefore, m.san)}
                    {@const isOpen = expanded === m.ply}
                    {@const [best, ...others] = m.betterOptions}
                    {@const estimate = (option: (typeof m.betterOptions)[number]) => {
                      const c = chances?.options.get(option.uci);
                      return c ? c.short + (evals ? ' (' + c.evaluation + ')' : '') : '(' + option.score + ')';
                    }}
                    <li class="moment" class:active={selected === m.ply} class:expanded={isOpen} data-ply={m.ply}>
                      {#if isOpen && tried?.ply === m.ply}
                        {@const t = variation.line.moves[0]}
                        {@const g = variation.grades[0]}
                        {@const c = chances?.options.get(tried.uci)}
                        <!-- What the board shows now, first, so it reads in a short sheet. -->
                        <p class="trying" role="status" {@attach keepTryingInView}>
                          <strong>Trying {t ? moveLabel(t.fenBefore, t.san) : ''}</strong>
                          {#if g}<GradeBadge grade={g} />{/if}
                          instead of {m.san}{c ? ` · ${c.short}` : ''}. Your own line: Back to the game returns here.
                        </p>
                      {/if}
                      <button type="button" class="row" onclick={() => jump(m)} aria-pressed={momentOpen && open === m.ply} aria-expanded={isOpen} aria-label={`Show moment: move ${label}, ${m.grade}`}>
                        <strong class="san">{label}</strong>
                        <GradeBadge grade={m.grade} />
                        {#if chances}
                          <span class="change" data-testid="chances-change">{chances.before.short} → {chances.after.short}{#if evals}<span class="eval muted">{` ${chances.before.evaluation} → ${chances.after.evaluation}`}</span>{/if}</span>
                        {/if}
                      </button>
                      <!-- The row's numbers in words, for a screen reader. -->
                      {#if chances}
                        <p class="visually-hidden" data-testid="chances-before">Before: {chances.before.text}</p>
                        <p class="visually-hidden" data-testid="chances-after">After {label}: {chances.after.text}</p>
                      {/if}
                      {#if isOpen}
                        {#if best}
                          <button type="button" class="best" onclick={() => tryBetter(m, best.uci)}>
                            <span>Try {best.san}</span><span class="estimate">{' ' + estimate(best)}</span>
                            <StudyIcon name="arrow" />
                          </button>
                        {/if}
                        <div class="detail">
                          <p class="explanation">{m.explanation}</p>
                          {#if others.length}
                            <details class="more" ontoggle={(e) => revealQuestions(e.currentTarget)}>
                              <summary data-count={others.length === 1 ? '1 option' : others.length + ' options'}>More moves</summary>
                              <div class="options">
                                {#each others as other (other.uci)}
                                  <button type="button" class="secondary" onclick={() => tryBetter(m, other.uci)}>Try {other.san} {estimate(other)}</button>
                                {/each}
                              </div>
                            </details>
                          {/if}
                          {#if analysis && tab === 'moments' && openMoment?.ply === m.ply}
                            {@render savedLines()}
                          {/if}
                          {#if reviewingOwnSide && openMoment?.ply === m.ply && !variation.active}
                            <details class="reflection" ontoggle={(e) => revealQuestions(e.currentTarget)}>
                              <summary data-count={reflections.length + ' prompts'}>Ask about this move</summary>
                              {#each reflections as question (question)}
                                <button type="button" class="secondary" disabled={!api.coachReady || coach.busy}
                                  onclick={() => why(question)}>{question}</button>
                              {/each}
                            </details>
                          {/if}
                          {#if momentOpen && open === m.ply && !variation.active && !coach.arrows.length && momentArrows.length > momentArrowsShown.length}
                            <button type="button" class="link more-arrows small" onclick={() => (allArrows = true)}>Show all {momentArrows.length} arrows</button>
                          {/if}
                        </div>
                      {/if}
                    </li>
                  {/each}
                </ol>
                <p class="muted small explore-hint">Move a piece on the board to try your own idea. Back to the game returns here.</p>
                {#if analysis}
                  {#if tab === 'moments' && expanded === null}
                    {@render savedLines()}
                  {/if}
                {:else}
                  {@render practice()}
                {/if}
              </section>
            </div>
            <div id="panel-moves" role="tabpanel" aria-labelledby="tab-moves" hidden={tab !== 'moves'} class="tab-panel">
              {#if narrow.on && !practising}
                <WinningChancesGraph moves={review.moves} cursor={variation.from ?? shownIndex} ongoto={goto} />
              {/if}
              <!-- Drawn when shown, so it opens scrolled to the current move. -->
              {#if tab === 'moves' && analysis}
                {@const last = variation.active ? variation.line.lastMove : line.moves[shownIndex - 1]}
                {@const grade = variation.active ? variation.shownGrade : review.moves[shownIndex - 1]}
                <section class="move-context" aria-label="Position on the board">
                  <p class="eyebrow">{variation.active ? 'Your variation' : 'In the game'}</p>
                  <h2>
                    {#if last}
                      {moveLabel(last.fenBefore, last.san)}
                      {#if grade}<GradeBadge grade={grade.grade} />{/if}
                    {:else}
                      Starting position
                    {/if}
                  </h2>
                  {#if grade}
                    {@const chances = winningChancesFor(grade.playedScore, grade.side, game.playerSide)}
                    <p>Your Winning Chances after {last?.san} <strong>{chances.short}</strong>{#if evals} ({chances.evaluation}){/if}</p>
                  {/if}
                  {#if next}
                    <p>Played next <strong>{moveLabel(next.fenBefore, next.san)}</strong> <GradeBadge grade={next.grade} /></p>
                    {@render savedLines()}
                  {:else if variation.active}
                    <p class="muted">Play another move on the board to extend your line, or choose Back to the game to return.</p>
                  {:else}
                    <p class="muted">End of the game · {outcome(game)}</p>
                  {/if}
                </section>
              {:else if tab === 'moves'}
                {@const moves = practising && variation.from !== null ? line.moves.slice(0, variation.from) : line.moves}
                <MoveList {moves} {grades} cursor={variation.from ?? line.cursor} ongoto={pickMove} variation={shownVariation} />
              {/if}
            </div>
            {#if overview}
              <div id="panel-overview" role="tabpanel" aria-labelledby="tab-overview" hidden={tab !== 'overview'} class="tab-panel">
                <section aria-label="Overview">
                  <p class="overview">
                    {#each overview.segments as part, i (i)}
                      {#if part.move}
                        {@const m = part.move}
                        <button
                          type="button"
                          class="link move"
                          class:current={line.cursor === m.ply}
                          onclick={() => showMove(m)}
                          aria-label={`Go to move ${m.label}, ${m.grade}`}>{part.text}</button
                        >
                      {:else}{part.text}{/if}
                    {/each}
                  </p>
                  {#if overview.unlinked.length}
                    <p class="small">
                      Moves it names:
                      {#each overview.unlinked as m, i (m.ply)}{i ? ', ' : ''}<button
                          type="button"
                          class="link move"
                          class:current={line.cursor === m.ply}
                          onclick={() => showMove(m)}
                          aria-label={`Go to move ${m.label}, ${m.grade}`}>{m.label}</button
                        >{/each}
                    </p>
                  {/if}
                </section>
              </div>
            {/if}
          {:else if !preparingPractice}
            <MoveList moves={line.moves} {grades} cursor={variation.from ?? line.cursor} ongoto={pickMove} variation={shownVariation} />
          {/if}
          {#if game.source === 'sample'}<p class="muted small" role="note">A sample game: it doesn’t count towards your Player Profile.</p>{/if}
        </div>
        {#if !preparingPractice}
        <CoachPanel
          thread={coach}
          bind:question={questionDraft}
          closedPlaceholder="Select a move"
          onwhy={why}
          placeholder={askedMove ? askAbout(askedMove, narrow.on) : 'Ask why about this move'}
          closed={askedMove ? undefined : narrow.on ? 'Choose a move' : 'Step to a move to ask why about it'}
        >
          {#snippet steps(part: 'back' | 'on')}
            {#if !analysis}{@render controls(part)}{/if}
          {/snippet}
        </CoachPanel>
        {/if}
      </div>
    </div>
  {:else if !error && api.state === 'offline'}
    <p class="card" role="note">Reviews live on your desktop, which can’t be reached right now. This one opens here once it is back.</p>
  {:else if !error}
    <p class="muted">Loading the game…</p>
  {:else}
    <!-- The game couldn't be loaded, for example after it was deleted from the game list. -->
    <p><a href="#/">Back to the menu</a></p>
  {/if}
</section>
{/if}

<style>
  /* Under the board on desktop: the legend line and the graph's strip. On a phone, what the frame
     keeps around the board: the header line, the legend, the panel's tabs and its first row, and
     the thumb bar. */
  .review { --phone-reserve: 19.25rem; --under-board: 3.75rem; }
  /* The compact graph scales with the board. Reserve the readout and legend
     plus its changing height between a short laptop and the board cap. */
  .review.reviewed { --under-board: clamp(8.75rem, 3rem + 12dvh, 11rem); }
  @media (min-width: 821px) and (min-height: 560px) {
    .review:not(.analysis):has(> .board-layout) { max-width: min(var(--screen-max), calc(var(--board-max) + 39rem)); }
  }
  .review.analysis { --under-board: 5rem; }
  .review.analysis:has(.index) { --under-board: 8.25rem; }
  .index {
    display: flex; align-items: center; gap: 0.35rem; margin-top: 0.45rem;
    color: var(--muted); font-size: 0.8rem; overflow-x: auto;
    scrollbar-width: thin; scrollbar-color: var(--field-line) transparent;
  }
  .analysis .board-col { container: controls / inline-size; }
  .index strong { white-space: nowrap; margin-right: 0.35rem; }
  @container controls (max-width: 34rem) { .index strong { display: none; } }
  @container controls (max-width: 40rem) { .index:has(> button:nth-of-type(5)) strong { display: none; } }
  .index button {
    background: var(--panel); border: var(--hair) solid var(--line); color: var(--text);
    min-height: var(--tap); flex: 1 0 auto; padding: 0 0.35rem;
    outline-offset: -3px; font-variant-numeric: tabular-nums;
  }
  .index button:hover, .index button[aria-pressed="true"] { background: var(--soft); border-color: var(--accent); }
  .index span {
    display: inline-block; margin-left: 0.3rem; border-radius: 1rem; padding: 0.16rem;
    min-width: 1.35rem; font-size: 0.75rem;
  }
  @container controls (max-width: 29rem) { .index span { display: none; } }
  .analysis .panel-body { gap: 0.5rem; overflow-anchor: none; }
  .analysis .head-line { font-size: 0.825rem; }
  .analysis .frame-head h1 { flex-shrink: 0; }
  @media (max-width: 79em) { .analysis .head-line .opening { display: none; } }
  @media (max-width: 89em) { .analysis .head-line .detail-text { display: none; } }
  .analysis .explore-hint { margin-block: 0.6rem; font-size: 0.825rem; }
  .analysis .explore-hint:has(+ :global(.lines)) { margin-bottom: 0.9rem; }
  .record-tools {
    flex: none; max-height: 39%; overflow-y: auto; scrollbar-width: thin;
    font-size: 0.8rem; scrollbar-color: var(--field-line) transparent;
  }
  .record-tools .practice { margin: 0; border: 0; border-radius: 0; }
  .record-tools .practice button { padding-inline: 0.2rem; }
  .record-tools .practice span, .record-tools p { font-size: 0.825rem; padding-inline: 0.55rem; }
  .move-context { margin-top: 0.5rem; }
  .move-context h2 { font: bold 1.6rem var(--title); margin: 0.35rem 0 0; }
  .move-context h2 :global(.grade) { font-family: system-ui, sans-serif; vertical-align: middle; }
  .move-context p { margin-block: 0.5rem; }
  .review:has(> .board-layout) .frame-head > h1 { flex-shrink: 0; }
  .frame-head.ready .opening, .frame-head:has(.browse) .detail-text { display: none; }
  @media (max-width: 1120px) {
    .detail-text, .frame-head:has(.browse) .opening { display: none; }
  }
  h1 button {
    display: inline-flex; align-items: center; gap: 0.3rem;
    padding: 0; border: 0; min-height: var(--tap); outline-offset: -3px;
    background: none; color: inherit; font: inherit;
  }
  h1 span { display: inline-block; transform: rotate(90deg); vertical-align: middle; }
  #game-details {
    --focus: var(--accent);
    max-width: min(90vw, 27rem);
    max-height: calc(100dvh - 2rem - var(--inset-t) - var(--inset-b));
    border: 1px solid var(--line);
    border-radius: var(--radius);
    padding: 1.5rem;
    background: var(--panel);
    color: var(--text);
    box-shadow: 0 0.4rem 2rem rgb(0 0 0 / 20%);
    overflow-wrap: anywhere;
  }
  #game-details::backdrop { background: rgb(10 26 22 / 33%); }
  #game-details h2, .intro h2 { font: bold 1.6rem/1.15 var(--title); letter-spacing: -0.02em; margin: 0.5rem 0 0.75rem; }
  #game-details p, .intro p { margin: 0; }
  #game-details button { min-height: var(--tap); margin-top: 1rem; }
  .browse { display: flex; align-items: center; gap: 0.25rem; }
  .browse .count { font-size: 0.875rem; font-weight: 600; font-variant-numeric: tabular-nums; white-space: nowrap; text-align: center; }
  .browse button {
    display: grid; place-items: center;
    background: none; color: inherit; padding: 0;
    min-height: var(--tap); min-width: var(--tap); outline-offset: -4px;
  }
  .browse button[aria-disabled="true"] { opacity: 0.5; cursor: default; }
  .browse button:not([aria-disabled="true"]):hover { background: var(--soft); color: var(--text); }
  .browse button:first-child :global(svg) { transform: rotate(180deg); }
  .compact-summary { display: none; }
  @media (max-width: 820px), (max-height: 559px) {
    .frame-head:has(.frame-tools) .head-line { display: none; }
    .frame-head:not(:has(.back)) .compact-summary {
      display: inline; font-size: 0.8rem; color: var(--cream);
      white-space: nowrap; text-overflow: ellipsis; overflow: hidden;
    }
    .intro { display: none; }
    .browse { gap: 0; margin-inline: auto; }
    .browse .count { font-size: 0.8rem; min-width: 2rem; }
    .frame-tools:has(.browse) { flex-grow: 1; }
  }
  @container board-tools (max-width: 19rem) {
    .browse .count, .compact-summary span { display: none; }
  }
  @container board-tools (max-width: 16rem) {
    h1 button { gap: 0; letter-spacing: inherit; }
  }
  @media (max-width: 355px) {
    .review { --phone-reserve: 21.25rem; }
  }
  .tab-panel { display: flex; flex-direction: column; gap: 0.6rem; }
  .tab-panel[hidden] { display: none; }
  .tab-panel.rows { gap: 0; }
  /* Closed moments read like a scoresheet. Open, the played move and the
     Engine's recommendation sit side by side, both visible with the board. */
  .moments { list-style: none; padding: 0; margin: 0 calc(-1 * var(--panel-pad)); }
  .moment { border-bottom: 1px solid var(--line); }
  .moment.active:not(.expanded) { box-shadow: inset 3px 0 0 var(--accent); }
  .row {
    width: 100%; display: flex; align-items: center; gap: 0.4rem; flex-wrap: wrap;
    background: none; color: inherit; text-align: left; border-radius: 0;
    padding: 0.8rem var(--panel-pad); min-height: var(--tap); outline-offset: -3px;
  }
  .row:hover { background: var(--bg); }
  .row .change { margin-left: auto; font-variant-numeric: tabular-nums; font-weight: 600; }
  .san { font-size: 1.025em; }
  .moment.expanded { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 0.86fr); padding: 0.35rem var(--panel-pad) 0.75rem; gap: 0.75rem; }
  .moment.expanded:not(:first-child) { padding-top: 0.65rem; }
  .expanded .row, .best { border-radius: var(--control); padding: 0.8rem; line-height: 1.3; }
  .expanded .row {
    background: var(--bg); border: 1px solid var(--line);
    gap: 0.4rem 0.5rem;
    outline-offset: 1px;
  }
  .expanded .row:only-of-type { grid-column: 1 / -1; }
  .expanded .change { width: 100%; margin: 0; }
  .best { display: grid; grid-template-columns: 1fr auto; gap: 0.35rem; align-items: center; font-weight: 700; text-align: left; }
  .best :global(svg) { grid-column: 2; grid-row: 1 / 3; }
  .best .estimate { font-size: 0.95em; font-weight: 600; }
  .detail { grid-column: 1 / -1; }
  .link { background: none; border: none; padding: 0; color: inherit; cursor: pointer; text-align: left; }
  .small { font-size: 0.875rem; margin: 0.3rem 0; }
  .eval { font-size: 0.8rem; font-weight: 400; font-variant-numeric: tabular-nums; }
  .explanation { margin: 0 0 0.5rem; line-height: 1.5; }
  details { border-top: 1px solid var(--line); font-size: 0.9rem; }
  .reflection button { display: block; width: 100%; text-align: left; margin: 0.35rem 0; }
  summary { line-height: var(--tap); cursor: pointer; color: var(--accent); font-weight: 600; }
  details:not([open]) summary[data-count]::after {
    content: attr(data-count);
    float: right;
    color: var(--muted);
    font-size: 0.825rem;
    font-weight: 400;
  }
  details button { min-height: var(--tap); }
  .side:has(.rows:not([hidden]) .best) :global(.thumb-row form:not(:focus-within) button) {
    background: var(--soft); color: var(--accent);
  }
  .options { display: flex; flex-wrap: wrap; gap: 0.4rem; padding-bottom: 0.5rem; }
  @container (max-width: 27rem) {
    .moment.expanded { gap: 0.5rem; padding-block: 0.45rem 0.5rem; }
    .expanded .row, .best { padding: 0.55rem; font-size: 0.9rem; }
    .moment.expanded { grid-template-columns: minmax(0, 1fr) minmax(0, 0.78fr); }
    .row { column-gap: 0.3rem; padding-block: 0.65rem; }
    .row :global(.grade) { font-size: 0.75rem; padding-inline: 0.35rem; }
    .explanation { font-size: 0.925rem; }
  }
  @container (max-width: 22rem) {
    .moment.expanded { grid-template-columns: minmax(0, 1fr) minmax(0, 0.66fr); }
    .row .change { font-size: 0.8rem; }
    .best :global(svg) { display: none; }
    .best { grid-template-columns: 1fr; }
    .expanded .row, .best { padding-inline: 0.45rem; }
  }
  .none { margin: 0.6rem 0 0; }
  .explore-hint { margin: 0.9rem 0; }
  .trying { grid-column: 1 / -1; margin: 0; padding: 0.65rem; border-radius: var(--control); background: var(--soft); display: flex; flex-wrap: wrap; align-items: center; gap: 0.2rem 0.4rem; }
  .more-arrows { min-height: var(--tap); display: block; margin-top: 0.2rem; color: var(--muted); text-decoration: underline; text-underline-offset: 0.18em; }
  .overview { margin: 0.6rem 0 0; line-height: 1.55; }
  /* A move the overview names reads as part of its sentence, marked as something to click. */
  .move { color: var(--accent); text-decoration: underline; text-underline-offset: 0.15em; font: inherit; }
  .move.current { font-weight: 600; }
  @media (max-width: 820px), (max-height: 559px) {
    .link.move { min-height: var(--tap); min-width: var(--tap); text-align: center; }
  }
  .stream { white-space: pre-wrap; }
  /* The card's padding is its spacing: no extra paragraph margin above its first line. */
  .card > p:first-child { margin-top: 0; }
  progress { width: 100%; }
  .panel-body > .card { margin-top: 0.6rem; }
  .start { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 0.75rem; }
  label.practice { display: flex; align-items: center; gap: 0.6rem; min-height: var(--tap); }
  div.practice {
    display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); align-items: center;
    margin-top: 0.65rem; font-size: 0.85rem; border: var(--hair) solid var(--line);
    border-radius: var(--control); overflow: hidden;
  }
  .record-tools div.practice { font-size: inherit; }
  .practice button {
    flex-shrink: 0; padding-inline: 0.35rem; border: 0; border-radius: 0;
    font-size: inherit; outline-offset: -3px;
  }
  .practice button + button { border-left: var(--hair) solid var(--line); }
  .practice button:first-child:not(:has(+ button:not(:global(.find-same-move)))) { grid-column: 1 / -1; }
  .practice span { grid-column: 1 / -1; }
  .practice button:hover { background: var(--soft); }
  .practice span { padding: 0.3rem; }
  .link.sample { display: block; color: var(--accent); min-height: var(--tap); text-decoration: underline; }
  .intro { flex-basis: 100%; }
  .practice input { accent-color: var(--accent); }
  .start button, .practice button { min-height: var(--tap); }
  @container (max-width: 27rem) {
    .start { gap: 0.5rem; }
    .start button { padding-inline: 0.6rem; }
    label.practice { gap: 0.35rem; }
  }
</style>
