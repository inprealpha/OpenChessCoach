<script lang="ts">
  // A Review of one game: the desktop's Engine grades every move (ADR 0007) and picks the key moments,
  // and the Review opens. The Coach then writes about what the Player opens, with the next part read
  // ahead (ADR 0021). What it wrote is saved, and reopens with no Coach call.
  // This screen owns the game, its Review and the position on the board. The Scoresheet draws them,
  // before the Review is made too, with the card that starts it where the explanation will be.
  // The board is free: a move on it starts a variation, which Back to the Review drops.
  import { onDestroy, tick, untrack } from 'svelte';
  import { SvelteSet } from 'svelte/reactivity';
  import { otherSide, outcomeOfLine, playUci, SIDE_NAMES, type Side } from '@chess-coach/shared/chess';
  import { isBadGrade } from '@chess-coach/shared/grader';
  import { ranOutWinning } from '@chess-coach/shared/overview';
  import { sideOf } from '@chess-coach/shared/pgn';
  import type { GameDetail, GameSummary, Review, ReviewWords } from '@chess-coach/shared/protocol';
  import Scoresheet from '../score/Scoresheet.svelte';
  import { AutoReply } from '../score/auto-reply.svelte.ts';
  import Board from '../components/Board.svelte';
  import CoachPanel from '../components/CoachPanel.svelte';
  import SwitchSides from '../components/SwitchSides.svelte';
  import TryFirst from '../components/TryFirst.svelte';
  import { api, ApiError } from '../lib/api.svelte.ts';
  import { coachArrows, reviewArrows, threatArrows } from '../lib/arrows.ts';
  import { askAbout, askThought } from '../lib/ask.ts';
  import { CoachThread } from '../lib/coach.svelte.ts';
  import { costliestMoment, partsToAsk } from '../lib/coach-parts.ts';
  import { CoachWords } from '../lib/coach-words.svelte.ts';
  import { threatOnDesktop } from '../lib/engine/engine.svelte.ts';
  import { Line } from '../lib/game.svelte.ts';
  import { gradeMark } from '../lib/grades.ts';
  import { keptGames } from '../lib/kept-games.ts';
  import { forgetReview, keepReview, keptReviews } from '../lib/kept-review.ts';
  import Icon from '../score/Icon.svelte';
  import { narrow } from '../lib/narrow.svelte.ts';
  import { testingMovesStore } from '../lib/testing-moves.svelte.ts';
  import { titleFrom } from '../lib/page-title.svelte.ts';
  import { profile } from '../lib/profile.svelte.ts';
  import { desktopBack, droppedConnection, runningReview, startReview, type ReviewRun } from '../lib/review-runs.svelte.ts';
  import { router } from '../lib/router.svelte.ts';
  import { threatSetting, ThreatView } from '../lib/threat.svelte.ts';
  import { stepLine, stepShowing, Variation, type Step } from '../lib/variation.svelte.ts';
  import { Visit } from '../lib/visit.svelte.ts';

  let { gameId, onutility, paused }: { gameId: number; onutility: (e: MouseEvent, from?: Visit<unknown>) => void; paused: boolean } = $props();

  let game = $state<GameDetail | null>(null);
  /** The game as this device kept it, shown while the desktop can't be reached. */
  let kept = $state<GameSummary | null>(null);
  let review = $state<Review | null>(null);
  /** The Review being made, which goes on if the Player leaves this screen. */
  let run = $state<ReviewRun | null>(null);
  let phase = $state<'loading' | 'ready' | 'running' | 'done'>('loading');
  /** The Player's moves in this game they could try again before the Review explains them. */
  let toTry = $state(0);
  let error = $state('');
  // One step above the game: its summary, the opponent's side of a key moment, or a comparison.
  type Page = 'summary' | 'switch' | 'why';
  const visits = new Visit<Page>('visit');
  const questionStep = new Visit<boolean>('question');
  const page = $derived(visits.shown);
  let desk = $state<ReturnType<typeof Scoresheet>>();
  // The move after each key moment holds the opponent's Engine lines. Skip forced replies.
  const defences = $derived(review?.moments.filter((m) => (review?.moves[m.ply]?.candidates.length ?? 0) > 1) ?? []);
  let defence = $state(0);
  /** The side at the bottom of the board: the Player's, until they flip it. */
  let flipped = $state(false);
  /** Whether the bar offers the Player's own moves to try: until the Review, which would tell, opens. */
  const offersTry = $derived(toTry > 0 && (phase === 'ready' || !!run));
  const line = new Line();
  const coach = new CoachThread();
  /** The board shows the position before the selected move, where the decision was made. */
  let beforeMove = $state(false);
  const drafts = $state<Record<string, string>>({});
  let opener = '';
  let previous: Page | undefined;
  let detailsOpen = $state(false);
  let branchOpen = $state(false);
  // The same move can be revisited after the whole Scoresheet has unmounted.
  // Keep only its reading position, for the lifetime of this Review.
  let bookmark = $state({ ply: 0, top: 0, pawns: false });
  $effect.pre(() => {
    if (bookmark.ply !== line.cursor) bookmark = { ply: line.cursor, top: 0, pawns: bookmark.pawns };
  });

  function visit(next: Page, focus = ''): void {
    if (!page) opener = focus;
    // A question already occupies one step above the board on a phone.
    if (questionStep.shown) visits.takeOver(questionStep, next);
    else visits.open(next);
  }

  /** The opponent's side of the key moment being read, or of the first one. */
  function switchSides(): void {
    defence = Math.max(0, defences.findIndex((m) => m.ply === line.cursor));
    visit('switch');
  }

  $effect(() => {
    if (paused) return;
    const left = previous;
    previous = page;
    if (!left || page || trials.shown) return;
    // The browser gesture and the in-app button arrive through the same path.
    void tick().then(() => desk?.restoreFocus(opener));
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
      if (trialOpener) void tick().then(() => desk?.restoreFocus(trialOpener));
    });
  });

  let replyStep = '';
  $effect(() => {
    if (opponent.waiting && replyStep !== router.step) opponent.stop();
  });
  let disposed = false;
  onDestroy(() => { disposed = true; opponent.stop(); });

  titleFrom(() => paused ? null : game && `Review: ${game.white} vs ${game.black}`);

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
  /** The key moments open so far, by ply: Next leads to the others. */
  const opened = new SvelteSet<number>();
  $effect(() => {
    const ply = line.cursor;
    if (phase === 'done' && review?.moments.some((m) => m.ply === ply)) untrack(() => opened.add(ply));
  });
  let words = $state.raw(new CoachWords());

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
      beforeMove = false;
    }
    if (!initial || variation.active) return;
    const target = Number(router.route.query.ply);
    if (Number.isInteger(target) && target > 0 && target <= saved.moves.length) {
      goto(target, true);
      if (router.route.query.try === '1') trialMove();
      return;
    }
    // Keep the sample walkthrough on its bishop sacrifice at both Engine depths.
    const example = game.source === 'sample' && saved.moments.find((m) => m.san === 'Bxf7+');
    // A game lost on time while winning wasn't lost by a move: it opens on the summary, which says so.
    const first = example || (ranOutWinning(game, saved) ? undefined : costliestMoment(saved));
    goto(first ? first.ply : 0, true);
  }

  function prepare(detail: GameDetail): void {
    game = detail;
    line.reset(game.startFen, game.moves);
    line.goTo(0);
  }

  async function load(id: number): Promise<void> {
    phase = 'loading';
    error = '';
    game = null;
    kept = null;
    run = null;
    toTry = 0;
    review = null;
    cached = false;
    opened.clear();
    words = new CoachWords();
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
          beforeMove = false;
        }
        if (!resume) prepare(detail);
        else game = detail;
        cached = false;
        if (reply.review) showReview(reply.review, !resume);
        else {
          review = null;
          phase = 'ready';
          // Before there is a Review, the game's last position says which game this is.
          if (!resume) line.goTo(line.moves.length);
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

  // A part stepped over on the way to another isn't asked for.
  const SETTLED = 400;
  $effect(() => {
    if (paused || phase !== 'done' || cached || !review?.commentaryPending || api.state !== 'online' || !api.coachReady) return;
    const { open, ahead } = partsToAsk(review, line.cursor, page === 'summary', opened);
    const asking = words;
    const parts = [open, asking.busy ? undefined : ahead].filter((p) => p !== undefined && !asking.state(p));
    if (!parts.length) return;
    const timer = setTimeout(() => { for (const part of parts) askFor(part!); }, SETTLED);
    return () => clearTimeout(timer);
  });

  // Back from a limit or a lost connection, what failed meanwhile is asked for as it is opened.
  $effect(() => {
    void api.reconnects;
    if (api.state === 'online' && api.coachReady) untrack(() => words.retry());
  });

  function askFor(part: number): void {
    const asked = review;
    if (!asked) return;
    void words.ask(asked.gameId, part, (written: ReviewWords) => {
      if (disposed || !game || !review || review.gameId !== asked.gameId || review.createdAt !== asked.createdAt) return;
      const { commentaryPending: _, overviewPending: __, ...rest } = review;
      review = { ...rest, ...written };
      void keepReview($state.snapshot(game), $state.snapshot(review));
    });
  }

  function start(): void {
    if (!game || run) return;
    void follow(startReview(game.id, line.moves.length));
  }

  /** Off to try the mistakes first: the Review and the Coach's words are made meanwhile. */
  function tryThem(): void {
    if (phase === 'ready') start();
    run?.writeAhead().catch(() => undefined);
  }

  // Having read what they should have played, the Player can't be asked for it today as if it were
  // new (ADR 0017). A move stepped over on the way to another isn't read.
  const READING = 1000;
  $effect(() => {
    const ply = line.cursor;
    const read = phase === 'done' && !paused && page !== 'switch' && !variation.active ? review?.moves[ply - 1] : undefined;
    if (!read || read.side !== game?.playerSide || !isBadGrade(read.grade) || api.state !== 'online') return;
    const timer = setTimeout(() => void api.request('chances.seen', { gameId, ply }).catch(() => undefined), READING);
    return () => clearTimeout(timer);
  });

  /** Shows a Review being made until it is done, then opens its costliest key moment. */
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
      phase = review ? 'done' : 'ready';
    } finally {
      if (run === r) run = null;
    }
  }

  /** Plays on from the opponent's reply the Player looked at, on their own side again. */
  function playAgainst(ply: number, uci: string): void {
    if (!game) return;
    flipped = false;
    line.goTo(ply);
    beforeMove = false;
    const trial = new Variation();
    trial.begin({ cursor: ply, fen: line.fen, history: { startFen: line.startFen, moves: line.moves.slice(0, ply) }, side: game.playerSide });
    trial.play(uci, { cursor: ply, fen: line.fen });
    opponent.played(trial.line.lastMove);
    trialOpener = '';
    branchOpen = false;
    trials.open(trial);
    leavePosition();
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
    variation.leave();
  }

  // Opening a saved line branches from BEFORE the selected move, even when
  // the board shows the resulting position. Back retains both that position
  // and the player's choice of Before or After.
  function tryLine(path: string[], nextUci?: string): void {
    const trial = lineFrom(path);
    if (!trial) return;
    leavePosition();
    branchOpen = false;
    // From a page over the Review, the line takes the page's place in the browser's history.
    if (page === 'why') {
      trialOpener = 'why';
      trials.takeOver(visits, trial);
    } else {
      trialOpener = '';
      trials.open(trial);
    }
    // Only a new move on the Timing board can request a reply. Play from here just restores the position.
    if (nextUci && variation === trial) trialMove(nextUci);
  }

  /** A line played out from before the selected move, with its moves graded. */
  function lineFrom(path: string[]): Variation | undefined {
    const from = Math.max(0, line.cursor - 1);
    const fen = line.moves[from]?.fenBefore;
    if (!fen || variation.active) return;
    const history = { startFen: line.startFen, moves: line.moves.slice(0, from) };
    const trial = new Variation();
    for (const uci of path) {
      if (!trial.play(uci, { cursor: from, fen, history })) return;
    }
    return trial.active ? trial : undefined;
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
    if (!game) return;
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
      branchOpen = false;
      if (!move) leavePosition();
    }
    if (!move) return;
    const path = variation.line;
    // Re-entering a move advances to the existing line. Keep any reply
    // already chosen there, especially a manually composed continuation.
    const stepping = path.moves[path.cursor]?.uci === move.uci && path.cursor + 1 < path.moves.length;
    const answer = stepping ? undefined : opponent.prepare(variation, shown, line.moves, move);
    playHere(move.uci);
    if (answer) answerOnce(answer);
  }

  function askForReply(): void {
    if (!game || !canPlayOn || !variation.active) return;
    const answer = opponent.prepare(variation, shown, line.moves);
    if (answer) answerOnce(answer);
  }

  function answerOnce(answer: Promise<string | undefined>): void {
    replyStep = router.step;
    opponent.respond(variation, answer, playHere);
  }

  /** A line the Coach checked, tried from the position the question was asked in. */
  function showChecked(fen: string, moves: string[]): void {
    const tried = variation.active ? stepShowing(variation.line, fen) : undefined;
    if (tried !== undefined) {
      opponent.stop();
      variation.line.goTo(tried);
      for (const uci of moves) variation.play(uci, { cursor: shownIndex, fen: boardFen });
      leavePosition();
      return;
    }
    const at = stepShowing(line, fen);
    if (at === undefined || at >= line.moves.length) return;
    // Back then returns to the same view of the move, Before or After.
    goto(at + 1, beforeMove && line.cursor === at + 1);
    const trial = lineFrom(moves);
    if (!trial) return;
    leavePosition();
    trialOpener = '';
    branchOpen = false;
    // A phone asks on a step of its own, which the line then takes: one Back returns to the game.
    if (questionStep.shown) trials.takeOver(questionStep, trial);
    else trials.open(trial);
  }

  function playHere(uci: string): void {
    if (!variation.active || !canPlayOn) return;
    if (variation.play(uci, { cursor: shownIndex, fen: boardFen })) leavePosition();
  }

  function goto(cursor: number, before = false): void {
    const from = draftKey;
    leaveVariation();
    line.goTo(cursor);
    beforeMove = before && line.cursor > 0;
    if (draftKey !== from) leavePosition();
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

  /** Drops the variation: the board shows the game where the Player left it. */
  function backToGame(): void {
    opponent.stop();
    if (trials.shown) trials.close();
    else leaveVariation();
    leavePosition();
  }

  // Changing or unlinking the account can't make a friend's saved Review the Player's own.
  // An older desktop may omit counted. Require a positive record and check the current side too.
  const reviewingOwnSide = $derived.by(() => {
    if (!game || game.source === 'sample' || review?.counted !== true || !profile.profile) return false;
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
      question || `Why ${move.san}?`,
    );
  }

  /**
   * What the Scoresheet reads. Before the Review is made, and after the last move an older Review
   * graded, the moves are there without a grade.
   */
  const shown = $derived<Review>(review ?? {
    gameId, playerSide: game?.playerSide ?? 'white', result: game?.result ?? '*', createdAt: '', counted: false, overview: null, moments: [], moves: [],
  });
  const orientation = $derived<Side>(game ? (flipped ? otherSide(game.playerSide) : game.playerSide) : 'white');
  /** The move the Ask box asks about: the one on the board. */
  const askedMove = $derived(variation.active ? variation.line.lastMove : line.moves[line.cursor - 1]);
  /**
   * The Player's own Mistake or Blunder on the board: only they know why they chose it, so the Ask box
   * invites that, once. After they have asked anything about it, the box is for what they ask next.
   */
  const ownMistake = $derived.by(() => {
    const asked = coach.entries.some((e) => e.from === 'player' && !e.putAway);
    const graded = variation.active || !reviewingOwnSide || asked ? undefined : review?.moves[line.cursor - 1];
    return graded && graded.side === game?.playerSide && (graded.grade === 'Mistake' || graded.grade === 'Blunder') ? graded : undefined;
  });
  // The threat in the position on the board, from the desktop's Engine that graded the game (ADR 0007).
  const threats = new ThreatView(threatOnDesktop, 'analysis');
  const momentFen = $derived(beforeMove ? line.lastMove?.fenBefore : undefined);
  /** The game's position on the board: the one before the selected move, or after it. */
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
  /** The position in view can still be played on: a repetition counts from the start of the game. */
  const canPlayOn = $derived.by(() => {
    const moves = line.moves.slice(0, variation.from ?? shownIndex);
    if (variation.active) moves.push(...variation.line.moves.slice(0, variation.line.cursor));
    return !outcomeOfLine(line.startFen, moves);
  });
  /** The Move Grade of the move that reached the position on the board, on the square it landed on. */
  const mark = $derived(variation.active ? variation.mark : gradeMark(line.moves[shownIndex - 1], review?.moves[shownIndex - 1]?.grade));
  const boardFen = $derived(variation.active ? variation.fen : momentFen ?? line.fen);
  /** The move that reached the position on the board. */
  const shownLast = $derived(variation.active ? variation.line.lastMove : momentFen ? undefined : line.lastMove);
  // One set of arrows at a time: the Coach's while it answers, otherwise the move played and the
  // Engine's best on a decision, with the threat when the Player asked for it.
  const arrows = $derived(
    coach.arrows.length ? coachArrows(coach.arrows, askedMove?.uci)
      : [...threatArrows(threats.threat), ...momentFen && !variation.active && !(review && testingMovesStore.waiting(review, line.cursor)) ? reviewArrows(review?.moves[line.cursor - 1]) : []],
  );

  $effect(() => {
    threats.follow(!paused && page !== 'why' && (page !== 'switch' || variation.active) && threatSetting.on ? boardFen : null);
  });

  const opponentOf = (g: Pick<GameSummary, 'white' | 'black' | 'playerSide'>) => (g.playerSide === 'white' ? g.black : g.white);
  const movesOf = (plies: number) => `${Math.ceil(plies / 2)} ${plies > 2 ? 'moves' : 'move'}`;

  /** How the game went for the Player: "You lost with White". */
  function headline(g: Pick<GameSummary, 'result' | 'playerSide'>): string {
    const how = g.result === '1/2-1/2' ? 'drew with' : !/^(1-0|0-1)$/.test(g.result) ? 'had' : (g.result === '1-0') === (g.playerSide === 'white') ? 'won with' : 'lost with';
    return `You ${how} ${SIDE_NAMES[g.playerSide]}`;
  }

  /** The Player's side, how it ended for them and the opponent: "You had White · Lost 0-1 · vs ikatsca". */
  function summaryOf(g: Pick<GameSummary, 'white' | 'black' | 'result' | 'playerSide'>): string {
    const won = (g.result === '1-0') === (g.playerSide === 'white');
    const outcome = g.result === '1/2-1/2' ? 'Drew ½-½' : /^(1-0|0-1)$/.test(g.result) ? `${won ? 'Won' : 'Lost'} ${g.result}` : g.result;
    return [`You had ${SIDE_NAMES[g.playerSide]}`, outcome, `vs ${opponentOf(g)}`].join(' · ');
  }
</script>

{#snippet tryFirst(making: boolean)}
  <TryFirst {gameId} {making} onfound={(n) => (toTry = n)} />
{/snippet}

{#snippet pendingNotice()}
  {#if review && (cached || api.state === 'offline' || (review.commentaryPending && !api.coachReady))}
    <div class="pending-review" role="status">
      {#if cached || api.state === 'offline'}
        <span>Offline copy · Grades saved</span>
      {:else if api.coach.provider === 'off'}
        <span>Grades saved · Engine only</span>
      {:else}
        <span>Grades saved · Explanations pending</span>
        <a href="#/settings" onclick={onutility}>Settings</a>
      {/if}
    </div>
  {/if}
{/snippet}

{#snippet starting()}
  <div class="starting">
    {#if error}<p class="error" role="alert">{error}</p>{/if}
    {#if phase === 'ready'}
      {#if game}
        <div data-testid="review-summary">
          <h3>{headline(game)}</h3>
          <p class="muted">{[/\d/.test(game.result) ? game.result.replaceAll('1/2', '½') : '', `vs ${opponentOf(game)}`, movesOf(line.moves.length)].filter(Boolean).join(' · ')}</p>
        </div>
      {/if}
      {@render tryFirst(false)}
      {#if game?.source === 'sample'}<p class="muted" role="note">A sample game: it doesn’t count towards your Player Profile.</p>{/if}
      <p class="muted">{api.coachReady ? 'Your Coach will explain key moments.' : 'Your desktop grades every move.'}</p>
    {:else if run?.interrupted}
      <p role="status">The connection to your desktop dropped. The Review goes on once it is back.</p>
    {:else if run}
      <div role="status">
        <label for="grading">Grading move {run.progress.done} of {run.progress.total}…</label>
        <progress id="grading" max={run.progress.total} value={run.progress.done}></progress>
      </div>
      {@render tryFirst(true)}
    {/if}
  </div>
{/snippet}

<!-- The bar at the foot. Start the Review stays at its bottom edge, so the offer that comes seconds
     later goes above it and doesn't move it from under a finger (#214). -->
{#snippet begin()}
  <div class="begin">
    {#if offersTry}
      <a class="button" href={`#/second-chances?game=${gameId}`} onclick={tryThem}>{toTry === 1 ? 'Try it first' : 'Try them first'} <Icon name="arrow" /></a>
    {/if}
    {#if phase === 'ready'}
      <button type="button" class:light={offersTry} onclick={start} disabled={api.state !== 'online'}>Start the Review</button>
    {/if}
  </div>
{/snippet}

{#if paused}
  <!-- App renders the selected utility. The board and shortcuts unmount. -->
{:else if page === 'switch' && !variation.active && defences.length && review}
  <SwitchSides {gameId} bind:index={defence} moments={defences} moves={review.moves} onplay={playAgainst} onback={() => visits.close()} />
{:else if game}
  <Scoresheet bind:this={desk} pending={pendingNotice} starting={phase === 'done' ? undefined : starting} begin={phase === 'ready' || offersTry ? begin : undefined} {reviewingOwnSide} {game} review={shown} {line} {variation} {orientation} {boardFen} {shownIndex}
    stored={recorded ? currentLine : undefined} oninspect={inspectGame} {threats}
    onpick={goto} onstep={step} ongoto={showVariationMove} ontry={tryLine} onmove={trialMove} oninsert={playHere} onreply={askForReply} {opponent} onreturn={backToGame}
    {onutility} onask={why} onflip={() => flipped = !flipped} onskip={defences.length && !variation.active ? switchSides : undefined}
    movable={canPlayOn} {opened} {page} onpage={visit} onclose={() => visits.close()}
    bind:bookmark bind:expanded={detailsOpen} bind:lineExpanded={branchOpen}
    {coach} {questionStep} writing={(part) => words.state(part)} onwrite={askFor}
  >
    {#snippet diagram(answers, onwarning, onplay)}
      <!-- Turning from a decision to its result is not a move: a fresh Board shows it at once. -->
      {#key momentFen}
        <Board fen={boardFen} {orientation} movable={canPlayOn && !opponent.waiting ? 'both' : 'none'}
          refusal={opponent.waiting ? 'Turn off Auto reply to move for both sides.' : undefined}
          lastMove={shownLast ? { from: shownLast.uci.slice(0, 2), to: shownLast.uci.slice(2, 4) } : undefined}
          arrows={coach.arrows.length ? arrows : [...answers, ...arrows]}
          highlights={coach.highlights} gradeMark={variation.active ? opponent.isReply(variation.line.lastMove) ? undefined : mark : momentFen ? undefined : mark}
          label="Review board" {onwarning} onmove={onplay} />
      {/key}
    {/snippet}
    {#snippet conversation()}
      <CoachPanel thread={coach} standalone closedPlaceholder="Choose a move" onsettings={e => onutility(e, questionStep.shown ? questionStep : undefined)}
        bind:question={() => drafts[draftKey] ?? '', (text) => (drafts[draftKey] = text)}
        onrestore={restoreDraft}
        onwhy={why}
        online={showChecked}
        placeholder={ownMistake ? askThought(ownMistake, narrow.on) : askAbout(askedMove, narrow.on)}
        closed={askedMove || variation.active ? undefined : 'Choose a move to ask why about it'} />
    {/snippet}
  </Scoresheet>
{:else}
  <section class="screen">
    <h1>Review</h1>
    {#if kept}<p>{[summaryOf(kept), kept.opening, kept.date?.slice(0, 10)].filter(Boolean).join(' · ')}</p>{/if}
    {#if error}
      <!-- The game couldn't be loaded, for example after it was deleted from the game list. -->
      <p class="error" role="alert">{error}</p>
      <p><a href="#/">Back to the menu</a></p>
    {:else if api.state === 'offline'}
      <p class="card" role="note">Reviews live on your desktop, which can’t be reached right now. This one opens here once it is back.</p>
    {:else}
      <p class="muted">Loading the game…</p>
    {/if}
  </section>
{/if}

<style>
  .starting { display: grid; gap: 0.75rem; padding-block: 0.75rem; }
  .starting p { margin: 0; line-height: 1.4; }
  h3 { margin: 0 0 0.2rem; font-size: clamp(1.4rem, 6vw, 1.7rem); line-height: 1.1; font-weight: 780; letter-spacing: -.05em; }
  /* On a short phone the names are in the top line: the offer comes straight under how it went. */
  @media (max-width: 820px) { .starting { gap: 0.5rem; padding-block: 0.5rem; } .starting p { line-height: 1.3; } }
  @media (max-width: 760px) and (max-height: 640px) { [data-testid='review-summary'] p { display: none; } .starting { gap: 0.4rem; padding-block: 0.4rem; } }
  .begin { display: grid; flex: 1; gap: 0.5rem; padding-top: 0.5rem; }
  .begin > * { min-height: var(--tap); border-radius: 13px; display: flex; align-items: center; justify-content: center; gap: 0.5rem; }
  .begin a { background: var(--primary); color: var(--primary-text); font-weight: 650; text-decoration: none; }
  .begin .light { background: var(--inset); color: var(--text); }
  .pending-review {
    display: flex; align-items: center; justify-content: space-between; gap: 0.5rem;
    flex-wrap: wrap; font-size: 0.85rem; font-weight: 550; color: var(--muted);
    padding: 0.35rem 0; border-bottom: 1px solid var(--line);
  }
  .pending-review a {
    color: var(--accent); font-size: inherit; min-height: var(--tap); display: inline-flex; align-items: center;
    text-decoration: underline; text-underline-offset: 2px;
  }
</style>
