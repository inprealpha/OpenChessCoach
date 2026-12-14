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
  import { flushSync, onDestroy, tick, untrack, type Snippet } from 'svelte';
  import { MediaQuery } from 'svelte/reactivity';
  import { moveLabel, moveNumberOf, otherSide, playUci, SIDE_NAMES, turnOf, type Side } from '@chess-coach/shared/chess';
  import type { MoveGrade } from '@chess-coach/shared/grader';
  import { checkMoveOrder, moveOrderCandidates, type MoveOrder as Order } from '@chess-coach/shared/move-order';
  import { scoreAfterCandidate, scoreAfterPly } from '@chess-coach/shared/position-score';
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
  import ReviewComparison from '../components/ReviewComparison.svelte';
  import ReviewNote from '../components/ReviewNote.svelte';
  import ReviewPlayer from '../components/ReviewPlayer.svelte';
  import ReviewScore from '../components/ReviewScore.svelte';
  import VariationScore from '../components/VariationScore.svelte';
  import { mateNote } from '../lib/mate-note.ts';
  import { continuation, reviewCaption, reviewTrade } from '../lib/review-score.ts';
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
  /** The key moment whose explanation is open on the board: the position before it, with the Coach's arrows. */
  let open = $state<number | null>(null);
  /** The panel's tab. */
  let tab = $state<Tab>('moments');
  /** A key moment's better move the Player is trying on the board, from that moment's position. */
  let trying = $state<{ ply: number; uci: string } | null>(null);
  /** The open key moment shows all the Coach's arrows, not only the move played and the best. */
  let allArrows = $state(false);
  /** The panel's tab when the Player started a variation, which Back to the game returns to. */
  let tabBeforeVariation: Tab = 'moments';
  /** The side at the bottom of the board: the Player's, until they flip it. */
  let flipped = $state(false);
  /** Whether the overview is new to the Player: the first visit to this game's Review. */
  let overviewNew = $state(true);
  const display = new DesktopLayout('review', 'Focus');
  const analysis = $derived(display.analysis && !!review && !practising);
  const line = new Line();
  const coach = new CoachThread();
  const drafts = $state<Record<string, string>>({});
  let coachPanel = $state<ReturnType<typeof CoachPanel>>();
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
          // The Book links back to the position the Player saw. Keep an
          // unrevealed Review blind even when the link points to a move.
          const at = Number(router.route.query.at);
          if (!disposed && Number.isSafeInteger(at) && at >= 0 && at <= line.moves.length) {
            if (!practising) {
              const moment = review.moments.find(m => m.ply === at + 1);
              if (moment) jump(moment);
              else {
                tab = 'moves';
                goto(at);
              }
            }
            router.replace('review/' + id);
          }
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
    leavePosition();
    tabBeforeVariation = tab;
    tab = 'moves';
    variation.play(uci, { cursor: ply, fen: line.fen });
    practising = true;
  }

  // Leaving a position puts its answers behind Earlier. Include an answer still
  // arriving so its moves and estimates never appear to describe the new board.
  function leavePosition(): void {
    coach.settle(0, { includeStreaming: true });
  }

  function leaveVariation(): void {
    practising = false;
    variation.leave();
  }

  /** Opens a key moment's explanation on the board, or closes it when it is already open. */
  function jump(m: KeyMoment): void {
    leavePosition();
    allArrows = false;
    const exploring = variation.active;
    leaveVariation();
    if (momentOpen && open === m.ply && !exploring) {
      open = null;
      return;
    }
    open = m.ply;
    line.goTo(m.ply);
    // Keep the position in view. A swipe on the explanation pulls the sheet up for more room.
    void tick().then(() => revealMoment(m.ply));
  }

  // Between moments the arrows still step from the chosen game move. An open
  // moment and its variations keep the game's cursor on the decision itself.
  const momentIndex = $derived(review?.moments.findIndex((m) => m.ply === line.cursor) ?? -1);
  const previousMoment = $derived(review?.moments.filter((m) => m.ply < line.cursor).at(-1));
  const nextMoment = $derived(review?.moments.find((m) => m.ply > line.cursor));

  async function showMoment(m: KeyMoment): Promise<void> {
    pickTab('moments');
    if (variation.active || openMoment?.ply !== m.ply) jump(m);
    await tick();
    revealMoment(m.ply);
    document.querySelector<HTMLButtonElement>(`.moment[data-ply="${m.ply}"] .row`)?.focus({ preventScroll: true });
  }

  function stepMoment(moment: KeyMoment | undefined): void {
    if (moment) {
      pickTab('moments');
      jump(moment);
    }
  }

  /** A key moment's better move, played on the board as a variation from the position before it. */
  function tryBetter(m: KeyMoment, uci: string, event?: MouseEvent): void {
    // The move plays on the board, so a phone's board comes back full size to show it.
    sheet.full = false;
    if (!(momentOpen && open === m.ply) || variation.active) {
      leaveVariation();
      open = m.ply;
      line.goTo(m.ply);
    }
    trying = { ply: m.ply, uci };
    explore(uci, { keepTab: true });
    // The Try button gives way to the branch. Keep the keyboard with it.
    void tick().then(() => {
      revealMoment(m.ply);
      if (event?.detail !== 0) return;
      if (branch) panel?.querySelector<HTMLButtonElement>('.branch .actions button')?.focus({ preventScroll: true });
      else board?.focusSquare(uci.slice(2, 4));
    });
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
    // On a short sheet the tabs have rolled up. The score starts at its top edge.
    if (compact) body.scrollTop += row.getBoundingClientRect().top - body.getBoundingClientRect().top;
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

  async function chooseCell(cursor: number, keyboard: boolean): Promise<void> {
    goto(cursor);
    if (!keyboard) return;
    const move = line.moves[cursor - 1];
    await tick();
    if (move) board?.focusSquare(move.uci.slice(2, 4));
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
    const leaving = variation.active || momentOpen;
    leaveVariation();
    line.goTo(cursor);
    open = null;
    // The Coach's arrows belong to the move it was asked about.
    if (line.cursor !== from || leaving) leavePosition();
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
      leavePosition();
      // A new variation shows in the move list, so the panel turns to it; Back to the game turns it back.
      // A better move tried from its key moment stays with the moment, which says what is tried.
      if (starting) {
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
    if (variation.line.cursor !== before) leavePosition();
  }

  /** Drops the variation: the board shows the game where the Player left it, an open key moment too. */
  function backToGame(): void {
    leaveVariation();
    leavePosition();
    tab = tabBeforeVariation;
    // The key moment the variation started from comes back into view.
    const at = open;
    if (at !== null) void tick().then(() => revealMoment(at));
  }

  async function leaveDiagram(event?: MouseEvent): Promise<void> {
    const active = variation.line.moves[0];
    backToGame();
    if (event?.detail || !active) return;
    await tick();
    board?.focusSquare(active.uci.slice(0, 2));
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
    const options = new Map(graded.candidates.map((c) => {
      const position = c.score.mate && playUci(graded.fenBefore, c.uci);
      const { score, pov } = position ? scoreAfterCandidate(graded.side, position.fenAfter, c.score) :
        { score: c.score, pov: graded.side };
      return [c.uci, winningChancesFor(score, pov, side)] as const;
    }));
    return {
      before: winningChancesFor(before.score, before.pov, side),
      after: winningChancesFor(after.score, after.pov, side),
      options,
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
  // A branch can be replayed or replaced at the same depth. Use its actual
  // path, and distinguish the moment's diagram from the move played on it.
  const draftKey = $derived(variation.active
    ? `line ${variation.from} ${variation.line.sansUntilCursor().join(' ')}`
    : `${momentOpen ? 'moment' : 'move'} ${line.cursor}`);
  const restoreDraft = $derived.by(() => {
    const key = draftKey;
    return (text: string) => {
      if (!drafts[key]) drafts[key] = text;
    };
  });
  /** The Coach is explaining on the board: an open key moment, or a Why Question's answer. */
  const coachExplains = $derived(Boolean(openMoment) || coach.arrows.length > 0);
  // One set of arrows at a time: the Coach's while it explains, otherwise the move played and the
  // Engine's best from the Review's graded moves, with the threat when Threat is on.
  // The move played is orange in the Coach's arrows too, as everywhere. A variation has no Review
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
  // A scoresheet is only for a revealed Review. A practice line can start with the game's
  // actual reply. Neither the next game move nor an Engine continuation may leak into it.
  const reading = $derived(Boolean(review) && !analysis && !practising);
  const featured = $derived(reading && tab === 'moments' && openMoment ? openMoment : undefined);
  const listing = $derived(reading && sheet.on && tab === 'moments' && !openMoment && !variation.active);
  const branch = $derived(reading && !sheet.shown && variation.active && (tab === 'moves' || Boolean(featured)));
  const sideways = new MediaQuery('(min-width: 540px) and (max-height: 559px)');
  const shortPhone = new MediaQuery('(min-width: 340px) and (max-width: 539px) and (min-height: 510px) and (max-height: 604px)');
  const compact = $derived((sheet.on || sideways.current) && !sheet.shown && Boolean(featured || branch));
  // Turning upright while writing must keep the same input visible before layout changes.
  $effect.pre(() => {
    if (sheet.on && document.activeElement?.matches('.review .coach input')) sheet.pullUp();
  });
  // A tap on the caption opens just the explanation. Unlike pulling up the whole
  // sheet, it leaves a playable board and both actions in reach.
  let noteOpen = $state(false);
  let savedNote = $state(false);
  function toggleNote(): void {
    noteOpen = !noteOpen;
  }
  async function switchNote(event: MouseEvent): Promise<void> {
    savedNote = !savedNote;
    await tick();
    const content = panel?.querySelector<HTMLElement>(savedNote ? '.current .explanation' : '.current .row');
    if (!panel || !content) return;
    if (!savedNote && featured) revealMoment(featured.ply);
    else {
      content.scrollTop = 0;
      reveal(panel, content, 'nearest');
      // The action bar sticks to the bottom of the panel. Show the last
      // line of the scrollable note clear of the bar as well.
      const actions = panel.querySelector<HTMLElement>('.current .actions');
      if (actions) panel.scrollTop += Math.max(0, content.getBoundingClientRect().bottom - actions.getBoundingClientRect().top);
    }
    if (!event.detail) content.focus({ preventScroll: true });
  }
  $effect(() => {
    // An explanation belongs to this board, tab and presentation only.
    void boardFen;
    void tab;
    void compact;
    void branch;
    void featured?.ply;
    noteOpen = false;
    savedNote = false;
  });
  // Coming back from the notes or another tab keeps the selected score against the board.
  $effect(() => {
    if (!compact) return;
    const ply = featured?.ply;
    void sideways.current;
    void sheet.on;
    void noteOpen;
    void tick().then(() => {
      if (ply) revealMoment(ply);
      else if (panel && tab === 'moves') {
        const diagram = panel.querySelector('.branch');
        if (diagram) panel.scrollTop += diagram.getBoundingClientRect().top - panel.getBoundingClientRect().top;
      }
    });
  });
  const visiblePath = $derived([
    ...line.moves.slice(0, variation.from ?? shownIndex),
    ...(variation.active ? variation.line.moves.slice(0, variation.line.cursor) : []),
  ]);
  const comparisonRows = $derived.by(() => {
    const m = featured;
    if (!review || !m || variation.active) return;
    const chances = chancesOf(m);
    const option = m.betterOptions[0];
    const played = line.moves[m.ply - 1];
    if (!chances || !option || !played) return;
    const best = playUci(m.fenBefore, option.uci);
    const estimate = chances.options.get(option.uci);
    if (!best || !estimate) return;
    const [reply, answer] = continuation(review.moves[m.ply - 1], line.moves.slice(0, m.ply - 1), [best]);
    const mate = mateNote(review.moves, m.ply);
    const caption = mate?.short ?? reviewCaption(best, reply, answer);
    const response = line.moves[m.ply];
    const detail = mate ?? reviewTrade(played, response, best, reply, answer, reviewingOwnSide);
    return { played, response, after: chances.after, best, reply, estimate, caption, detail };
  });
  const rest = $derived(branch && variation.from !== null
    ? continuation(review?.moves[variation.from], line.moves.slice(0, variation.from), variation.line.moves.slice(0, variation.line.cursor))
    : []);

  // Focus during the initiating tap, while iOS can still open its software keyboard.
  function endQuestion(): void {
    if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur();
    sheet.full = false;
  }

  async function openNotes(event: MouseEvent): Promise<void> {
    sheet.pullUp();
    await tick();
    // The tabs pin to the sheet again. Undo the extra offset used by the compact score.
    if (featured) revealMoment(featured.ply);
    if (event.detail) return;
    panel?.parentElement?.querySelector<HTMLButtonElement>('.sheet-handle')?.focus();
  }

  // Escape closes one layer, with the keyboard back where the Player can
  // continue. A promotion, a selected piece or an open dialog gets first use.
  async function dismiss(event: KeyboardEvent): Promise<void> {
    if (!reading || event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return;
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const screen = panel?.closest('.review');
    if (!screen || document.querySelector('dialog[open], [role=dialog], [role=alertdialog], [role=menu]')) return;
    if (noteOpen) {
      event.preventDefault();
      noteOpen = false;
      await tick();
      panel?.querySelector<HTMLButtonElement>('.caption')?.focus({ preventScroll: true });
    } else if (sheet.shown) {
      event.preventDefault();
      endQuestion();
      await tick();
      screen.querySelector<HTMLButtonElement>('.count.toggle, .line-notes, .sheet-handle')?.focus({ preventScroll: true });
    } else if (branch && !(event.target instanceof HTMLInputElement)) {
      event.preventDefault();
      await leaveDiagram();
    }
  }

  function startQuestion(): void {
    flushSync(() => sheet.pullUp());
    if (featured) revealMoment(featured.ply);
    coachPanel?.focusQuestion();
  }

  function readTab(to: Tab): void {
    details?.close();
    pickTab(to);
    sheet.pullUp();
    void tick().then(() => {
      if (to === 'moments' && open !== null) revealMoment(open);
      else if (to === 'overview') panel?.scrollTo(0, 0);
    });
  }

  const gameFen = $derived(momentFen ?? line.fen);
  const boardFen = $derived(variation.active ? variation.fen : gameFen);
  /** The move that reached the position on the board: none on an open key moment, which shows the position before its move. */
  const shownLast = $derived(variation.active ? variation.line.lastMove : momentFen ? undefined : line.lastMove);

  $effect(() => {
    threats.follow((!practising || variation.active) && !preparingPractice && threatSetting.on ? boardFen : null);
  });
</script>

<svelte:window onkeydown={dismiss} />

{#snippet practice()}
  {#if game && review && !variation.active && (defences.length || reviewingOwnSide)}
    <div class="practice" role="group" aria-label="Review practice">
      {#if defences.length}
        <button type="button" class="secondary" onclick={() => (practising = true)} title="Find your opponent’s best reply">Switch sides</button>
        {#if !reviewingOwnSide}<span class="muted small">Find your opponent’s best reply.</span>{/if}
      {/if}
      {#if reviewingOwnSide}
        {#if tab === 'moments'}
          <a class="find-decision" href={`#/book/${game.id}?from=${shownIndex}`}>Find a decision</a>
        {/if}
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

{#snippet navigation()}
  {#if review?.moments.length && (tab === 'moments' || branch && openMoment)}
    <div class="browse" role="group" aria-label="Key moment navigation">
      <!-- Keep the keyboard on the arrow when it reaches the first or last moment. -->
      <button type="button" aria-label="Previous key moment" title={previousMoment ? 'Previous key moment' : 'No earlier key moment'}
        aria-disabled={!previousMoment} onclick={() => stepMoment(previousMoment)}><StudyIcon name={reading ? 'arrow' : 'right'} size={22} /></button>
      {#if reading && sheet.on && !sheet.shown}
        <button type="button" class="count toggle" aria-expanded={sheet.shown}
          aria-label={momentIndex < 0 ? `Read all ${review.moments.length} moments` : `Open notes for moment ${momentIndex + 1} of ${review.moments.length}`}
          onclick={openNotes}>
          {#if momentIndex < 0}{review.moments.length} <span>{review.moments.length === 1 ? 'moment' : 'moments'}</span>
          {:else if featured && !variation.active}
            {@const label = moveLabel(featured.fenBefore, featured.san)}
            <b class="before" class:long={label.length > 9}>Before <span>{label.slice(0, -featured.san.length)}</span>{featured.san}</b>
            <small><span>{SIDE_NAMES[turnOf(boardFen)]} to play ·</span> {momentIndex + 1}/{review.moments.length}</small>
          {:else}<span>Moment</span> {momentIndex + 1} / {review.moments.length}{/if}
        </button>
      {:else}
        <span class="count" aria-hidden="true">
          {#if momentIndex < 0}{review.moments.length}&nbsp;{review.moments.length === 1 ? 'moment' : 'moments'}
          {:else}{#if sideways.current}<span>Moment&nbsp;</span>{/if}{momentIndex + 1} / {review.moments.length}{/if}
        </span>
      {/if}
      <span class="visually-hidden" aria-live="polite" aria-atomic="true">
        {#if momentIndex < 0}No key moment selected{:else}Key moment {momentIndex + 1} of {review.moments.length}{/if}
        {#if sheet.on && featured && !variation.active}
          Before {moveLabel(featured.fenBefore, featured.san)}. {SIDE_NAMES[turnOf(boardFen)]} to play.
        {/if}
      </span>
      <button type="button" aria-label="Next key moment" title={nextMoment ? 'Next key moment' : 'Last key moment'}
        aria-disabled={!nextMoment} onclick={() => stepMoment(nextMoment)}><StudyIcon name={reading ? 'arrow' : 'right'} size={22} /></button>
    </div>
  {/if}
{/snippet}

{#snippet variationDiagram(heading?: Snippet)}
  {#if branch && variation.from !== null}
    <VariationScore game={line.moves} from={variation.from} moves={variation.line.moves}
      cursor={variation.line.cursor} fen={boardFen} {rest}
      {compact} {heading} {noteOpen} ontoggle={toggleNote}
      best={review?.moves[variation.from]?.candidates[0]?.uci === variation.line.moves[0]?.uci}
      ongoto={showVariationMove} onplay={explore} onback={leaveDiagram} onask={startQuestion} canAsk={api.coachReady} />
  {/if}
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

<section class="screen board-screen review" class:analysis class:reading class:listing class:compact class:sideways={sideways.current} class:reading-note={compact && noteOpen} class:reviewed={review} class:sheet-full={sheet.shown}>
  <div class="question-header">
    <strong>{askedMove ? `Ask about ${moveLabel(askedMove.fenBefore, askedMove.san)}` : 'Ask the Coach'}</strong>
    <button type="button" aria-label="Close question" onclick={endQuestion}>
      <svg width="20" height="20" viewBox="0 0 20 20" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M4 4l12 12M4 16 16 4"/></svg>
    </button>
  </div>
  <header class="frame-head" class:ready={phase === 'ready'}>
    {#if game}
      <h1 class:visually-hidden={reading && !narrow.on}>
        {#if reading && !narrow.on}Review{:else}
          <button type="button" aria-haspopup="dialog" title="Review details" onclick={() => details?.showModal()}>
            Review <span aria-hidden="true"><StudyIcon name="right" size={16} /></span>
          </button>
        {/if}
      </h1>
      <dialog id="game-details" aria-label="Game details" closedby="any" bind:this={details}>
        <p class="eyebrow">Game details</p>
        <h2>{game.opening || 'Review'}</h2>
        <p>You had {SIDE_NAMES[game.playerSide]} · {outcome(game)}</p>
        <p class="muted">vs {game.playerSide === 'white' ? game.black : game.white}{game.date ? ' · ' + game.date.slice(0, 10) : ''}</p>
        <button type="button" class="secondary" onclick={() => details?.close()}>Close</button>
        {#if review && reading && narrow.on}
          <div class="dialog-tabs">
            <button type="button" class="secondary" onclick={() => readTab('moments')}>Moments</button>
            <button type="button" class="secondary" onclick={() => readTab('moves')}>Moves</button>
            {#if overview}<button type="button" class="secondary" onclick={() => readTab('overview')}>Overview</button>{/if}
            {#if sheet.on && !sheet.shown && (tab === 'moments' && review.moments.length || branch)}
              <ThreatButton view={threats} />
              <FlipButton onflip={() => (flipped = !flipped)} />
            {/if}
          </div>
        {/if}
      </dialog>
      <p class="head-line" data-testid="review-summary" title={summaryOf(game)}>
        You had {SIDE_NAMES[game.playerSide]} · {outcome(game)} · vs {game.playerSide === 'white' ? game.black : game.white}
        {#if game.opening}
          {@const opening = game.opening.split(':')[0] ?? ''}
          <span class="opening">{' · ' + opening}<span class="detail-text">{game.opening.slice(opening.length)}</span></span>
        {/if}
        {#if game.date}<span class="detail-text">{' · ' + game.date.slice(0, 10)}</span>{/if}
      </p>
      {#if !branch && (!review || !review.moments.length || tab !== 'moments')}
        <span class="compact-summary">{SIDE_NAMES[game.playerSide]}<span> · {outcome(game)}</span></span>
      {/if}
    {:else}
      <h1>Review</h1>
      {#if kept}<p class="head-line">{summaryOf(kept)}</p>{/if}
    {/if}
    {#if game && !(reading && !narrow.on)}
      <div class="frame-tools">
        {#if review && !practising}<LayoutChoice {display} name="Review" />{/if}
        {#if !preparingPractice}
          {#if branch}
            {#if openMoment}
              {@render navigation()}
            {:else if sheet.on}
              <button type="button" class="secondary line-notes" onclick={openNotes}>Line notes</button>
            {/if}
          {:else if variation.active}
            <VariationBar place="header" back="Back to the game" onback={backToGame} />
          {:else if review && review.moments.length && tab === 'moments'}
            {@render navigation()}
          {/if}
        {/if}
        {#if !(reading && sheet.on && !sheet.shown && (tab === 'moments' && review?.moments.length || branch))}
          {#if !preparingPractice}<ThreatButton view={threats} />{/if}
          <FlipButton onflip={() => (flipped = !flipped)} />
        {/if}
      </div>
    {/if}
  </header>
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  {#if game}
    <div class="board-layout" class:short={shortPhone.current && compact} data-size={display.width}>
      <div class="board-col">
        {#if reading && !narrow.on}
          <div class="players above">
            <ReviewPlayer {game} side={otherSide(orientation)} moves={visiblePath} />
            <button type="button" class="opening-name" aria-haspopup="dialog" title="Game details" onclick={() => details?.showModal()}>
              <span>{game.opening.split(':')[0] || 'Game details'}</span> <StudyIcon name="right" size={15} />
            </button>
            <span class="result">{game.result === '1-0' ? 'White won' : game.result === '0-1' ? 'Black won' : 'Draw'} <strong>{game.result === '1/2-1/2' ? '½–½' : game.result}</strong></span>
          </div>
        {/if}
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
                outside={reading}
                fen={boardFen}
                {orientation}
                movable="both"
                lastMove={shownLast ? { from: shownLast.uci.slice(0, 2), to: shownLast.uci.slice(2, 4) } : undefined}
                arrows={shownArrows}
                highlights={coach.highlights}
                gradeMark={reading && openMoment && !variation.active ? undefined : mark}
                label="Review board"
                onmove={explore}
              />
            {/key}
          </div>
          {#if comparisonRows && sheet.on}
            <div class="keyboard-score"><ReviewComparison {...comparisonRows} stacked />
              <span>{SIDE_NAMES[turnOf(boardFen)]} to play</span></div>
          {/if}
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
        {:else if reading && !narrow.on}
          <div class="players below">
            <ReviewPlayer {game} side={orientation} moves={visiblePath} />
            <span class="turn">
              {#if featured && !variation.active}
                <span class="before">Before <strong>{moveLabel(featured.fenBefore, featured.san)}</strong> · </span>
              {/if}
              {SIDE_NAMES[turnOf(boardFen)]} to play
            </span>
            <div class="frame-tools">
              <ThreatButton view={threats} />
              <FlipButton onflip={() => (flipped = !flipped)} />
              <LayoutChoice {display} name="Review" />
            </div>
          </div>
        {/if}
      </div>
      {#if analysis && review}
        <GameRecord panel={tab} detail={game.result === '1/2-1/2' ? '½–½' : game.result}>
          <MoveList stepKeys moves={line.moves} {grades} cursor={variation.from ?? line.cursor} ongoto={pickMove}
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
        {#if variation.active && !branch}<VariationBar place="panel" back="Back to the game" onback={backToGame} />{/if}
        <div class="panel-body" bind:this={panel} {@attach noteOpen ? undefined : sheet.gestures}>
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
              navigation={reading && !narrow.on ? navigation : undefined}
              action={practising ? undefined : plans.action(planStart(line, variation, shownIndex))}
              current={tab}
              onpick={pickTab}
              tabs={tabs.map((t) => ({ id: t, name: names[t], ...(t === 'overview' && overviewNew ? { label: 'Overview, not read yet', dot: true } : {}) }))}
            />
            {#if reading && !narrow.on && !variation.active && !featured}
              <WinningChancesGraph moves={review.moves} cursor={shownIndex} ongoto={goto} compact />
            {/if}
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
                    {@const isOpen = openMoment?.ply === m.ply}
                    {@const best = m.betterOptions[0]}
                    {@const estimate = (option: (typeof m.betterOptions)[number]) => {
                      const c = chances?.options.get(option.uci);
                      return c ? c.short + (evals ? ' (' + c.evaluation + ')' : '') : '(' + option.score + ')';
                    }}
                    {@const current = featured?.ply === m.ply && !sheet.shown}
                    {@const trial = isOpen && tried?.ply === m.ply ? tried : null}
                    {@const inHeading = !!trial && compact && current && branch && !sideways.current && !noteOpen && variation.line.cursor === 1}
                    {@const hasTrade = current && !compact && !!comparisonRows?.detail}
                    {@const paired = hasTrade && !savedNote}
                    {@const others = current && branch ? m.betterOptions.filter((option) => option.uci !== variation.line.moves[0]?.uci) : m.betterOptions.slice(1)}
                    {#snippet change()}
                      {#if chances}
                        <span class="change" data-testid="chances-change"><span>{chances.before.short} →</span> {chances.after.short}{#if evals}<span class="eval muted">{` ${chances.before.evaluation} → ${chances.after.evaluation}`}</span>{/if}</span>
                      {/if}
                    {/snippet}
                    {#snippet row(content: Snippet)}
                      <button type="button" class="row" class:paired onclick={() => jump(m)} aria-pressed={isOpen}
                        aria-expanded={isOpen} aria-label={`Show moment: move ${label}, ${m.grade}`}
                        aria-describedby={chances ? `before-${m.ply} after-${m.ply}` : undefined}>
                        {@render content()}
                      </button>
                    {/snippet}
                    <!-- On a phone the first position of a saved alternative has room for
                         one heading. Keep its live comparison above the score and both actions. -->
                    {#snippet tryingMove()}
                      {@const t = variation.line.moves[0]}
                      {@const g = variation.grades[0]}
                      {@const c = trial && chances?.options.get(trial.uci)}
                      <span role="status" class:trial={inHeading} class:trying={!inHeading} {@attach current ? undefined : keepTryingInView}>
                        <strong>Trying {t ? moveLabel(t.fenBefore, t.san) : ''}</strong>
                        {#if g}
                          {#if inHeading}<span class="grade" class:best-grade={g === 'Best'}>{g}</span>
                          {:else}<GradeBadge grade={g} />{/if}
                        {/if}
                        <span class:against={inHeading}><span class="original">instead of {m.san}</span>{c ? ` · ${c.short}` : ''}<span class:visually-hidden={inHeading}>. Your own line: Back to the game returns here.</span></span>
                      </span>
                    {/snippet}
                    <li class="moment" class:active={line.cursor === m.ply} class:expanded={isOpen} class:current data-ply={m.ply}>
                      {#if current}
                        {#if branch}
                          {@render variationDiagram(inHeading ? tryingMove : undefined)}
                        {:else}
                          {#if !noteOpen}
                            <ReviewScore moves={line.moves} ply={m.ply} short={shortPhone.current} ongoto={chooseCell} />
                          {/if}
                          {#if !narrow.on}
                            <div class="trend">
                              <WinningChancesGraph moves={review.moves} cursor={shownIndex} ongoto={goto} compact scoresheet />
                            </div>
                          {/if}
                          {#if compact}
                            {#snippet comparison(expanded: boolean)}
                              {#if comparisonRows}<ReviewComparison {...comparisonRows} {expanded} grade={m.grade} />{/if}
                            {/snippet}
                            <ReviewNote caption={comparisonRows?.caption ?? m.explanation} title={label} grade={m.grade}
                              open={noteOpen} ontoggle={toggleNote} comparison={comparisonRows ? comparison : undefined}
                              hasDetail={!!comparisonRows?.detail} turn={sheet.on ? undefined : SIDE_NAMES[turnOf(boardFen)]}>
                              {m.explanation}
                            </ReviewNote>
                          {:else if paired && comparisonRows}
                            <ReviewComparison {...comparisonRows} grade={m.grade} expanded {row} {change} />
                          {:else if comparisonRows}
                            <ReviewComparison {...comparisonRows} />
                          {/if}
                        {/if}
                      {/if}
                      {#if trial && !inHeading}{@render tryingMove()}{/if}
                      {#if !paired}
                        {#snippet summary()}
                          <strong class="san">{label}</strong>
                          <GradeBadge grade={m.grade} />
                          {@render change()}
                        {/snippet}
                        {@render row(summary)}
                      {/if}
                      <!-- The row's numbers in words, for a screen reader. -->
                      {#if chances}
                        <p class="visually-hidden" id={`before-${m.ply}`} data-testid="chances-before">Before: {chances.before.text}{#if evals} (White evaluation {chances.before.evaluation}){/if}</p>
                        <p class="visually-hidden" id={`after-${m.ply}`} data-testid="chances-after">After {label}: {chances.after.text}{#if evals} (White evaluation {chances.after.evaluation}){/if}</p>
                      {/if}
                      {#if isOpen}
                        {#if hasTrade}
                          <!-- svelte-ignore a11y_no_noninteractive_tabindex (read long saved notes with the scroll keys) -->
                          <div class="explanation" id={'coach-notes-' + m.ply} role="region"
                            aria-label={'Coach’s notes for ' + label} tabindex="0" data-scroll-keys hidden={paired}>
                            <strong>Coach’s notes</strong> {m.explanation}
                          </div>
                        {:else if current && (!compact || branch)}
                          <p class="explanation">{m.explanation}</p>
                        {/if}
                        {#if current && !branch}
                          <div class="actions">
                            {#if hasTrade}
                              <button type="button" class="secondary" onclick={switchNote}
                                aria-expanded={savedNote} aria-controls={'coach-notes-' + m.ply}>
                                {#if savedNote}
                                  <span class="back"><StudyIcon name="arrow" size={18} /></span> Compare moves
                                {:else}
                                  Coach’s notes <span class="down"><StudyIcon name="right" size={18} /></span>
                                {/if}
                              </button>
                            {:else if compact && !sideways.current}
                              {#if api.coachReady}
                                <button type="button" class="secondary" onclick={startQuestion}>Ask why</button>
                              {:else}
                                <button type="button" class="secondary" onclick={() => readTab('moments')}>Read notes</button>
                              {/if}
                            {/if}
                            {#if best}
                              <button type="button" onclick={(event) => tryBetter(m, best.uci, event)}>
                                <span>Try {best.san}</span><span class="visually-hidden">{' ' + estimate(best)}</span>
                                <StudyIcon name="arrow" />
                              </button>
                            {/if}
                          </div>
                        {:else if best && !current}
                          <button type="button" class="best" onclick={(event) => tryBetter(m, best.uci, event)}>
                            <span>Try {best.san}</span><span class="estimate">{' ' + estimate(best)}</span>
                            <StudyIcon name="arrow" />
                          </button>
                        {/if}
                        <div class="detail">
                          {#if !current}<p class="explanation">{m.explanation}</p>{/if}
                          {#if others.length}
                            <details class="more" ontoggle={(e) => revealQuestions(e.currentTarget)}>
                              <summary data-count={others.length === 1 ? '1 option' : others.length + ' options'}>More moves</summary>
                              <div class="options">
                                {#each others as other (other.uci)}
                                  <button type="button" class="secondary" onclick={(event) => tryBetter(m, other.uci, event)}>Try {other.san} {estimate(other)}</button>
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
                <p class="muted small explore-hint">{listing ? 'Try a move.' : 'Move a piece on the board to try your own idea.'} Back to the game returns here.</p>
                {#if analysis}
                  {#if tab === 'moments' && !openMoment}
                    {@render savedLines()}
                  {/if}
                {:else}
                  {@render practice()}
                {/if}
              </section>
            </div>
            <div id="panel-moves" role="tabpanel" aria-labelledby="tab-moves" hidden={tab !== 'moves'} class="tab-panel">
              {#if tab === 'moves' && branch}
                {@render variationDiagram()}
              {:else if narrow.on && !practising}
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
                    {@const position = scoreAfterPly([grade], 1)!}
                    {@const chances = winningChancesFor(position.score, position.pov, game.playerSide)}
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
                <MoveList stepKeys {moves} {grades} cursor={variation.from ?? line.cursor} ongoto={pickMove} variation={shownVariation}
                  followInPanel={!branch} />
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
            <MoveList stepKeys moves={line.moves} {grades} cursor={variation.from ?? line.cursor} ongoto={pickMove} variation={shownVariation} />
          {/if}
          {#if game.source === 'sample'}<p class="muted small" role="note">A sample game: it doesn’t count towards your Player Profile.</p>{/if}
        </div>
        {#if !preparingPractice}
        <CoachPanel
          bind:this={coachPanel}
          thread={coach}
          bind:question={() => drafts[draftKey] ?? '', (text) => (drafts[draftKey] = text)}
          onrestore={restoreDraft}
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
  .find-decision {
    display: inline-flex; align-items: center; justify-content: center; min-height: var(--tap);
    color: var(--accent); font-weight: 660;
    padding-inline: 0.55rem; letter-spacing: -0.02em; text-decoration: none;
  }
  .find-decision:hover { background: var(--soft); }
  .practice button + .find-decision,
  .practice button + :global(.find-same-move) { border-left: var(--hair) solid var(--line); }
  .practice:has(.find-decision) :global(.find-same-move) {
    grid-column: auto; gap: 0; letter-spacing: -0.02em;
  }
  .practice .find-decision + button:not(:first-child) { border-top: var(--hair) solid var(--line); }
  .practice:has(.find-decision) :global(.find-same-move svg) { display: none; }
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
      display: inline; font-size: 0.8rem; color: var(--muted);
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
  /* At the end of a saved Review, leave room for both rows of practice
     actions between the sticky tabs and Ask, even with the sheet down. */
  .review.listing { --phone-reserve: 20.75rem; }
  .listing .rows { padding-bottom: 0.5rem; }
  .listing .explore-hint { margin-block: 0.4rem; }
  .listing .explore-hint + .practice { margin-top: 0; }
  @media (max-width: 355px) {
    .review, .review.listing { --phone-reserve: 21.25rem; }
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
  .practice button:first-child:not(:has(+ .find-decision, + button:not(:global(.find-same-move)))) { grid-column: 1 / -1; }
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

  /* Keep the game, its fork and the next step on the same sheet of paper. In Focus the
     coordinate margin belongs to the board. The comparison below it names the two arrows. */
  .review.reading { --coordinate-space: 1.25rem; }
  .reading .side.panel {
    --panel-pad: 0px; border: 0; border-radius: 0; background: var(--bg);
  }
  .reading .side.panel > .panel-body {
    padding-block: 0; padding-inline: var(--panel-pad); gap: 0; overflow-anchor: none;
  }
  .reading .side.panel > :global(.coach) {
    padding: 0.5rem 0; border-top: 1px solid var(--text); background: var(--bg);
  }
  .reading .side.panel :global(.tabs) { z-index: 2; gap: 0.25rem; padding-block: 0; }
  .reading .side.panel > :global(.sheet-handle) { z-index: 3; }
  .reading .side.panel :global(.tabs .list) { gap: clamp(0.3rem, 1.6vw, 1.5rem); }
  .reading .side.panel :global(.tabs .list button) {
    flex-grow: 0; padding-inline: 0; font-size: 1rem; letter-spacing: -0.025em;
  }
  .reading .side.panel :global(.tabs .list button:not(.on)) { color: var(--muted); font-weight: 500; }
  .reading .side.panel :global(.tabs .action) { margin-left: 0; }
  .reading .tab-panel:not(.rows) { padding-top: 0.65rem; }
  .reading .board-and-bar > .with-bar { display: block; position: relative; }
  .reading .with-bar :global(.wc-bar) {
    position: absolute; height: var(--board-max); max-height: calc(100% - var(--coordinate-space)); top: 0; left: calc(100% + 0.45rem); width: 0.25rem;
  }
  .reading .with-bar :global(.wc-bar .track) { border-radius: 0; }
  .reading .with-bar :global(.wc-bar .percent) { display: none; }
  .reading:has(.moment.current, .keyboard-score) .with-bar :global(.legend:not(:has([data-kind]:not([data-kind=played],[data-kind=best])))) {
    /* Both entries already appear in the comparison, one per bar. Preserve the legend for AT. */
    position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%);
  }
  .reading .moment.current {
    display: flex; flex-direction: column; gap: 0; padding: 0 var(--panel-pad) 1rem;
  }
  .current .row {
    background: none; border: 0; padding: 0; font-size: 1rem; outline-offset: -3px;
    margin: 0.35rem 0 0.1rem; gap: 0.7rem;
  }
  .current .row .san { font-size: 1.5rem; font-weight: 750; letter-spacing: -0.04em; }
  .current .row :global(.grade) { border-radius: 2px; font-size: 0.85rem; }
  .current .row .change { margin-left: auto; width: auto; }
  .current .row.paired { margin: 0; border-radius: 0; }
  .paired .change > span:first-child { color: var(--muted); font-weight: 500; }
  .actions .back { transform: rotate(180deg); }
  .actions .down { transform: rotate(90deg); }
  .current .explanation { font-size: 1rem; line-height: 1.45; margin-bottom: 0.7rem; }
  .current .explanation[role=region] {
    outline-offset: -2px; max-height: min(26dvh, 22rem); overflow-y: auto; overscroll-behavior: contain;
  }
  .current .explanation[role=region] strong { display: block; }
  .current .actions { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.625rem; }
  .current .actions button {
    display: flex; align-items: center; justify-content: center; gap: 0.35rem; font-size: 1rem;
    font-weight: 700; min-height: var(--tap); padding: 0.2rem 0.3rem; outline-offset: -3px;
  }
  .current .actions .secondary { border-color: color-mix(in srgb, var(--text) 80%, var(--bg)); font-weight: 650; }
  .actions button:only-child { grid-column: 1 / -1; }
  .current .detail { margin-top: 0.25rem; }
  .current .detail details:first-child { border: 0; }
  .reading .detail summary { color: var(--text); list-style: none; }
  .reading .detail summary::-webkit-details-marker { display: none; }
  .reading .detail summary::before {
    content: ''; display: inline-block; width: 0.45rem; height: 0.45rem;
    border: solid currentColor; border-width: 0 1.5px 1.5px 0; transform: rotate(45deg);
    vertical-align: 0.2rem; margin: 0 0.7rem 0 0.25rem;
  }
  .reading .detail details[open] summary::before { transform: rotate(225deg); vertical-align: -0.05rem; }
  .current .best { display: flex; justify-content: center; min-height: var(--tap); }
  .current .trying { margin-block: 0.25rem; font-size: 0.9rem; }
  .trial { font-size: 0.9375rem; line-height: 1rem; }
  .trial .grade { margin-left: 0.25rem; font-size: 0.8125rem; font-weight: 650; }
  .trial .best-grade { color: var(--review-best); }
  .trial .against {
    display: block; color: var(--muted); font-size: 0.8125rem; font-weight: 525;
    line-height: 0.9375rem; letter-spacing: -0.01em;
  }
  .reading .current .trying {
    background: none; padding: 0.5rem 0.375rem; border-radius: 0; line-height: 1.45;
    border-block: var(--hair) solid var(--line);
  }
  .trend { margin: 0.8rem 0; }
  .trend :global(.graph) { margin-top: 0; }
  .trend :global(.graph .black) { fill: color-mix(in srgb, var(--text) 6%, var(--bg)); }
  .trend :global(.graph .white) { fill: color-mix(in srgb, var(--accent) 11%, var(--bg)); }
  .trend :global(.graph .curve) { stroke-width: 1.4; }
  .trend :global(.graph .cursor) { stroke: var(--branch); stroke-width: 1.2; }
  .trend :global(.graph .cursor-dot) { fill: var(--branch); }
  .reading .current .actions { z-index: 1; background: var(--bg); }
  @media (min-width: 821px) and (min-height: 560px) {
    .reading .current .actions { position: sticky; bottom: 0; }
    .current .explanation { font-size: 1.025rem; line-height: 1.5; }
    @container (min-width: 31rem) {
      .current .detail { display: flex; align-items: baseline; flex-wrap: wrap; gap: 0 1.25rem; }
      .current .detail details { flex: auto; border: 0; }
      .current .detail details[open] { flex-basis: 100%; }
      .current .detail details:not([open]) summary[data-count]::after { content: none; }
      .current .detail details + details:not([open]) summary { color: var(--muted); text-align: right; }
    }
  }
  .keyboard-score, .question-header { display: none; }
  /* The visual viewport, including Safari's keyboard, can be much shorter than 100dvh.
     A hardware keyboard leaves the full notes and step controls available. */
  @media (max-width: 820px) and (min-height: 560px), (max-width: 539px) and (min-height: 510px) {
    .reading.sheet-full:has(:global(.coach input.typing)) { container: typing / size; }
  }
  @container typing (max-height: 448px) {
    .reading .question-header {
      display: flex; align-items: center; justify-content: space-between;
      margin-left: var(--tap); height: var(--tap); font-size: 1rem;
    }
    .reading .question-header button {
      display: grid; place-items: center; width: var(--tap); flex: none; background: none; color: inherit; padding: 0;
    }
    .reading:has(> .board-layout) .frame-head,
    .reading .side.panel > .panel-body,
    .reading .side.panel :global(.sheet-handle),
    .reading .side.panel :global(.coach .step),
    .reading .side.panel :global(.coach .log-wrap) { display: none; }
    .review.reading.sheet-full .board-layout .board-col { padding-block: 0; }
    .review.reading.sheet-full .side.panel > :global(.coach) { margin-top: auto; max-height: none; padding-block: 0.3rem; }
  }
  .dialog-tabs { display: flex; flex-wrap: wrap; gap: 0 0.5rem; }
  .frame-tools .line-notes { text-decoration: underline; text-underline-offset: 0.25rem; }
  .dialog-tabs button, .dialog-tabs :global(button) {
    display: inline-flex; align-items: center; gap: 0.4rem; min-height: var(--tap); margin-top: 0.65rem;
  }
  @container (max-width: 29rem) {
    .reading .side.panel :global(.tabs .list button) { font-size: 0.875rem; }
    .reading .side.panel :global(.tabs .list) { gap: 0.9rem; }
    .reading .side.panel :global(.tabs .action span) { display: none; }
    .reading .side.panel :global(.tabs .action .small) { display: inline; }
  }
  @container (max-width: 22rem) {
    .current .actions button { font-size: 0.9rem; }
    .reading .side.panel :global(.tabs .list) { gap: 0.6rem; }
    .reading .side.panel :global(.tabs .list button) { font-size: 0.8rem; }
  }

  @media (min-width: 821px) and (min-height: 560px) {
    .review.reading:has(> .board-layout) {
      --frame-h: calc(var(--view-h) - var(--app-head) - var(--inset-b) - 0.75rem);
      /* Reserve the arrow legend even when the comparison replaces it. The
         board must not move or push Ask off screen as the Player steps. */
      --board-max: min(var(--board-cap), calc(var(--frame-h) - 2 * var(--tap) - var(--coordinate-space) - 1.25rem));
      padding-block: 0.25rem 0; max-width: var(--screen-max);
    }
    .review.reading:has(> .board-layout) .frame-head { display: contents; }
    .reading .head-line { display: none; }
    .reading .board-layout:has(:global(.wc-bar)) {
      gap: clamp(1.25rem, 2.5vw, 2.5rem);
      grid-template-columns: minmax(0, min(54%, calc(var(--board-max) + var(--coordinate-space)))) minmax(0, 1fr);
    }
    .reading .board-col {
      container-type: inline-size; padding-left: var(--coordinate-space); display: flex; flex-direction: column;
    }
    .players { display: flex; align-items: center; min-height: var(--tap); gap: 1rem; }
    .players.below { margin-top: auto; }
    .players.below:has(.before) { gap: 0.6rem; }
    .players .turn:has(.before) { font-size: 0.85rem; letter-spacing: -0.015em; }
    .players .turn .before strong { font-weight: 650; }
    .players .opening-name {
      color: var(--muted); padding: 0 0.25rem; height: var(--tap); display: flex; gap: 0.25rem;
      align-items: center; min-width: 0; min-height: var(--tap); background: none; margin-left: auto;
    }
    .opening-name span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .opening-name :global(svg) { transform: rotate(90deg); flex-shrink: 0; }
    .players .result, .players .turn { font-size: 0.875rem; white-space: nowrap; }
    .turn::before {
      content: ''; display: inline-block; width: 0.45rem; height: 0.45rem;
      margin-right: 0.45rem; vertical-align: 0.1rem; background: var(--accent); border-radius: 50%;
    }
    .players .frame-tools { gap: 0.2rem; }
    .players .frame-tools :global(button.secondary) { padding-inline: 0.4rem; border: none; }
    .players .frame-tools :global(button.secondary:not([aria-pressed=true])) { background: none; }
    .players .frame-tools :global(.threat-button .words) { display: none; }
    .players .frame-tools :global(.layouts) { border: 0; background: none; }
    .players .frame-tools :global(.layouts button) { padding-inline: 0.45rem; font-size: 0.875rem; }
    .players .frame-tools :global(.layouts button[aria-pressed=true]) { background: none; color: var(--text); box-shadow: inset 0 -2px var(--text); border-radius: 0; }
    .reading .side.panel :global(.tabs) { padding-inline: 0; }
    .reading .browse { gap: 0; }
    .reading .browse .count { order: -1; padding-right: 0.75rem; border-right: 1px solid var(--line); }
    .reading .side.panel > :global(.coach .step) { background: none; }
    @container (max-width: 39rem) {
      .players .frame-tools :global(.words) { display: none; }
      .players.below:has(.before) .frame-tools :global(.layouts button svg) { display: none; }
    }
    @container (max-width: 36rem) {
      .turn .before { display: none; }
    }
    @container (max-width: 34rem) {
      .players { gap: 0.4rem; }
      .players:has(:global(.layouts)) .turn { display: none; }
      .players .frame-tools :global(.layouts button svg) { display: none; }
    }
    @container (max-width: 26rem) {
      .players .result { display: none; }
      .reading .browse .count { padding-right: 0.35rem; font-size: 0.8rem; }
      .reading .side.panel :global(.tabs .list button) { font-size: 0.8rem; }
      .reading .side.panel :global(.tabs .list) { gap: 0.5rem; }
    }
  }
  @media (max-width: 820px), (max-height: 559px) {
    .reading .side.panel { --panel-pad: min(0.75rem, 3.2vw); }
    .reading .side.panel > :global(.coach) { padding-inline: var(--panel-pad); }
    .reading .frame-head:has(.frame-tools) h1 { font-size: clamp(1rem, 5.2vw, 1.25rem); margin-left: 0.125rem; letter-spacing: -0.04em; }
    .reading .frame-head .compact-summary { color: var(--muted); }
    .reading .board-and-bar {
      margin-inline: auto; width: min(calc(100% - 1.25rem), calc(var(--board-max) + var(--coordinate-space)));
      padding-left: var(--coordinate-space);
    }
    .reading .with-bar :global(.wc-bar) { position: static; width: 100%; height: 3px; }
    .reading .board-and-bar :global(.outside .under) { width: auto; margin-inline: 0; }
    .reading .browse .count.toggle {
      order: -1; display: flex; align-items: center; justify-content: center; gap: 0.4rem;
      font-size: 0.9375rem; font-weight: 700; min-width: 0; padding-inline: 0.7rem; flex: 1 1 auto;
      background: linear-gradient(var(--line), var(--line)) center left / 1px 1.2rem no-repeat,
                  linear-gradient(var(--line), var(--line)) center right / 1px 1.2rem no-repeat;
    }
    .reading .browse .count.toggle > span, .count small span { font-weight: 500; }
    .reading .browse .count.toggle:has(.before) {
      flex-direction: column; gap: 0.1rem; padding-inline: 0.2rem; line-height: 1.15;
    }
    .count .before {
      max-width: 100%; overflow: hidden; text-overflow: ellipsis; font-size: 0.9rem; letter-spacing: -0.025em;
    }
    .count small { font-size: 0.8125rem; font-weight: 590; color: var(--muted); }
    .reading .browse:has(.toggle) { flex: 1 1 auto; min-width: 0; margin-inline: 0.5rem 0.25rem; }
    .reading .browse:has(.toggle) button:not(.toggle) { width: clamp(44px, 12vw, 62px); }
    .reading .frame-tools:has(.toggle) { min-width: 0; margin-left: 0; flex: 1 1 auto; }
    .reading .side.panel:has(.current) .tab-panel { padding-top: 0; }
    .reading .board-layout > .side.panel { border: 0; border-radius: 0; }
    .reading.compact:not(.sideways) .side.panel > :global(.coach),
    .reading.compact .side.panel > :global(.sheet-handle) { display: none; }
    .compact .side.panel :global(.tabs) { position: static; padding-right: 0.5rem; }
    .compact .side.panel .panel-body { scroll-padding-top: 0; }
    .compact .current .row, .compact .current .explanation, .compact .current .detail { order: 1; }
    .compact .current .actions { margin-bottom: 0.3rem; }
    .reading-note .side.panel > .panel-body,
    .sideways.compact .side.panel > .panel-body { container: notes / size; }
    .reading-note .moment.current { height: 100cqh; padding-bottom: 0; }
    .reading-note .current :is(.row, .detail, .trying, .explanation) { display: none; }
    .reading-note .current .actions { flex: none; }
    .compact .current .actions:first-child { margin-top: 0.5rem; }
    .compact #panel-moves { padding-top: 0; }
    .reading .current .row .san { font-size: 1.125rem; }
    .reading .current .explanation { font-size: 1rem; }
    .dialog-tabs :global(.words) { display: inline; }
  }
  @media (max-width: 820px) and (min-height: 560px), (max-width: 539px) and (min-height: 510px) {
    .reading.compact .board-col {
      /* Account for the real browser viewport, including expanded Safari toolbars.
         The same square and score stay put when the two tracks replace the comparison. */
      --reserve: calc(3 * var(--tap) + 10.9375rem + var(--note-space, 0px) + var(--inset-t) + var(--inset-b) - var(--saved-space, 0px));
      --board-max: min(var(--board-cap), max(min(8rem, 50vw), calc(var(--view-h) - var(--reserve))));
      padding-bottom: 0;
    }
    .reading-note .board-col { --note-space: 3rem; }
    .reading .board-layout.short { container: short-phone / inline-size; }
    @container short-phone (min-width: 19rem) {
      /* The game move is also in the row just below. Keep the spoken comparison. */
      .trial .against { display: inline; }
      .trial .original { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
      /* One row of half-moves returns the other row and the number line to
         the board. The open explanation still needs four readable lines. */
      .reading.compact .board-col { --saved-space: calc(var(--tap) + 1.3125rem); }
      .reading.compact.reading-note .board-col { --note-space: var(--saved-space); }
    }
    .reading .board-and-bar > .with-bar { container-type: inline-size; }
    /* Two equal margins keep the files centered over the score. Ranks sit in
       the left margin, the meter in the right, both clear of all 64 squares. */
    .reading .board-and-bar {
      width: min(calc(100% - 2 * var(--coordinate-space)), var(--board-max));
      padding: 0.25rem 0 0;
    }
    .reading .with-bar :global(.wc-bar) {
      position: absolute; left: calc(100% + 0.375rem); width: 3px; height: 100cqw; max-height: none;
    }
    .reading .with-bar :global(.wc-bar .track) { box-shadow: 0 0 0 var(--hair) var(--line); }
    .reading .with-bar :global(.wc-bar .fill) { height: var(--share); width: 100%; }
    .compact .current .actions { grid-template-columns: minmax(0, 42fr) minmax(0, 58fr); }
    .compact:not(.reading-note) .side.panel { container: score-sheet / size; }
    @container score-sheet (min-height: 20rem) {
      /* With space for another row the grade can lead the moment. */
      .compact .moment.current:not(:has(:global(.branch))) .row {
        order: -1; margin-block: 0; padding-inline: 0.375rem; border-top: 1px solid var(--text); border-radius: 0;
      }
    }
    .reading.sheet-full { --coordinate-space: min(1.25rem, 24px); }
    .review.reading.sheet-full .frame-head { gap: 4px; padding-inline: calc(var(--tap) + var(--inset-l) + 2px) var(--inset-r); }
    @container (max-width: 16rem) {
      .reading.sheet-full .side.panel :global(.tabs),
      .reading.sheet-full .side.panel :global(.tabs .list) { gap: 4px; }
      .reading.sheet-full .side.panel :global(.tabs .list button),
      .reading.sheet-full .side.panel :global(.tabs .action) { font-size: min(0.7rem, 5.5cqw); padding-block: 0; }
      .reading.sheet-full .side.panel :global(.tabs .new-dot) { width: 5px; height: 5px; }
      .reading.sheet-full .expanded { gap: 0.25rem; }
      .reading.sheet-full .expanded .row, .reading.sheet-full .best { padding: 0.2rem; font-size: 0.7rem; gap: 0.2rem; }
      .reading.sheet-full .row .change, .reading.sheet-full .row :global(.grade) { font-size: 0.625rem; }
    }
  }
  @container typing (max-height: 448px) and (min-height: 16rem) and (min-width: 18rem) {
    .reading.sheet-full .board-and-bar:has(.keyboard-score) {
      --board-max: min(57vw, max(5rem, calc(var(--view-h) - 8rem - var(--inset-t) - var(--inset-b))));
      display: grid; grid-template-columns: var(--board-max) minmax(0, 1fr); gap: 1.1rem;
      width: calc(100% - 1.25rem); padding-left: var(--coordinate-space);
    }
    .reading.sheet-full .keyboard-score {
      display: block; container-type: inline-size; align-self: start;
    }
    .keyboard-score > span { display: block; border-top: 1px solid var(--line); padding-top: 0.35rem; }
  }
  /* When the keyboard and large text leave no room beside the board, let
     the question, position and answer box each occupy a full line. */
  @container typing (max-width: 18rem) or (max-height: 16rem) {
    .reading.sheet-full .question-header { font-size: 0.7rem; line-height: 1.05; min-height: var(--tap); height: auto; text-wrap: balance; }
    .reading.sheet-full .board-and-bar { --board-max: min(65vw, max(48px, 100cqh - 2 * var(--tap) - var(--coordinate-space) - 1.5rem)); }
  }
  /* The score still shows the move number if the heading only fits the move. */
  @container board-tools (max-width: 24rem) {
    .count .before.long span { display: none; }
  }
  /* Large browser text can leave less room for the header than a smaller phone.
     Keep the number and both arrows in view. The button names the moment aloud. */
  @container board-tools (max-width: 19.5rem) {
    .count .before { font-size: 0.8125rem; }
    .count .before span { display: none; }
    .count small { font-size: 0.75rem; letter-spacing: -0.025em; }
    .reading .frame-head:has(.frame-tools) h1 { margin-left: 0; }
    .reading .browse .count.toggle { font-size: 0.85rem; padding-inline: 0.4rem; gap: 0.3rem; }
    .reading .browse:has(.toggle) { margin-inline: 0; }
  }
  @container board-tools (max-width: 17.5rem) {
    .reading .browse .count.toggle > span { display: none; }
    .reading .browse:has(.toggle) button:not(.toggle) { width: var(--tap); }
  }
  @container board-tools (max-width: 16.5rem) {
    .count .before, .count small span { display: none; }
    .count small { font-size: inherit; font-weight: 700; color: inherit; }
  }
  @container board-tools (max-width: 13rem) {
    .reading .browse .count.toggle { padding-inline: 0.2rem; font-size: 0.78rem; }
    .reading .frame-head:has(.frame-tools) h1 { font-size: 0.875rem; }
  }
  @container board-tools (max-width: 10rem) {
    .reading .frame-head:has(.frame-tools) h1 { font-size: 0.8rem; }
    .reading.sheet-full .frame-head:has(.frame-tools) h1 { font-size: 0.625rem; }
    .reading.sheet-full .frame-tools :global(button) { padding-inline: 0; }
  }
  @container (max-width: 16rem) {
    .current .actions button { font-size: 0.825rem; }
    .current .actions :global(svg) { display: none; }
  }
  @container (max-width: 13rem) {
    .compact .moment.current :global(table) { display: none; }
    .current .actions button { font-size: 0.75rem; padding-inline: 0.1rem; }
  }
  @media (min-width: 540px) and (max-height: 559px) {
    .review.reading.sideways { --board-pad: min(0.75rem, 12px); --coordinate-space: min(1.25rem, 24px); }
    .reading.sideways .board-layout { gap: min(0.75rem, 12px); padding-top: min(0.45rem, 7px); }
    .reading.sideways .side.panel { --panel-pad: min(0.75rem, 12px); }
    .reading .board-and-bar { width: 100%; }
    .reading .frame-head .compact-summary { display: none; }
    .reading .browse .count { order: -1; font-size: 0.925rem; margin-right: 0.5rem; }
    .reading .browse .count span { font-weight: 500; }
  }
  @container (max-width: 16rem) {
    .review.reading .side.panel > :global(.coach) { padding: 4px 6px; }
    .reading .side.panel :global(.thumb-row), .reading .side.panel :global(.thumb-row form) { gap: 4px; }
    .reading .side.panel :global(.thumb-row input),
    .reading .side.panel :global(.thumb-row form button) { font-size: 0.75rem; padding: 0 6px; }
  }
  /* The Coach is already beside the board. If that leaves less than five
     button rows, keep the move comparison and the choice within reach. */
  @container notes (min-height: 14.75rem) {
    .sideways:not(.reading-note) .current .actions { margin-bottom: 1.125rem; }
  }
  @container notes (max-height: 14.75rem) {
    .sideways .moment.current :global(table) { display: none; }
  }
  @container notes (max-height: 9rem) {
    .sideways .current .actions { margin-bottom: 4px; }
    .sideways .current .actions button { padding-block: 0; }
  }
</style>
