<script lang="ts">
  // An Engine Game: the Player picks a colour and an opponent, and plays. A rated opponent plays like a
  // person where this device or the desktop has the model for it, and is the browser's Engine
  // otherwise. Live Coaching speaks up only on a Mistake or Blunder: it says what the move allows, at
  // once where the board and the Engine's line show it and from the Coach where they don't. After a
  // Blunder the Player first plays the opponent's best answer themselves (ADR 0024). They may take
  // the move back and look for a better one, which shows only when they ask or carry on. Hint gives
  // the idea first and the Engine's move second. The game in progress survives a reload. During
  // play the steps look back at earlier positions while the game waits at its latest, and a move
  // there starts the Player's own line, which shows no Move Grades or Winning Chances until they
  // press Analyze. Once the game is over its board is free: a move on it starts a variation. Back
  // to the game drops either.
  import { onDestroy, tick, untrack } from 'svelte';
  import { candidatesFrom, type GradedMove } from '@chess-coach/shared/analysis';
  import { expecting } from '@chess-coach/shared/chance-answer';
  import { INITIAL_FEN, legalMoves, otherSide, outcomeOfLine, playUci, SIDE_NAMES, turnOf, type PlayedMove, type Side } from '@chess-coach/shared/chess';
  import type { Analysis, Score } from '@chess-coach/shared/engine';
  import { GRADE_THRESHOLDS, GRADE_WORDS, isBadGrade, MATERIAL_FLOOR_CP, negateScore, scoreToCp, winningChances } from '@chess-coach/shared/grader';
  import { FULL_STRENGTH, isRatedOpponent, OPPONENT_RATINGS, opponentFor, opponentName, RATING_FOR_LEVEL, whyNextOpponent, type NextOpponent } from '@chess-coach/shared/opponent';
  import type { BlunderLook, EngineGameRecord } from '@chess-coach/shared/protocol';
  import { movePoints, whyFails } from '@chess-coach/shared/second-chance-why';
  import Board from '../components/Board.svelte';
  import CoachPanel from '../components/CoachPanel.svelte';
  import ConfirmDialog from '../components/ConfirmDialog.svelte';
  import GameEnd from '../components/GameEnd.svelte';
  import Piece from '../components/Piece.svelte';
  import Diagram from '../score/Diagram.svelte';
  import MoveList from '../components/MoveList.svelte';
  import StepButtons from '../components/StepButtons.svelte';
  import ThreatButton from '../components/ThreatButton.svelte';
  import Icon from '../score/Icon.svelte';
  import Mast from '../components/Mast.svelte';
  import VariationBar from '../components/VariationBar.svelte';
  import WinningChancesBar from '../components/WinningChancesBar.svelte';
  import { api } from '../lib/api.svelte.ts';
  import { punishingArrow, threatArrows, type BoardArrow } from '../lib/arrows.ts';
  import { CoachThread } from '../lib/coach.svelte.ts';
  import { analyse, analyseForCoach, engineStatus, gradeInPlay, threat } from '../lib/engine/engine.svelte.ts';
  import { localHint } from '../lib/lesson-clue.ts';
  import { Line } from '../lib/game.svelte.ts';
  import { gradeMark } from '../lib/grades.ts';
  import { LookBack, positionName } from '../lib/look-back.svelte.ts';
  import { narrow } from '../lib/narrow.svelte.ts';
  import { nextOpponentAway, saveFinishedEngineGame, syncOfflineGames } from '../lib/offline.ts';
  import { startReview } from '../lib/review-runs.svelte.ts';
  import { maiaOnDevice } from '../lib/maia/on-device.svelte.ts';
  import { opponentMove } from '../lib/opponent.ts';
  import { scoreFromAnalysis } from '../lib/position-score.ts';
  import { playerFirst, positionAfter, type PlayOnFrom } from '../lib/play-on.ts';
  import { profile } from '../lib/profile.svelte.ts';
  import { randomId } from '../lib/random-id.ts';
  import { router } from '../lib/router.svelte.ts';
  import { currentSlot, recordOf, type BetterMove, type Saved } from '../lib/game-slot.ts';
  import { store } from '../lib/storage.ts';
  import { ownMove, whatItAllows, whatItMisses, whatToLookAt, whatWasExpected, whyRight } from '../score/reasons.ts';
  import { threatSetting, ThreatView } from '../lib/threat.svelte.ts';
  import { stepLine, Variation, type Step } from '../lib/variation.svelte.ts';

  /** The position of the Player's own game to play on from; the form then asks only for the opponent. */
  let { from }: { from?: PlayOnFrom | undefined } = $props();


  const slot = currentSlot();
  let closed = false;
  let separate = $state(false);
  let saveFailed = $state(false);
  const line = new Line();
  const coach = new CoachThread();
  /**
   * The Coach on the Player's own line, a thread of its own: what it says about a line the game never
   * played stays out of the game's thread and its briefs (ADR 0009), and an answer still on its way
   * when the Player leaves the line is dropped with it.
   */
  const lineCoach = new CoachThread();
  /** The Player's own moves from a position of the game, graded by the browser's Engine (during play, once they press Analyze). */
  const variation = new Variation();
  /** During play, the earlier position the Player is looking at; the game stays at its latest. */
  const look = new LookBack(line);
  let game = $state<Saved | null>(null);
  let loaded = $state(false);
  /** Playing on takes the place of the game in progress on this device. */
  let replaces = $state(false);
  let side = $state<Side>('white');
  /** What the desktop said about its opponents; null until it answers, and away from it. */
  let opponents = $state<{ human: boolean; rating: number | null } | null>(null);
  /** The Player's rating on the opponents' scale, kept on the device for when the desktop is away. */
  let ownRating = $state<number | null>(null);
  /** Whether the Player is asked for the opponent's best answer after a Blunder, until the desktop knows they nearly always find it. */
  let asksReply = true;
  let saved = $state<Awaited<ReturnType<typeof saveFinishedEngineGame>> | null>(null);
  /** The opponent the Player's finished games lead to; null before the first. */
  let next = $state<NextOpponent | null>(null);
  let strength = $state<number>(RATING_FOR_LEVEL.casual);
  /** An opponent the Player picked stays, unless a game they finished against it is what moves the next one. */
  let picked: 'to play' | 'played' | undefined;
  const over = $derived(Boolean(saved));
  // Asked again once a game is over: it counts too.
  $effect(() => {
    if (over && picked) picked = 'played';
    let current = true;
    const offer = (n: NextOpponent | null) => {
      if (!current) return;
      if (picked === 'played' && n?.from === strength) picked = undefined;
      next = n;
    };
    if (api.state !== 'online') {
      opponents = null;
      void store.get<boolean>('asksReplyInPlay').then((r) => (asksReply = r ?? true));
      void store.get<number>('opponentScaleRating').then((r) => (ownRating ??= r ?? null));
      void nextOpponentAway().then(offer);
    } else {
      syncOfflineGames().then(() => api.request('opponent.info', {})).then(
        (info) => {
          opponents = info;
          ownRating = info.rating;
          void store.set('opponentScaleRating', info.rating);
          // A desktop from before these were added doesn't say.
          asksReply = info.asksReply ?? true;
          void store.set('asksReplyInPlay', asksReply);
          offer(info.next ?? null);
          void store.set('nextOpponent', info.next ?? null);
        },
        () => (opponents = null),
      );
    }
    return () => (current = false);
  });
  $effect(() => {
    const own = opponentFor(next, ownRating, profile.level);
    if (!picked) strength = own;
  });
  const whyThisOne = $derived(next?.strength === strength ? whyNextOpponent(next) : undefined);
  // In memory only while there is an opponent to play.
  $effect(() => {
    maiaOnDevice.start();
    return () => maiaOnDevice.stop();
  });
  /** How the opponent picked in the form plays. */
  const opponentNote = $derived.by(() => {
    if (!isRatedOpponent(strength)) return 'The Engine at full strength.';
    if (maiaOnDevice.ready || opponents?.human) return `Plays like a person rated about ${strength} on Lichess.`;
    const why = api.state === 'online' ? 'Your desktop doesn’t have the model that plays like a person yet.' : 'With your desktop connected, the opponent plays like a person.';
    return `The Engine, set to about ${strength} on Lichess. ${why}`;
  });
  let thinking = $state(false);
  let awaitingChoice = $state(false);
  /** After a Blunder: the Player plays the opponent's best answer, before they are told it. */
  const asking = $derived(awaitingChoice && Boolean(game?.offer?.asks));
  /** Their answer is being checked. */
  let checking = $state(false);
  /** When the question came up, unless a reload brought it back. */
  let askedAt: number | undefined;
  let notice = $state('');
  let hintLevel = $state(0);
  let hintArrow = $state<{ from: string; to: string; brush: 'green' } | null>(null);
  /** The Engine's move once shown, so Show the move says it once per position. */
  let shownMove: { fen: string; arrow: { from: string; to: string; brush: 'green' } } | null = null;
  /** A Hint in flight: a second click while it is answered does nothing. */
  let hinting = $state(false);
  let hintLine: Analysis | undefined;
  let saving = $state(false);
  let confirmingResign = $state(false);
  let confirmingNewGame = $state(false);
  /** The ⋯ Game menu, which gets the focus back once a question its items asked is answered. */
  let mast = $state<ReturnType<typeof Mast>>();
  let endActions = $state<HTMLDivElement>();
  let retrySave = $state<HTMLButtonElement>();
  let setupForm = $state<HTMLFormElement>();
  let screen = $state<HTMLElement>();

  const finished = $derived(Boolean(game?.result));
  const strengthName = $derived(opponentName(game?.strength ?? strength) ?? '');
  /** The Player turned the board; the Winning Chances bar turns with it. */
  let flipped = $state(false);
  const orientation = $derived<Side>(game ? (flipped ? otherSide(game.playerSide) : game.playerSide) : 'white');
  const playerToMove = $derived(game !== null && !finished && !thinking && !awaitingChoice && turnOf(line.fen) === game.playerSide);
  /** Away from the game's latest position during play: looking back, or trying the Player's own line from there. */
  const away = $derived(!finished && (look.active || variation.active));
  // Put the existing switch within reach on a phone. A take-back
  // decision still gets the whole row, with no steps.
  const switchByTurn = $derived(narrow.on && !finished && !away && !awaitingChoice);
  const coachIntro = $derived.by(() => {
    if (!game || away || (narrow.on && line.moves.length)) return undefined;
    if (!game.live) return 'Live Coaching is off in this game. Press Hint for a nudge.';
    if (!api.coachReady) return 'After a Mistake or Blunder you can take the move back. Press Hint for a nudge.';
    return narrow.on
      ? 'The Coach flags Mistakes and Blunders. Press Hint for a nudge.'
      : 'The Coach speaks up when a move is a Mistake or Blunder. Press Hint for a nudge.';
  });
  /** The Player's own line before Analyze: it shows no Move Grades or Winning Chances, and the Engine searches only for the game. */
  const unanalyzed = $derived(variation.active && !variation.analyzed);
  /** How far the game's moves are shown: a finished game's step, or during play the position looked at. */
  const gameCursor = $derived(finished ? line.cursor : look.cursor);
  /** The position on the board: the game's, the one looked back at, or the Player's own line. */
  const boardFen = $derived(variation.active ? variation.fen : look.active ? look.fen : line.fen);
  const shownLast = $derived(variation.active ? variation.line.lastMove : look.active ? look.lastMove : line.lastMove);
  /** Why the board takes no move while the game is on, in one line beside it. Away from the latest position every move is the Player's own line. */
  const refusal = $derived(away ? '' : thinking ? 'It’s the Engine’s move.' : awaitingChoice ? 'Take the move back or carry on first.' : '');
  /** Where the Player's own line branches from the game, in words: "after 8. Bb3", or "from the start". */
  const lineFrom = $derived(variation.from ? `after ${positionName(line.moves, variation.from)}` : 'from the start');
  /** The position the Coach last explained on the Player's own line: Analyze asks once per position. */
  let explained = $state<string | null>(null);
  /** The Coach panel's thread: the line's own while the board shows the Player's own line during play. */
  const shownCoach = $derived(away && variation.active ? lineCoach : coach);
  /** Analyze is offered until the line is graded and the Coach has explained the position shown. */
  const analyzeOffered = $derived(variation.active && (!variation.analyzed || (api.coachReady && explained !== variation.fen)));
  // The Player's last graded move keeps its symbol through the Engine's reply, unless the reply
  // landed on that square. Stepping through the game's moves, this follows the step shown.
  const mark = $derived.by(() => {
    if (!game || !finished) return undefined;
    const moves = line.moves.slice(0, gameCursor);
    for (let i = moves.length - 1; i >= Math.max(0, moves.length - 2); i--) {
      const m = moves[i] as PlayedMove;
      if (turnOf(m.fenBefore) !== game.playerSide) continue;
      const found = gradeMark(m, game.grades[i]);
      return found && moves.slice(i + 1).some((x) => x.uci.slice(2, 4) === found.square) ? undefined : found;
    }
    return undefined;
  });
  // The Engine's threat, shown while it's the Player's move: finding it is a search of its own
  // (the opponent's move as if they could move again), which would queue ahead of the Engine's reply.
  const threats = new ThreatView(threat);
  // The Blunder pause draws the move that punishes the Player's move: the Engine's best reply in
  // the position on the board, from the same search the bar shows (ADR 0007), so it costs nothing.
  const punishing = $derived.by(() => {
    if (!awaitingChoice || asking || !game || !analysis || analysis.fen !== line.fen) return [];
    const reply = candidatesFrom(analysis)[0];
    return punishingArrow(reply?.uci, reply?.san, otherSide(game.playerSide));
  });
  /** The better move the Player missed, once they press Show me. */
  const shownBetter = $derived.by((): BoardArrow[] => {
    const better = awaitingChoice && game?.offer?.shown ? game.offer.better : undefined;
    return better ? [{ from: better.uci.slice(0, 2), to: better.uci.slice(2, 4), kind: 'best', label: `Engine’s best: ${better.san}` }] : [];
  });
  /** The Coach may draw the reply that punishes the move too: one arrow says it. */
  const fromCoach = $derived(coach.arrows.filter((a) => !punishing.some((p) => p.from === a.from && p.to === a.to)));
  /** The Engine's best move on the Player's own line once it is analyzed, in green, from the search the bar shows. */
  const bestOnLine = $derived.by((): BoardArrow[] => {
    if (!variation.active || !variation.analyzed || analysis?.fen !== boardFen) return [];
    const best = candidatesFrom(analysis)[0];
    return best ? [{ from: best.uci.slice(0, 2), to: best.uci.slice(2, 4), kind: 'best', label: `Engine’s best: ${best.san}` }] : [];
  });
  // Hint, Coach and threat arrows are about the position to play from: away from it, and once the
  // game is over, the board shows none of them.
  const arrows = $derived(away ? bestOnLine : finished ? [] : [...threatArrows(threats.threat), ...punishing, ...shownBetter, ...fromCoach, ...(hintArrow ? [hintArrow] : [])]);

  $effect(() => {
    threats.follow(threatSetting.on && playerToMove && !away ? line.fen : null);
  });

  /**
   * Winning Chances and Move Grades wait until the game is over: after the opponent's move the bar
   * gave away more than one in three of the turns where something was there to see (ADR 0032). The
   * Player's own line shows them once they press Analyze.
   */
  const barShown = $derived(finished || (variation.active && variation.analyzed));
  /** The browser Engine's analysis of the position on the board: for the bar, and for the reply that punishes a Blunder (ADR 0007). */
  let analysis = $state<Analysis | null>(null);
  // A drawn game reads level: a repetition or an agreed draw is one the position alone doesn't show.
  const position = $derived(game?.result === '1/2-1/2' && !variation.active ? { score: { cp: 0 }, pov: turnOf(line.fen) } : scoreFromAnalysis(boardFen, analysis));
  $effect(() => {
    // The Player's own line waits for Analyze, so its positions never queue ahead of the Engine's reply.
    if (!game || unanalyzed) return;
    const fen = boardFen;
    const show = (a: Analysis) => {
      // A search starting over on a position the bar already has doesn't set it back.
      if (boardFen === fen && !(analysis?.fen === fen && analysis.depth > a.depth)) analysis = a;
    };
    if (barShown || awaitingChoice) void analyse(fen, show).then(show);
    // The search that grades the Player's move is under way while they think.
    else if (turnOf(line.fen) === game.playerSide) void analyse(line.fen);
  });

  void restore();
  onDestroy(() => {
    // Returning to Play resumes an unfinished move. Its old screen must
    // not also reply when the Engine eventually loads.
    closed = true;
    if (!game?.result) game = null;
  });

  // A finished game that only this device holds (the desktop was away, or a reload came before
  // the desktop answered) is sent again once the desktop is reachable. The desktop knows an Engine
  // Game by its id, so it is never saved twice, and the answer brings the Review link back.
  $effect(() => {
    if (api.state === 'online') untrack(() => {
      if (game?.result && (saved === 'queued' || saveFailed)) void save();
    });
  });

  // Back or Forward to the Engine Game puts back the Player's place once the game on this device is read.
  const contentShown = router.loadsLater();
  $effect(() => {
    if (loaded) contentShown();
  });

  async function restore(): Promise<void> {
    const g = await slot.load();
    if (closed) return;
    separate = slot.separate;
    saveFailed = slot.failed;
    // A finished game this device couldn't keep yet comes first: it is the only copy.
    if (from && !(g?.result && (!g.saved || saveFailed))) replaces = Boolean(g && !g.result && g.moves.length);
    // Asked to play from a link, a game that is over and on the desktop makes room for the next; Back still finds its card.
    else if (g && !(g.result && typeof g.saved === 'object' && g.saved && !router.returned)) {
      game = g;
      line.reset(g.from && positionAfter(g.from), g.moves);
      if (g.result) {
        saved = g.saved ?? null;
        if (!g.saved || saveFailed || (saved === 'queued' && api.state === 'online')) void save();
      } else if (g.offer) {
        // The Player had not answered the takeback offer: show it again and wait for their choice.
        awaitingChoice = true;
        if (!g.offer.asks) coach.say(g.offer.comment ?? `${g.offer.san} was ${GRADE_WORDS[g.offer.grade]}.`);
        if (g.offer.shown) sayBetter(g.offer.better);
      } else {
        const last = line.moves.at(-1);
        // A reload while the Player's last move was being graded: grade it again, then the game ends there or the Engine replies.
        if (last && !g.grades[line.moves.length - 1] && turnOf(last.fenBefore) === g.playerSide) void respond(line.moves.length, last);
        // Over on the board but not saved as over (the app closed in between): end it, rather than ask the Engine for a move.
        else if (outcomeOfLine(line.startFen, line.moves)) void checkEnd();
        else if (turnOf(line.fen) !== g.playerSide) void engineMove();
      }
    }
    loaded = true;
  }

  async function persist(): Promise<void> {
    if (!game) return;
    const editing = game;
    try {
      const kept = await slot.write($state.snapshot(game));
      if (game !== editing || !kept) return;
      game.clientId = kept.clientId;
      separate = slot.separate;
      saveFailed = false;
      if (kept.saved) saved = kept.saved;
    } catch {
      if (game === editing) saveFailed = true;
    }
  }

  async function startGame(e: SubmitEvent): Promise<void> {
    e.preventDefault();
    let live = true;
    if (api.state === 'online') {
      try {
        live = (await api.request('settings.get', {})).liveCoachingDefault;
      } catch {
        // keep the default
      }
    }
    if (closed || game) return;
    const started: Saved = { clientId: randomId(), playerSide: side, strength, moves: [], grades: [], live, startedAt: new Date().toISOString() };
    if (from) {
      await slot.write(undefined).catch(() => undefined);
      // A game that can't be written stays with the slot, and its screen offers to try again.
      await slot.write({ ...started, playerSide: from.side, from: { startFen: from.startFen, moves: from.moves } }).catch(() => undefined);
      // The plain address opens the game, now and after a reload.
      location.replace('#/engine-game');
      return;
    }
    game = started;
    line.reset();
    backToGame();
    coach.reset();
    saved = null;
    notice = '';
    awaitingChoice = false;
    clearHint();
    await tick();
    boardAfterButton();
    await persist();
    if (side === 'black') await engineMove();
  }

  function clearHint(): void {
    hintLevel = 0;
    hintLine = undefined;
    hintArrow = null;
    shownMove = null;
  }

  /** Shows the position after `cursor` of the game's moves: a finished game's step, or during play a look back. */
  function showGameAt(cursor: number): void {
    if (finished) line.goTo(cursor);
    else look.goTo(cursor);
  }

  /**
   * A move on a board that shows an earlier position, or a finished game's: the game's own next
   * move steps to it; any other starts the Player's own line from the position shown, or carries on
   * the one shown. During play the line waits for Analyze before it is graded.
   */
  function explore(uci: string): void {
    const to = variation.gameStep(uci, line.moves, gameCursor);
    if (to !== null) {
      leaveLine();
      showGameAt(to);
    } else variation.play(uci, { cursor: gameCursor, fen: finished ? line.fen : look.fen, analyzeLater: !finished });
  }

  /** Steps through the Player's own line while the board shows one, otherwise through the game's moves. */
  function step(where: Step): void {
    if (awaitingChoice) return;
    if (variation.active) stepLine(variation.line, where);
    else if (finished) stepLine(line, where);
    else look.step(where);
  }

  /** A move picked in the move list: the board leaves the Player's own line for it. The take-back choice keeps the board on the move it is about. */
  function pickMove(cursor: number): void {
    if (awaitingChoice) return;
    leaveLine();
    showGameAt(cursor);
  }

  /** Drops the Player's own line, with what the Coach said about it, an answer still on its way included. */
  function leaveLine(): void {
    lineCoach.reset();
    explained = null;
    variation.leave();
  }

  /** Back to the game: the board shows the game's latest position, where its next move is played. */
  function backToGame(): void {
    leaveLine();
    look.leave();
  }

  /**
   * The game's status card at the panel's top, from its first line: a phone's short panel may be
   * scrolled past it, to a move looked back at, when the game ends or asks for a choice.
   */
  async function statusInView(): Promise<void> {
    await tick();
    const card = screen?.querySelector<HTMLElement>('.game-status');
    const panel = card?.closest<HTMLElement>('.panel-body');
    if (card && panel) panel.scrollTop += card.getBoundingClientRect().top - panel.getBoundingClientRect().top;
  }

  /** The bar's Back to the game, which goes with the bar: the game's status in view, and the focus on the board, where the next move is played. */
  async function backFromBar(): Promise<void> {
    backToGame();
    await statusInView();
    boardAfterButton();
  }

  /** The button just pressed went away: the keyboard goes to the board, not to the top of the page. */
  function boardAfterButton(): void {
    if (!document.activeElement || document.activeElement === document.body) screen?.querySelector<HTMLElement>('.board')?.focus({ preventScroll: true });
  }

  /**
   * Analyze on the Player's own line during play: the browser Engine grades its moves and draws its
   * best move (ADR 0007), and the Coach answers one Why Question about the position shown, as in a
   * Review. Moving pieces on the line never calls the Coach; only this does.
   */
  async function analyze(): Promise<void> {
    if (!game || !variation.active || lineCoach.busy) return;
    variation.analyze();
    if (!api.coachReady || explained === variation.fen) return;
    explained = variation.fen;
    const { label, ...asked } = variation.question(line.moves);
    await lineCoach.ask({ job: 'why', ...asked, playerSide: game.playerSide }, label);
  }

  async function onmove(uci: string): Promise<void> {
    if (asking) return expect(uci);
    if (finished || away) return explore(uci);
    if (!game || !playerToMove) return;
    const ply = line.moves.length + 1;
    const m = line.play(uci);
    if (!m) return;
    clearHint();
    coach.clearAnnotations();
    notice = '';
    game.moves = line.moves.map((x) => x.uci);
    const playing = game;
    await persist();
    if (game === playing && !game.result) await respond(ply, m);
  }

  /** The latest move's Move Grade, on its way: a game that ends waits for it. */
  let grading: Promise<GradedMove | undefined> = Promise.resolve(undefined);

  /**
   * After the Player's move: the game ends there, or Live Coaching or the opponent answers it. Either
   * way the move gets its Move Grade. The opponent waits for it only while Live Coaching may still
   * offer the move back.
   */
  async function respond(ply: number, m: PlayedMove): Promise<void> {
    const playing = game;
    if (!playing) return;
    const goesOn = () => game === playing && !playing.result;
    thinking = true;
    let onFine = (): void => undefined;
    const fine = new Promise<undefined>((r) => (onFine = () => r(undefined)));
    // Without a grade, which only an Engine that broke off leaves, the game goes on.
    grading = grade(ply, m, onFine).catch(() => undefined);
    if (outcomeOfLine(line.startFen, line.moves)) {
      await grading;
      if (goesOn()) await checkEnd();
      if (game === playing) thinking = false;
      return;
    }
    // Live Coaching needs no Coach: the board and the Engine's line give the reason then.
    const g = playing.live ? await Promise.race([grading, fine]) : undefined;
    if (!goesOn()) return;
    if (g && isBadGrade(g.grade) && playing.live) return offerTakeback(ply, m, g);
    // A grade that comes after the opponent's move is kept too.
    void grading.then(() => (goesOn() ? persist() : undefined));
    await engineMove();
  }

  /** Every move the Player makes gets its Move Grade. */
  async function grade(ply: number, m: PlayedMove, onFine: () => void): Promise<GradedMove> {
    const playing = game;
    // With the moves before it, so a move that repeats a position a third time is graded as a draw.
    const g = await gradeInPlay(ply, m.fenBefore, m.uci, m.fenAfter, { startFen: line.startFen, moves: line.moves.slice(0, ply - 1) }, onFine);
    if (game && game === playing && !game.result) game.grades[ply - 1] = g.grade;
    return g;
  }

  /**
   * Live Coaching offers a Mistake or Blunder back, and says what is wrong with it: what the board
   * and the Engine's line confirm, or else the Coach. Without one, or when it can't answer, the reply to look at.
   */
  async function offerTakeback(ply: number, m: PlayedMove, g: GradedMove): Promise<void> {
    if (!game) return;
    const playing = game;
    const question = await questionFor(m, g);
    if (game !== playing || game.result) return;
    // The takeback offer is saved with the game, so a reload shows it again instead of letting the Engine reply.
    const better = betterThan(g);
    game.offer = { san: m.san, grade: g.grade, ...(better ? { better } : {}), ...question };
    if (question) game.looks = [...(game.looks ?? []), { position: m.fenBefore, uci: m.uci, at: new Date().toISOString(), grade: g.grade, reason: question.comment }];
    await persist();
    if (game !== playing || game.result) return;
    // The choice is about the move just played: a look back taken while it was graded ends, so the
    // board shows that move and the choice is at the top of the panel, in its first screen.
    const wasAway = away;
    backToGame();
    thinking = false;
    // What was said before is about another move: this one stands first, also on a phone.
    coach.fold();
    awaitingChoice = true;
    if (wasAway) void statusInView();
    askedAt = performance.now();
    const offer = game.offer;
    if (question) return void whyBetter(offer, g).catch(() => undefined);
    // What the board and the Engine's line confirm is said at once. The Coach is asked only where they
    // show nothing: the browser's Move Grade triggers it, the desktop's Engine supplies its facts (ADR 0007).
    const find = async () => {
      const said = lookAt(m)?.reason ?? (await whatAllowed(g).catch(() => undefined)) ?? (await missedChance(g).catch(() => undefined));
      void whyBetter(offer, g).catch(() => undefined);
      return said ?? (api.coachReady ? undefined : toLookAt(g));
    };
    let comment = await coach.sayOrAsk(find, {
      job: 'live',
      fen: m.fenBefore,
      recentMoves: line.moves.slice(0, ply - 1).map((x) => x.san),
      playerSide: game.playerSide,
      moveUci: g.uci,
    });
    // Answered by now, or asked about another move.
    if (game !== playing || game.offer !== offer) return;
    if (!comment) {
      comment = await toLookAt(g);
      if (game !== playing || game.offer !== offer) return;
      coach.say(comment);
    }
    offer.comment = comment;
    await persist();
  }

  /** Why the better move is better, with a few searches more, while the Player reads what theirs allows. */
  async function whyBetter(offer: NonNullable<Saved['offer']>, g: GradedMove): Promise<void> {
    const best = g.candidates[0];
    const open = () => game?.offer === offer && !offer.shown;
    if (!best || !offer.better || !engineStatus.ready) return;
    const { pv } = await lineAfter(g);
    if (!pv.length) return;
    // The choice made, the Engine is the opponent's again.
    const search = (fen: string, multiPv?: number) => (open() ? analyse(fen, undefined, multiPv) : Promise.reject(new Error('The choice is made.')));
    const points = await movePoints(search, g, pv);
    if (!open()) return;
    offer.better.why = whyRight(g.fenBefore, best.uci, best.pv.slice(1), best.score, points.best, { uci: g.uci, replies: pv }).why.join(' ');
    await persist();
  }

  /**
   * After a Blunder the Player looks for the opponent's best answer before they are told it: most
   * Blunders fall to a move they would find from the other side (ADR 0024). Only where the board and
   * the Engine's line show why it fails, so there is something to find, and once for the same move.
   */
  async function questionFor(m: PlayedMove, g: GradedMove): Promise<{ comment: string; asks: { found: string } } | undefined> {
    if (g.grade !== 'Blunder' || !asksReply || legalMoves(m.fenAfter).length < 2 || lookAt(m)) return undefined;
    const comment = await whatAllowed(g).catch(() => undefined);
    return comment ? { comment, asks: { found: (await whatAllowed(g, true)) ?? comment } } : undefined;
  }

  /** The question already asked about a Blunder, in this game. */
  const lookAt = (m: PlayedMove) => game?.looks?.findLast((l) => l.position === m.fenBefore && l.uci === m.uci);

  /** The Move Grades of the moves taken back, unless the same move was played again and kept. */
  const takenBack = $derived((game?.looks ?? []).flatMap((l) =>
    l.takenBack && l.grade && !line.moves.some((m) => m.fenBefore === l.position && m.uci === l.uci) ? [l.grade] : []));

  /** The saved game's id while a Mistake or Blunder in it is left whose better move the Player wasn't told and hasn't looked for (ADR 0017). */
  const worstToTry = $derived(finished && !saveFailed && saved && typeof saved === 'object' && line.moves.some((m, i) => {
    const grade = game?.grades[i];
    return grade && isBadGrade(grade) && !game?.looks?.some((l) => l.position === m.fenBefore && (l.told || l.takenBack));
  }) ? saved.id : null);

  /** What is kept about the move the offer is about. */
  function keepLook(m: PlayedMove, offer: NonNullable<Saved['offer']>, what: Pick<BlunderLook, 'takenBack' | 'told'>): void {
    const look = lookAt(m);
    if (look) Object.assign(look, what);
    else game!.looks = [...(game!.looks ?? []), { position: m.fenBefore, uci: m.uci, at: new Date().toISOString(), grade: offer.grade, ...what }];
  }

  /** What the Player plays as the opponent's best answer, and then what the Engine says to it. */
  async function expect(uci: string): Promise<void> {
    const offer = game?.offer;
    const m = line.lastMove;
    if (!offer?.asks || !m || checking) return;
    const look = lookAt(m);
    if (look) Object.assign(look, { reply: uci, ...(askedAt === undefined ? {} : { replyMs: Math.round(performance.now() - askedAt) }) });
    checking = true;
    try {
      const search = (fen: string, multiPv?: number) => analyse(fen, undefined, multiPv);
      const replies = (await search(m.fenAfter)).lines[0]?.pv ?? [];
      const expected = await expecting(search, { move: { ply: line.moves.length, fenAfter: m.fenAfter }, replies }, uci);
      const best = playUci(m.fenAfter, replies[0] ?? '')?.san;
      if (game?.offer !== offer || !offer.asks) return;
      if (expected && best) offer.comment = `${whatWasExpected(expected, best, SIDE_NAMES[turnOf(m.fenAfter)])} ${ownMove(m.san, [expected.san, best], expected.san === best ? offer.asks.found : offer.comment!)}`;
    } catch {
      // The Engine broke off: the reason is still known.
    } finally {
      checking = false;
    }
    if (game?.offer === offer) await tell();
  }

  /** The reason kept back while the Player looked for the answer. */
  async function tell(): Promise<void> {
    if (!game?.offer?.asks) return;
    delete game.offer.asks;
    coach.say(game.offer.comment!);
    await persist();
  }

  /** The Engine's line after a graded move: from the search before it where that listed it, or one of the position after it. */
  async function lineAfter(g: GradedMove): Promise<{ pv: string[]; score?: Score }> {
    const listed = g.candidates.find((c) => c.uci === g.uci)?.pv.slice(1);
    return listed ? { pv: listed } : (await analyse(g.fenAfter)).lines[0] ?? { pv: [] };
  }

  /** What is said where nothing shows why a move fails and no Coach answers. */
  async function toLookAt(g: GradedMove): Promise<string> {
    return whatToLookAt(g, (await lineAfter(g).catch(() => ({ pv: [] }))).pv);
  }

  /** The chance a Mistake missed, by name: the Coach's brief says only that there was one. */
  async function missedChance(g: GradedMove): Promise<string | undefined> {
    return engineStatus.ready || !api.coachReady ? whatItMisses(g, (await lineAfter(g)).pv) : undefined;
  }

  /** Why a Mistake fails, from the searches that graded it and a few of one line each: no Coach call. */
  async function whatAllowed(g: GradedMove, found = false): Promise<string | undefined> {
    const best = g.candidates[0];
    // Before the browser's Engine is here the Coach answers sooner than it would.
    if (!best || (!engineStatus.ready && api.coachReady)) return undefined;
    const score = negateScore(g.playedScore);
    const { pv, score: after } = await lineAfter(g);
    // Scored otherwise than its line: a draw by the game's moves so far, which the line doesn't show.
    if (!pv.length || (after && scoreToCp(after) !== scoreToCp(score))) return undefined;
    return whatItAllows(g, pv, await whyFails((fen, multiPv) => analyse(fen, undefined, multiPv), g.fenBefore, g.uci, { pv, score }, best), found);
  }

  /** The move the Player missed, from the search that graded theirs, so it costs no other. */
  function betterThan(g: GradedMove): BetterMove | undefined {
    const best = g.candidates[0];
    if (!best || best.uci === g.uci) return undefined;
    const replies = g.candidates.find((c) => c.uci === g.uci)?.pv.slice(1) ?? [];
    return { uci: best.uci, san: best.san, why: whyRight(g.fenBefore, best.uci, best.pv.slice(1), best.score, {}, { uci: g.uci, replies }).why.join(' ') };
  }

  function sayBetter(better: BetterMove | undefined): void {
    if (!better) return;
    // "exd5, which takes …" rather than the move's name twice.
    const why = better.why.startsWith(`${better.san} `) ? `, which ${better.why.slice(better.san.length + 1)}` : `. ${better.why}`;
    coach.say(`The better move was ${better.san}${better.why ? why : '.'}`);
  }

  /** Names and draws the better move, with no Coach call; the choice stays open. */
  async function showBetter(): Promise<void> {
    if (!game?.offer?.better || game.offer.shown) return;
    game.offer.shown = true;
    keepLook(line.lastMove!, game.offer, { told: true });
    sayBetter(game.offer.better);
    // The button goes once it is pressed: the keyboard goes on to the choice beside it.
    await tick();
    if (document.activeElement === document.body) screen?.querySelector<HTMLElement>('.choices .primary')?.focus({ preventScroll: true });
    await persist();
  }

  async function takeBack(): Promise<void> {
    if (!game || !awaitingChoice) return;
    const shown = game.offer?.shown ? game.offer.better : undefined;
    const m = line.lastMove!;
    // It was played: it counts after the game, and comes back in Second chances.
    if (game.offer) keepLook(m, game.offer, { takenBack: true });
    // The Player has another look from the position before the move, wherever they were looking.
    backToGame();
    line.takeBack(1);
    game.moves = line.moves.map((x) => x.uci);
    game.grades = game.grades.slice(0, line.moves.length);
    delete game.offer;
    awaitingChoice = false;
    coach.drop();
    coach.say(shown ? `Move taken back. The better move was ${shown.san}.` : 'Move taken back. Have another look.');
    await tick();
    boardAfterButton();
    await persist();
  }

  async function carryOn(): Promise<void> {
    if (!game || !awaitingChoice) return;
    // The move is behind them, so what they missed no longer spoils a second try.
    const missed = game.offer?.shown ? undefined : game.offer?.better;
    if (missed) keepLook(line.lastMove!, game.offer!, { told: true });
    delete game.offer;
    awaitingChoice = false;
    coach.drop();
    sayBetter(missed);
    await tick();
    boardAfterButton();
    await persist();
    await engineMove();
  }

  async function engineMove(): Promise<void> {
    if (!game || game.result) return;
    const playing = game;
    thinking = true;
    try {
      const uci = await opponentMove(playing.strength, line.fen, {
        startFen: playing.from?.startFen ?? line.startFen,
        moves: [...(playing.from?.moves ?? []), ...line.moves.map((m) => m.uci)],
      });
      if (game !== playing || game.result) return;
      line.play(uci);
      game.moves = line.moves.map((x) => x.uci);
      await persist();
      if (outcomeOfLine(line.startFen, line.moves)) await grading;
      if (game === playing && !game.result) await checkEnd();
    } finally {
      if (game === playing) thinking = false;
    }
  }

  async function checkEnd(): Promise<boolean> {
    const o = outcomeOfLine(line.startFen, line.moves);
    if (!o) return false;
    const result = o.winner === 'white' ? '1-0' : o.winner === 'black' ? '0-1' : '1/2-1/2';
    const why: Record<string, string> = {
      checkmate: 'checkmate',
      stalemate: 'stalemate',
      insufficient: 'insufficient material',
      draw: 'the fifty-move rule',
      repetition: 'threefold repetition',
    };
    await finish(result, why[o.reason] ?? o.reason);
    return true;
  }

  async function finish(result: EngineGameRecord['result'], termination: string): Promise<void> {
    if (!game || game.result) return;
    const ending = game;
    game.result = result;
    game.termination = termination;
    game.finishedAt = new Date().toISOString();
    delete game.offer;
    confirmingResign = false;
    awaitingChoice = false;
    notice = '';
    // The finished game's card says how it went: the Coach's lines from during play go, and so do a
    // look back and a line of the Player's own. The one time the board doesn't stay where the Player
    // is looking: when the Engine's reply ends the game, it shows the final position the card is about.
    backToGame();
    coach.reset();
    await save();
    if (game !== ending) return;
    // Resign and an agreed draw take away the button that ended the game: carry on from the card's
    // first action, Review this game (or New game while the game waits on this device).
    await statusInView();
    const focusLost = !document.activeElement || document.activeElement === document.body;
    if (focusLost) (retrySave ?? screen?.querySelector<HTMLElement>('.action-bar a.primary') ?? endActions?.querySelector<HTMLElement>('a, button'))?.focus({ preventScroll: true });
  }

  /** New game is safe as soon as the queue commits. A late answer only
   * belongs to the game that asked, even if its successor is already on screen. */
  async function save(): Promise<void> {
    if (!game?.result || saving) return;
    const ending = game;
    saving = true;
    try {
      if (!saved || saveFailed) await persist();
      if (game !== ending || saveFailed || saved !== 'queued') return;
      const where = await saveFinishedEngineGame(recordOf(game));
      if (game === ending) saved = where;
    } finally {
      if (game === ending) saving = false;
    }
  }

  /** Resign asks first (ConfirmDialog focuses Keep playing, so a stray Enter does not end the game). */
  function askResign(): void {
    if (!game || finished) return;
    confirmingNewGame = false;
    confirmingResign = true;
  }

  async function keepPlaying(): Promise<void> {
    confirmingResign = false;
    await tick();
    mast?.focus();
  }

  async function resign(): Promise<void> {
    if (!game || finished || !confirmingResign) return;
    confirmingResign = false;
    await finish(game.playerSide === 'white' ? '0-1' : '1-0', 'resignation');
  }

  async function offerDraw(): Promise<void> {
    if (!game || finished || thinking) return;
    const playing = game;
    thinking = true;
    try {
      const a = await analyse(line.fen);
      if (game !== playing || game.result) return;
      const top = a.lines[0];
      // The score is from the side to move; turn it to the Engine's view.
      const score = top ? (turnOf(line.fen) === game.playerSide ? negateScore(top.score) : top.score) : { cp: 0 };
      if (acceptsDraw(score, line.moves.length)) await finish('1/2-1/2', 'draw agreed');
      else notice = 'The Engine declines the draw.';
    } finally {
      if (game === playing) thinking = false;
    }
  }

  /**
   * The Engine agrees a draw as a person would: when it is a piece or more behind (the Grader's
   * material floor) or facing mate, or from move 20 in a level game, where neither side is an
   * Inaccuracy's worth of winning chances ahead. A small edge in the opening is no reason to stop.
   */
  function acceptsDraw(engineScore: Score, plies: number): boolean {
    if (scoreToCp(engineScore) <= -MATERIAL_FLOOR_CP) return true;
    return plies >= 40 && Math.abs(winningChances(engineScore)) < GRADE_THRESHOLDS.Inaccuracy;
  }

  /** New game in the middle of a game asks first, like Resign; otherwise it starts over at once. */
  async function askNewGame(): Promise<void> {
    if (game && !game.result && line.moves.length) {
      confirmingResign = false;
      confirmingNewGame = true;
    } else await newGame();
  }

  async function cancelNewGame(): Promise<void> {
    confirmingNewGame = false;
    await tick();
    mast?.focus();
  }

  async function newGame(): Promise<void> {
    if (game?.result && (!saved || saveFailed)) return;
    // Detach a pending Engine reply before clearing the slot.
    const previous = game;
    game = null;
    try {
      await slot.write(undefined);
    } catch {
      game = previous;
      notice = 'This device couldn’t clear the game. Check your storage and try again.';
      return;
    }
    thinking = false;
    saving = false;
    separate = false;
    saveFailed = false;
    flipped = false;
    saved = null;
    confirmingResign = false;
    confirmingNewGame = false;
    notice = '';
    backToGame();
    coach.reset();
    clearHint();
    line.reset();
    // The button that started over is gone with the game: carry on from the form's first control.
    await tick();
    setupForm?.querySelector<HTMLElement>('input:checked')?.focus();
  }

  async function hint(): Promise<void> {
    if (!game || !playerToMove || away || hinting) return;
    // Show the move once per position: another click brings the arrow back, with no new line.
    if (shownMove?.fen === line.fen) {
      hintArrow = shownMove.arrow;
      return;
    }
    hinting = true;
    hintLevel++;
    try {
      if (hintLevel === 1 && api.coachReady) {
        await coach.ask({ job: 'hint', fen: line.fen, recentMoves: line.sansUntilCursor(), playerSide: game.playerSide }, 'Hint, please.');
        return;
      }
      // Without a Coach, the nudge and the reveal use the same Engine line.
      const fen = line.fen;
      let a: Analysis;
      try {
        a = hintLine ?? await analyseForCoach(fen);
      } catch (err) {
        if (!hintLevel || line.fen !== fen) return;
        hintLevel--;
        coach.sayError(err);
        return;
      }
      if (!hintLevel || line.fen !== fen || !playerToMove) return;
      hintLine = a;
      const best = candidatesFrom(a)[0];
      if (best && hintLevel === 1) coach.say(localHint(fen, best.san));
      else if (best) {
        hintArrow = { from: best.uci.slice(0, 2), to: best.uci.slice(2, 4), brush: 'green' };
        shownMove = { fen, arrow: hintArrow };
        coach.say(`The Engine’s move: ${best.san}.`);
      }
    } finally {
      hinting = false;
    }
  }

  async function toggleLive(): Promise<void> {
    if (!game) return;
    game.live = !game.live;
    // The next game starts the way this one was left.
    void api.request('settings.update', { liveCoachingDefault: game.live }).catch(() => undefined);
    await persist();
  }

  function resultText(g: Saved): string {
    if (g.result === '1/2-1/2') return g.termination === 'draw agreed' ? 'Draw agreed.' : `Draw by ${g.termination}.`;
    return `${outcomeOf(g) === 'won' ? 'You won' : 'The Engine won'} by ${g.termination}.`;
  }

  /** How the game went for the Player, which colours the end-of-game card. */
  function outcomeOf(g: Saved): 'won' | 'lost' | 'drawn' {
    if (g.result === '1/2-1/2') return 'drawn';
    return (g.result === '1-0') === (g.playerSide === 'white') ? 'won' : 'lost';
  }
</script>

{#snippet liveSwitch()}
  {#if game}
    <label class="toggle">
      <input type="checkbox" checked={game.live} onchange={toggleLive} aria-label="Live Coaching in this game" />
      {#if switchByTurn}<span>Live<i>&nbsp;Coaching</i></span>{:else}Live Coaching in this game{/if}
    </label>
  {/if}
{/snippet}

<!-- What ends or abandons the game sits behind the menu, away from Hint; each still asks first. -->
{#snippet gameItems()}
  <button type="button" role="menuitem" onclick={offerDraw} disabled={thinking || awaitingChoice}>Offer a draw</button>
  <button type="button" role="menuitem" class="danger" onclick={askResign}>Resign</button>
  <button type="button" role="menuitem" onclick={askNewGame}>New game</button>
{/snippet}

{#snippet hintButton()}
  <button type="button" class="hint" onclick={hint} disabled={!playerToMove || coach.busy || hinting}
    title={awaitingChoice ? 'Hint comes back once you’ve decided on the take-back' : undefined}><Icon name="bulb" /> {hintLevel === 0 ? 'Hint' : 'Show the move'}</button>
{/snippet}

{#snippet stepsOf(part: 'back' | 'on')}
  <StepButtons only={part} onfirst={() => step('first')} onprevious={() => step('previous')} onnext={() => step('next')} onlast={() => step('last')} />
{/snippet}

<section class="screen engine-game" class:board-screen={!!game} class:preparing={!game} bind:this={screen}>
  {#if !game}
    <header class="frame-head"><h1>Engine Game</h1></header>
  {:else}
    <Mast bind:this={mast} title={narrow.on ? `You play ${SIDE_NAMES[game.playerSide]}` : 'Engine Game'} name="Engine Game" back={{ href: '#/', text: 'Menu', label: 'Main menu' }}
      menu={{ label: 'Game options', text: '⋯ Game' }} items={finished ? undefined : gameItems} onflip={() => (flipped = !flipped)}>
      {#snippet line()}
        {#if narrow.on}<p class="head-line">Engine strength: {strengthName}</p>
        {:else}<p class="head-line">You play {SIDE_NAMES[game!.playerSide]} · <span>Engine strength: {strengthName}</span></p>{/if}
      {/snippet}
      {#snippet tools()}
        {#if finished && variation.active}<VariationBar place="header" back="Undo" label="Back to the game" onback={leaveLine} />{/if}
        <!-- Show threat is about the position to play from, so it goes while the Player looks away from it. -->
        {#if !finished && !away}<ThreatButton view={threats} />{/if}
      {/snippet}
    </Mast>
  {/if}
  {#if !loaded}
    <p class="muted">Loading…</p>
  {:else if !game}
    <form class="setup" onsubmit={startGame} aria-label="New Engine Game" bind:this={setupForm}>
      <div class="preview"><Diagram fen={from?.fen ?? INITIAL_FEN} side={from?.side ?? side} /></div>
      {#if from}
        <div class="colours">
          <h2>You have {SIDE_NAMES[from.side]}, and you are winning</h2>
          <p>Now win it.</p>
          {#if replaces}<p class="muted">This takes the place of your game in progress.</p>{/if}
        </div>
      {:else}
        <fieldset class="colours">
          <legend>Your colour</legend>
          <div class="options">
            {#each (['white', 'black'] as const) as colour (colour)}
              <label>
                <input type="radio" name="colour" bind:group={side} value={colour} />
                {SIDE_NAMES[colour]}
                <span><Piece role="king" color={colour} /></span>
              </label>
            {/each}
          </div>
        </fieldset>
      {/if}
      <fieldset class="strength">
        <legend>Your opponent’s strength</legend>
        <div class="options">
          {#each [...OPPONENT_RATINGS, FULL_STRENGTH] as value (value)}
            <label>
              <input type="radio" name="strength" bind:group={strength} {value} onchange={() => (picked = 'to play')} />
              {#if isRatedOpponent(value)}<i class="visually-hidden">About</i> {value}{:else}{opponentName(value)}{/if}
            </label>
          {/each}
        </div>
        <p class="opponent muted" role="status">{#if whyThisOne}<strong>{whyThisOne}</strong>{/if}{whyThisOne ? ' ' : ''}{opponentNote}{ownRating === null || whyThisOne ? '' : ` You are about ${ownRating} there.`}</p>
      </fieldset>
      {#if from}<p class="muted">{playerFirst(from) ? 'You move first.' : 'Your opponent moves first.'}</p>{/if}
      <button type="submit">{from ? 'Play on' : 'Start the Engine Game'}</button>
    </form>
  {:else}
    <div class="board-layout">
      <div class="board-col">
        <div class="board-and-bar">
          <div class="with-bar">
            {#if barShown}<WinningChancesBar score={position?.score ?? null} pov={position?.pov ?? 'white'} {orientation} />{/if}
            <Board
              fen={boardFen}
              {orientation}
              movable={finished || away ? 'both' : asking && !checking ? otherSide(game.playerSide) : playerToMove ? game.playerSide : 'none'}
              lastMove={shownLast ? { from: shownLast.uci.slice(0, 2), to: shownLast.uci.slice(2, 4) } : undefined}
              {arrows}
              highlights={away ? [] : coach.highlights}
              gradeMark={variation.active ? variation.mark : mark}
              {onmove}
              {refusal}
              label="Engine Game board"
            />
          </div>
        </div>
      </div>
      <div class="side panel" class:opening={switchByTurn && !line.moves.length} class:playing={switchByTurn}>
        {#if finished && variation.active}<VariationBar place="panel" back="Back to the game" onback={leaveLine} />{/if}
        {#if away}
          <!-- At the panel's top while the board is away from the game's latest position, at every
               size: what the board shows, what the Engine played meanwhile where there is room, and
               the way back. The game waits at its latest position for the Player's move. -->
          <div class="away-bar" role="group" aria-label="Away from the game">
            <p>
              {#if variation.active}
                <strong>Your own line</strong><span class="roomy">{` ${lineFrom}`}</span>
              {:else}
                <strong>Looking at {look.where}</strong>{#if look.playedSince}<span class="roomy muted">{` · The Engine has played ${look.playedSince}`}</span>{/if}
              {/if}
            </p>
            <div class="away-actions">
              {#if analyzeOffered}<button type="button" class="secondary" onclick={analyze} disabled={lineCoach.busy}>Analyze</button>{/if}
              <button type="button" onclick={backFromBar}>Back to the game</button>
            </div>
          </div>
        {/if}
        <div class="panel-body">
          {#if confirmingResign && !finished}
            <ConfirmDialog
              id="resign"
              title="Resign this game?"
              detail="The Engine wins, and the game is saved as finished."
              keepLabel="Keep playing"
              confirmLabel="Yes, resign"
              onkeep={keepPlaying}
              onconfirm={resign}
            />
          {/if}
          {#if confirmingNewGame && !finished}
            <ConfirmDialog
              id="new-game"
              title="Abandon this game?"
              detail="It isn’t saved: only finished games go to your game list."
              keepLabel="Keep playing"
              confirmLabel="Yes, start a new game"
              onkeep={cancelNewGame}
              onconfirm={newGame}
            />
          {/if}
          <div class="card game-status" class:ended={finished} data-outcome={game.result ? outcomeOf(game) : undefined}>
            <div class="live" role="status" aria-live="polite" aria-label="Game status">
              {#if game.result}
                <GameEnd headline={resultText(game)} moves={Math.ceil(game.moves.length / 2)} grades={game.grades} {takenBack} />
              {:else if asking}
                <p class="turn"><strong>What does {SIDE_NAMES[otherSide(game.playerSide)]} play now?</strong></p>
                <p>{game.offer?.san} is a Blunder. Play {SIDE_NAMES[otherSide(game.playerSide)]}’s best answer on the board.</p>
              {:else if awaitingChoice}
                <p class="turn"><strong>Take the move back, or carry on?</strong></p>
              {:else}
                <p class="turn">
                  <strong>{!thinking ? 'Your move' : engineStatus.error ? 'Engine unavailable' : engineStatus.ready ? 'The Engine is thinking…' : 'Loading the Engine…'}</strong>
                </p>
              {/if}
              {#if notice}<p>{notice}</p>{/if}
              {#if separate && !game.result}<p>Another tab changed the game. You’re playing a separate game in this tab.</p>{/if}
            </div>
            <!-- On a phone the switch stands beside whose move it is, so the bar keeps room for a Hint's words. -->
            {#if switchByTurn}{@render liveSwitch()}{/if}
            <!-- On a phone the reason stands under the question, whole, over the two answers at the foot. -->
            <!-- The region is there first: a screen reader misses words that arrive together with theirs. -->
            <div class="said" aria-live="polite">{#if awaitingChoice && !asking && narrow.on}<CoachPanel thread={coach} standalone />{/if}</div>
            {#if saveFailed}
              <p class="error" role="alert">Not saved. Keep this tab open and check your device storage.</p>
              <button type="button" bind:this={retrySave} onclick={() => game?.result ? save() : persist()} disabled={saving}>Retry save</button>
            {/if}
            {#if game.result}
              <!-- On the card but outside the status region, so a screen reader reads the result and the
                   summary once, and not the whole card again when the Review link arrives. -->
              <div class="end-actions" bind:this={endActions}>
                {#if saveFailed}
                  <!-- Retry is above. Never confirm a write that aborted. -->
                {:else if saved === 'queued'}
                  <p class="muted queued">Saved on this device.</p>
                {:else if saved === 'deleted'}
                  <p>This game was deleted.</p>
                {:else if saved === 'conflict'}
                  <p>This game differs from the one on your desktop.</p>
                {:else if saved}
                  <a class="button" class:secondary={worstToTry !== null} href={`#/review/${saved.id}?view=score&start=1`}>Review this game</a>
                {/if}
                <button type="button" class="secondary" disabled={!saved || saveFailed} onclick={askNewGame}>New game</button>
              </div>
            {/if}
          </div>
          {#if !finished && !away && !switchByTurn && !(awaitingChoice && narrow.on)}{@render liveSwitch()}{/if}
          <!-- At the game's latest position the panel stays on the game's status: its choice to take a
               move back above all during play, and once it is over the end-of-game card, whole, also
               when the finished game is reopened. Steps away from it keep their move in view. -->
          <MoveList
            strip={narrow.on && !finished && !awaitingChoice && !variation.active}
            followInPanel={away || (finished && (variation.active || line.cursor < line.moves.length))}
            moves={line.moves}
            grades={finished ? game.grades : undefined}
            cursor={gameCursor}
            ongoto={awaitingChoice ? undefined : pickMove}
            variation={variation.active
              ? { from: variation.from ?? 0, moves: variation.line.moves, grades: variation.grades, cursor: variation.line.cursor, ongoto: (c) => variation.line.goTo(c) }
              : undefined}
          />
        </div>
        <!-- Docked at the panel's foot, as beside every other board, with the step buttons either
             side. Away from the latest position Hint is gone, so the panel doesn't suggest it. The
             Blunder pause takes the bar for its two answers, offered while the Coach still answers, so
             a slow Coach never holds up the game. Once the game is over the Coach's lines are gone and the thumb bar keeps the steps. -->
        {#if !finished && !(awaitingChoice && narrow.on)}<CoachPanel thread={shownCoach} empty={coachIntro} />{/if}
        {#if !finished && awaitingChoice}
          <!-- Offered while the Coach still answers, so a slow Coach never holds up the game. -->
          <div class="action-bar choices">
            {#if asking || (game.offer?.better && !game.offer.shown)}<button type="button" onclick={asking ? tell : showBetter}>Show me</button>{/if}
            <button type="button" onclick={carryOn}>Carry on</button>
            <button type="button" class="primary" onclick={takeBack}><Icon name="retry" /> Take the move back</button>
          </div>
        {:else}
          <div class="action-bar">
            {@render stepsOf('back')}
            {#if !finished && !away}{@render hintButton()}{/if}
            {@render stepsOf('on')}
            <!-- The Review and the Coach's words are made while the Player tries. -->
            {#if worstToTry !== null && !variation.active}<a class="button primary" href={`#/second-chances?game=${worstToTry}`} onclick={() => void startReview(worstToTry, line.moves.length).writeAhead().catch(() => undefined)}>Try your worst moment</a>{/if}
          </div>
        {/if}
      </div>
    </div>
  {/if}
</section>

<style>
  .engine-game.preparing { --space: clamp(16px, 3.6dvh, 28px); max-width: 72rem; padding: clamp(16px, 4.1vw, 32px); }
  .engine-game.preparing .frame-head {
    margin-bottom: var(--space); padding: 0 0 16px; height: auto; border-bottom: 2px solid var(--text);
  }
  .engine-game.preparing .frame-head h1 { font-size: clamp(25px, 6.9vw, 32px); font-weight: 755; letter-spacing: -.049em; }
  .setup {
    display: grid; grid-template-columns: minmax(0, 1.06fr) minmax(0, 1fr);
    grid-template-rows: 1fr auto auto 1fr; gap: var(--space) clamp(20px, 4vw, 52px);
  }
  /* Keep the controls centred beside the diagram without stretching the rows on a large screen. */
  .preview { grid-row: 1 / 5; align-self: center; }
  fieldset { min-width: 0; margin: 0; border: 0; padding: 0; }
  .colours { align-self: end; }
  .colours h2 { margin: 0 0 10px; padding-bottom: 10px; border-bottom: 1px solid var(--text); font-size: 1.125rem; line-height: 1.2; font-weight: 675; letter-spacing: -.036em; }
  legend {
    float: left; width: 100%; padding: 0 0 10px; border-bottom: 1px solid var(--text);
    font-size: 1.125rem; line-height: 1.2; font-weight: 675; letter-spacing: -.036em;
  }
  .options { clear: both; }
  .opponent { padding-top: 12px; }
  .opponent strong { color: var(--text); }
  .setup label:has(input) {
    display: flex; align-items: center; gap: 12px; min-height: 52px; cursor: pointer;
    border-bottom: 1px solid var(--line); font-weight: 530; letter-spacing: -.025em;
  }
  .setup label:has(:checked) { font-weight: 680; }
  .setup label span { margin-left: auto; width: 29px; height: 29px; flex: none; }
  .setup input[type='radio'] { flex: none; width: 20px; height: 20px; margin: 0; accent-color: var(--text); cursor: pointer; }
  /* The black king needs a light edge on a dark page, as the captured pieces have beside a Review. */
  @media (prefers-color-scheme: dark) { .setup label span { filter: drop-shadow(0 0 1.2px #fff) drop-shadow(0 0 .8px #eee); } }
  /* The strengths are one ruled scale: the chosen one is inked in, as the move on show is in a list of moves. */
  .strength .options { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); }
  .strength label:has(input) { position: relative; justify-content: center; min-height: 48px; font-variant-numeric: tabular-nums; }
  .strength label:has(input):not(:nth-child(5n)) { border-right: 1px solid var(--line); }
  /* Two to a row with large text: "Strong" would reach into 2000 (lib/large-text.ts). */
  :global(html.page-scrolls) .strength .options { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  :global(html.page-scrolls) .strength label:has(input) { border-right: 0; }
  :global(html.page-scrolls) .strength label:has(input):nth-child(odd) { border-right: 1px solid var(--line); }
  .strength input[type='radio'] { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; }
  .strength label:has(:checked) { background: var(--primary); color: var(--primary-text); }
  .strength label:has(:focus-visible) { outline: 3px solid var(--accent); outline-offset: 2px; z-index: 1; }
  @media (hover: hover) { .strength label:hover:not(:has(:checked)) { background: var(--inset); } }
  /* Forced colours drop the ink: the system's own highlight marks the choice. */
  @media (forced-colors: active) { .strength label:has(:checked) { forced-color-adjust: none; background: Highlight; color: HighlightText; } }
  .setup p { margin: 0; }
  .setup button { border-radius: 13px; min-height: 48px; align-self: start; }
  @media (max-width: 820px) {
    .engine-game.preparing { max-width: 35rem; padding-top: var(--space); }
    .setup { grid-template-columns: minmax(0, 47fr) minmax(0, 49fr); grid-template-rows: auto; column-gap: 4%; }
    .preview { grid-row: auto; }
    .colours { align-self: center; }
    .setup > :not(.preview, .colours) { grid-column: 1 / -1; }
    .setup p { font-size: .875rem; }
  }
  /* The way on stays under the thumb, as in the bar beside a board, whatever is above it. */
  @media (max-width: 820px), (max-height: 500px) {
    .engine-game.preparing { padding-bottom: 0; }
    .setup button { position: sticky; bottom: 8px; margin-bottom: 8px; z-index: 2; box-shadow: 0 0 0 8px var(--bg); }
  }
  /* A phone on its side: the diagram starts level with the choices and shows whole. */
  @media (min-width: 821px) and (max-height: 500px) {
    .engine-game.preparing { --space: 14px; padding-top: 12px; }
    .engine-game.preparing .frame-head { padding-bottom: 8px; }
    .setup { grid-template-columns: minmax(0, 260px) minmax(0, 1fr); grid-template-rows: auto; }
    .preview { align-self: start; }
    .setup label:has(input) { min-height: var(--tap); }
    .strength .options { grid-template-columns: repeat(10, minmax(0, 1fr)); font-size: .875rem; }
    .strength label:has(input):nth-child(5) { border-right: 1px solid var(--line); }
  }
  @media (max-width: 820px) and (max-height: 700px) {
    .engine-game.preparing { --space: 14px; }
    .engine-game.preparing .frame-head { padding-bottom: 10px; }
    .setup label:has(input) { min-height: 46px; }
  }
  @media (max-width: 820px) and (max-height: 620px) {
    .engine-game.preparing { --space: 10px; }
    .engine-game.preparing .frame-head { padding-bottom: 8px; }
    .setup label:has(input) { min-height: var(--tap); }
    .preview { width: min(100%, 145px); justify-self: center; }
    legend { padding-bottom: 6px; }
    .opponent { padding-top: 8px; }
  }
  @media (max-width: 370px) {
    .setup label span { width: 23px; height: 23px; }
    legend { font-size: 1rem; }
  }
  .action-bar { border-top: 1px solid var(--line); }
  .toggle { display: flex; align-items: center; gap: 0.5rem; cursor: pointer; }
  /* A switch, as the Review's Auto reply. */
  .toggle input[type='checkbox'] {
    appearance: none; flex: none; display: flex; align-items: center; width: 34px; height: 21px; margin: 0; padding: 2px;
    border: 0; border-radius: 12px; background: var(--muted); cursor: pointer;
  }
  .toggle input::before { content: ''; width: 17px; height: 17px; border-radius: 50%; background: var(--bg); transition: transform 0.15s; }
  .toggle input:checked { background: var(--primary); }
  .toggle input:checked::before { background: var(--primary-text); transform: translateX(13px); }
  @media (forced-colors: active) { .toggle input[type='checkbox'] { appearance: auto; } .toggle input::before { content: none; } }
  .turn { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 0.25rem; }
  .turn strong { font-size: 1.25rem; letter-spacing: -0.045em; line-height: 1.2; }
  /* Leave room for two graded moves side by side on a small laptop. */
  .engine-game :global(.moves button) { flex-wrap: wrap; }
  @media (min-width: 821px) {
    .engine-game { --board-max: min(var(--board-cap), calc(var(--frame-h) - 3rem), calc(var(--usable-width) - 27rem)); }
    .engine-game .head-line { white-space: normal; line-height: 1.2; }
    .head-line span { white-space: nowrap; }
    .turn strong { font-size: 1.6rem; }
    .engine-game .side.panel > .panel-body { padding-inline: 1.25rem; padding-block: 1.25rem; }
  }
  .game-status, .game-status > .live { display: flex; flex-direction: column; gap: 0.45rem; }
  .game-status p { margin: 0; }
  /* The three answers stay on one row beside a desktop's board and on the narrowest phones. */
  .choices button { flex: 1 1 auto; padding-inline: 6px; }
  @media (max-width: 380px) {
    .choices { gap: 5px; }
    .choices button { gap: 5px; padding-inline: 5px; font-size: 13.5px; }
  }
  /* No row and no gap of its own while it has nothing to say. */
  .said:empty { position: absolute; }
  .said > :global(.coach) { padding: 0; border: 0; background: none; }
  .engine-game .side .said > :global(.coach:not(.reading) .log) { max-height: none; }
  .engine-game .side .said > :global(.coach:not(.reading) .entry) { line-height: 1.45; }
  .said > :global(.coach .log > :is(.earlier, .from-player)) { display: none; }
  /* The end-of-game card: a band in the colour of how it went, the colours of the Move Grades. */
  .game-status.ended { border-left: 6px solid var(--outcome); }
  .game-status.ended, .game-status.ended > .live { gap: 0.55rem; }
  .end-actions { display: flex; flex-wrap: wrap; gap: 0.5rem; align-items: center; margin-top: 0.3rem; }
  /* While the game waits on this device, the note takes Review this game's place beside New game,
     so the card is no taller than when it is saved. */
  .end-actions:has(.queued) { flex-wrap: nowrap; }
  .end-actions > :is(button, .button) { flex: none; white-space: nowrap; border-radius: 13px; padding-inline: 1.1rem; }
  .queued { flex: 1 1 auto; min-width: 0; font-size: 0.85rem; line-height: 1.3; }
  .game-status[data-outcome='won'] { --outcome: #145c26; }
  .game-status[data-outcome='drawn'] { --outcome: #7a5a00; }
  .game-status[data-outcome='lost'] { --outcome: #7b8088; }
  /* The bar at the panel's top while the board is away from the game's latest position. */
  .away-bar {
    display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.4rem 0.6rem;
    padding: 0.5rem 0.75rem; border-bottom: 1px solid var(--line); background: color-mix(in srgb, var(--accent) 8%, var(--panel));
  }
  .away-bar p { margin: 0; }
  .away-actions { display: flex; gap: 0.4rem; }
  @media (max-width: 820px) {
    .engine-game { --panel-room: 11.75rem; }
    .engine-game .board-layout > .side.panel { --panel-pad: 1rem; border-radius: 0; box-shadow: none; }
    .engine-game .playing .panel-body > .card.game-status { padding-block: 0; border: 0; }
    .engine-game .side.playing > .panel-body { gap: 0.5rem; padding-block: 0.25rem 0.5rem; }
    .engine-game .playing > :global(.coach) { padding-block: 0; border: 0; }
    .engine-game .side.opening > .panel-body { flex: none; }
    .engine-game .side.opening > :global(.coach) { flex: 1 1 auto; min-height: 0; overflow-y: auto; }
    /* The folded conversation can show four whole lines before the first
       move, or two beside a move list. Read all opens the full thread. */
    .engine-game .side :global(.coach:not(.reading) .log) { max-height: 2.5rem; gap: 0; }
    .engine-game .side :global(.coach:not(.reading) .entry) { line-height: 1.25rem; }
    .engine-game .opening :global(.coach:not(.reading) .log) { max-height: 5rem; }
    .opening :global(.empty) { font-size: 1rem; line-height: 1.3; color: var(--text); }
    /* Side by side, until large text leaves the switch no room. */
    .playing .game-status > .live { flex: 1 1 min-content; }
    .playing .game-status { flex-flow: row wrap; align-items: center; justify-content: space-between; min-height: 44px; }
    .playing .toggle { flex: none; min-height: 44px; font-size: 0.93rem; font-weight: 600; letter-spacing: -0.025em; }
    .playing .toggle i { font-style: normal; }
    .engine-game :global(.wc-bar) { height: 0.94rem; }
    .engine-game:has(.playing :global(.coach.unavailable .reason)) { --panel-room: 16.25rem; }
    .engine-game:has(.said > :global(.coach)) { --panel-room: 15.25rem; }
    .engine-game:has(.away-bar):has(:global(.variation)) { --panel-room: 15.75rem; }
    /* Looking back, the bar at the top says where the board is: whose move it is waits. */
    .engine-game .away-bar + .panel-body > .game-status:not(.ended) { display: none; }
    /* One row on a phone: the words give way to the buttons, and what needs room waits for a wider screen. */
    .away-bar { flex-wrap: nowrap; padding: 0.3rem 0.5rem; }
    .away-bar p { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
    .away-actions { flex: none; }
    .roomy { display: none; }
    /* The end-of-game card whole in the first screen, down to a 390×664 iPhone in Safari, with room
       to spare when a wider font wraps the result and the summary onto two lines each: its lines
       closer together, and on a short phone the board smaller. Tap targets keep their size. */
    .engine-game:has(.game-status.ended) { --panel-room: 15rem; }
    .game-status.ended, .game-status.ended > .live { gap: 0.35rem; }
    .game-status.ended .end-actions { margin-top: 0.2rem; }
  }
  @media (min-height: 740px) and (max-width: 820px) and (max-aspect-ratio: 1/2) {
    .engine-game .board-layout > .side.opening { --panel-pad: 1.25rem; }
    .engine-game .side.opening > .panel-body { padding-block: 1rem 0.8rem; }
    .opening .turn strong { font-size: 1.45rem; }
    .opening :global(.empty) { font-size: 1.075rem; line-height: 1.4; }
  }
  @media (max-width: 379px) {
    .turn strong { font-size: 1.13rem; }
    .playing .toggle i { display: none; }
    .playing .game-status { min-height: 32px; }
    .engine-game .side.playing > .panel-body { gap: 0; padding-block: 0; }
    .opening :global(.empty) { font-size: 0.925rem; }
    .engine-game :global(.moves button) { gap: 0.2rem; padding-inline: 0.2rem; }
    .action-bar { gap: 5px; padding-block: 4px 5px; }
    .action-bar :is(:global(.step), .hint) { flex-basis: 44px; padding-inline: 6px; }
  }
  @media (min-width: 540px) and (max-width: 820px) and (max-height: 559px) {
    .engine-game .board-layout {
      --height: calc(var(--usable-height) - var(--app-head) - 3.35rem);
      --board-max: min(42vw, calc(var(--height) - 2rem));
      height: var(--height); grid-template-columns: var(--board-max) minmax(0, 1fr); align-items: stretch;
    }
    .engine-game .board-col { margin: 0; border-bottom: 0; }
    .engine-game .board-layout > .side.panel { --panel-pad: 0.75rem; gap: 0; padding-top: 0; min-height: 0; }
    .engine-game .panel-body { flex: 1 1 auto; min-height: 0; overflow-y: auto; }
    .engine-game .side.panel > :global(.coach) { flex-shrink: 0; margin-inline: 0; box-shadow: none; max-height: 55%; overflow-y: auto; }
  }
  @media (min-width: 821px) and (max-height: 559px) {
    .engine-game .side.panel > .panel-body { padding-block: 0.35rem; gap: 0.25rem; }
    .engine-game .panel-body > .card.game-status { padding-block: 0.1rem 0.25rem; }
    .turn strong { font-size: 1.2rem; }
    .engine-game .side.panel > :global(.coach) { padding-block: 0.25rem; }
    .engine-game :global(.log) { gap: 0; font-size: 0.9rem; }
  }
</style>
