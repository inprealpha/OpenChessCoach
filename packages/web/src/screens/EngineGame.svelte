<script lang="ts">
  // An Engine Game: the Player picks a colour and an opponent, and plays. A rated opponent plays like
  // a person where this device or the desktop has the model for it, and is the browser's Engine
  // otherwise. Live Coaching speaks up only on a Blunder that gives something away, or a lost queen: the Coach says why
  // it fails when it is there in time, and otherwise the app does, from the board and the Engine's
  // line. After such a Blunder the Player first plays the
  // opponent's best answer themselves. They may take the move back and look for a better
  // one, which shows only when they ask or carry on. Hint gives the idea first and the Engine's move
  // second. The game in progress survives a reload. During play the steps look back at earlier
  // positions while the game waits at its latest, and a move there starts the Player's own line,
  // which shows no Move Grades or Winning Chances until they press Analyze. Once the game is over its
  // board is free: a move on it starts a variation. Back to the game drops either.
  import { SIGNS, signs } from '../lib/signs.svelte.ts';
  import { onDestroy, tick, untrack } from 'svelte';
  import { candidatesFrom, type GradedMove } from '@chess-coach/shared/analysis';
  import { expecting } from '@chess-coach/shared/chance-answer';
  import { canCheckmate, INITIAL_FEN, legalMoves, otherSide, outcomeOfLine, playLine, playUci, SIDE_NAMES, turnOf, type PlayedMove, type Side } from '@chess-coach/shared/chess';
  import type { Analysis, Score } from '@chess-coach/shared/engine';
  import { isDecided } from '@chess-coach/shared/key-moments';
  import { acceptsDraw } from '../lib/draw-offer.ts';
  import { goesAnyway, losesQueen } from '@chess-coach/shared/material-down';
  import { GRADE_WORDS, isBadGrade, isSoundGrade, negateScore, onlyMissesAChance, scoreToCp } from '@chess-coach/shared/grader';
  import { besideYou, FULL_STRENGTH, isRatedOpponent, nearestOpponent, OPPONENT_RATINGS, opponentName, RATING_FOR_LEVEL, whyNextOpponent, type NextOpponent } from '@chess-coach/shared/opponent';
  import { OUT_OF_TIME } from '@chess-coach/shared/move-times';
  import { numberedMoves } from '@chess-coach/shared/engine-lines';
  import type { OwnOpening, Somebody } from '@chess-coach/shared/own-openings';
  import { offeredOpponent, type LevelRecord } from '@chess-coach/shared/player-level';
  import { ENOUGH_FORKS, forkIn } from '@chess-coach/shared/practise-forks';
  import type { BlunderLook, EngineGameRecord, LetGoGames } from '@chess-coach/shared/protocol';
  import { takesWhatIsLeft } from '@chess-coach/shared/second-chance';
  import { movePoints, whyFails, whyWorks, type LinePoint, type SoundPoint } from '@chess-coach/shared/second-chance-why';
  import { takeNow, UNCOUNTED } from '@chess-coach/shared/work';
  import Board from '../components/Board.svelte';
  import BoardBar from '../components/BoardBar.svelte';
  import CoachPanel from '../components/CoachPanel.svelte';
  import ConfirmDialog from '../components/ConfirmDialog.svelte';
  import HomeLesson from '../components/HomeLesson.svelte';
  import ForksInGame from '../components/ForksInGame.svelte';
  import GameEnd from '../components/GameEnd.svelte';
  import PlanStepDone from '../components/PlanStepDone.svelte';
  import PlayerClock from '../components/PlayerClock.svelte';
  import Piece from '../components/Piece.svelte';
  import Diagram from '../score/Diagram.svelte';
  import MoveList from '../components/MoveList.svelte';
  import StepButtons from '../components/StepButtons.svelte';
  import SomebodyYouKnow, { lastWinners, type Winner } from '../components/SomebodyYouKnow.svelte';
  import Icon from '../score/Icon.svelte';
  import Mast from '../components/Mast.svelte';
  import VariationBar from '../components/VariationBar.svelte';
  import WentHow from '../components/WentHow.svelte';
  import WinningChancesBar from '../components/WinningChancesBar.svelte';
  import { ending } from '../lib/ending.ts';
  import { api } from '../lib/api.svelte.ts';
  import { punishingArrow, type BoardArrow } from '../lib/arrows.ts';
  import { CoachThread } from '../lib/coach.svelte.ts';
  import { analyse, analyseForCoach, engineStatus, gradeInPlay, gradeMove, quickLine } from '../lib/engine/engine.svelte.ts';
  import { hintFor } from '../lib/hint.ts';
  import { landIfLost } from '../lib/screen-focus.ts';
  import { Line } from '../lib/game.svelte.ts';
  import { gradeMark } from '../lib/grades.ts';
  import { LookBack, positionName } from '../lib/look-back.svelte.ts';
  import { showWords } from '../lib/large-text.ts';
  import { narrow } from '../lib/narrow.svelte.ts';
  import { askInPlay, type InPlay } from '../lib/in-play.ts';
  import { levelAway, saveFinishedEngineGame, syncOfflineGames } from '../lib/offline.ts';
  import { startReview } from '../lib/review-runs.svelte.ts';
  import { maiaOnDevice } from '../lib/maia/on-device.svelte.ts';
  import { opponentMove } from '../lib/opponent.ts';
  import { scoreFromAnalysis } from '../lib/position-score.ts';
  import { playerFirst, positionAfter, winItLink, type PlayOnFrom } from '../lib/play-on.ts';
  import { planToPlay } from '../lib/review-words.ts';
  import { keptPlan } from '../lib/plan.svelte.ts';
  import { profile } from '../lib/profile.svelte.ts';
  import { SCALE_NAME } from '@chess-coach/shared/rating-scale';
  import { randomId } from '../lib/random-id.ts';
  import { router } from '../lib/router.svelte.ts';
  import { currentSlot, recordOf, type BetterMove, type Saved } from '../lib/game-slot.ts';
  import { store } from '../lib/storage.ts';
  import { goesToo, ownMove, whatItAllows, whatWasExpected, whyRight } from '../score/reasons.ts';
  import { toYou } from '../lib/to-you.ts';
  import { stepLine, Variation, type Step } from '../lib/variation.svelte.ts';
  import { keptWork, workInGame } from '../lib/work.svelte.ts';
  import { whatIsLeft } from '../lib/wrong-try.ts';

  /** How the Player stands in a position to play on from, and what is said of it. */
  const WHY = {
    winning: { stands: ', and you are winning', then: 'Now win it.' },
    shown: { stands: '', then: 'The game starts from this position.' },
    mistake: { stands: ', and it isn’t lost', then: 'Your game went wrong here. This time it didn’t.' },
    resigned: { stands: ', and it isn’t lost', then: 'You resigned here.' },
  };

  /** In one game the Player looks for the opponent's best answer this often, and is then told it: at the sixth time it was only in the way. */
  const QUESTIONS = 3;

  /** The position of the Player's own game to play on from; the form then asks only for the opponent. */
  let { from, asked }: { from?: PlayOnFrom | undefined; /** The Player's own opening that the form begins with. */ asked?: { name: string; side: Side } | undefined } = $props();
  /** They came here to play somebody they know. */
  const askWho = untrack(() => router.route.query.somebody === '1');
  /** They pressed "Win a game that got away" somewhere else: it takes them to that game, not to a page with the same words on it. Nor does that page show while the desktop is asked. */
  const winNext = untrack(() => router.route.query['got-away'] === '1');

  const slot = currentSlot();
  let closed = false;
  let separate = $state(false);
  let saveFailed = $state(false);
  const line = new Line();
  /** What the app says during the game: Hints, and what a Blunder allows. */
  const coach = new CoachThread();
  /** The Player's own moves from a position of the game, graded by the browser's Engine (during play, once they press Analyze). */
  const variation = new Variation();
  /** During play, the earlier position the Player is looking at; the game stays at its latest. */
  const look = new LookBack(line);
  let game = $state<Saved | null>(null);
  let loaded = $state(false);
  /** Playing on takes the place of the game in progress on this device. */
  let replaces = $state(false);
  let side = $state<Side>(untrack(() => asked?.side) ?? 'white');
  /** What the desktop said about its opponents; null until it answers, and away from it. */
  let opponents = $state<{ human: boolean; rating: number | null } | null>(null);
  /** The Player's rating on the opponents' scale, kept on the device for when the desktop is away. */
  let ownRating = $state<number | null>(null);
  /** Whether the Player is asked for the opponent's best answer after a Blunder, until the desktop knows they nearly always find it. */
  let asksReply = true;
  let saved = $state<Awaited<ReturnType<typeof saveFinishedEngineGame>> | null>(null);
  /** The opponent to offer; null until it is known. */
  let next = $state<NextOpponent | null>(null);
  /** Whether that is more than a guess: the desktop said it, now or on an earlier visit. */
  let known = $state(false);
  let strength = $state<number>(RATING_FOR_LEVEL.casual);
  /** An opponent the Player picked stays until they leave this screen. */
  let picked = false;
  const over = $derived(Boolean(saved));
  // Asked again once a game is over: it counts too.
  $effect(() => {
    void [over, profile.level];
    let current = true;
    let answered = false;
    const offer = (level: LevelRecord) => {
      if (current) next = offeredOpponent(level);
    };
    // What this device knows, at once: a desktop that has just come back takes a while to answer.
    void store.get<number>('opponentScaleRating').then((r) => (ownRating ??= r ?? null));
    void levelAway().then(async (level) => {
      if (!answered) offer(level);
      if (api.state === 'offline' || await store.get('levelRecord')) known = true;
    });
    if (api.state !== 'online') {
      opponents = null;
      void store.get<boolean>('asksReplyInPlay').then((r) => (asksReply = r ?? true));
    } else {
      syncOfflineGames().then(() => api.request('opponent.info', {})).then(
        (info) => {
          answered = true;
          opponents = info;
          ownRating = info.rating;
          void store.set('opponentScaleRating', info.rating);
          asksReply = info.asksReply;
          void store.set('asksReplyInPlay', asksReply);
          offer(info.level);
          void store.set('levelRecord', info.level);
        },
        () => (opponents = null),
      ).then(() => (known = true));
    }
    return () => (current = false);
  });
  $effect(() => {
    if (next && !picked) strength = next.strength;
  });
  const whyThisOne = $derived(next?.strength === strength ? whyNextOpponent(next, profile.scale) : undefined);
  // In memory only while there is an opponent to play.
  $effect(() => {
    maiaOnDevice.start();
    return () => maiaOnDevice.stop();
  });
  /**
   * What the form shows of the Player's games: the openings they get, and who beat them last. Kept on the device for when the
   * desktop is away, and so that it stands there from the start: what comes in later pushes the rest from under a finger.
   */
  let openings = $state.raw<OwnOpening[]>([]);
  let winners = $state.raw<Winner[]>([]);
  /** Their won games that got away, to win one after all. Also for the end of such a game, which leads on to the next. */
  let gotAway = $state.raw<LetGoGames>();
  let filled = $state(false);
  $effect(() => {
    if (from || filled) return;
    void Promise.all([store.get<OwnOpening[]>('ownOpenings'), store.get<Winner[]>('winners'), store.get<LetGoGames>('letGo')]).then(([o, w, l]) => {
      if (filled) return;
      if (l) gotAway = l;
      if (o) openings = o;
      if (w) winners = w;
      filled = Boolean(o && w && l && !winNext) || api.state === 'offline';
    }, () => undefined);
  });
  $effect(() => {
    if (from || api.state !== 'online') return;
    void Promise.all([
      api.request('play.openings', {}).then((r) => { void store.set('ownOpenings', openings = r.openings); }),
      api.request('games.list', { limit: 30 }).then((r) => { void store.set('winners', winners = lastWinners(r.games)); }),
      api.request('play.letGo', {}).then((r) => {
        void store.set('letGo', gotAway = r);
        const first = r.games.find((g) => String(g.gameId) === router.route.query.game) ?? r.games[0];
        if (winNext && first && !closed) router.replace(winItLink(first).slice('#/'.length));
      }),
    ]).catch(() => undefined).then(() => (filled = true));
  });
  /** The next to win after all. At the end of one that is the same again until it is won, then another. */
  const toWin = $derived(gotAway?.games.find((g) => !game?.from || (g.gameId === game.from.id) !== won(game)));
  const ownHere = $derived(openings.filter((o) => o.side === side));
  /** The name of the opening to practise with each colour; empty for any. */
  let openingNames = $state<Record<Side, string>>({ white: '', black: '', ...untrack(() => asked && { [asked.side]: asked.name }) });
  /** Somebody the Player knows, whose first moves the opponent plays. */
  let somebody = $state.raw<Somebody | null>(null);
  const opening = $derived(somebody ? undefined : ownHere.find((o) => o.name === openingNames[side]));
  const openingFen = $derived(opening && playLine(INITIAL_FEN, opening.moves).at(-1)?.fenAfter);
  /** The two that people who lose on time play most. The last choice stands there next time. */
  const CLOCKS = [{ name: '5 min + 3 sec a move', base: 300, increment: 3 }, { name: '10 min', base: 600, increment: 0 }];
  let clockName = $state('');
  void store.get<string>('clockInPlay').then((name) => { if (name && !clockName) clockName = name; });
  const control = $derived(CLOCKS.find((c) => c.name === clockName));
  let wantsForks = $state(false);
  /** Only the model on this device can look for moves that bring a fork about. */
  const canPractiseForks = $derived(!from && !somebody && maiaOnDevice.ready && isRatedOpponent(strength));
  /** How the opponent picked in the form plays. */
  const opponentNote = $derived.by(() => {
    if (!isRatedOpponent(strength)) return 'The Engine at full strength.';
    const linked = Boolean(profile.profile?.ratingSource);
    const rated = `${opponentName(strength, profile.scale)} ${SCALE_NAME[profile.scale]}`;
    // Somebody without an account anywhere asked what Lichess is, and what 800 counts.
    const scale = linked ? '' : ' A higher number is stronger: ratings on Lichess, a chess site.';
    if (maiaOnDevice.ready || opponents?.human) return linked ? `Plays like a person rated ${rated}.` : `Plays like a person, mistakes included.${scale}`;
    if (api.state === 'online') return linked ? `The opponent that plays like a person is still being downloaded. Until it is here, the Engine plays, set to ${rated}.` : `The Engine plays until the opponent that plays like a person is downloaded.${scale}`;
    return `The Engine${linked ? `, set to ${rated}` : ' plays'}. With your desktop connected, the opponent plays like a person.${scale}`;
  });
  let thinking = $state(false);
  let awaitingChoice = $state(false);
  /** After a Blunder: the Player plays the opponent's best answer, before they are told it. */
  keptWork.follow();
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
  const strengthName = $derived(opponentName(game?.strength ?? strength, profile.scale) ?? '');
  const plays = $derived(game?.like ? `Begins like ${game.like.name}, ${strengthName}` : `Engine strength: ${strengthName}`);
  /** The Player turned the board; the Winning Chances bar turns with it. */
  let flipped = $state(false);
  const orientation = $derived<Side>(game ? (flipped ? otherSide(game.playerSide) : game.playerSide) : 'white');
  const playerToMove = $derived(game !== null && !finished && !thinking && !awaitingChoice && turnOf(line.fen) === game.playerSide);
  /** From the Player's second move, as on the chess sites. */
  const timed = $derived(playerToMove && line.moves.length > 1);
  /** Away from the game's latest position during play: looking back, or trying the Player's own line from there. */
  const away = $derived(!finished && (look.active || variation.active));
  // Put the existing switch within reach on a phone. A take-back
  // decision still gets the whole row, with no steps.
  const switchByTurn = $derived(narrow.on && !finished && !away && !awaitingChoice);
  const INTRO_PLIES = 6;
  const coachIntro = $derived.by(() => {
    if (!game || away || awaitingChoice) return undefined;
    // Read once, it stood there for the whole game, and nothing said that a game can be left: three of four simulated beginners named one or the other.
    if (line.moves.length > INTRO_PLIES) return coach.entries.length ? undefined : 'You can leave at any time. The game waits for you here.';
    // On a phone the switch says the rest once the game is on. After a stop the Player has seen it, and the moves need the room.
    if (narrow.on && line.moves.length) return game.live && !coach.entries.length ? 'The game stops only when a move badly hurts your chances of winning or loses your queen.' : undefined;
    if (!game.live) return 'Live Coaching is off in this game. Press Hint for a nudge.';
    return 'The game stops only when a move badly hurts your chances of winning or loses your queen, and you can take it back. Everything else waits until the end. Press Hint for a nudge.';
  });
  /** The Player's own line before Analyze: it shows no Move Grades or Winning Chances, and the Engine searches only for the game. */
  const unanalyzed = $derived(variation.active && !variation.analyzed);
  /** How far the game's moves are shown: a finished game's step, or during play the position looked at. */
  const gameCursor = $derived(finished ? line.cursor : look.cursor);
  /** The position on the board: the game's, the one looked back at, or the Player's own line. */
  const boardFen = $derived(variation.active ? variation.fen : look.active ? look.fen : line.fen);
  const shownLast = $derived(variation.active ? variation.line.lastMove : look.active ? look.lastMove : line.lastMove);
  /** Why the board takes no move while the game is on, in one line beside it. Away from the latest position every move is the Player's own line. */
  /** The other answer to "Take the move back": a Blunder can be the move that ends the game, as a stalemate does. */
  const orElse = $derived(awaitingChoice && outcomeOfLine(line.startFen, line.moves) ? 'accept the draw' : 'carry on');
  const refusal = $derived(away ? '' : thinking ? 'It’s the Engine’s move.' : awaitingChoice ? `Take the move back or ${orElse} first.` : '');
  /** Where the Player's own line branches from the game, in words: "after 8. Bb3", or "from the start". */
  const lineFrom = $derived(variation.from ? `after ${positionName(line.moves, variation.from)}` : 'from the start');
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
  // The Blunder pause draws the move that punishes the Player's move: the Engine's best reply in
  // the line that the words are about.
  const punishing = $derived.by(() => {
    if (!awaitingChoice || asking || !game?.offer?.reply) return [];
    const reply = playUci(line.fen, game.offer.reply);
    return punishingArrow(reply?.uci, reply?.san, otherSide(game.playerSide));
  });
  /** The better move the Player missed, once they ask to see it. */
  const shownBetter = $derived.by((): BoardArrow[] => {
    const better = awaitingChoice && game?.offer?.shown ? game.offer.better : undefined;
    return better ? [{ from: better.uci.slice(0, 2), to: better.uci.slice(2, 4), kind: 'best', label: `Engine’s best: ${better.san}` }] : [];
  });
  /** The Engine's best move on the Player's own line once it is analyzed, in green, from the search the bar shows. */
  const bestOnLine = $derived.by((): BoardArrow[] => {
    if (!variation.active || !variation.analyzed || analysis?.fen !== boardFen) return [];
    const best = candidatesFrom(analysis)[0];
    return best ? [{ from: best.uci.slice(0, 2), to: best.uci.slice(2, 4), kind: 'best', label: `Engine’s best: ${best.san}` }] : [];
  });
  // A Hint's arrow and the Blunder pause's are about the position to play from: away from it, and
  // once the game is over, the board shows none of them.
  const arrows = $derived(away ? bestOnLine : finished ? [] : [...punishing, ...shownBetter, ...(hintArrow ? [hintArrow] : [])]);

  /**
   * Winning Chances and Move Grades wait until the game is over: after the opponent's move the bar
   * gave away more than one in three of the turns where something was there to see. The
   * Player's own line shows them once they press Analyze.
   */
  const barShown = $derived(finished || (variation.active && variation.analyzed));
  /** The browser Engine's analysis of the position on the board: for the bar. */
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
    if (barShown) void analyse(fen, show).then(show);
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
    if (loaded && (game || from || (filled && known))) contentShown();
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
    if (!await keep()) saveFailed = true;
  }

  /** False when this device can't keep the game. */
  async function keep(): Promise<boolean> {
    if (!game) return true;
    const editing = game;
    try {
      const kept = await slot.write($state.snapshot(game));
      if (game !== editing || !kept) return true;
      game.clientId = kept.clientId;
      separate = slot.separate;
      saveFailed = false;
      if (kept.saved) saved = kept.saved;
      return true;
    } catch {
      return game !== editing;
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
    const started: Saved = { clientId: randomId(), playerSide: side, strength, moves: [], grades: [], live, startedAt: new Date().toISOString(), ...(opening ? { opening: { name: opening.name, replies: $state.snapshot(opening.replies) } } : {}), ...(somebody ? { like: { name: somebody.name, replies: somebody.plays[otherSide(side)] } } : {}), ...(wantsForks && canPractiseForks ? { forks: [] } : {}), ...(control && !from ? { clock: { base: control.base, increment: control.increment, left: control.base * 1000 } } : {}) };
    if (from) {
      await slot.write(undefined).catch(() => undefined);
      // A game that can't be written stays with the slot, and its screen offers to try again.
      await slot.write({ ...started, playerSide: from.side, from: { startFen: from.startFen, moves: from.moves, ...(from.id ? { id: from.id } : {}), ...(from.against ? { letGo: true } : {}) } }).catch(() => undefined);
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

  /** Drops the Player's own line. */
  function leaveLine(): void {
    variation.leave();
  }

  /** Back to the game: the board shows the game's latest position, where its next move is played. */
  function backToGame(): void {
    leaveLine();
    look.leave();
  }

  const status = (): HTMLElement | undefined => screen?.querySelector<HTMLElement>('.game-status') ?? undefined;

  /**
   * The game's status card at the panel's top, from its first line: a phone's short panel may be
   * scrolled past it, to a move looked back at, when the game ends or asks for a choice.
   */
  async function statusInView(): Promise<void> {
    await showWords(status);
    const card = status();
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
   * best move, as on the finished game's board.
   */
  async function analyze(): Promise<void> {
    variation.analyze();
    await tick();
    boardAfterButton();
  }

  async function onmove(uci: string): Promise<void> {
    if (asking) return expect(uci);
    if (finished || away) return explore(uci);
    if (!game || !playerToMove) return;
    const ply = line.moves.length + 1;
    const onClock = timed;
    const m = line.play(uci);
    if (!m) return;
    if (game.clock && onClock) game.clock.left += game.clock.increment * 1000;
    clearHint();
    // A Hint and the move missed were about positions that are gone now.
    coach.fold();
    notice = '';
    game.moves = line.moves.map((x) => x.uci);
    const playing = game;
    await persist();
    if (game === playing && !game.result) await respond(ply, m);
  }

  /**
   * Whether the game goes on after a Blunder: it only misses a chance that the opponent's last move
   * had just given, and the answer takes or threatens nothing. A stop asks the Player to look at that
   * answer, and there is nothing to see; the chance is still theirs to find after the game. The score
   * alone isn't enough: a piece left hanging for a second time leaves them where they stood, too.
   */
  async function nothingGiven(g: GradedMove): Promise<boolean> {
    const { from } = game!;
    const stoodAt = line.moves[g.ply - 2]?.fenBefore ?? (from?.moves.length ? positionAfter({ ...from, moves: from.moves.slice(0, -1) }) : undefined);
    const stood = stoodAt && (await search(stoodAt)).lines[0]?.score;
    if (!stood || !onlyMissesAChance(negateScore(stood), g.playedScore)) return false;
    const found = await findings(g);
    return Boolean(found && !whatItAllows(g, found.pv, found.further));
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
    const moves = [...line.moves.slice(0, ply - 1).map((l) => l.uci), m.uci];
    await gradeAndReply(playing, ply, m);
    // Only now: the desktop reads the move with the model that also finds the opponent's, which the Player waits for.
    if (api.state === 'online' && line.startFen === INITIAL_FEN && isRatedOpponent(playing.strength)) void api.request('opponent.heard', { moves }).catch(() => undefined);
  }

  async function gradeAndReply(playing: NonNullable<typeof game>, ply: number, m: PlayedMove): Promise<void> {
    const goesOn = () => game === playing && !playing.result;
    thinking = true;
    let onFine = (): void => undefined;
    const fine = new Promise<undefined>((r) => (onFine = () => r(undefined)));
    // Without a grade, which only an Engine that broke off leaves, the game goes on.
    grading = grade(ply, m, onFine).catch(() => undefined);
    const over = Boolean(outcomeOfLine(line.startFen, line.moves));
    const g = over ? await grading : playing.live ? await Promise.race([grading, fine]) : undefined;
    if (!goesOn()) return;
    if (g?.grade === 'Blunder' && playing.live) {
      const goOn = await nothingGiven(g).catch(() => false);
      if (!goesOn()) return;
      // Live Coaching may have been switched off meanwhile.
      if (!goOn && playing.live) return offerTakeback(ply, m, g);
    } else if (g && playing.live && !over) {
      const { pv } = await lineAfter(g).catch(() => ({ pv: [] }));
      if (!goesOn()) return;
      if (losesQueen(g, pv) && playing.live) return offerTakeback(ply, m, g);
    }
    if (!over) return engineMove();
    await checkEnd();
    if (game === playing) thinking = false;
  }

  /** Every move the Player makes gets its Move Grade. */
  async function grade(ply: number, m: PlayedMove, onFine: () => void): Promise<GradedMove> {
    const playing = game;
    // With the moves before it, so a move that repeats a position a third time is graded as a draw.
    let counts = false;
    const keep = (g: GradedMove): void => {
      if (!game || game !== playing || line.moves[ply - 1]?.fenAfter !== m.fenAfter) return;
      game.grades[ply - 1] = g.grade;
      (game.decided ??= [])[ply - 1] = isDecided(g);
      // A game that is over is saved once.
      if (!game.result) void persist();
    };
    // The desktop's is the Review's, so the end of the game says the same, also when it comes a moment later.
    const g = await gradeInPlay(ply, m.fenBefore, m.uci, m.fenAfter, { startFen: line.startFen, moves: line.moves.slice(0, ply - 1) }, onFine, (theirs) => {
      counts = true;
      keep(theirs);
    });
    if (!counts) keep(g);
    return g;
  }

  /** Why the Blunder fails, in the Coach's words. Nothing where the app says it itself, without a Coach on Opus. */
  function coachOn(m: PlayedMove): InPlay {
    return askInPlay({ job: 'live-coaching', fen: m.fenBefore, recentMoves: [], playerSide: game!.playerSide, moveUci: m.uci });
  }

  /** What the Coach is writing about the Blunder that is asked about. */
  let coming: InPlay | undefined;
  /** Finds out why the better move of the offer on screen is better, once, whoever asks first. */
  let explainBetter: (() => Promise<void>) | undefined;

  /** Live Coaching offers a Blunder back, and says what is wrong with it. */
  async function offerTakeback(ply: number, m: PlayedMove, g: GradedMove): Promise<void> {
    if (!game) return;
    const playing = game;
    const told = lookAt(m)?.reason;
    const over = outcomeOfLine(line.startFen, line.moves);
    // A move that ends the game in a draw has no answer to look for, and the app's own words say it all.
    // Nor does the Coach have more to say about a queen that goes where the game is won all the same.
    const coachs = told || over || g.grade !== 'Blunder' ? undefined : coachOn(m);
    const question = over ? undefined : await questionFor(m, g);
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
    // The question alone, so that the board it is answered on stays in view with it.
    else void showWords(() => status()?.querySelector<HTMLElement>('.turn') ?? undefined);
    askedAt = performance.now();
    const offer = game.offer;
    coming = coachs;
    let explained: Promise<void> | undefined;
    explainBetter = () => (explained ??= whyBetter(offer, g).catch(() => undefined));
    if (question) {
      void coachs?.words.then(async (words) => {
        // Nobody waits while the Player looks for the answer. What they have read already is never replaced.
        if (!words || game?.offer !== offer || !offer.asks) return;
        offer.comment = offer.asks.found = lookAt(m)!.reason = words;
        await persist();
      });
      return void explainBetter();
    }
    void lineAfter(g).then(({ pv: [reply] }) => { if (reply) offer.reply = reply; }).catch(() => undefined);
    const keep = async (words: string): Promise<void> => {
      // Answered by now, or asked about another move.
      if (game !== playing || game.offer !== offer) return;
      offer.comment = words;
      await persist();
    };
    const own = Promise.resolve(told ?? whatWentWrong(g));
    // Kept while the Coach writes, so a reload still says why.
    void own.then((words) => (offer.comment ? undefined : keep(words)));
    const comment = await coach.sayFound(async () => (await coachs?.inTime()) ?? own);
    if (game?.offer === offer) void explainBetter();
    await keep(comment);
  }

  /** Why the better move is better, with a few searches more, while the Player reads what theirs allows. */
  async function whyBetter(offer: NonNullable<Saved['offer']>, g: GradedMove): Promise<void> {
    const best = g.candidates[0];
    const open = () => game?.offer === offer;
    if (!best || !offer.better || !engineStatus.ready) return;
    const { pv } = await lineAfter(g);
    if (!pv.length) return;
    // The choice made, the Engine is the opponent's again.
    const search = (fen: string, multiPv?: number) => (open() ? analyse(fen, undefined, multiPv) : Promise.reject(new Error('The choice is made.')));
    const points = await movePoints(search, g, pv);
    if (!open()) return;
    offer.better.why = toYou(whyRight(g.fenBefore, best.uci, best.pv.slice(1), best.score, points.best, { uci: g.uci, replies: pv }).why.join(' '), g.side);
    await persist();
  }

  /**
   * After a Blunder the Player looks for the opponent's best answer before they are told it: most
   * Blunders fall to a move they would find from the other side. Only where the board and
   * the Engine's line show why it fails, so there is something to find, and once for the same move.
   */
  async function questionFor(m: PlayedMove, g: GradedMove): Promise<{ comment: string; reply: string; asks: NonNullable<NonNullable<Saved['offer']>['asks']> } | undefined> {
    if (!asksReply || legalMoves(m.fenAfter).length < 2 || lookAt(m) || (game?.looks ?? []).filter((l) => l.reason).length >= QUESTIONS) return undefined;
    const found = await findings(g).catch(() => undefined);
    const comment = found && whatItAllows(g, found.pv, found.further);
    if (!comment) return undefined;
    const [reply] = found.pv as [string];
    return {
      comment: toYou(orAnyway(g, found.pv, comment), g.side),
      reply,
      asks: {
        found: toYou(orAnyway(g, found.pv, whatItAllows(g, found.pv, found.further, true) ?? comment), g.side),
        ...(keptWork.shown?.topic === 'taken' && takesWhatIsLeft(g, reply) ? { takes: true } : {}),
      },
    };
  }

  /** The question already asked about a Blunder, in this game. */
  const lookAt = (m: PlayedMove) => game?.looks?.findLast((l) => l.position === m.fenBefore && l.uci === m.uci);

  /** The Move Grades of the moves taken back, unless the same move was played again and kept. */
  const takenBack = $derived((game?.looks ?? []).flatMap((l) =>
    l.takenBack && l.grade && !line.moves.some((m) => m.fenBefore === l.position && m.uci === l.uci) ? [l.grade] : []));

  /** The saved game's id while a Mistake or Blunder that mattered is left in it, whose better move the Player wasn't told and hasn't looked for. */
  const worstToTry = $derived(finished && !saveFailed && saved && typeof saved === 'object' && line.moves.some((m, i) => {
    const grade = game?.grades[i];
    return grade && isBadGrade(grade) && !game?.decided?.[i] && !game?.looks?.some((l) => l.position === m.fenBefore && (l.told || l.takenBack));
  }) ? saved.id : null);

  workInGame.follow(() => (finished && saved && typeof saved === 'object' ? saved.id : 0));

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
      const replies = offer.reply ? [offer.reply] : [];
      const expected = await expecting(search, { move: { ply: line.moves.length, fenAfter: m.fenAfter }, replies }, uci);
      const best = playUci(m.fenAfter, replies[0] ?? '')?.san;
      if (game?.offer !== offer || !offer.asks) return;
      if (expected && best) {
        const { found } = offer.asks;
        checking = false;
        return await tell(whatWasExpected(expected, best, SIDE_NAMES[turnOf(m.fenAfter)]), (why) => ownMove(m.san, [expected.san, best], why ?? (expected.san === best ? found : offer.comment!)));
      }
    } catch {
      // The Engine broke off: the reason is still known.
    } finally {
      checking = false;
    }
    if (game?.offer === offer) await tell();
  }

  /** The reason kept back while the Player looked for the answer, in the Coach's words if it is still writing them, after `answered`. */
  async function tell(answered = '', reason = (why?: string) => why ?? game!.offer!.comment!): Promise<void> {
    const offer = game?.offer;
    if (!offer?.asks) return;
    const say = (why?: string) => `${answered} ${reason(why)}`.trim();
    const own = say();
    // A question makes its own look, so the last one is this move's.
    const look = game!.looks!.at(-1)!;
    delete offer.asks;
    // Kept while the Coach writes, so a reload still says why.
    offer.comment = own;
    await persist();
    const comment = await coach.sayFound(async () => {
      const words = await coming?.inTime();
      if (!words) return own;
      look.reason = words;
      return say(words);
    }, answered);
    if (game?.offer !== offer) return;
    offer.comment = comment;
    void showWords(status);
    await persist();
  }

  /** The Engine's line after a graded move: from the search before it where that listed it, or one of the position after it. */
  async function lineAfter(g: GradedMove): Promise<{ pv: string[]; score?: Score }> {
    const listed = g.repeats && g.repeats !== g.uci ? [g.repeats] : g.candidates.find((c) => c.uci === g.uci)?.pv.slice(1);
    return listed ? { pv: listed } : (await search(g.fenAfter)).lines[0] ?? { pv: [] };
  }

  /** On the desktop while the browser's Engine is still being downloaded, as the Move Grade then is. */
  const search = (fen: string, multiPv?: number): Promise<Analysis> => (engineStatus.ready ? analyse(fen, undefined, multiPv) : analyseForCoach(fen));

  /** What the Engine's line and a few searches of one line each find in it; undefined where they can't tell why the move fails. */
  async function findings(g: GradedMove): Promise<{ pv: string[]; further: LinePoint } | undefined> {
    const best = g.candidates[0];
    const score = negateScore(g.playedScore);
    const { pv, score: after } = await lineAfter(g);
    // Scored otherwise than its line: a draw by the game's moves so far, which the line doesn't show.
    if (!best || !pv.length || (after && scoreToCp(after) !== scoreToCp(score))) return undefined;
    return { pv, further: await whyFails(search, g.fenBefore, g.uci, { pv, score }, best) };
  }

  /** `said`, and where the piece it names goes after the best move too, that. */
  const orAnyway = (g: GradedMove, replies: string[], said: string) =>
    [said, goesToo(g, goesAnyway(g.side, g.fenBefore, [g.uci, ...replies], g.candidates[0]!.pv), 'the best move', [said])].filter(Boolean).join(' ');

  /** Why the move fails, or the most that can be said. */
  async function whatWentWrong(g: GradedMove): Promise<string> {
    const found = await findings(g).catch(() => undefined);
    return toYou(found
      ? orAnyway(g, found.pv, whatItAllows(g, found.pv, found.further) ?? whatIsLeft(g, found.pv, found.further))
      : whatIsLeft(g, (await lineAfter(g).catch(() => ({ pv: [] }))).pv, {}), g.side);
  }

  /** The move the Player missed, from the search that graded theirs, so it costs no other. */
  function betterThan(g: GradedMove): BetterMove | undefined {
    const best = g.candidates[0];
    if (!best || best.uci === g.uci) return undefined;
    const replies = g.candidates.find((c) => c.uci === g.uci)?.pv.slice(1) ?? [];
    return { uci: best.uci, san: best.san, why: toYou(whyRight(g.fenBefore, best.uci, best.pv.slice(1), best.score, {}, { uci: g.uci, replies }).why.join(' '), g.side) };
  }

  function inWords(better: BetterMove): string {
    // "exd5, which takes …" rather than the move's name twice.
    const why = better.why.startsWith(`${better.san} `) ? `, which ${better.why.slice(better.san.length + 1)}` : `. ${better.why}`;
    return `The better move was ${better.san}${better.why ? why : '.'}`;
  }

  function sayBetter(better: BetterMove | undefined): void {
    if (better) coach.say(inWords(better));
  }

  /** Names and draws the better move, with no Coach call; the choice stays open. */
  async function showBetter(): Promise<void> {
    if (!game?.offer?.better || game.offer.shown) return;
    game.offer.shown = true;
    keepLook(line.lastMove!, game.offer, { told: true });
    const { better } = game.offer;
    if (better.why || !explainBetter) sayBetter(better);
    else void coach.sayFound(async () => (await explainBetter!(), inWords(better)), inWords(better));
    void showWords(status);
    // The button goes once it is pressed: the keyboard goes on to the choice beside it.
    await tick();
    if (document.activeElement === document.body) screen?.querySelector<HTMLElement>('.choices .primary')?.focus({ preventScroll: true });
    await persist();
  }

  async function takeBack(): Promise<void> {
    if (!game || !awaitingChoice) return;
    const shown = game.offer?.shown ? game.offer.better : undefined;
    const m = line.lastMove!;
    // Stopped here before: another look alone didn't find it, so the idea comes with it, and then the move.
    const before = (game.looks ?? []).filter((l) => l.takenBack && l.position === m.fenBefore).length;
    const better = before > 1 && !shown ? game.offer?.better : undefined;
    // It was played: it counts after the game, and comes back in Second chances.
    if (game.offer) keepLook(m, game.offer, { takenBack: true, ...(better ? { told: true } : {}) });
    // The Player has another look from the position before the move, wherever they were looking.
    backToGame();
    line.takeBack(1);
    game.moves = line.moves.map((x) => x.uci);
    game.grades = game.grades.slice(0, line.moves.length);
    delete game.offer;
    awaitingChoice = false;
    coach.drop();
    coach.say(shown ? `Move taken back. The better move was ${shown.san}.` : before ? 'Move taken back.' : 'Move taken back. Have another look.');
    sayBetter(better);
    await tick();
    boardAfterButton();
    await persist();
    if (before && !shown && !better) await hint();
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
    if (!await checkEnd()) await engineMove();
  }

  async function engineMove(): Promise<void> {
    if (!game || game.result) return;
    const playing = game;
    thinking = true;
    try {
      const uci = await opponentMove(playing.strength, line.fen, {
        startFen: playing.from?.startFen ?? line.startFen,
        moves: [...(playing.from?.moves ?? []), ...line.moves.map((m) => m.uci)],
      }, { forks: Boolean(playing.forks && playing.forks.length < ENOUGH_FORKS), replies: (playing.like ?? playing.opening)?.replies });
      if (game !== playing || game.result) return;
      line.play(uci);
      game.moves = line.moves.map((x) => x.uci);
      if (game.forks) void noteFork();
      if (game.opening && !game.opening.planSaid) void sayPlan();
      await persist();
      if (outcomeOfLine(line.startFen, line.moves)) await grading;
      if (game === playing && !game.result) await checkEnd();
    } finally {
      if (game === playing) thinking = false;
    }
  }

  /** Says once what strong players do in the opening the Player practises, at a turn when it wouldn't be a mistake to do it. */
  async function sayPlan(): Promise<void> {
    const playing = game!;
    const { fen } = line;
    const ply = line.moves.length;
    const plan = planToPlay(line.moves, playing.playerSide);
    for (const uci of plan?.now ?? []) {
      const g = await gradeMove(ply + 1, fen, uci, playUci(fen, uci)!.fenAfter).catch(() => undefined);
      if (game !== playing || playing.result || playing.opening!.planSaid || line.moves.length !== ply || line.fen !== fen) return;
      if (!g || !isSoundGrade(g.grade)) continue;
      playing.opening!.planSaid = true;
      coach.say(plan!.text);
      return persist();
    }
  }

  /** Keeps the fork that the opponent's move left on the board, for the end of the game. Nothing says so before. */
  async function noteFork(): Promise<void> {
    const playing = game!;
    const { fen } = line;
    const ply = line.moves.length;
    const fork = await forkIn(fen, quickLine).catch(() => undefined);
    // Moves taken back since, or a game that is over: the position is gone.
    if (!fork || game !== playing || line.moves[ply - 1]?.fenAfter !== fen || playing.forks!.some((f) => f.ply === ply)) return;
    playing.forks!.push({ ply, ...fork });
    if (!playing.result) await persist();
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
    // The finished game's card says how it went: what was said during play goes, and so do
    // a look back and a line of the Player's own. The one time the board doesn't stay where the Player
    // is looking: when the Engine's reply ends the game, it shows the final position the card is about.
    backToGame();
    coach.reset();
    // At once, too: while it was being saved, a page with large text stood at its top and then jumped down.
    void statusInView();
    await save();
    if (game !== ending) return;
    void keptPlan.look();
    // Resign and an agreed draw take away the button that ended the game: carry on from the card's
    // first action, Review this game (or New game while the game waits on this device).
    await statusInView();
    const focusLost = !document.activeElement || document.activeElement === document.body;
    if (focusLost) (retrySave ?? screen?.querySelector<HTMLElement>('.action-bar a.primary') ?? endActions?.querySelector<HTMLElement>('a, button'))?.focus({ preventScroll: true });
  }

  /** Their time ran out: lost, unless the opponent has too little left to checkmate. */
  async function outOfTime(): Promise<void> {
    if (!game || !timed) return;
    const opponent = otherSide(game.playerSide);
    if (canCheckmate(line.fen, opponent)) await finish(opponent === 'white' ? '1-0' : '0-1', OUT_OF_TIME.lost);
    else await finish('1/2-1/2', OUT_OF_TIME.drawn);
  }

  /** New game is safe as soon as the queue commits. A late answer only
   * belongs to the game that asked, even if its successor is already on screen. */
  async function save(): Promise<void> {
    if (!game?.result || saving) return;
    const ending = game;
    saving = true;
    try {
      const kept = (saved && !saveFailed) || await keep();
      if (game !== ending || (kept && saved !== 'queued')) return;
      const where = await saveFinishedEngineGame(recordOf(game));
      if (game !== ending) return;
      if (!kept) {
        // The desktop can still have what this device couldn't keep. Without it this tab holds the only copy.
        saveFailed = where === 'queued';
        if (saveFailed) return;
        await slot.given();
      }
      saved = where;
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
      if (acceptsDraw(score, line.fen, game.playerSide, line.moves.length)) await finish('1/2-1/2', 'draw agreed');
      else {
        notice = 'The Engine declines the draw.';
        // The menu went with its item: the game goes on from the board.
        void landIfLost();
      }
    } finally {
      if (game === playing) thinking = false;
    }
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
      // The nudge and the reveal use the same Engine line.
      const fen = line.fen;
      let a: Analysis;
      let further: SoundPoint = {};
      try {
        a = hintLine ?? await search(fen);
        if (hintLevel === 1 && a.lines[0]) further = await whyWorks(search, fen, a.lines[0]);
      } catch (err) {
        if (!hintLevel || line.fen !== fen) return;
        hintLevel--;
        coach.sayError(err);
        return;
      }
      if (!hintLevel || line.fen !== fen || !playerToMove) return;
      hintLine = a;
      const best = candidatesFrom(a)[0];
      if (best && hintLevel === 1) coach.say(hintFor(fen, best.pv, best.score, further));
      else if (best) {
        hintArrow = { from: best.uci.slice(0, 2), to: best.uci.slice(2, 4), brush: 'green' };
        shownMove = { fen, arrow: hintArrow };
        coach.say(`Try ${best.san}.`);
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

  const won = (g: Saved): boolean => g.result === (g.playerSide === 'white' ? '1-0' : '0-1');
  function resultText(g: Saved): string {
    if (g.termination === OUT_OF_TIME.lost) return 'Your time ran out. The Engine won.';
    if (g.termination === OUT_OF_TIME.drawn) return 'Your time ran out. It’s a draw, as the Engine has too little left to checkmate you.';
    if (g.result === '1/2-1/2') return g.termination === 'draw agreed' ? 'Draw agreed.' : `Draw by ${g.termination}.`;
    return `${won(g) ? `You won${g.from?.letGo ? ' this time,' : ''}` : 'The Engine won'} by ${g.termination}.`;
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
  {@render signsItem()}
{/snippet}
{#snippet who()}<SomebodyYouKnow bind:found={somebody} bind:side asked={askWho} {winners} onfound={(s) => { strength = nearestOpponent(s.rating); picked = true; }} />{/snippet}
{#snippet signsItem()}<button type="button" role="menuitem" onclick={() => signs.show(() => mast?.focus())}>{SIGNS}</button>{/snippet}

{#snippet hintButton()}
  <button type="button" class="hint" onclick={hint} disabled={!playerToMove || coach.busy} aria-disabled={hinting || undefined}
    title={awaitingChoice ? 'Hint comes back once you’ve decided on the take-back' : undefined}><Icon name="bulb" /> {hintLevel === 0 ? 'Hint' : 'Show the move'}</button>
{/snippet}

{#snippet stepsOf(part: 'back' | 'on')}
  <StepButtons only={part} onfirst={() => step('first')} onprevious={() => step('previous')} onnext={() => step('next')} onlast={() => step('last')} />
{/snippet}

<section class="screen engine-game" class:page={!game} class:board-screen={!!game} class:preparing={!game} bind:this={screen}>
  {#if !game}
    <header><h1>Play a game</h1></header>
  {:else}
    <Mast bind:this={mast} title={narrow.on ? `You play ${SIDE_NAMES[game.playerSide]}` : 'Engine Game'} name="Engine Game" back={{ href: '#/', text: 'Menu', label: 'Main menu' }}
      menu={{ label: 'Game options', text: 'Game' }} items={finished ? signsItem : gameItems} onflip={() => (flipped = !flipped)}>
      {#snippet line()}
        <!-- Beside the clock a small phone cut off the number. -->
        {#if narrow.on}<p class="head-line">{game?.clock && !finished ? plays.replace('Engine strength', 'Strength') : plays}</p>
        {:else}<p class="head-line">You play {SIDE_NAMES[game!.playerSide]} · <span>{plays}</span></p>{/if}
      {/snippet}
      {#snippet tools()}
        {#if game?.clock && !finished}<PlayerClock bind:clock={game.clock} running={timed} stopped={awaitingChoice} onout={outOfTime} />{/if}
        {#if finished && variation.active}<VariationBar place="header" back="Undo" label="Back to the game" onback={leaveLine} />{/if}
      {/snippet}
    </Mast>
  {/if}
  {#if !loaded || (winNext && !from && !filled)}
    <p class="muted">Loading…</p>
  {:else if !game}
    <form class="setup" class:goes-on={Boolean(from)} onsubmit={startGame} aria-label="New Engine Game" bind:this={setupForm}>
      <div class="preview"><Diagram fen={from?.fen ?? openingFen ?? INITIAL_FEN} side={from?.side ?? side} /></div>
      {#if from}
        <div class="colours">
          <h2>You have {SIDE_NAMES[from.side]}{WHY[from.because ?? 'winning'].stands}</h2>
          <p>{from.against ? `Your game against ${from.against} got away. Now win it.` : WHY[from.because ?? 'winning'].then}</p>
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
        {#if toWin && gotAway && !askWho}
          <!-- One game, not a list to choose from: the next comes after it. Not "you were winning and didn’t win": those lost on time, or won for one unseen move only, aren’t here. The Coach and How you play count them, and one Player met both numbers. -->
          <a class="got-away" href={winItLink(toWin)}>
            <span><strong>Win a game that got away</strong>
              <span class="muted">In {gotAway.all} of your last {gotAway.of} games your moves gave away a clear lead.{gotAway.won ? ` You have won ${gotAway.won} of them since.` : ''}</span></span>
            <Icon name="right" size={19} />
          </a>
        {/if}
        <!-- Further down it slid behind the button at the foot of a phone, as the openings came in above it. -->
        {#if askWho}<div class="who">{@render who()}</div>{/if}
        {#if ownHere.length && !somebody}
          <div class="own-opening">
            <label>
              Opening
              <select bind:value={openingNames[side]}>
                <option value="">Any</option>
                {#each ownHere as o (o.name)}<option value={o.name}>{o.name}</option>{/each}
              </select>
            </label>
            {#if opening}<p class="muted">{opening.games} of your games{opening.moves.length ? `, most of them with ${numberedMoves(INITIAL_FEN, opening.moves).map((m) => m.label).join(' ')}` : ''}. Your opponent answers as people did there.</p>{/if}
          </div>
        {/if}
      {/if}
      <fieldset class="strength">
        <legend>Your opponent’s strength</legend>
        <div class="options">
          {#each [...OPPONENT_RATINGS, FULL_STRENGTH] as value (value)}
            <label>
              <input type="radio" name="strength" bind:group={strength} {value} aria-label={opponentName(value, profile.scale)} onchange={() => (picked = true)} />
              {opponentName(value, profile.scale)?.replace('about ', '').replace('under ', '<')}
            </label>
          {/each}
        </div>
        <p class="opponent muted" role="status">{#if whyThisOne}<strong>{whyThisOne}</strong>{/if}{whyThisOne ? ' ' : ''}{opponentNote}{ownRating === null || whyThisOne || !isRatedOpponent(strength) ? '' : ` ${besideYou(ownRating, strength)}`}</p>
      </fieldset>
      {#if !from}
        <div class="own-opening">
          <label>
            Your clock
            <select bind:value={clockName} onchange={() => void store.set('clockInPlay', clockName)}>
              <option value="">None</option>
              {#each CLOCKS as c (c.name)}<option value={c.name}>{c.name}</option>{/each}
            </select>
          </label>
          {#if control}<p class="muted">It stops when the game stops at a mistake, and when you leave. Your opponent answers almost at once, so it has none.</p>{/if}
        </div>
        <!-- Under the clock: on a small phone what stands last begins behind the button, and more people lose on time than know whose moves they want. -->
        {#if !askWho}<div>{@render who()}</div>{/if}
      {/if}
      {#if canPractiseForks}
        <label class="practise">
          <input type="checkbox" bind:checked={wantsForks} />
          <span class="words">Practise forks <small class="muted">A fork attacks two pieces at once. Your opponent allows more of them, and tries more.</small></span>
        </label>
      {/if}
      {#if from}<p class="muted">{playerFirst(from) ? 'You move first.' : 'Your opponent moves first.'}</p>{/if}
      <button type="submit">{from && from.because !== 'shown' ? 'Play on' : 'Start the game'}</button>
    </form>
  {:else}
    <div class="board-layout">
      <div class="board-col">
        <BoardBar onflip={() => (flipped = !flipped)} onstep={awaitingChoice ? undefined : step} />
        <div class="board-and-bar">
          <div class="with-bar">
            {#if barShown}<WinningChancesBar score={position?.score ?? null} pov={position?.pov ?? 'white'} {orientation} />{/if}
            <Board
              fen={boardFen}
              {orientation}
              movable={finished || away ? 'both' : asking && !checking ? otherSide(game.playerSide) : playerToMove ? game.playerSide : 'none'}
              lastMove={shownLast}
              {arrows}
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
              {#if unanalyzed}<button type="button" class="secondary" onclick={analyze}>Analyze</button>{/if}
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
          <div class="card game-status" class:ended={finished}>
            <div class="live" role="status" aria-live="polite" aria-label="Game status">
              {#if game.result}
                <GameEnd headline={resultText(game)} moves={Math.ceil(game.moves.length / 2)} grades={game.grades} {takenBack} />
              {:else if asking}
                <p class="turn"><strong>{game.offer?.asks?.takes ? takeNow(SIDE_NAMES[otherSide(game.playerSide)]) : `What does ${SIDE_NAMES[otherSide(game.playerSide)]} play now?`}</strong></p>
                <p>{game.offer?.san} {game.offer?.grade === 'Blunder' ? 'is a Blunder' : 'loses your queen'}. Play {SIDE_NAMES[otherSide(game.playerSide)]}’s best answer on the board.</p>
              {:else if awaitingChoice}
                <p class="turn"><strong>Take the move back, or {orElse}?</strong></p>
              {:else}
                <p class="turn">
                  <!-- The Engine often answers at once: it is said to think only once it does. -->
                  <strong>{#if !thinking && turnOf(line.fen) === game.playerSide}Your move{:else if ending(outcomeOfLine(line.startFen, line.moves)) || engineStatus.error}{ending(outcomeOfLine(line.startFen, line.moves)) || 'Engine unavailable'}{:else}<span class="soon" aria-hidden="true">Your move</span><span class="late">{#if engineStatus.ready}<span class="who">The Engine is</span> <span class="thinks">thinking…</span>{:else}Loading the Engine…{/if}</span>{/if}</strong>
                </p>
              {/if}
              {#if notice}<p>{notice}</p>{/if}
              {#if separate && !game.result}<p>Another tab changed the game. You’re playing a separate game in this tab.</p>{/if}
            </div>
            <!-- On a phone the switch stands beside whose move it is, so the bar keeps room for a Hint's words. -->
            {#if switchByTurn}{@render liveSwitch()}{/if}
            <!-- On a phone the reason stands under the question, whole, over the two answers at the foot. -->
            <!-- The region is there first: a screen reader misses words that arrive together with theirs. -->
            <div class="said" aria-live="polite">{#if awaitingChoice && !asking && narrow.on}<CoachPanel thread={coach} own standalone />{/if}</div>
            {#if saveFailed}
              <p class="error" role="alert">Not saved. Keep this tab open and check your device storage.</p>
              <button type="button" bind:this={retrySave} onclick={() => game?.result ? save() : persist()} disabled={saving}>Retry save</button>
            {/if}
            {#if game.result}
              <HomeLesson game={{ startFen: line.startFen, moves: line.moves.map((m) => m.uci), playerSide: game.playerSide, result: game.result }} />
              <!-- On the card but outside the status region, so a screen reader reads the result and the
                   summary once, and not the whole card again when the Review link arrives. -->
              <div class="end-actions" class:late={!saved || saved === 'queued'} bind:this={endActions}>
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
                {:else}
                  <!-- Its room, or the other button would move, and the moves below once the two take two lines. -->
                  <button type="button" class="room" disabled aria-hidden="true">Review this game</button>
                {/if}
                <!-- Played on from a game of their own, the way on is what that game teaches. A new game starts from the main menu. -->
                {#if game.from?.letGo && toWin}
                  <a class="button secondary" href={winItLink(toWin)}>{won(game) ? 'Win another that got away' : 'Try to win it again'}</a>
                {:else if game.from?.id}
                  <a class="button secondary" href={`#/review/${game.from.id}?view=score&ply=0&tried=${game.from.moves.length}`}>Back to your own game</a>
                {:else}
                  <button type="button" class="secondary" disabled={!saved || saveFailed} onclick={askNewGame}>New game</button>
                {/if}
              </div>
              {#if workInGame.now?.went}
                <div class="work" aria-live="polite">
                  <WentHow work={workInGame.now}>
                    {#snippet link(ply, move, stop)}<span class="with-stop"><button type="button" class="link" onclick={() => pickMove(ply)}>{move}</button>{stop}</span>{/snippet}
                  </WentHow>
                  <p class="muted">{UNCOUNTED}</p>
                </div>
              {/if}
              <PlanStepDone />
              {#if game.forks}<ForksInGame forks={game.forks} moves={line.moves} grades={game.grades} onshow={pickMove} />{/if}
            {/if}
          </div>
          {#if !finished && !away && !switchByTurn && !(awaitingChoice && narrow.on)}{@render liveSwitch()}{/if}
          <!-- On a phone the stop at a Blunder needs the room: a list from the first move says nothing there. -->
          {#if finished || away || !awaitingChoice || !narrow.on}
            <!-- At the game's latest position the panel stays on the game's status: its choice to take a
                 move back above all during play, and once it is over the end-of-game card, whole, also
                 when the finished game is reopened. Steps away from it keep their move in view. -->
            <MoveList
              strip={narrow.on && !awaitingChoice && !variation.active}
              followInPanel={away || (finished && (variation.active || line.cursor < line.moves.length))}
              moves={line.moves}
              grades={finished ? game.grades : undefined}
              cursor={gameCursor}
              ongoto={awaitingChoice ? undefined : pickMove}
              variation={variation.active
                ? { from: variation.from ?? 0, moves: variation.line.moves, grades: variation.grades, cursor: variation.line.cursor, ongoto: (c) => variation.line.goTo(c) }
                : undefined}
            />
          {/if}
        </div>
        <!-- Docked at the panel's foot, as beside every other board, with the step buttons either
             side on a phone. Away from the latest position Hint is gone, so the panel doesn't suggest it. The
             Blunder pause takes the bar for its two answers, offered while
             the reason is still looked for. Once the game is over the bar keeps the steps. -->
        {#if !finished && !variation.active && !(awaitingChoice && narrow.on)}<CoachPanel thread={coach} own empty={coachIntro} />{/if}
        {#if !finished && awaitingChoice}
          <div class="action-bar choices">
            {#if asking || (game.offer?.better && !game.offer.shown)}<button type="button" onclick={asking ? () => tell() : showBetter}>{asking ? 'Show answer' : 'Better move'}</button>{/if}
            <button type="button" onclick={carryOn}>{orElse[0]!.toUpperCase()}{orElse.slice(1)}</button>
            <button type="button" class="primary" onclick={takeBack}><Icon name="retry" /> Take the move back</button>
          </div>
        {:else if narrow.on || (!finished && !away) || (worstToTry !== null && !variation.active)}
          <div class="action-bar">
            {#if narrow.on}{@render stepsOf('back')}{/if}
            {#if !finished && !away}{@render hintButton()}{/if}
            {#if narrow.on}{@render stepsOf('on')}{/if}
            <!-- The Review and the Coach's words are made while the Player tries. -->
            {#if worstToTry !== null && !variation.active}<a class="button primary" href={`#/second-chances?game=${worstToTry}`} onclick={() => void startReview(worstToTry, line.moves.length).writeAhead().catch(() => undefined)}>Try your worst moment</a>{/if}
          </div>
        {/if}
      </div>
    </div>
  {/if}
</section>

<style>
  .engine-game.preparing { --space: clamp(16px, 3.6dvh, 28px); }
  .preparing > header { margin-bottom: var(--space); }
  .setup {
    display: grid; grid-template-columns: minmax(0, 1.06fr) minmax(0, 1fr);
    grid-template-rows: 1fr auto auto 1fr; gap: var(--space) clamp(20px, 4vw, 52px);
  }
  /* Keep the controls centred beside the diagram without stretching the rows on a large screen. */
  .preview { grid-row: 1 / 5; align-self: center; }
  .colours { align-self: end; }
  .colours h2 { margin: 0 0 10px; }
  .opponent { padding-top: 12px; }
  .opponent strong { color: var(--text); }
  .setup label:has(input) {
    display: flex; align-items: center; gap: 12px; min-height: 52px; cursor: pointer;
    border-bottom: 1px solid var(--line); font-weight: var(--weight-medium); letter-spacing: var(--space-tight);
  }
  .setup label:has(:checked) { font-weight: var(--weight-bold); }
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
  .strength label:hover:not(:has(:checked)) { background: var(--inset); }
  /* Forced colours drop the ink: the system's own highlight marks the choice. */
  @media (forced-colors: active) { .strength label:has(:checked) { forced-color-adjust: none; background: Highlight; color: HighlightText; } }
  /* A row more: from the top, so the way on stays in the first screen of a laptop. */
  .setup:not(.goes-on) { grid-template-rows: auto; row-gap: min(var(--space), 20px); }
  .setup:not(.goes-on) .preview { grid-row: 1 / 6; align-self: start; }
  .setup:has(> .who, > .got-away) .preview { grid-row: 1 / 7; }
  .got-away { display: flex; align-items: center; gap: 12px; min-height: var(--tap); padding-block: 10px; border-block: 1px solid var(--line); color: var(--text); text-decoration: none; }
  .got-away span { flex: 1; }
  .got-away .muted { display: block; font-size: var(--type-14); line-height: 1.4; }
  .got-away:hover { background: var(--inset); }
  .own-opening label { display: flex; align-items: center; gap: 12px; font-weight: var(--weight-strong); }
  .own-opening select { flex: 1; min-width: 0; min-height: var(--tap); }
  .own-opening p { padding-top: 8px; }
  /* Large text (lib/large-text.ts): under its name the choice shows whole, and doesn't push the page sideways. */
  .own-opening { min-width: 0; }
  :global(html.page-scrolls) .own-opening label { flex-direction: column; align-items: stretch; }
  :global(html.page-scrolls) .own-opening select { width: 100%; }
  .practise { align-self: start; }
  .practise input { flex: none; width: 20px; height: 20px; margin: 0; accent-color: var(--text); }
  .setup .practise .words { margin: 0; width: auto; height: auto; flex: 1; filter: none; padding-block: 10px; }
  .practise small { display: block; font-size: var(--type-14); font-weight: var(--weight-text); letter-spacing: var(--space-text); }
  .setup p { margin: 0; }
  /* The way on stays in sight whatever is above it: the choices are taller than a laptop's window. */
  .setup button { min-height: 48px; align-self: start; position: sticky; bottom: 8px; z-index: 2; box-shadow: 0 0 0 8px var(--bg), 0 12px 0 8px var(--bg); }
  @media (max-width: 820px) {
    .engine-game.preparing { max-width: 35rem; padding-top: var(--space); }
    .setup { grid-template-columns: minmax(0, 47fr) minmax(0, 49fr); grid-template-rows: auto; column-gap: 4%; }
    .preview, .setup:not(.goes-on) .preview, .setup:has(> .who, > .got-away) .preview { grid-row: auto; }
    .colours { align-self: center; }
    .setup > :not(.preview, .colours) { grid-column: 1 / -1; }
    .setup p { font-size: var(--type-14); }
  }
  @media (max-width: 820px), (max-height: 500px) {
    .engine-game.preparing { padding-bottom: 0; }
    .setup button { margin-bottom: 8px; }
    /* Over the keyboard it would cover what is typed. */
    :global(html.typing) .setup button { position: static; }
  }
  /* A phone on its side: the diagram starts level with the choices and shows whole. */
  @media (min-width: 821px) and (max-height: 500px) {
    .engine-game.preparing { --space: 14px; padding-top: 12px; }
    .setup { grid-template-columns: minmax(0, 260px) minmax(0, 1fr); grid-template-rows: auto; }
    .preview { align-self: start; }
    .setup label:has(input) { min-height: var(--tap); }
    .strength .options { grid-template-columns: repeat(10, minmax(0, 1fr)); font-size: var(--type-14); }
    .strength label:has(input):nth-child(5) { border-right: 1px solid var(--line); }
  }
  @media (max-width: 820px) and (max-height: 700px) {
    .engine-game.preparing { --space: 14px; }
    .setup label:has(input) { min-height: 46px; }
  }
  @media (max-width: 820px) and (max-height: 620px) {
    .engine-game.preparing { --space: 10px; }
    .setup label:has(input) { min-height: var(--tap); }
    .preview { width: min(100%, 145px); justify-self: center; }
    .opponent { padding-top: 8px; }
  }
  @media (max-width: 370px) {
    .setup label span { width: 23px; height: 23px; }
  }
  .action-bar { border-top: 1px solid var(--line); }
  .toggle { display: flex; align-items: center; gap: 0.45rem; cursor: pointer; }
  /* A switch, as the Review's Auto reply. */
  .toggle input[type='checkbox'] {
    appearance: none; flex: none; display: flex; align-items: center; width: 34px; height: 21px; margin: 0; padding: 2px;
    border: 0; border-radius: var(--round); background: var(--muted); cursor: pointer;
  }
  .toggle input::before { content: ''; width: 17px; height: 17px; border-radius: 50%; background: var(--bg); transition: transform 0.15s; }
  .toggle input:checked { background: var(--primary); }
  .toggle input:checked::before { background: var(--primary-text); transform: translateX(13px); }
  @media (forced-colors: active) { .toggle input[type='checkbox'] { appearance: auto; } .toggle input::before { content: none; } }
  .turn { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 0.25rem; }
  .turn strong:has(.soon) { display: inline-grid; }
  .turn strong > span { grid-area: 1 / 1; }
  /* In large text the whole sentence takes three lines beside the switch, and the moves under it jumped at every move. */
  :global(html.page-scrolls) .playing .who { position: absolute; font-size: 0; }
  :global(html.page-scrolls) .playing .thinks { display: inline-block; text-transform: capitalize; }
  .turn strong { font-size: var(--type-20); letter-spacing: var(--space-tighter); line-height: 1.2; }
  /* Leave room for two graded moves side by side on a small laptop. */
  .engine-game :global(.moves button) { flex-wrap: wrap; }
  @media (min-width: 821px) {
    .engine-game .head-line { white-space: normal; line-height: 1.2; }
    .head-line span { white-space: nowrap; }
    .turn strong { font-size: var(--type-lead); }
    /* The moves scroll under the status, in a box of their own: the newest one shows, and so does whose move it is or how the game ended. */
    .engine-game .side.panel .panel-body > :global(ol.moves:not(.strip)) { flex: 0 1 auto; min-height: 5.25rem; overflow-y: auto; }
  }
  .game-status, .game-status > .live { display: flex; flex-direction: column; gap: 0.45rem; }
  .game-status p { margin: 0; }
  /* The three answers stay on one row beside a desktop's board and on the narrowest phones. */
  .choices button { flex: 1 1 auto; padding-inline: 6px; }
  @media (max-width: 380px) {
    .choices { gap: 5px; }
    .choices button { gap: 5px; padding-inline: 5px; font-size: var(--type-13); }
  }
  /* The names alone fill the row there. */
  @media (max-width: 350px) { .choices button > :global(svg) { display: none; } }
  /* No row and no gap of its own while it has nothing to say. */
  .said:empty { position: absolute; }
  .said > :global(.coach) { padding: 0; border: 0; background: none; }
  /* Nothing said at a stop yet: no empty strip above the buttons. */
  .engine-game .side.panel > :global(.coach:has(> .log-wrap.blank:only-child)) { padding: 0; border: 0; }
  .engine-game .side .said > :global(.coach:not(.reading) .log) { max-height: none; }
  .engine-game .side .said > :global(.coach:not(.reading) .entry) { line-height: 1.45; }
  .said > :global(.coach .log > :is(.earlier, .from-player)) { display: none; }
  .game-status.ended, .game-status.ended > .live { gap: 0.55rem; }
  .work { margin-top: 0.75rem; }
  .with-stop { white-space: nowrap; }
  .work .link { padding: 6px 0; border: 0; background: none; font: inherit; color: var(--accent); text-decoration: underline; text-underline-offset: .15em; }
  .end-actions { display: flex; flex-wrap: wrap; gap: 0.5rem; align-items: center; margin-top: 0.3rem; }
  /* While the game waits on this device, the note takes Review this game's place beside New game,
     so the card is no taller than when it is saved. */
  .end-actions:has(.queued) { flex-wrap: nowrap; }
  .end-actions > :is(button, .button) { flex: none; white-space: nowrap; padding-inline: 1.1rem; }
  .room { visibility: hidden; }
  .queued { flex: 1 1 auto; min-width: 0; font-size: var(--type-14); line-height: 1.3; }
  /* The bar at the panel's top while the board is away from the game's latest position. */
  .away-bar {
    display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.4rem 0.6rem;
    padding: 0.5rem 0.75rem; border-bottom: 1px solid var(--line); background: color-mix(in srgb, var(--accent) 8%, var(--panel));
  }
  .away-bar p { margin: 0; }
  .away-actions { display: flex; gap: 0.4rem; }
  @media (max-width: 820px) {
    .engine-game { --panel-room: 11.75rem; }
    .engine-game .board-layout > .side.panel { --panel-pad: 1rem; }
    .engine-game .playing .panel-body > .card.game-status { padding-block: 0; border: 0; }
    .engine-game .side.playing > .panel-body { gap: 0.5rem; padding-block: 0.25rem 0.5rem; }
    .engine-game .playing > :global(.coach) { padding-block: 0 0.3rem; border: 0; }
    .engine-game .side.opening > .panel-body { flex: none; }
    .engine-game .side.opening > :global(.coach) { flex: 1 1 auto; min-height: 0; overflow-y: auto; }
    /* The folded conversation can show four whole lines before the first
       move, or two beside a move list. Read all opens the full thread. */
    .engine-game .side :global(.coach:not(.reading) .log) { max-height: 2.5rem; gap: 0; }
    .engine-game .side :global(.coach:not(.reading) .entry) { line-height: 1.25rem; }
    .engine-game .opening :global(.coach:not(.reading) .log) { max-height: 5rem; }
    .opening :global(.empty) { font-size: var(--type-16); line-height: 1.3; color: var(--text); }
    /* Side by side, until large text leaves the switch no room. */
    .playing .game-status > .live { flex: 1 1 min-content; }
    /* "The Engine is thinking…" on one line beside the switch, so the list under it doesn't jump at every move. */
    .playing .turn strong { font-size: var(--type-18); }
    .playing .game-status { flex-flow: row wrap; align-items: center; justify-content: space-between; min-height: 44px; }
    .playing .toggle { flex: none; min-height: 44px; font-size: var(--type-15); font-weight: var(--weight-strong); letter-spacing: var(--space-tight); }
    .playing .toggle i { font-style: normal; }
    .engine-game :global(.wc-bar) { height: 0.94rem; }
    .engine-game:has(.said > :global(.coach)) { --panel-room: 14.3rem; }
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
    .engine-game:has(.game-status.ended) { --panel-room: 15.6rem; }
    .engine-game .side.panel > .panel-body:has(.ended) { padding-bottom: 0; }
    .engine-game .panel-body > .card.game-status.ended { padding-bottom: 0; border-bottom: 0; }
    .engine-game .ended ~ :global(.strip) { flex: none; }
    .game-status.ended, .game-status.ended > .live { gap: 0.35rem; }
    .game-status.ended .end-actions { margin-top: 0.2rem; }
    /* “Review this game” and “Win another that got away” side by side on the smallest iPhone: on two lines, the card scrolls. */
    .end-actions > :is(button, .button) { padding-inline: 0.75rem; }
  }
  @media (min-height: 740px) and (max-width: 820px) and (max-aspect-ratio: 1/2) {
    .engine-game .board-layout > .side.opening { --panel-pad: 1.25rem; }
    .engine-game .side.opening > .panel-body { padding-block: 1rem 0.8rem; }
    .opening .turn strong { font-size: var(--type-23); }
    .opening :global(.empty) { font-size: var(--type-16); line-height: 1.4; }
  }
  @media (max-width: 379px) {
    .turn strong { font-size: var(--type-18); }
    .playing .toggle i { display: none; }
    .playing .game-status { min-height: 32px; }
    .engine-game .side.playing > .panel-body { gap: 0; padding-block: 0; }
    .opening :global(.empty) { font-size: var(--type-15); }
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
    .engine-game .board-layout > .side.panel { --panel-pad: 0.75rem; }
    .engine-game .side.panel > :global(.coach) { flex-shrink: 0; max-height: 55%; overflow-y: auto; }
  }
  @media (min-width: 821px) and (max-height: 559px) {
    .engine-game .side.panel > .panel-body { padding-block: 0.35rem; gap: 0.25rem; }
    .engine-game .panel-body > .card.game-status { padding-block: 0.1rem 0.25rem; }
    .turn strong { font-size: var(--type-20); }
    .engine-game .side.panel > :global(.coach) { padding-block: 0.25rem; }
    .engine-game :global(.log) { gap: 0; font-size: var(--type-14); }
  }
</style>
