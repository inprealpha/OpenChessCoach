<script lang="ts">
  // A Review of one game: the desktop's Engine grades every move and picks the key moments,
  // and the Review opens. The Coach then writes about what the Player opens, with the next part read
  // ahead. What it wrote is saved, and reopens with no Coach call.
  // This screen owns the game, its Review and the position on the board. The Scoresheet draws them,
  // before the Review is made too, with the card that starts it where the explanation will be.
  // The board is free: a move on it starts a variation, which Back to the Review drops.
  import { onDestroy, tick, untrack } from 'svelte';
  import { SvelteSet } from 'svelte/reactivity';
  import { INITIAL_FEN, otherSide, outcomeOfLine, playUci, positionKey, SIDE_NAMES, type Side } from '@chess-coach/shared/chess';
  import { isBadGrade } from '@chess-coach/shared/grader';
  import { moveAskedAbout } from '@chess-coach/shared/coach/moves-named';
  import { wonButNotWon } from '@chess-coach/shared/overview';
  import { sideOf } from '@chess-coach/shared/pgn';
  import type { GameDetail, GameSummary, Review, ReviewWords, SecondChances } from '@chess-coach/shared/protocol';
  import Scoresheet from '../score/Scoresheet.svelte';
  import { AutoReply } from '../score/auto-reply.svelte.ts';
  import Board from '../components/Board.svelte';
  import CoachPanel from '../components/CoachPanel.svelte';
  import TalkBoardView from '../components/TalkBoard.svelte';
  import TryFirst from '../components/TryFirst.svelte';
  import { api, ApiError } from '../lib/api.svelte.ts';
  import { coachArrows, reviewArrows, threatArrows } from '../lib/arrows.ts';
  import { ABOUT_GAME, askAbout, askThought, LEARN_FROM_IT } from '../lib/ask.ts';
  import { CoachThread, type Entry, type WhyAsk } from '../lib/coach.svelte.ts';
  import { openingMoment, partsToAsk, wayThrough } from '../lib/coach-parts.ts';
  import { CoachWords } from '../lib/coach-words.svelte.ts';
  import { dayInWords } from '../lib/day-played.ts';
  import { threatOnDesktop } from '../lib/engine/engine.svelte.ts';
  import { Line } from '../lib/game.svelte.ts';
  import { gradeMark } from '../lib/grades.ts';
  import { gradingHere, isHere, reviewHere } from '../lib/game-here.svelte.ts';
  import { keptGames } from '../lib/kept-games.ts';
  import { chanceSeen } from '../lib/kept-chances.svelte.ts';
  import { forgetReview, keepReview, keptReviews } from '../lib/kept-review.ts';
  import Icon from '../score/Icon.svelte';
  import { narrow, reviewUnderBoard } from '../lib/narrow.svelte.ts';
  import { titleFrom } from '../lib/page-title.svelte.ts';
  import { profile } from '../lib/profile.svelte.ts';
  import { desktopBack, droppedConnection, runningReview, startReview, type ReviewRun } from '../lib/review-runs.svelte.ts';
  import { router } from '../lib/router.svelte.ts';
  import { ANOTHER } from '@chess-coach/shared/coach/types';
  import { TalkBoard, type PutBoard } from '../lib/talk-board.svelte.ts';
  import { threatSetting, ThreatView } from '../lib/threat.svelte.ts';
  import { stepLine, stepShowing, Variation, type Step } from '../lib/variation.svelte.ts';
  import { Visit } from '../lib/visit.svelte.ts';
  import { letGoHere, workInGame } from '../lib/work.svelte.ts';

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
  let tries = $state.raw<SecondChances>();
  /** The desktop has said whether there are any, or how far it is. */
  let triesKnown = $state(false);
  let error = $state('');
  // One step above the game: its summary.
  type Page = 'summary';
  const visits = new Visit<Page>('visit');
  /** On a phone the question has a step of its own: about the move on the board, or the whole game from its summary. */
  const questionStep = new Visit<'move' | 'game'>('question');
  const page = $derived(visits.shown);
  let desk = $state<ReturnType<typeof Scoresheet>>();
  /** The side at the bottom of the board: the Player's, until they flip it. */
  let flipped = $state(false);
  /** Whether the bar offers the Player's own moves to try: until the Review, which would tell, opens. */
  const offersTry = $derived(toTry > 0 && (phase === 'ready' || !!run));
  const line = new Line();
  const coach = new CoachThread();
  /** What the Coach shows, in the place of the Review's own board: a position of this game, of another or of an opening. */
  const talk = new TalkBoard();
  /** The board shows the position before the selected move, where the decision was made. */
  let beforeMove = $state(false);
  /** The Review opened on its summary: until the first step the board shows how the game ended, not the start that all games share. */
  let opensOnEnd = $state(false);
  const drafts = $state<Record<string, string>>({});
  let opener = '';
  let previous: Page | undefined;
  let detailsOpen = $state(false);
  /** Only while the summary is there to read: the strip of moves under a phone's board stands at the start. */
  const onEnd = $derived(opensOnEnd && (!reviewUnderBoard.current || detailsOpen || page === 'summary'));
  let branchOpen = $state(false);
  // The same move can be revisited after the whole Scoresheet has unmounted.
  // Keep only its reading position, for the lifetime of this Review.
  let bookmark = $state({ ply: 0, top: 0, pawns: false, compare: false });
  $effect.pre(() => {
    if (bookmark.ply !== line.cursor) bookmark = { ply: line.cursor, top: 0, pawns: bookmark.pawns, compare: bookmark.compare };
  });

  function visit(next: Page, focus = ''): void {
    if (!page) opener = focus;
    // A question already occupies one step above the board on a phone.
    if (questionStep.shown) visits.takeOver(questionStep, next);
    else visits.open(next);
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
  workInGame.follow(() => gameId);
  letGoHere.follow(() => gameId);
  // Back or Forward to the Review puts back the Player's place once the game has loaded.
  const contentShown = router.loadsLater();
  $effect(() => {
    if (error || (phase === 'ready' && api.state === 'online' ? triesKnown : phase !== 'loading')) contentShown();
  });

  let cached = $state(false);
  /** The key moments open so far, by ply, and those just tried in Second chances, which has told them the answer: Next leads to the others. */
  const opened = new SvelteSet<number>();
  /** Those just tried, where the way through the others starts. */
  let justTried = $state.raw<ReadonlySet<number>>(new Set());
  $effect(() => {
    const ply = line.cursor;
    if (phase === 'done' && review?.moments.some((m) => m.ply === ply)) untrack(() => opened.add(ply));
  });
  /** The Player asked for the key moments the Review doesn't lead with. */
  let allMoments = $state(false);
  const way = $derived(review ? wayThrough(review, allMoments, justTried) : []);
  let words = $state.raw(new CoachWords());

  /** The move a link leads to. */
  function linkedPly(): number | undefined {
    const ply = Number(router.route.query.ply);
    return line.moves[ply - 1] && ply;
  }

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
    const target = linkedPly();
    if (target) {
      goto(target, true);
      if (router.route.query.try === '1') trialMove();
      return;
    }
    // Straight from trying their mistakes, the Player hears the story of the game first: it gives nothing away any more.
    if (router.route.query.ply === '0') {
      goto(0);
      opensOnEnd = true;
      detailsOpen = true;
      return;
    }
    // Where no move cost the Player a won game, as when their time ran out, it opens on the summary, which says so.
    const first = wonButNotWon(game, saved)?.byMove === false ? undefined : openingMoment(saved);
    goto(first ? first.ply : 0, true);
    opensOnEnd = !first;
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
    tries = undefined;
    review = null;
    cached = false;
    opened.clear();
    justTried = new Set(router.route.query.tried?.split(',').map(Number));
    for (const ply of justTried) opened.add(ply);
    allMoments = false;
    words = new CoachWords();
    if (isHere(id)) {
      const here = await reviewHere(id).catch(() => undefined);
      if (disposed || id !== gameId) return;
      if (!here) {
        error = 'This device no longer keeps that game. Look for it in your games.';
        return;
      }
      prepare(here.game);
      showReview(here.review, true, true);
      return;
    }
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
          // Before there is a Review, the game's last position says which game this is, unless a link leads to a move.
          if (!resume) goto(linkedPly() ?? line.moves.length, !!linkedPly());
        }
        // An already-saved set of grades can still be waiting on the Coach.
        const running = runningReview(id) ?? (reply.beingMade ? startReview(id, line.moves.length) : undefined);
        if (running) void follow(running);
        // "Review this game" after an Engine Game has asked for it already.
        else if (phase === 'ready' && router.route.query.start === '1') start();
        return;
      } catch (err) {
        if (droppedConnection(err)) {
          // Once it counts as lost, what this device keeps shows meanwhile.
          if (api.state === 'online') await desktopBack();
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

  /** What the Coach is to write next. */
  const wanted = $derived(paused || phase !== 'done' || cached || !review?.commentaryPending || api.state !== 'online' || !api.coachReady ? undefined
    : partsToAsk(review, way, line.cursor, page === 'summary', opened));
  // A part stepped over on the way to another isn't asked for.
  const SETTLED = 400;
  $effect(() => {
    if (!wanted) return;
    const { open, ahead } = wanted;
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

  /** With nothing to try first there is nothing to ask the Player. One that failed waits for them. */
  function openUnasked(): void {
    if (phase === 'ready' && !error && api.state === 'online') start();
  }

  /** Off to try the mistakes first: the Review and the Coach's words are made meanwhile. */
  function tryThem(): void {
    if (phase === 'ready') start();
    run?.writeAhead().catch(() => undefined);
  }

  // Having read what they should have played, the Player can't be asked for it today as if it were
  // new. A move stepped over on the way to another isn't read.
  const READING = 1000;
  $effect(() => {
    const ply = line.cursor;
    const read = phase === 'done' && !paused && !variation.active ? review?.moves[ply - 1] : undefined;
    if (!read || read.side !== game?.playerSide || !isBadGrade(read.grade) || (api.state !== 'online' && api.state !== 'offline')) return;
    const timer = setTimeout(() => void chanceSeen(gameId, ply, positionKey(read.fenBefore)), READING);
    return () => clearTimeout(timer);
  });

  /** Shows a Review being made until it is done, then opens the key moment that cost most. */
  async function follow(r: ReviewRun): Promise<void> {
    run = r;
    error = '';
    if (!review) phase = 'running';
    const stood = line.cursor;
    try {
      const made = await r.done;
      if (run !== r) return;
      // Somebody who asks about the last move meanwhile stays there, with the answer or the words half typed.
      const asks = Boolean(drafts[draftKey]?.trim()) || coach.entries.some((e) => e.from === 'player' && !e.putAway);
      // So does somebody who has gone to a move of their own.
      showReview(made, !review && !asks && line.cursor === stood);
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

  // A reply about the position we left belongs behind Earlier, even if it
  // is still arriving. Its arrows and estimates must not follow the board.
  function leavePosition(): void {
    left++;
    talk.close();
    coach.settle({ includeStreaming: true });
  }
  /** Counts the times the board went on, so that a late answer doesn't take its place. */
  let left = 0;

  function leaveVariation(): void {
    opponent.stop();
    peek = undefined;
    if (trials.shown) trials.close();
    else trials.forget();
    variation.leave();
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
    talk.close();
    leaveVariation();
    line.goTo(cursor);
    beforeMove = before && line.cursor > 0;
    opensOnEnd = false;
    if (draftKey !== from) leavePosition();
  }

  /** Steps through the variation while the board shows one, otherwise through the game. */
  function step(where: Step): void {
    if (!variation.active) {
      goto({ first: 0, previous: shownIndex - 1, next: onEnd ? 1 : shownIndex + 1, last: line.moves.length }[where]);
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
  const reviewingOwnSide = $derived.by(() => {
    if (!game || game.source === 'sample' || !review?.counted || !profile.profile) return false;
    const account = profile.profile.ratingSource;
    if (!account || game.source !== account.site) return true;
    return sideOf({ White: game.white, Black: game.black }, account.username) === game.playerSide;
  });

  /** The move on the board, in the game or in the variation shown. */
  function whyAbout(): WhyAsk | undefined {
    if (!game) return undefined;
    // No gameId: the Review has no score for a position the game never reached.
    if (variation.active) return { ...variation.question(line.moves), playerSide: game.playerSide };
    const cursor = line.cursor;
    const move = line.moves[cursor - 1];
    return move && {
      fen: move.fenBefore,
      recentMoves: line.moves.slice(0, cursor - 1).map((m) => m.san),
      playerSide: game.playerSide,
      moveUci: move.uci,
      // The desktop quotes the Winning Chances this Review shows, from its graded moves.
      gameId: game.id,
      label: `Why ${move.san}?`,
    };
  }

  /** Under the summary the question is about the whole game, or about what the Coach has put on the board since. */
  const underSummary = $derived(phase === 'done' && !variation.active && reviewingOwnSide
    && (questionStep.shown ? questionStep.shown === 'game' : page === 'summary' || !line.cursor));
  const asksGame = $derived(underSummary || !!talk.shown);
  let wasUnder = false;
  $effect(() => {
    const now = underSummary;
    if (now !== wasUnder) untrack(leavePosition);
    wasUnder = now;
  });

  const show = ({ position, arrows }: NonNullable<Entry['board']>): void => void talk.put(position, arrows);

  /** A move of this game that an answer names, with how the game went on. */
  function showOwn(ply: number): void {
    const moves = line.moves.map((m) => m.uci);
    const played = moves[ply - 1];
    if (!game || !played) return;
    const position = { startFen: line.startFen, moves: moves.slice(0, ply - 1), side: game.playerSide, title: '', gameId, line: moves.slice(ply - 1, ply + 5) };
    show({ position, arrows: [{ from: played.slice(0, 2), to: played.slice(2, 4), brush: 'blue' }] });
  }

  async function askOfGame(question: string): Promise<void> {
    const { onScreen, line: { fen } } = talk;
    const since = left;
    let early: PutBoard | undefined;
    const gone = () => since !== left || disposed;
    const reply = await coach.ask({ job: 'about-player', fen: INITIAL_FEN, recentMoves: [], question, gameId, ...(onScreen ? { board: onScreen } : {}) }, question, (board) => { if (!gone()) early = talk.put(board); });
    if (!reply || gone()) return;
    // They belong to the Coach's board, and would stay on the Review's after it.
    coach.clearAnnotations();
    if (reply.board) talk.complete(reply.board, reply.arrows, early);
    else talk.draw(reply.arrows, fen);
  }

  async function why(question: string): Promise<void> {
    if (asksGame) return askOfGame(question || LEARN_FROM_IT);
    // "At the end I took with 29… Qxh5" was asked beside move 14, and the Engine looked at move 14: the board goes to the move they name.
    const named = variation.active || !game ? undefined : moveAskedAbout(line.moves, question, game.playerSide);
    if (named !== undefined && named !== line.cursor - 1) goto(named + 1, beforeMove);
    const about = whyAbout();
    if (about) await coach.why(about, question);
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
  // The threat in the position on the board, from the desktop's Engine that graded the game.
  const threats = new ThreatView(threatOnDesktop);
  const momentFen = $derived(beforeMove ? line.lastMove?.fenBefore : undefined);
  /** The game's position on the board: the one before the selected move, or after it. */
  const shownIndex = $derived(onEnd ? line.moves.length : momentFen ? line.cursor - 1 : line.cursor);
  // The same move can follow different replies. Keep each question with
  // its exact path, including the distinction between Before and After.
  const draftKey = $derived(asksGame ? 'game' : variation.active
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
  const boardFen = $derived(variation.active ? variation.fen : momentFen ?? (onEnd ? line.moves.at(-1)?.fenAfter : undefined) ?? line.fen);
  /** The move that reached the position on the board. */
  const shownLast = $derived(variation.active ? variation.line.lastMove : momentFen ? undefined : line.moves[shownIndex - 1]);
  // One set of arrows at a time: the Coach's while it answers, otherwise the move played and the
  // Engine's best on a decision, with the threat when the Player asked for it.
  const arrows = $derived(
    coach.arrows.length ? coachArrows(coach.arrows, askedMove?.uci)
      : [...threatArrows(threats.threat), ...momentFen && !variation.active ? reviewArrows(review?.moves[line.cursor - 1]) : []],
  );

  $effect(() => {
    threats.follow(!paused && threatSetting.on ? boardFen : null);
  });

  const opponentOf = (g: Pick<GameSummary, 'white' | 'black' | 'playerSide'>) => (g.playerSide === 'white' ? g.black : g.white);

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
  <TryFirst {gameId} {making} bind:found={tries} onfound={(n) => ([toTry, triesKnown] = [n, true])} onnothing={openUnasked} />
{/snippet}

{#snippet pendingNotice()}
  {#if review && (cached || api.state === 'offline' || (review.commentaryPending && api.coach.provider !== 'off' && !api.coachReady))}
    <div class="pending-review" role="status">
      {#if cached || api.state === 'offline'}
        <span>Offline copy · Grades saved</span>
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
        </div>
      {/if}
      {@render tryFirst(false)}
    {:else if run?.interrupted}
      <p role="status">The connection to your desktop dropped. The Review goes on once it is back.</p>
    {:else if run}
      <div role="status">
        <label for="grading">Grading move {run.progress.done} of {run.progress.total}…</label>
        <progress id="grading" max={run.progress.total} value={run.progress.done}></progress>
      </div>
      <p class="muted">You can leave this screen. The Review goes on without you.</p>
      <!-- A link to the summary comes from a try: whoever follows it wants the game now, not another position. -->
      {#if router.route.query.ply !== '0'}{@render tryFirst(true)}{/if}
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

{#snippet coachsBoard()}
  <TalkBoardView board={talk} onclose={() => talk.close()} onanother={api.coachReady && !coach.busy ? () => void askOfGame(ANOTHER) : undefined} fetching={coach.busy} here={{ gameId, go: (ply) => void desk?.goTo(ply) }} />
{/snippet}

{#if paused}
  <!-- App renders the selected utility. The board and shortcuts unmount. -->
{:else if game}
  <Scoresheet bind:this={desk} pending={pendingNotice} starting={phase === 'done' ? undefined : starting} begin={phase === 'ready' || offersTry ? begin : undefined} {reviewingOwnSide} {game} review={shown} {line} {variation} {orientation} {boardFen} {shownIndex}
    stored={recorded ? currentLine : undefined} oninspect={inspectGame} {threats}
    onpick={goto} onstep={step} ongoto={showVariationMove} onmove={trialMove} onreply={askForReply} {opponent} onreturn={backToGame}
    {onutility} onask={why} onflip={() => flipped = !flipped}
    movable={canPlayOn} {opened} {page} onpage={visit} onclose={() => visits.close()}
    {way} onall={() => (allMoments = true)} bind:bookmark bind:expanded={detailsOpen} bind:lineExpanded={branchOpen}
    talking={talk.shown ? coachsBoard : undefined} ontalked={() => talk.close()}
    {coach} {questionStep} writing={(part) => words.state(part) ?? (wanted?.open === part ? 'writing' : undefined)} onwrite={askFor}
  >
    {#snippet diagram(onwarning, onplay)}
      <!-- Turning from a decision to its result is not a move: a fresh Board shows it at once. -->
      {#key momentFen}
        <Board fen={boardFen} {orientation} movable={canPlayOn && !opponent.waiting ? 'both' : 'none'}
          refusal={opponent.waiting ? 'Turn off Auto reply to move for both sides.' : undefined}
          lastMove={shownLast}
          arrows={arrows}
          highlights={coach.highlights} gradeMark={variation.active ? opponent.isReply(variation.line.lastMove) ? undefined : mark : momentFen || onEnd ? undefined : mark}
          label="Review board" {onwarning} onmove={onplay} />
      {/key}
    {/snippet}
    {#snippet conversation()}
      <CoachPanel thread={coach} standalone closedPlaceholder="Choose a move" onsettings={e => onutility(e, questionStep.shown ? questionStep : undefined)}
        bind:question={() => drafts[draftKey] ?? '', (text) => (drafts[draftKey] = text)}
        onrestore={restoreDraft}
        onwhy={why}
        whyAbout={() => (asksGame ? undefined : whyAbout())}
        onboard={show} onBoard={talk.shown} here={{ gameId, show: showOwn }} aboutPlayer={asksGame}
        online={showChecked}
        placeholder={asksGame ? ABOUT_GAME : ownMistake ? askThought(ownMistake, narrow.on) : askAbout(askedMove, narrow.on)}
        closed={asksGame || askedMove || variation.active ? undefined : 'Choose a move to ask why about it'} />
    {/snippet}
  </Scoresheet>
{:else}
  <section class="screen">
    <h1>Review</h1>
    {#if kept}<p>{[summaryOf(kept), kept.opening, kept.date && dayInWords(kept.date)].filter(Boolean).join(' · ')}</p>{/if}
    {#if error}
      <!-- The game couldn't be loaded, for example after it was deleted from the game list. -->
      <p class="error" role="alert">{error}</p>
      <p><a href="#/">Back to the menu</a></p>
    {:else if isHere(gameId)}
      <p role="status">Grading the game on this device{gradingHere.total ? `: ${gradingHere.done} of ${gradingHere.total} positions` : ''}.</p>
      <progress max={gradingHere.total || 1} value={gradingHere.done}></progress>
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
  h3 { margin: 0 0 0.2rem; font-size: var(--type-lead); line-height: 1.1; font-weight: var(--weight-heavy); letter-spacing: var(--space-tightest); }
  /* On a short phone the names are in the top line: the offer comes straight under how it went. */
  @media (max-width: 820px) { .starting { gap: 0.5rem; padding-block: 0.5rem; } .starting p { line-height: 1.3; } }
  @media (max-width: 760px) and (max-height: 640px) { .starting { gap: 0.4rem; padding-block: 0.4rem; } }
  .begin { display: grid; flex: 1; gap: 0.5rem; padding-top: 0.5rem; }
  .begin > * { min-height: var(--tap); display: flex; align-items: center; justify-content: center; gap: 0.5rem; }
  .begin a { background: var(--primary); color: var(--primary-text); font-weight: var(--weight-bold); text-decoration: none; }
  .begin .light { background: var(--inset); color: var(--text); }
  .pending-review {
    display: flex; align-items: center; justify-content: space-between; gap: 0.5rem;
    flex-wrap: wrap; font-size: var(--type-14); font-weight: var(--weight-medium); color: var(--muted);
    padding: 0.35rem 0; border-bottom: 1px solid var(--line);
  }
  .pending-review a {
    color: var(--accent); font-size: inherit; min-height: var(--tap); display: inline-flex; align-items: center;
    text-decoration: underline; text-underline-offset: 2px;
  }
</style>
