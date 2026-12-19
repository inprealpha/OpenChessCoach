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
  import { moveLabel, otherSide, playUci, SIDE_NAMES, turnOf, type Side } from '@chess-coach/shared/chess';
  import { REVIEW_REFLECTIONS } from '@chess-coach/shared/coach/types';
  import type { MoveGrade } from '@chess-coach/shared/grader';
  import { checkMoveOrder, moveOrderCandidates, type MoveOrder as Order } from '@chess-coach/shared/move-order';
  import { scoreAfterCandidate, scoreAfterPly } from '@chess-coach/shared/position-score';
  import { winningChancesFor, type WinningChances } from '@chess-coach/shared/winning-chances';
  import { overviewSegments } from '@chess-coach/shared/overview';
  import { sideOf } from '@chess-coach/shared/pgn';
  import type { GameDetail, GameSummary, KeyMoment, OverviewMove, Review } from '@chess-coach/shared/protocol';
  import TestPlan from './TestPlan.svelte';
  import Scoresheet from '../score/Scoresheet.svelte';
  import ReviewReturn from '../components/ReviewReturn.svelte';
  import { planAction, type PlanPage } from '../lib/plan-visit.svelte.ts';
  import { Visit } from '../lib/visit.svelte.ts';
  import { planStart } from '../lib/plan.ts';
  import Board from '../components/Board.svelte';
  import CoachPanel from '../components/CoachPanel.svelte';
  import FlipButton from '../components/FlipButton.svelte';
  import GradeBadge from '../components/GradeBadge.svelte';
  import MoveList from '../components/MoveList.svelte';
  import SheetHandle from '../components/SheetHandle.svelte';
  import SheetStrip from '../components/SheetStrip.svelte';
  import StepButtons from '../components/StepButtons.svelte';
  import SwitchSides from '../components/SwitchSides.svelte';
  import ThreatButton from '../components/ThreatButton.svelte';
  import VariationBar from '../components/VariationBar.svelte';
  import PanelTabs from '../components/PanelTabs.svelte';
  import WinningChancesBar from '../components/WinningChancesBar.svelte';
  import WinningChancesGraph from '../components/WinningChancesGraph.svelte';
  import MoveOrder from './MoveOrder.svelte';
  import { api, ApiError } from '../lib/api.svelte.ts';
  import { coachArrows, reviewArrows, threatArrows } from '../lib/arrows.ts';
  import { CoachThread } from '../lib/coach.svelte.ts';
  import { threatOnDesktop } from '../lib/engine/engine.svelte.ts';
  import { Line } from '../lib/game.svelte.ts';
  import { drawExplanation } from '@chess-coach/shared/analysis';
  import { forgetReview, keepReview, keptReviews } from '../lib/kept-review.ts';
  import { keptGames } from '../lib/kept-games.ts';
  import { desktopBack, droppedConnection, runningReview, startReview, type ReviewRun } from '../lib/review-runs.svelte.ts';
  import { router } from '../lib/router.svelte.ts';
  import { threatSetting, ThreatView } from '../lib/threat.svelte.ts';
  import { reveal } from '../lib/reveal.ts';
  import { choiceOf, foldFromNextVisit, foldOpen, rememberChoice, renameFold } from '../lib/folds.ts';
  import { gradeMark } from '../lib/grades.ts';
  import { askAbout } from '../lib/ask.ts';
  import { narrow } from '../lib/narrow.svelte.ts';
  import { titleFrom } from '../lib/page-title.svelte.ts';
  import { AutoReply } from '../score/auto-reply.svelte.ts';
  import { stepLine, Variation, type Step } from '../lib/variation.svelte.ts';
  import { profile } from '../lib/profile.svelte.ts';
  import { sheet } from '../lib/sheet.svelte.ts';
  import type { SameMove as Comparison } from '@chess-coach/shared/same-move';
  import SameMove from './SameMove.svelte';
  import FindSameMove from '../components/FindSameMove.svelte';
  import TestMyReasoning from '../reasoning/TestMyReasoning.svelte';
  import type { PracticeQuestion } from '@chess-coach/shared/coach/types';
  import Icon from '../score/Icon.svelte';
  import { label as questionLabel, matchInGame, questionsFor, type Choice, type Prompt } from '../reasoning/positions.ts';

  type Tab = 'moments' | 'moves' | 'overview';

  let { gameId, onutility, paused }: { gameId: number; onutility: (e: MouseEvent, from?: Visit<unknown>) => void; paused: boolean } = $props();

  let game = $state<GameDetail | null>(null);
  let board = $state<ReturnType<typeof Board>>();
  /** The game as this device kept it, shown while the desktop can't be reached. */
  let kept = $state<GameSummary | null>(null);
  let review = $state<Review | null>(null);
  /** The Review being made, which goes on if the Player leaves this screen. */
  let run = $state<ReviewRun | null>(null);
  let phase = $state<'loading' | 'ready' | 'running' | 'done'>('loading');
  let practiseFirst = $state(false);
  type Page = PlanPage | { kind: 'reason'; choice: Choice; initial?: Prompt } | { kind: 'notes' | 'order' | 'switch' | 'why' } | { kind: 'same'; found: Comparison | 'example' };
  const visits = new Visit<Page>('visit');
  const questionStep = new Visit<boolean>('question');
  const page = $derived(visits.shown);
  const reasoning = $derived(page?.kind === 'reason' ? page : undefined);
  const planning = $derived(page?.kind === 'plan' ? page : undefined);
  const comparison = $derived(page?.kind === 'same' ? page.found : undefined);
  const showOrder = $derived(page?.kind === 'order');
  let desk = $state<ReturnType<typeof Scoresheet>>();
  let blindPractice = $state(false);
  const practising = $derived(blindPractice || page?.kind === 'switch');
  const preparingPractice = $derived(practiseFirst && phase === 'ready');
  // The move after each key moment holds the opponent's Engine lines. Skip forced replies.
  const defences = $derived(review?.moments.filter((m) => (review?.moves[m.ply]?.candidates.length ?? 0) > 1) ?? []);
  // Search only on request. Keep the result with this Review, including a search that found nothing.
  let order = $state.raw<Order | 'checking' | 'none' | 'failed'>();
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
  const line = new Line();
  const coach = new CoachThread();
  // Two presentations of this same Review. Changing between them preserves
  // the game, analysis, draft question and open variation.
  // Older or partial Reviews may end before the recorded game. Keep every
  // move reachable through Review notes when a score row would be missing.
  const complete = $derived(!!game && !!review && review.moves.length === game.moves.length);
  const score = $derived(router.route.query.view === 'score' && page?.kind !== 'notes' && !practising && complete);
  let beforeMove = $state(false);
  const drafts = $state<Record<string, string>>({});
  let panel = $state<HTMLElement>();
  // Keep drafts, orientation, line and the position being read with the game.
  let scrollTop = 0;
  let pulledUp = false;
  let previous: Page | undefined;
  let opener = '';
  let detailsOpen = $state(false);
  // The same move can be revisited after the whole Scoresheet has unmounted.
  // Keep only its reading position, for the lifetime of this Review.
  let bookmark = $state({ ply: 0, top: 0, open: false, pawns: false });
  $effect.pre(() => {
    if (bookmark.ply !== line.cursor) bookmark = { ply: line.cursor, top: 0, open: false, pawns: bookmark.pawns };
  });
  let branchOpen = $state(false);

  function visit(next: Page, focus = ''): void {
    if (!page) {
      scrollTop = panel?.scrollTop ?? 0;
      pulledUp = sheet.full;
      opener = focus;
    }
    // Reloading or sharing a notes link should still open the notes.
    if (questionStep.shown) {
      // A question already occupies one step above the board on a phone.
      visits.takeOver(questionStep, next);
      return;
    }
    visits.open(next, next.kind === 'notes' ? `#/review/${gameId}` : undefined);
  }

  function backToReview(): void {
    if (page) visits.close();
    else if (complete) {
      // A bookmarked full move list has no parent history entry.
      sheet.full = false;
      router.replace(`review/${gameId}?view=score`);
    }
  }

  async function restorePlace(): Promise<void> {
    if (score) {
      sheet.full = false;
      await tick();
      desk?.restoreFocus(opener);
      return;
    }
    await tick();
    sheet.full = pulledUp;
    await tick();
    panel?.scrollTo(0, scrollTop);
    // In the move list, questions sit beside the scrolling panel.
    if (opener) panel?.closest('.review')?.querySelector<HTMLElement>(opener)?.focus({ preventScroll: true });
  }

  $effect(() => {
    if (paused) return;
    const left = previous;
    previous = page;
    if (!left || page) return;
    // The browser gesture and the in-app button arrive through the same path.
    untrack(() => {
      if (left.kind === 'switch' && variation.active) backToGame();
      void restorePlace();
    });
  });

  /** The Player's own moves from a position of the game, graded by the browser's Engine; the game's line never changes. */
  const ordinary = new Variation();
  const trials = new Visit<Variation>('line', true);
  const currentLine = $derived(trials.shown ?? ordinary);
  let peek = $state.raw<{ owner: Variation; game: Variation }>();
  const recorded = $derived(peek?.owner === currentLine && currentLine.active ? peek.game : undefined);
  const variation = $derived(recorded ?? currentLine);
  const opponent = new AutoReply();

  // A return gesture must be as safe as the visible button, including
  // when the worker finishes while the question or another tool is open.
  let trialOpener = '';
  let inTrial = false;
  $effect(() => {
    const wasHere = inTrial;
    inTrial = !!trials.shown;
    if (wasHere && !inTrial) untrack(() => {
      opponent.stop();
      leavePosition();
      tab = tabBeforeVariation;
      if (trialOpener) void tick().then(() => desk?.restoreFocus(trialOpener));
    });
  });

  let replyStep = '';
  $effect(() => {
    if (opponent.waiting && replyStep !== router.step) opponent.stop();
  });
  onDestroy(() => opponent.stop());

  const grades = $derived((review?.moves ?? []).map((g) => g.grade as MoveGrade | undefined));
  titleFrom(() => paused ? null : reasoning ? 'Test my reasoning' : planning ? 'Test a plan' : showOrder ? 'Move order · Review' : comparison ? 'Would you still play it? · Review' : game && `Review: ${game.white} vs ${game.black}`);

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

  let cached = $state(false);
  let early = $state<Review | null>(null);

  /** Use the side and result that were current when this exact Review was read.
   * Never reset the board or the draft when only the explanations changed. */
  function showReview(saved: Review, initial: boolean, fromCache = false): void {
    if (!game || saved.gameId !== game.id) return;
    const sideChanged = game.playerSide !== saved.playerSide;
    game = {
      ...game, playerSide: saved.playerSide, result: saved.result, hasReview: true,
      opponent: saved.playerSide === 'white' ? game.black : game.white,
    };
    review = saved;
    cached = fromCache;
    phase = 'done';
    if (!fromCache) void keepReview($state.snapshot(game), saved);
    if (sideChanged) {
      flipped = false;
      open = null;
      if (tab === 'overview' && !saved.overview) tab = 'moments';
    }
    if (!initial || variation.active) return;
    const target = Number(router.route.query.ply);
    if (score && Number.isInteger(target) && target > 0 && target <= saved.moves.length) {
      select(target, true);
      if (router.route.query.try === '1') trialMove();
    } else if (practiseFirst && defences.length) blindPractice = true;
    else if (score || run) {
      // Keep the sample walkthrough on its bishop sacrifice at both Engine depths.
      const example = game.source === 'sample' && saved.moments.find(m => m.san === 'Bxf7+');
      const first = example || saved.moments[0];
      if (first) jump(first);
    }
  }

  function prepare(detail: GameDetail): void {
    game = detail;
    const id = game.id;
    renameFold(`review-overview-${id}`, seenKey(id));
    overviewNew = foldOpen(seenKey(id), true);
    line.reset(game.startFen, game.moves);
    line.goTo(0);
    practiseFirst = choiceOf(`review-first-${id}`, ['practice', 'review'], 'review') === 'practice';
  }

  async function load(id: number): Promise<void> {
    phase = 'loading';
    error = '';
    game = null;
    kept = null;
    run = null;
    review = null;
    cached = false;
    early = null;
    while (id === gameId && !disposed) {
      try {
        if (!game && api.state !== 'online') {
          const offline = (await keptReviews()).find(item => item.game.id === id);
          if (disposed || id !== gameId) return;
          if (offline) {
            prepare(offline.game);
            showReview(offline.review, true, true);
          } else kept = (await keptGames())?.games.find((g) => g.id === id) ?? null;
        }
        await api.whenOnline();
        if (disposed || id !== gameId) return;
        const detail = await api.request('games.get', { gameId: id });
        const reply = await api.request('review.get', { gameId: id });
        if (disposed || id !== gameId) return;
        const resume = cached && game?.playerSide === detail.playerSide;
        if (cached && (!resume || !reply.review)) {
          // showReview replaces a corrected copy in one write. Deleting it first
          // can race that write and leave no copy for the next offline visit.
          if (!reply.review) void forgetReview(id);
          variation.leave();
          flipped = false;
          open = null;
          tab = 'moments';
          blindPractice = false;
        }
        if (!resume) prepare(detail);
        else game = detail;
        cached = false;
        if (reply.review) showReview(reply.review, !resume);
        else {
          review = null;
          phase = 'ready';
        }
        // An already-saved set of grades can still be waiting on the Coach.
        const running = runningReview(id) ?? (reply.beingMade ? startReview(id, line.moves.length) : undefined);
        if (running) void follow(running);
        return;
      } catch (err) {
        if (droppedConnection(err)) {
          await desktopBack();
          continue;
        }
        if (err instanceof ApiError && err.code === 'not-found') {
          void forgetReview(id);
          game = null;
          review = null;
          cached = false;
        }
        error = err instanceof ApiError ? err.message : 'This game couldn’t be loaded.';
        return;
      }
    }
  }

  // Offer the complete, saved Engine result while commentary is still running.
  // The first validated part starts only after the desktop transaction commits.
  $effect(() => {
    const active = run;
    if (!active || active.phase !== 'explaining' || review || early || !game) return;
    const detail = $state.snapshot(game);
    void api.request('review.get', { gameId: detail.id }).then(({ review: saved }) => {
      if (active !== run || disposed || !saved) return;
      early = saved;
      if (detail.playerSide === saved.playerSide && detail.result === saved.result) void keepReview(detail, saved);
    }).catch(() => { /* The main request handles reconnection. */ });
  });

  function exploreGrades(): void {
    if (early) showReview($state.snapshot(early), !review);
  }

  function finishCommentary(): void {
    if (game && review?.commentaryPending && !run && api.coachReady) {
      void follow(startReview(game.id, game.moves.length, true));
    }
  }

  function start(): void {
    if (!game || run) return;
    rememberChoice(`review-first-${game.id}`, practiseFirst ? 'practice' : 'review');
    void follow(startReview(game.id, line.moves.length));
  }

  function finishPractice(): void {
    if (page?.kind === 'switch') visits.close();
    clearBlindPractice();
  }

  function clearBlindPractice(): void {
    if (practiseFirst) rememberChoice(`review-first-${gameId}`, 'review');
    practiseFirst = false;
    blindPractice = false;
  }

  async function findOrder(): Promise<void> {
    if (!game || !review || order === 'checking') return;
    const source = page;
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
    if (typeof order === 'object' && page === source && !disposed && !practising && !variation.active && tab === 'moments') {
      visit({ kind: 'order' }, '.check-order');
    }
  }

  /** Shows a Review being made until it is done, then opens its first key moment. */
  async function follow(r: ReviewRun): Promise<void> {
    run = r;
    error = '';
    if (!review) phase = 'running';
    try {
      const made = await r.done;
      if (run !== r) return;
      showReview(made, !review);
    } catch (err) {
      if (run !== r) return;
      error = droppedConnection(err)
        ? 'The Review stopped because your desktop couldn’t be reached. Start it again once it is back.'
        : err instanceof ApiError
          ? err.message
          : 'The Review couldn’t be finished.';
      if (early && !review) exploreGrades();
      phase = review ? 'done' : 'ready';
    } finally {
      if (run === r) {
        run = null;
        early = null;
      }
    }
  }

  /** Even the reply played in the game stays a variation: stepping on mustn't reveal the continuation. */
  function playAgainst(ply: number, uci: string): void {
    clearBlindPractice();
    flipped = false;
    goto(ply);
    leavePosition();
    tabBeforeVariation = tab;
    tab = 'moves';
    variation.play(uci, { cursor: ply, fen: line.fen });
    blindPractice = page?.kind !== 'switch';
  }

  // A reply about the position we left belongs behind Earlier, even if it
  // is still arriving. Its arrows and estimates must not follow the board.
  function leavePosition(): void {
    coach.settle(0, { includeStreaming: true });
  }

  function leaveVariation(): void {
    opponent.stop();
    peek = undefined;
    if (trials.shown) trials.close();
    else trials.forget();
    if (variation.active && page?.kind === 'switch') visits.close();
    blindPractice = false;
    variation.leave();
  }

  /** Opens a key moment's explanation on the board, or closes it when it is already open. */
  function jump(m: KeyMoment, byPlayer = false): void {
    beforeMove = false;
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
    // Reading a moment needs the height: on a phone the sheet comes up, the board a strip beside it.
    if (byPlayer) sheet.pullUp();
    void tick().then(() => revealMoment(m.ply));
  }

  /** A key moment's better move, played on the board as a variation from the position before it. */
  function tryBetter(m: KeyMoment, uci: string): void {
    // The move plays on the board, so a phone's board comes back full size to show it.
    sheet.full = false;
    if (!(momentOpen && open === m.ply) || variation.active) {
      leaveVariation();
      open = m.ply;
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
    if (tab !== to && panel) panel.scrollTop = 0;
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

  function select(ply: number, before: boolean): void {
    if (!review) return;
    if (variation.active) backToGame();
    const moment = before && review.moments.find((m) => m.ply === ply);
    if (moment) {
      if (!momentOpen || open !== ply) jump(moment);
      return;
    }
    goto(ply, before);
  }

  function notes(t: Tab, source?: string): void {
    visit({ kind: 'notes' }, source);
    pickTab(t);
    sheet.full = false;
  }

  $effect(() => {
    if (page?.kind === 'notes' && tab === 'moments' && open) revealMoment(open);
  });

  // Opening a saved line branches from BEFORE the selected move, even when
  // the board shows the resulting position. Back retains both that position
  // and the player's choice of Before or After.
  function tryLine(path: string[], nextUci?: string): void {
    const from = Math.max(0, line.cursor - 1);
    const fen = line.moves[from]?.fenBefore;
    if (!fen || variation.active) return;
    const history = { startFen: line.startFen, moves: line.moves.slice(0, from) };
    const trial = new Variation();
    for (const uci of path) {
      if (!trial.play(uci, { cursor: from, fen, history })) return;
    }
    if (!trial.active) return;
    leavePosition();
    trialOpener = 'why';
    branchOpen = false;
    trials.takeOver(visits, trial);
    tabBeforeVariation = tab;
    tab = 'moves';
    // Only a new move on the Timing board can request a reply. Play from here just restores the position.
    if (nextUci && variation === trial) trialMove(nextUci);
  }

  // Inspect a move in the Game row without overwriting Yours. Use the
  // Review's own moves and grades, keeping the trial cursor and drafts.
  function inspectGame(cursor?: number): void {
    opponent.stop();
    leavePosition();
    const from = currentLine.from;
    if (cursor === undefined || from === null || !review) {
      peek = undefined;
      return;
    }
    if (!recorded) {
      const view = new Variation();
      const history = { startFen: line.startFen, moves: line.moves.slice(0, from) };
      view.begin({ cursor: from, fen: currentLine.line.startFen, history });
      view.line.moves = line.moves.slice(from);
      view.graded = review.moves.slice(from);
      peek = { owner: currentLine, game: view };
    }
    variation.line.goTo(cursor);
  }

  // Choosing a candidate starts before the selected game move. Playing on
  // the board starts at the position in view, even for the actual game move.
  function trialMove(uci?: string, candidate = false): void {
    if (!review || !game) return;
    const start = recorded ? (recorded.from ?? 0) + recorded.line.cursor : variation.from ?? (candidate ? Math.max(0, line.cursor - 1) : shownIndex);
    const history = { startFen: line.startFen, moves: line.moves.slice(0, start) };
    const fen = variation.active ? variation.fen : history.moves.at(-1)?.fenAfter ?? line.startFen;
    const move = uci ? playUci(fen, uci) : undefined;
    if (uci && !move) return;
    if (recorded) {
      peek = undefined;
      currentLine.begin({ cursor: start, fen, history });
    }
    if (!variation.active) {
      const trial = new Variation();
      // Returning a keyboard move to its original square keeps the arrows
      // on the board. A pointer move must leave them free to step the game.
      const source = document.activeElement;
      if (!uci) trialOpener = 'trial';
      else if (source?.matches('[data-square]:focus-visible')) trialOpener = `.folio [data-square="${uci.slice(0, 2)}"]`;
      else if (source?.matches('[data-trial]:focus-visible')) trialOpener = `.folio [data-trial="${source.getAttribute('data-trial')}"]`;
      else trialOpener = '';
      trial.begin({ cursor: start, fen, history });
      trials.open(trial);
      tabBeforeVariation = tab;
      tab = 'moves';
      branchOpen = false;
      if (!move) leavePosition();
    }
    if (!move) return;
    const path = variation.line;
    // Re-entering a move advances to the existing line. Keep any reply
    // already chosen there, especially a manually composed continuation.
    const stepping = path.moves[path.cursor]?.uci === move.uci && path.cursor + 1 < path.moves.length;
    const answer = stepping ? undefined : opponent.prepare(variation, review, game.startFen, move);
    playHere(move.uci);
    if (answer) answerOnce(answer);
  }

  function askForReply(): void {
    if (!review || !game || !livePlan || !variation.active) return;
    const answer = opponent.prepare(variation, review, game.startFen);
    if (answer) answerOnce(answer);
  }

  function answerOnce(answer: Promise<string | undefined>): void {
    replyStep = router.step;
    opponent.respond(variation, answer, playHere);
  }

  function playHere(uci: string): void {
    if (!variation.active || !livePlan) return;
    if (variation.play(uci, { cursor: shownIndex, fen: boardFen })) leavePosition();
  }

  function goto(cursor: number, before = false): void {
    const from = draftKey;
    leaveVariation();
    line.goTo(cursor);
    open = null;
    beforeMove = before && line.cursor > 0;
    if (draftKey !== from) leavePosition();
  }

  /**
   * A move on the board: the game's own next move steps to it, as on Lichess; any other starts a
   * variation from the position shown, or carries on the one shown. The Coach's arrows belong to
   * the position they were drawn on.
   */
  function explore(uci: string, { keepTab = false } = {}): void {
    if (recorded) {
      // A move made in the notes must not edit the recorded Game track.
      const start = (recorded.from ?? 0) + recorded.line.cursor;
      const history = { startFen: line.startFen, moves: line.moves.slice(0, start) };
      currentLine.begin({ cursor: start, fen: recorded.fen, history });
      peek = undefined;
    }
    const to = variation.gameStep(uci, line.moves, shownIndex);
    if (to !== null) {
      // Playing the moment's own move closes it and replaces the board below. A keyboard move
      // should still leave focus on its destination so the next arrow stays on the board.
      const restore = momentFen && document.activeElement?.matches('[data-square]:focus-visible');
      if (variation.active) backToGame();
      goto(to);
      if (restore) void tick().then(() => board?.focusSquare(uci.slice(2, 4)));
    } else {
      const starting = !variation.active;
      const history = { startFen: line.startFen, moves: line.moves.slice(0, shownIndex) };
      if (!variation.play(uci, { cursor: shownIndex, fen: boardFen, history })) return;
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
    opponent.stop();
    const before = variation.line.cursor;
    if (typeof to === 'number') variation.line.goTo(to);
    else stepLine(variation.line, to);
    if (variation.line.cursor !== before) leavePosition();
  }

  /** Drops the variation: the board shows the game where the Player left it, an open key moment too. */
  function backToGame(): void {
    if (trials.shown) {
      opponent.stop();
      trials.close();
    } else leaveVariation();
    leavePosition();
    tab = tabBeforeVariation;
    // The key moment the variation started from comes back into view.
    const at = open;
    if (at !== null) void tick().then(() => revealMoment(at));
  }

  /** Opening either questions or More moves brings the choices into reach on a short phone. */
  async function revealQuestions(list: HTMLDetailsElement): Promise<void> {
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

  // Changing or unlinking the account can't make a friend's saved Review the Player's own.
  // An older desktop may omit counted. Require a positive record and check the current side too.
  const reviewingOwnSide = $derived.by(() => {
    if (!game || game.source === 'sample' || review?.counted !== true || !profile.profile) return false;
    const account = profile.profile.ratingSource;
    if (!account || game.source !== account.site) return true;
    return sideOf({ White: game.white, Black: game.black }, account.username) === game.playerSide;
  });

  // A replay can show exactly the move the Player wanted to understand.
  // Require the entire recorded prefix, never just the same final square.
  // After the recorded reply keep the question on the Player's decision.
  const decision = $derived.by(() => {
    if (!game || !review || practising) return;
    let ply = line.cursor;
    if (variation.active) {
      const from = variation.from;
      const path = variation.line;
      if (from === null || !path.cursor) return;
      for (let i = 0; i < path.cursor; i++) {
        const made = path.moves[i], recorded = review.moves[from + i];
        if (!made || !recorded || made.uci !== recorded.uci || made.fenAfter !== recorded.fenAfter) return;
      }
      ply = from + path.cursor;
      if (review.moves[ply - 1]?.side !== game.playerSide && path.cursor > 1) ply--;
    }
    if (review.moves[ply - 1]?.side === game.playerSide) return ply;
  });

  // Practice can ask about the game already open. It gets one position, never
  // a copy of the game history. A sample or a known opponent is not a source.
  export function findInGame(question: PracticeQuestion) {
    if (!game || !review || !complete || !reviewingOwnSide || practising || (variation.active && !decision)) return;
    const match = matchInGame(review.moves, game.playerSide, question, decision ?? line.cursor);
    if (match && (!variation.active || match.ply === decision)) return { ...match, opening: game.opening || 'This game' };
  }

  const questions = $derived(decision && game && review && (reviewingOwnSide || game.source === 'sample')
    ? questionsFor(review.moves, decision, variation.active ? undefined : coach.suggestion) : undefined);

  // The Player can explicitly choose a claim without prior history or a
  // Coach. Never turn a proposed claim into a saved belief by default.
  export function currentDecision() {
    const move = decision && review?.moves[decision - 1];
    if (!move || !complete || !game || !questions?.prompts.length) return;
    return {
      opening: game.opening || 'This game', san: move.san, fen: move.fenBefore,
      choice: questions, side: game.playerSide,
    };
  }

  function practise(initial?: Prompt, source = '.test-question'): void {
    if (!questions?.prompts.length) return;
    visit({ kind: 'reason', choice: questions, initial }, questionStep.shown ? '.folio .ask' : source);
  }

  async function skipQuestion() {
    coach.suggestion = undefined;
    await tick();
    document.querySelector<HTMLElement>('.review .test-question, .folio .ask-panel input')?.focus({ preventScroll: true });
  }

  async function why(question: string, typed = false): Promise<void> {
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
        ...(typed && question && questions && !REVIEW_REFLECTIONS.includes(question) ? { typedQuestion: true } : {}),
      },
      question || `Why ${move.san}?`,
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
  const threats = new ThreatView(threatOnDesktop, 'analysis');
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
  const momentArrows = $derived(openMoment && !openMoment.explanation
    ? reviewArrows(review?.moves[openMoment.ply - 1])
    : coachArrows(openMoment?.arrows ?? [], line.moves[line.cursor - 1]?.uci));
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
  const momentFen = $derived(openMoment?.fenBefore ?? (beforeMove ? line.lastMove?.fenBefore : null));
  /** An open key moment shows the position before its move; any other cursor, the position after it. */
  const shownIndex = $derived(momentFen ? line.cursor - 1 : line.cursor);
  // The same move can follow different replies. Keep each question with
  // its exact path, including the distinction between Before and After.
  const draftKey = $derived(variation.active
    ? `line ${variation.from} ${variation.line.sansUntilCursor().join(' ')}`
    : `${momentFen ? 'before' : 'after'} ${line.cursor}`);
  const restoreDraft = $derived.by(() => {
    const key = draftKey;
    return (text: string) => {
      if (!drafts[key]) drafts[key] = text;
    };
  });
  const livePlan = $derived(planStart(line, variation, shownIndex));
  const plan = $derived(planAction(livePlan, p => visit(p, score ? '' : '.tabs button:not([role="tab"])')));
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
    threats.follow(!paused && (!practising || variation.active) && !preparingPractice && threatSetting.on ? boardFen : null);
  });
</script>
{#snippet pendingNotice()}
  {#if review && (review.commentaryPending || cached || api.state === 'offline')}
    <div class="pending-review" role="status">
      {#if cached || api.state === 'offline'}
        <span>Offline copy · Grades saved</span>
      {:else if run}
        <span>Grades saved · Coach working…</span>
      {:else if api.coach.provider === 'off'}
        <span>Grades saved · Engine only</span>
      {:else if api.coachReady}
        <span>Grades saved</span>
        <button class="link" type="button" onclick={finishCommentary}>Finish explanations</button>
      {:else}
        <span>Grades saved · Explanations pending</span>
        <a href="#/settings" onclick={onutility}>Settings</a>
      {/if}
    </div>
  {/if}
{/snippet}

{#snippet offerQuestion()}
  {#if questions?.suggested}
    {@const suggested = questions.suggested}
    <div class="suggested" class:in-score={score} role="group" aria-label="Coach’s question">
      <button class="test-question" onclick={() => practise(suggested, '.suggested .test-question')}>
        <span><small>{score ? 'Try it on the board' : 'Coach’s question'}</small>{questionLabel(suggested.question)}</span>
        {#if score}<Icon name="right" size={17} />{/if}
      </button>
      <button class="skip" onclick={skipQuestion}>Skip</button>
    </div>
  {:else}
    <button class="test-question" onclick={() => practise()}>Test my reasoning</button>
  {/if}
{/snippet}

{#if paused}
  <!-- App renders the selected utility. The board and shortcuts unmount. -->
{:else if reasoning}
  <TestMyReasoning choice={reasoning.choice} initial={reasoning.initial} onback={backToReview} onutility={e => onutility(e, visits)} />
{:else if planning}
  <TestPlan start={planning.start} draft={planning.draft} back="Review" onback={backToReview} />
{:else if showOrder}
  <MoveOrder fromReview={typeof order === 'object' ? order : undefined} onback={backToReview} />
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
{:else if score && game && review}
  <Scoresheet bind:this={desk} pending={pendingNotice} {reviewingOwnSide} {game} {review} {line} {variation} {orientation} {boardFen} {shownIndex}
    stored={recorded ? currentLine : undefined} oninspect={inspectGame}
    onpick={select} onstep={step} ongoto={showVariationMove} ontry={tryLine} onmove={trialMove} oninsert={playHere} onreply={askForReply} {opponent} onreturn={backToGame}
    {onutility} onnotes={notes} onflip={() => flipped = !flipped} onskip={defences.length && !variation.active ? () => visit({ kind: 'switch' }) : undefined}
    onplan={plan?.run} comparing={page?.kind === 'why'} oncompare={() => visit({ kind: 'why' }, 'why')} onclose={backToReview}
    bind:bookmark bind:expanded={detailsOpen} bind:lineExpanded={branchOpen}
    {coach} {questionStep} onreason={questions?.prompts.length ? (source) => practise(undefined, source) : undefined}
    replayed={!!(variation.active && decision && decision === (variation.from ?? 0) + variation.line.cursor)}
  >
    {#snippet diagram(answers, onwarning, onplay)}
      {#key momentFen}
        <Board bind:this={board} fen={boardFen} {orientation} movable={livePlan && !opponent.waiting ? 'both' : 'none'}
          refusal={opponent.waiting ? 'Turn off Auto reply to move for both sides.' : undefined}
          lastMove={shownLast ? { from: shownLast.uci.slice(0, 2), to: shownLast.uci.slice(2, 4) } : undefined}
          arrows={coach.arrows.length ? shownArrows : momentFen && !variation.active ? reviewArrows(review?.moves[line.cursor - 1]) : answers}
          highlights={coach.highlights} gradeMark={variation.active ? opponent.isReply(variation.line.lastMove) ? undefined : mark : momentFen ? undefined : mark}
          label="Review board" {onwarning} onmove={onplay} />
      {/key}
    {/snippet}
    {#snippet conversation()}
      <CoachPanel thread={coach} closedPlaceholder="Choose a move" onsettings={e => onutility(e, questionStep.shown ? questionStep : undefined)}
        bind:question={() => drafts[draftKey] ?? '', (text) => (drafts[draftKey] = text)}
        onrestore={restoreDraft}
        onwhy={q => why(q, true)} actions={questions?.suggested ? offerQuestion : undefined}
        placeholder={askAbout(askedMove, narrow.on)}
        closed={askedMove || variation.active ? undefined : 'Choose a move to ask why about it'} />
    {/snippet}
  </Scoresheet>
{:else}

<section class="screen board-screen review" class:sheet-full={sheet.shown}>
  <header class="frame-head">
    {#if complete}
      <ReviewReturn onback={practising ? finishPractice : backToReview} />
      <h1>{practising ? 'Switch sides' : tab === 'overview' ? 'Game summary' : tab === 'moves' ? 'Full move list' : 'Review notes'}</h1>
    {:else}
      <h1>Review</h1>
    {/if}
    {#if game}
      <p class="head-line" data-testid="review-summary">
        {#if complete}
          <!-- This header replaces the app header. Keep its live connection status,
               with the move stamp taking this line back when the desktop returns. -->
          <span role="status" aria-label="Connection" class="connection" class:visually-hidden={api.state === 'online'}
            >{api.state === 'online' ? 'Desktop connected' : api.state === 'offline' ? 'Desktop offline' : 'Connecting…'}</span>
        {/if}
        <span class="game-name">{summaryOf(game)}</span>
        {#if complete && line.lastMove && !variation.active}
          <span class="at">{line.cursor > shownIndex ? 'Before' : 'After'} {moveLabel(line.lastMove.fenBefore, line.lastMove.san)} · {SIDE_NAMES[turnOf(boardFen)]} to play</span>
        {:else if beforeMove && line.lastMove && !variation.active} · Before {moveLabel(line.lastMove.fenBefore, line.lastMove.san)}{/if}
      </p>{:else if kept}<p class="head-line">{summaryOf(kept)}</p>{/if}
    {#if game}
      <div class="frame-tools">
        {#if !preparingPractice}
          {#if variation.active}<VariationBar place="header" back="Back to the game" onback={backToGame} />{/if}
          <ThreatButton view={threats} />
        {/if}
        <FlipButton onflip={() => (flipped = !flipped)} />
      </div>
    {/if}
  </header>
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  {#if game}
    <div class="board-layout">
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
        {#if review && !narrow.on && !variation.active}
          <WinningChancesGraph moves={review.moves} cursor={variation.from ?? shownIndex} ongoto={goto} compact />
        {/if}
      </div>
      <div class="side panel">
        <SheetHandle />
        {#if variation.active}<VariationBar place="panel" back="Back to the game" onback={backToGame} />{/if}
        <div class="panel-body" bind:this={panel} {@attach sheet.gestures}>
          {#if phase === 'ready'}
            <div class="card start">
              <label class="practice">
                <input type="checkbox" bind:checked={practiseFirst} onchange={(e) => { if (e.currentTarget.checked && variation.active) backToGame(); }} />
                Switch sides first
              </label>
              <button type="button" onclick={start} disabled={api.state !== 'online'}>Start the Review</button>
              <p class="muted small intro">{api.coachReady
                ? 'Your Coach will explain key moments.'
                : 'Your desktop grades every move.'}</p>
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
              {#if early}<button type="button" class="secondary" onclick={exploreGrades}>Explore saved grades</button>{/if}
              {#if run.overview}<p class="stream" data-testid="overview-stream">{run.overview}</p>{/if}
              {#each run.streaming as text, i (i)}{#if text}<p class="stream">{text}</p>{/if}{/each}
            </div>
          {/if}

          {#if game.source === 'sample'}<p class="muted small" role="note">A sample game: it doesn’t count towards your Player Profile.</p>{/if}
          {#if review}
            {@render pendingNotice()}
            {@const tabs = (overview ? ['moments', 'moves', 'overview'] : ['moments', 'moves']) as Tab[]}
            {@const names = { moments: 'Moments', moves: 'Moves', overview: 'Overview' }}
            <PanelTabs
              label="Review"
              action={practising ? undefined : plan}
              current={tab}
              onpick={pickTab}
              tabs={tabs.map((t) => ({ id: t, name: names[t], ...(t === 'overview' && overviewNew ? { label: 'Overview, not read yet', dot: true } : {}) }))}
            />
            <div id="panel-moments" role="tabpanel" aria-labelledby="tab-moments" hidden={tab !== 'moments'} class="tab-panel rows">
              <section aria-label="Key moments">
                <h2 class="visually-hidden">Key moments</h2>
                {#if !variation.active && (defences.length || reviewingOwnSide)}
                  <div class="practice">
                    {#if defences.length}
                      <button type="button" class="secondary switch" onclick={() => visit({ kind: 'switch' }, '.switch')} title="Find your opponent’s best reply">Switch sides</button>
                      {#if !reviewingOwnSide}<span class="muted small">Find your opponent’s best reply.</span>{/if}
                    {/if}
                    {#if reviewingOwnSide}
                      {#if order === 'checking'}
                        <span class="muted small" role="status">The Engine is checking move orders…</span>
                      {:else if order !== 'none'}
                        <button type="button" class="secondary check-order" onclick={findOrder}>Check move order</button>
                      {/if}
                    {/if}
                    {#if reviewingOwnSide && order !== 'checking' && tab === 'moments'}
                      {#key `${boardFen} ${open}`}
                        <FindSameMove moves={review.moves} side={game.playerSide} onfound={(found) => visit({ kind: 'same', found }, '.find-same-move')} />
                      {/key}
                    {/if}
                  </div>

                  {#if reviewingOwnSide && (order === 'none' || order === 'failed')}
                    <p class="muted small" role="status">
                      {#if order === 'none'}
                        No clear example found in your moves. We looked for two orders that reach the same position but let your opponent interrupt one of them.
                      {:else}
                        The Engine couldn’t check this game. Try again when your desktop is connected.
                      {/if}
                      <button type="button" class="link sample" onclick={() => visit({ kind: 'order' }, '.sample')}>Try an example from Learn</button>
                    </p>
                  {/if}
                {/if}
                {#if practiseFirst && !defences.length}
                  <p class="muted small">No key moment has two replies to compare.</p>
                {/if}
                {#if review.moments.length === 0}
                  <p class="muted none">{noMoments(game)}</p>
                {/if}
                <ol class="moments">
                  {#each review.moments as m (m.ply)}
                    {@const reply = review.moves[m.ply]?.candidates[0]}
                    {@const chances = chancesOf(m)}
                    {@const label = moveLabel(m.fenBefore, m.san)}
                    {@const isOpen = openMoment?.ply === m.ply}
                    <li class="moment" class:active={line.cursor === m.ply} class:expanded={isOpen} data-ply={m.ply}>
                      <button type="button" class="row" onclick={() => jump(m, true)} aria-pressed={isOpen} aria-expanded={isOpen} aria-label={`Show moment: move ${label}, ${m.grade}`}>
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
                        <div class="detail">
                          {#if tried?.ply === m.ply}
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
                          {#if openMoment?.ply === m.ply && !variation.active}
                            {#if questions?.prompts.length && !questions.suggested}
                              <button class="test-question" onclick={() => practise()}>Test my reasoning</button>
                            {/if}
                            {#if reviewingOwnSide}
                              <details class="reflection" ontoggle={(e) => revealQuestions(e.currentTarget)}>
                                <summary>Ask about this move</summary>
                                {#each REVIEW_REFLECTIONS as question (question)}
                                  <button type="button" class="secondary" disabled={!api.coachReady || coach.busy}
                                    onclick={() => why(question)}>{question}</button>
                                {/each}
                              </details>
                            {/if}
                          {/if}
                          <p class="explanation">{m.explanation || drawExplanation(review.moves, m.ply) || (reply
                            ? `After ${m.san}, ${SIDE_NAMES[otherSide(game.playerSide)]} can play ${reply.san}. Try the other move and compare the replies.`
                            : 'Try another move here and compare the two positions.')}</p>
                          {#if m.betterOptions.length}
                            {@const [best, ...others] = m.betterOptions}
                            {@const option = (o: (typeof m.betterOptions)[number]) => {
                              const c = chances?.options.get(o.uci);
                              return c ? `${o.san} ${c.short}${evals ? ` (${c.evaluation})` : ''}` : `${o.san} (${o.score})`;
                            }}
                            <div class="better small">
                              <span class="muted">Better</span>
                              <!-- The fix, on the board: a variation from the position before the move. -->
                              <button type="button" class="secondary try" onclick={() => tryBetter(m, best!.uci)} >Try {option(best!)}</button>
                              {#if others.length}
                                <details class="more" ontoggle={(e) => revealQuestions(e.currentTarget)}>
                                  <summary>More moves</summary>
                                  <div class="options">
                                    {#each others as other (other.uci)}
                                      <button type="button" class="secondary try" onclick={() => tryBetter(m, other.uci)}>Try {option(other)}</button>
                                    {/each}
                                  </div>
                                </details>
                              {/if}
                            </div>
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
              </section>
            </div>
            <div id="panel-moves" role="tabpanel" aria-labelledby="tab-moves" hidden={tab !== 'moves'} class="tab-panel">
              {#if narrow.on && !practising}
                <WinningChancesGraph moves={review.moves} cursor={variation.from ?? shownIndex} ongoto={goto} />
              {/if}
              <!-- Drawn when shown, so it opens scrolled to the current move. -->
              {#if tab === 'moves'}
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
        </div>
        {#if !preparingPractice}
        <CoachPanel
          onsettings={onutility}
          thread={coach}
          bind:question={() => drafts[draftKey] ?? '', (text) => (drafts[draftKey] = text)}
          onrestore={restoreDraft}
          closedPlaceholder="Select a move"
          onwhy={q => why(q, true)}
          actions={questions?.prompts.length && (questions.suggested || tab !== 'moments' || !openMoment) ? offerQuestion : undefined}
          placeholder={askedMove ? askAbout(askedMove, narrow.on) : 'Ask why about this move'}
          closed={askedMove ? undefined : narrow.on ? 'Choose a move' : 'Step to a move to ask why about it'}
        >
          {#snippet steps(part: 'back' | 'on')}
            <!-- Steps from the position on the board: an open key moment shows the one before its move. -->
            <StepButtons only={part} onfirst={() => step('first')} onprevious={() => step('previous')} onnext={() => step('next')} onlast={() => step('last')} />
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
  .connection { color: var(--accent); font-weight: 600; margin-right: 0.6rem; }
  /* The move and the turn explain the position on the board. A long opening
     or opponent name should be the only part to give way. */
  @media (min-width: 821px) {
    .head-line:has(.at) { display: flex; align-items: baseline; gap: 0.8rem; }
    .game-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
    .at { flex: none; color: var(--text); font-weight: 600; }
  }
  @media (max-width: 820px) {
    .connection { margin-right: 0; }
    .connection:not(.visually-hidden) ~ span, .head-line:has(.at) .game-name { display: none; }
  }
  .review { --under-board: 9.75rem; --phone-reserve: 16rem; }
  .review:has(.start) { --phone-reserve: 16.75rem; }
  .review:has(.start):has(:global(.coach .reason)) { --phone-reserve: 24rem; }
  .review:has(:global(.tabs)) { --phone-reserve: 18rem; }
  /* The optional question is one extra row above Ask. With the sheet up,
     allow a long Coach exchange to scroll without pushing Ask off a short
     phone. Keep room for the handle and tabs above it. */
  .review:has(:global(.coach .test-question)) { --phone-reserve: 21.5rem; }
  .review :global(.coach.unavailable > .actions) { opacity: 1; filter: none; }
  @media (max-width: 820px) and (min-height: 560px) {
    .review.sheet-full :global(.coach:has(.actions)) { max-height: calc(100% - 4.5rem); }
  }
  .tab-panel { display: flex; flex-direction: column; gap: 0.6rem; }
  .tab-panel[hidden] { display: none; }
  .tab-panel.rows { gap: 0; }
  /* One line per key moment, ruled off from the next: the move, its Move Grade and what changed. */
  .moments { list-style: none; padding: 0; margin: 0 calc(-1 * var(--panel-pad)); display: flex; flex-direction: column; }
  .moment { border-bottom: 1px solid var(--line); }
  .moment.active { box-shadow: inset 3px 0 0 var(--accent); }
  .moment.expanded { background: color-mix(in srgb, var(--accent) 7%, var(--panel)); }
  .row {
    width: 100%; display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap;
    background: none; color: inherit; text-align: left; border-radius: 0;
    padding: 0.5rem var(--panel-pad); min-height: var(--tap);
  }
  .row .change { margin-left: auto; font-variant-numeric: tabular-nums; font-weight: 600; }
  .detail { padding: 0 var(--panel-pad) 0.65rem; }
  .link { background: none; border: none; padding: 0; color: inherit; cursor: pointer; text-align: left; }
  .small { font-size: 0.85rem; margin: 0.3rem 0; }
  .eval { font-size: 0.8rem; font-weight: 400; font-variant-numeric: tabular-nums; }
  .explanation { margin: 0 0 0.45rem; }
  .reflection { margin-bottom: 0.45rem; }
  .test-question, .skip {
    font: 620 15px/1.23 Inter, system-ui, sans-serif; background: none; color: #af3318;
    padding: 0; min-height: var(--tap); min-width: var(--tap); text-align: left; letter-spacing: -.02em;
  }
  .suggested { display: flex; width: 100%; justify-content: space-between; border-top: var(--hair) solid var(--line); }
  .suggested small { display: block; color: var(--muted); font: 500 12px/1.4 'IBM Plex Mono', monospace; }
  .suggested.in-score { border-bottom: var(--hair) solid var(--line); gap: 8px; }
  .in-score .test-question {
    display: flex; align-items: center; justify-content: space-between; gap: 4px; flex: 1;
    padding: 7px 0; color: var(--text); font-size: 16px;
  }
  .in-score small { font: 500 11px/1.5 var(--mono); text-transform: uppercase; letter-spacing: .07em; }
  .in-score .skip { font-weight: 480; }
  .skip { color: var(--muted); text-align: center; }
  @media (prefers-color-scheme: dark) { .test-question { color: #ff9375; } }
  .test-question:hover, .skip:hover { text-decoration: underline; }
  .reflection summary { cursor: pointer; color: var(--accent); font-weight: 600; line-height: var(--tap); }
  .reflection button { display: block; width: 100%; text-align: left; margin: 0.35rem 0; }
  /* Better: the best move as a button that tries it on the board, the others one tap away. */
  .better { display: flex; flex-wrap: wrap; align-items: center; gap: 0.3rem 0.6rem; margin-bottom: 0; }
  .better .try { padding: 0.15rem 0.6rem; min-height: 2rem; font-weight: 600; border-color: var(--accent); border-radius: 6px; font-variant-numeric: tabular-nums; }
  .more { margin-left: auto; }
  .more summary { cursor: pointer; color: var(--muted); }
  .more[open] { flex-basis: 100%; margin-left: 0; }
  .options { display: flex; flex-wrap: wrap; gap: 0.4rem; margin-top: 0.2rem; }
  @media (max-width: 820px) {
    .more summary { line-height: var(--tap); }
    .more-arrows { min-height: var(--tap); }
  }
  .none { margin: 0.6rem 0 0; }
  .explore-hint { margin: 0.6rem 0 0; }
  .trying { margin: 0 0 0.45rem; display: flex; flex-wrap: wrap; align-items: center; gap: 0.2rem 0.4rem; }
  .more-arrows { display: block; margin-top: 0.4rem; color: var(--muted); text-decoration: underline; }
  .overview { margin: 0.6rem 0 0; line-height: 1.5; }
  /* A move the overview names reads as part of its sentence, marked as something to click. */
  .move { color: var(--accent); text-decoration: underline; text-underline-offset: 0.15em; font: inherit; }
  .move.current { font-weight: 600; }
  .stream { white-space: pre-wrap; }
  /* The card's padding is its spacing: no extra paragraph margin above its first line. */
  .card > p:first-child { margin-top: 0; }
  progress { width: 100%; }
  .panel-body > .card { margin-top: 0.6rem; }
  .start .intro { width: 100%; margin: 0; }
  .pending-review {
    display: flex; align-items: center; justify-content: space-between; gap: 0.5rem;
    flex-wrap: wrap; font-size: 0.85rem; font-weight: 550; color: var(--muted);
    padding: 0.35rem 0; border-bottom: 1px solid var(--line);
  }
  .pending-review button, .pending-review a {
    color: var(--accent); font-size: inherit; min-height: var(--tap); display: inline-flex; align-items: center;
    text-decoration: underline; text-underline-offset: 2px;
  }
  .start { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 0.35rem 0.75rem; }
  .panel-body > .card.start { margin-top: 0; }
  @media (max-width: 375px) {
    .start { column-gap: 0.5rem; }
    .start > button { padding-inline: 0.65rem; }
  }
  .practice { display: flex; align-items: center; gap: 0.6rem; min-height: var(--tap); }
  div.practice { margin: 0.5rem 0; flex-wrap: wrap; }
  .practice button { flex-shrink: 0; padding-inline: 0.65rem; }
  .link.sample { display: block; color: var(--accent); min-height: var(--tap); text-decoration: underline; }
  @media (max-width: 820px) {
    .better .try { min-height: var(--tap); }
  }
</style>
