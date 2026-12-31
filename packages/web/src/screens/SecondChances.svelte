<script lang="ts">
  // Second chances: positions where the Player went wrong in their own games, one at a time.
  // The board never says what was played there until the Player asks or finds something better. A move
  // that fails is answered by the Player themselves, as the opponent, before they read why, and the
  // position comes back another day. A move that works gets its verdict at once. Away from the
  // desktop it goes on with the positions this device keeps (lib/kept-chances.svelte.ts). Why the
  // Player's own move works or fails, the Coach says when it is there in time, and otherwise the app.
  // Where the next move is as easy to get wrong, they are asked for that one before they read about the first.
  // The Safe moves among the Puzzles are other people's positions, asked the same way. Below COMPARES_BELOW they ask which of three moves are mistakes.
  import { onDestroy } from 'svelte';
  import { moveLabel, moveNumberOf, otherSide, playLine, SIDE_NAMES } from '@chess-coach/shared/chess';
  import { profile } from '../lib/profile.svelte.ts';
  import { ratingOn } from '@chess-coach/shared/rating-scale';
  import type { GradedMove } from '@chess-coach/shared/analysis';
  import { isSoundGrade } from '@chess-coach/shared/grader';
  import { soundOptions } from '@chess-coach/shared/key-moments';
  import { goWrongElsewhere, goWrongWhereHeld } from '@chess-coach/shared/how-common';
  import { moveAskedAbout } from '@chess-coach/shared/coach/moves-named';
  import { withoutLines } from '@chess-coach/shared/kept-back';
  import type { AnsweredMove, Look, SecondChance, SecondChanceAnswer, SecondChances } from '@chess-coach/shared/protocol';
  import type { PlayTopic } from '@chess-coach/shared/traits';
  import { keptPlan } from '../lib/plan.svelte.ts';
  import { keptWork } from '../lib/work.svelte.ts';
  import { ASKED_AT_MOST, judgedRight, losesSomething, PER_DAY } from '@chess-coach/shared/second-chance';
  import { takeNow } from '@chess-coach/shared/work';
  import Board from '../components/Board.svelte';
  import BoardBar from '../components/BoardBar.svelte';
  import AskDock from '../components/AskDock.svelte';
  import CoachPanel from '../components/CoachPanel.svelte';
  import GradeBadge from '../components/GradeBadge.svelte';
  import KeepWork from '../components/KeepWork.svelte';
  import Mast from '../components/Mast.svelte';
  import MoveRow from '../components/MoveRow.svelte';
  import PlanStepDone from '../components/PlanStepDone.svelte';
  import ThreeMoves from '../components/ThreeMoves.svelte';
  import VariationBar from '../components/VariationBar.svelte';
  import { api, ApiError } from '../lib/api.svelte.ts';
  import type { BoardArrow } from '../lib/arrows.ts';
  import { askAbout, askJudged, askLooked, askThought, namesMove } from '../lib/ask.ts';
  import { CoachThread, type WhyAsk } from '../lib/coach.svelte.ts';
  import { lostOnClosing } from '../lib/in-memory.ts';
  import { answerChance, answerToFind, judgeChance, lookAhead, nextChance, sync, waitingTries } from '../lib/kept-chances.svelte.ts';
  import { isHere } from '../lib/game-here.svelte.ts';
  import { lessonCatalogue } from '../lib/content.ts';
  import { lessonProgress } from '../lib/lesson-progress.svelte.ts';
  import { Line } from '../lib/game.svelte.ts';
  import { misjudgedAgain } from '../lib/misjudged.ts';
  import { savedPoints, winsPawn } from '@chess-coach/shared/second-chance-why';
  import { gradeMark } from '../lib/grades.ts';
  import { landIfLost } from '../lib/screen-focus.ts';
  import { showWords } from '../lib/large-text.ts';
  import { enoughSaid, SAFE_MOVES } from '../lib/puzzle-sets.ts';
  import { inOne } from '../lib/in-one.ts';
  import { router } from '../lib/router.svelte.ts';
  import { narrow } from '../lib/narrow.svelte.ts';
  import { playOnLink, positionAfter, stillOpen, worthPlayingOn } from '../lib/play-on.ts';
  import { fromGame, lastTime, leftAgainSays, playedBefore } from '../lib/played-before.ts';
  import { moveSeen } from '../lib/slide.ts';
  import { pastSecondTap } from '../lib/second-tap.ts';
  import { Variation, type Step } from '../lib/variation.svelte.ts';
  import { askInPlay, LOOKING } from '../lib/in-play.ts';
  import { goesAnyway, soundButLoses } from '@chess-coach/shared/material-down';
  import { isPlain, LONGEST_MATE } from '@chess-coach/shared/own-move';
  import { toYou } from '../lib/to-you.ts';
  import { whyTryFails } from '../lib/wrong-try.ts';
  import Icon from '../score/Icon.svelte';
  import Piece from '../components/Piece.svelte';
  import { explainMove, whyItFails } from '../score/explain-move.ts';
  import { comesLater, goesToo, namesChance, ownMove, whatWasExpected, whyRight, withoutKept, wouldStand } from '../score/reasons.ts';

  /** Only this game's positions, the costliest first, before its Review explains them. */
  let { gameId, first, safeMoves = false }: {
    gameId?: number;
    /** The position the menu showed: it opens, whatever the desktop has found since. */
    first?: string;
    /** Other people's positions, and none of the Player's own: what the game went on with is nobody's to explain. */
    safeMoves?: boolean;
  } = $props();

  /** The Lesson for the Safe moves is named once in a sitting, when they have tried a few. */
  const NAMES_LESSON_AT = 3;
  let begun = $state(0);
  /** The Safe moves are no part of the day's five. After as many of them in one sitting, the Player hears once that it is enough, and Next goes on. */
  const enough = $derived(safeMoves && begun === PER_DAY);
  const progress = lessonProgress();
  const itsLesson = $derived(safeMoves && begun === NAMES_LESSON_AT && !progress.list.some((p) => p.completed && p.lessonId === SAFE_MOVES.lessonId) ? lessonCatalogue.find((l) => l.id === SAFE_MOVES.lessonId) : undefined);

  /** How many positions come with how it works. */
  const EXPLAINED = 5;

  let found = $state.raw<SecondChances>();
  let chance = $state.raw<SecondChance | null>(null);
  let answer = $state.raw<SecondChanceAnswer>();
  /** Why the Player's own move works or fails, in the Coach's words, or that they are on their way. */
  let coachs = $state<{ asked?: boolean; waiting: boolean; words?: string }>({ waiting: false });
  let status = $state<'loading' | 'solving' | 'answering' | 'checking' | 'wrong' | 'next' | 'over' | 'none'>('loading');
  /** What the Player went on with after the opponent's best reply, or was shown there. */
  let second = $state.raw<{ move: GradedMove; replies: string[]; shown: boolean; waiting?: boolean; words?: string }>();
  let error = $state('');
  /** Why another position is on the board than the one the Player was solving. */
  let notice = $state('');
  let flipped = $state(false);
  /** The day's share is done and the Player asked for more. */
  let more = $state(false);
  /** Tries on this device that the desktop doesn't have yet. */
  let waiting = $state(0);
  /** The position the Coach's arrows belong to. */
  let explained = $state<string | null>(null);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let gone = false;
  let started = false;
  /** When the board was last ready for a move, and how long the Player's own took. */
  let ready = 0;
  let moveMs = 0;
  /** The Player's last move here that failed, with what refutes it; one that failed on an earlier day too (`again`) stays, and so does one that left something to be taken again (`left`). */
  let failed = $state.raw<{ move: { fenBefore: string; san: string; uci: string }; replies: string[]; again: boolean; left?: number | undefined }>();
  /** Of three moves to judge, those the Player says are mistakes, in UCI. */
  let marked = $state.raw<string[]>([]);
  /** The verdict has only just come: on a phone Next stands where Check stood, and Ask why where Show me did. A second tap would skip or cover it. */
  let justShown = $state(false);
  /** On a phone the Ask box opens over the words, and the board stays. */
  let asking = $state(false);
  /** Whether what is awaited is the answer itself, asked for with `Show me`. */
  let showing = $state(false);

  /** The game up to the position, then whatever is shown from there. */
  const line = new Line();
  /** The Player's own moves once the position is over. */
  const variation = new Variation();
  const coach = new CoachThread();
  /** The moves of the game, those after the position too, once it is over. */
  let wholeMoves: Promise<string[]> | undefined;

  const root = $derived(chance?.moves.length ?? 0);
  const side = $derived(chance?.playerSide ?? 'white');
  const solution = $derived(answer?.solution ?? null);
  /** Their mistake here is what the app would have them work on: once it is solved, they are asked. In a lost game its summary asks, one step on. */
  let toWorkOn = $state<PlayTopic | null>(null);
  keptWork.follow();
  /** The Lesson the Player missed it in, by name. The name often tells the idea (“Pins”), so it waits until the position is over. */
  const lesson = $derived(chance?.lesson && (lessonCatalogue.find((l) => l.id === chance!.lesson)?.name ?? 'earlier'));
  /** From somebody else's game: among the Safe moves, or in place of one of the Player's own that they found twice. */
  const elsewhere = $derived(safeMoves || !!chance?.standsFor);
  const place = $derived(lesson ? 'Lesson' : 'game');
  const rootFen = $derived(root ? line.moves[root - 1]?.fenAfter ?? line.startFen : line.startFen);
  const fen = $derived(variation.active ? variation.fen : line.fen);
  const last = $derived(variation.active ? variation.line.lastMove : line.lastMove);
  /** What the opponent does about a move that fails, drawn on the board and said in words. */
  const reply = $derived(answer?.replies[0]);
  const punished = $derived(answer?.move && !answer.sound ? whyTryFails(answer.move, answer) : undefined);
  /** The Engine's answer to the Player's move, by name. */
  const bestAnswer = $derived(answer?.move ? playLine(answer.move.fenAfter, answer.replies.slice(0, 1))[0]?.san : undefined);
  /** The move that goes wrong here: the game's own or, where that was sound, the one most players at this level make. */
  const failing = $derived.by(() => {
    const it = solution?.held?.trap ?? (elsewhere ? undefined : solution?.game);
    // It comes without the better moves, and what it missed may be all that is wrong with it.
    const [uci, ...pv] = solution?.best ?? [];
    return it && uci ? { ...it, move: { ...it.move, candidates: [{ uci, san: playLine(rootFen, [uci])[0]!.san, score: solution!.bestScore, pv: [uci, ...pv] }] } } : it;
  });
  /** What a sound move is compared with. */
  const against = $derived(failing && { uci: failing.move.uci, replies: failing.replies });
  /** What the best move threatens and stops: all of it where the Player found it, and otherwise what the game's move doesn't. */
  const bestFurther = $derived.by(() => {
    if (!solution || !answer || answer.move?.uci !== solution.best[0]) return solution?.bestFurther;
    // The two come with lines of their own, and `wins` counts along this one.
    const { threat, stops } = answer.further;
    return { ...solution.bestFurther, ...(threat && { threat }), ...(stops && { stops }) };
  });
  /** A piece that goes after the move that goes wrong here and after the best one. */
  const goes = $derived(failing && solution ? goesAnyway(failing.move.side, rootFen, [failing.move.uci, ...failing.replies], solution.best) : undefined);
  const best = $derived.by(() => {
    if (!solution) return undefined;
    const right = whyRight(rootFen, solution.best[0]!, solution.best.slice(1), solution.bestScore, bestFurther, against);
    return { ...right, why: withoutKept(right.why, goes) };
  });
  /** What is said of a move that works and still gives a piece away. */
  const loses = $derived.by(() => {
    const [uci, ...pv] = solution?.best ?? [];
    return uci && answer?.move && solution ? soundButLoses({ ...answer.move, candidates: [{ uci, san: '', score: solution.bestScore, pv: [uci, ...pv] }] }, answer.replies) : undefined;
  });
  /** The Player's own way of solving it, when it isn't the best move. */
  const own = $derived(solution && answer?.sound && answer.move && answer.move.uci !== solution.best[0] ? (loses ? { why: [loses], now: '', plies: 2 } : whyRight(rootFen, answer.move.uci, answer.replies, answer.move.playedScore, answer.further, against)) : undefined);
  /** Where the game stands is said of the move that changed it, below, and here only for want of a reason. */
  const told = ({ why, now }: { why: string[]; now: string }) => (why.length ? why.join(' ') : now);
  /** The move that failed is on the board, not one further into the line after it. */
  const onTry = $derived(line.cursor === root + 1);
  /** The rest of the game is practice too, against an opponent of the Player's level: where they are winning, or in the one game they came for, from where it went wrong. */
  const playOn = $derived.by(() => {
    if (!chance || !answer?.sound || !answer.move) return undefined;
    const wentOn = second && isSoundGrade(second.move.grade) ? second : undefined;
    const { playedScore } = wentOn?.move ?? answer.move;
    const winning = worthPlayingOn(playedScore);
    if (!winning && !(gameId && solution && !solution.held && stillOpen(playedScore))) return undefined;
    const game = { startFen: chance.startFen, moves: [...chance.moves, answer.move.uci, ...(wentOn ? [answer.replies[0]!, wentOn.move.uci] : [])], ...(elsewhere || chance.lesson ? {} : { id: chance.gameId }) };
    return positionAfter(game) && playOnLink(game, side, winning ? undefined : 'mistake');
  });
  const three = $derived(chance?.three);
  /** The one of them that a question is about, also with the answer to it on the board. */
  const judged = $derived(status === 'over' && !variation.active && line.cursor > root && line.cursor <= root + 2 ? three?.find((m) => m.move.uci === line.moves[root]?.uci) : undefined);
  /** Of the three, one they were wrong about on an earlier day too. */
  const again = $derived(chance && status === 'over' ? misjudgedAgain(chance, marked, Date.now()) : undefined);
  /** What the Ask box is about. */
  const asked = $derived(judged?.move ?? last);
  const arrows = $derived.by((): BoardArrow[] => {
    if (three && status === 'solving') return three.map(({ move: { uci, san } }) => ({ from: uci.slice(0, 2), to: uci.slice(2, 4), kind: marked.includes(uci) ? 'loses' : 'judge', label: `${san}${marked.includes(uci) ? ', marked' : ''}` }));
    if (words !== 'wrong' || !reply || !onTry) return [];
    return [{ from: reply.slice(0, 2), to: reply.slice(2, 4), kind: 'reply', label: `Arrow ${reply.slice(0, 2)} to ${reply.slice(2, 4)} (reply)` }];
  });
  const where = $derived(chance ? moveNumberOf(rootFen) : '');
  /** Enough of a line to fill its row, or as much as it takes to see what the words say. */
  const plies = (needed = 0) => Math.min(10, Math.max(narrow.on ? 4 : 5, needed));
  /** What led to the position: the moves everyone knows, with a gap where the Player's own move goes. */
  const before = $derived(line.moves.slice(Math.max(0, root - 2), root));
  /** The Player's own way of solving it and what the Engine does next. */
  const ownLine = $derived(own && answer?.move ? playLine(rootFen, [answer.move.uci, ...answer.replies].slice(0, plies(own.plies))) : []);
  /** Their wrong try is one to ask about, also once they have found a better move. */
  const asksWhy = $derived(!!failed && (failed.again || !!failed.left));
  /**
   * The Player's own move that went wrong, once they have found a better one: the game's, or a try they keep making.
   * Only they know why they chose it, so with a Coach the screen asks, once. Not after "Show me": the try was a guess, they
   * said, and the words beside the question were about the game's move. Any move or line they put on
   * the board after that is what the next question is about.
   */
  const idea = $derived.by(() => {
    if (status !== 'over' || !solution || !api.coachReady || coach.entries.length || variation.active) return undefined;
    // Found after a wrong try: the screen is about the move that works, and so is the Ask box. Unless they keep choosing the wrong one.
    if (!asksWhy && (failed || !answer?.sound)) return undefined;
    // On a later day it was asked before, and they have shown what they think now.
    const theirs = asksWhy ? failed : (solution.held || elsewhere || chance?.tried ? undefined : solution.game);
    const at = line.moves[root];
    return theirs && line.cursor === root + 1 && (at?.uci === theirs.move.uci || at?.uci === (answer?.move?.uci ?? solution.best[0])) ? theirs : undefined;
  });
  /** While the move it is about is on the board, with a Coach to hear the answer. */
  const asksAgain = $derived(judged && judged.move.uci === again?.uci && api.coachReady && !coach.entries.length ? again.asks : undefined);
  const invite = $derived(asksAgain ?? (idea && (failed?.left ? `What did you look at first when you played ${idea.move.san}?` : failed?.again ? `What draws you to ${idea.move.san}?` : `What was your idea with ${idea.move.san}?`)));
  /** The best answer to the move on the board takes what it left. */
  let canTake = $state(false);
  /** What the Player had before them when the check began: it stays as it was until the verdict, or words and buttons would come and go within a blink. */
  let checkedFrom = $state<'solving' | 'answering' | 'wrong' | 'next'>('solving');
  const words = $derived(status === 'checking' ? checkedFrom : status);
  const checking = $derived(status === 'checking');
  /** On a phone two or three rows of moves left half a sentence of the reason in view, so the rows stand under it. */
  const wordsFirst = $derived(narrow.on && (words === 'over' || words === 'wrong'));
  const phoneAsking = $derived(narrow.on && asking && status === 'over');
  const bestLine = $derived(solution ? playLine(rootFen, solution.best.slice(0, plies(best?.plies))) : []);
  /** Why the best move works, in the Coach's words, where the Player didn't play it. */
  const bestSaid = $derived(own || !answer?.sound ? solution?.said : undefined);
  /** The best move has something of its own to say, next to the Player's: not nothing, not the same again, and not another long mate next to theirs. */
  const bestAdds = $derived(!own || (!!best?.why.length && !((answer!.move!.playedScore.mate ?? 0) > 0 && (solution!.bestScore.mate ?? 0) > LONGEST_MATE)
    && best.why.join(' ').replaceAll(bestLine[0]!.san, '') !== own.why.join(' ').replaceAll(answer!.move!.san, '')));
  const saysBest = $derived(!!solution && !!best && ((!own && (coachs.waiting || !!coachs.words || !!bestSaid)) || !(solution.held ? !best.why.length || !bestAdds : solution.explained || !bestAdds)));
  /** A short mate let go by a move that works all the same: "Bxc7 works. Good" with mate on the board was read as having found it. */
  const mateLeft = $derived.by(() => {
    const [here, had] = [answer?.move?.playedScore.mate ?? 0, solution?.bestScore.mate ?? 0];
    return own && !saysBest && had > 0 && had <= LONGEST_MATE && !(here > 0 && here <= LONGEST_MATE) ? had : undefined;
  });
  /** What the best move wins stands on the screen, in the app's words. */
  const chanceTold = $derived(saysBest && !coachs.waiting && !coachs.words && !bestSaid && !!best && namesChance(best.why));
  const inGame = $derived(failing ? whyItFails(failing.move, failing.replies, answer?.chance ?? null, failing.further, chanceTold ? 'shown' : solution?.held && !saysBest ? 'hidden' : 'named', winsPawn(rootFen, solution?.best ?? [], solution?.bestScore) >= 0) : undefined);
  const inGameToo = $derived(inGame && failing && solution && goesToo(failing.move, goes, playLine(rootFen, solution.best.slice(0, 1))[0]!.san, inGame.why));
  /** Why the move that goes wrong here does. How far the usual mistake drops them is nothing the Player did: "you went from winning to losing" was read as their own move. */
  const whyWrong = $derived(inGame && failing ? [...inGame.why, inGameToo, !solution?.held ? inGame.now : inGame.why.length ? '' : wouldStand(failing.move), comesLater(failing.move, solution?.best ?? [])].filter(Boolean).join(' ') : '');
  /** Why the move that was found works, as the screen says it: the Coach's words, or the app's. */
  const whyWorks = $derived(coachs.waiting || !answer?.sound ? undefined : coachs.words ?? (own ? told(own) : best && saysBest ? told(best) : undefined));
  const gameLine = $derived(solution ? playLine(rootFen, [solution.game.move.uci, ...solution.game.replies].slice(0, plies(inGame?.plies))) : []);
  /** The Player's move while they look for the answer to it, and that answer while both are checked. */
  const lookLine = $derived(words === 'next' || (chance?.asksReply && (status === 'answering' || status === 'checking')) ? line.moves.slice(root) : []);
  const trapLine = $derived(solution?.held ? playLine(rootFen, [solution.held.trap.move.uci, ...solution.held.trap.replies].slice(0, plies(inGame?.plies))) : []);
  /** The Player's next move and what follows; of one that fails also why, and what the better one does. */
  const secondLine = $derived(second ? playLine(second.move.fenBefore, [second.move.uci, ...second.replies].slice(0, plies())) : []);
  const secondWhy = $derived.by(() => {
    if (!second) return undefined;
    const { move, replies } = second;
    const said = explainMove([move], 1, { replies, ...savedPoints(move, replies) }, side);
    return said ? { ...said, best: move.candidates[0]!.san } : { fails: '', works: told(whyRight(move.fenBefore, move.uci, replies, move.playedScore)), best: '' };
  });
  /** The line after a move that failed, up to where the Player would play a move that works here: they may still try. */
  const tried = $derived(words === 'wrong' && answer?.move ? [answer.move.uci, ...answer.replies.slice(0, answer.open)] : []);
  /** The moves of that line in brackets go too, once it reaches such a move. */
  const untold = (words: string) => (answer?.open === undefined ? words : withoutLines(words));
  /** Why the move that failed does, in the app's words. */
  const whyFailed = $derived(answer?.move && punished ? [untold((answer.expected?.san === bestAnswer && punished.cost) || ownMove(answer.move.san, [answer.expected?.san, bestAnswer], punished.why.join(' '))), goesToo(answer.move, answer.goesAnyway, 'the best move', punished.why), punished.now].filter(Boolean).join(' ') : '');
  const triedLine = $derived(playLine(rootFen, tried.slice(0, plies(punished?.plies))));

  const contentShown = router.loadsLater();
  $effect(() => {
    if (status !== 'loading') contentShown();
  });

  let said = $state<HTMLElement>();
  // To answer they need the board as well: then the question alone. The words at the end are longer than the window: their first reason.
  $effect(() => {
    if (status === 'wrong') void showWords(() => said);
    else if (status === 'answering' || status === 'next' || status === 'over') void showWords(() => said?.querySelector<HTMLElement>(status === 'over' ? '.lead + p' : '.lead') ?? undefined);
  });

  $effect(() => {
    void api.changes;
    void sync.count;
    if ((api.state === 'online' || api.state === 'offline') && !chance) void load();
  });
  onDestroy(() => {
    gone = true;
    clearTimeout(timer);
  });

  async function load(): Promise<void> {
    clearTimeout(timer);
    error = '';
    try {
      const next = await nextChance({ ...(gameId ? { gameId } : safeMoves ? { others: true } : { more }), ...(first && !started ? { position: first } : {}) });
      waiting = await waitingTries();
      if (gone || chance) return;
      if (!next.chance) notice = '';
      found = next;
      if (next.chance) begin(next.chance);
      // A loss ends in the story of the game.
      else if (gameId && !next.scan.running) router.replace(wholeGame);
      else {
        status = 'none';
        // The desktop is still looking through games: the first mistake may turn up any second.
        if (next.scan.running) timer = setTimeout(load, 1500);
      }
    } catch (err) {
      status = 'none';
      error = err instanceof ApiError ? err.message : 'Your second chances could not be loaded.';
    }
  }

  /** The moves of this game that the Player tried here and has read about, by ply. */
  let toldHere = $state<number[]>([]);
  /** The game's Review, on the summary. It leads to the other key moments first. */
  const wholeGame = $derived(`review/${gameId ?? chance?.gameId}?view=score&start=1&ply=0${toldHere.length ? `&tried=${toldHere.join()}` : ''}`);
  /** Moves of this game still to try, besides the one on the board. */
  const left = $derived(gameId && found ? found.fresh - (chance?.tried ? 0 : 1) : 0);

  /** Where to go when none of the Player's own is left: to other people's, or as the main menu names them. */
  const WAYS = [
    { href: `#/puzzles/${SAFE_MOVES.id}`, role: 'knight', name: SAFE_MOVES.name, text: 'Keep your pieces safe, in other people’s games.' },
    { href: '#/engine-game', role: 'king', name: 'Play a game', text: 'At your level, or like somebody you know.' },
    { href: '#/lessons', role: 'rook', name: 'Lessons', text: 'Study a theme, an opening or an endgame.' },
  ] as const;

  const ELSEWHERE = 'From somebody else’s game on Lichess.';

  /** After this one the day is done. */
  const lastToday = $derived(!more && !safeMoves && !!found && found.today.tried >= PER_DAY - 1 && found.left <= 1);

  /** What today came to: a count of first tries, and no judgement. */
  const today = $derived.by(() => {
    const { tried, found: right } = found?.today ?? { tried: 0, found: 0 };
    if (!tried) return '';
    if (tried === 1) return `You ${right ? 'found' : 'didn’t find'} today’s position at the first try${triedBefore()}`;
    // At the end of the day "none", and none of the new and none of the old, was the last thing they read.
    if (!right) return `You tried ${tried} positions today.`;
    return `You found ${right} of today’s ${tried} positions at the first try${triedBefore()}`;
  });

  /** The end of that sentence. An answer may be remembered from an earlier day, so those are told apart from new ones. */
  function triedBefore(): string {
    const { tried, found: right, again } = found!.today;
    if (!again.tried) return '.';
    if (again.tried === tried) return `. You had tried ${tried === 1 ? 'it' : `all ${tried}`} before.`;
    return `: ${right - again.found} of ${tried - again.tried} new, and ${again.found} of ${again.tried} you had tried before.`;
  }

  /** How it works, on the first few positions only: said every time it was a fifth of the words of a sitting. */
  const learning = $derived((found?.everTried ?? 0) < EXPLAINED);

  function whenBack(days: number | null, what: string): string {
    return days === null ? '' : `${what} comes back ${days === 0 ? 'later today' : days === 1 ? 'tomorrow' : `in ${days} days`}.`;
  }

  function begin(next: SecondChance): void {
    started = true;
    begun++;
    if (api.state === 'online') void api.request('chances.opened', { position: next.position }).catch(() => undefined);
    chance = next;
    toWorkOn = null;
    if (api.state === 'online' && !gameId && !elsewhere && !lesson && !keptWork.asked) void api.request('play.workAt', { position: next.position }).then(({ topic }) => { if (chance === next && topic) [toWorkOn, keptWork.asked] = [topic, true]; }, () => undefined);
    answer = undefined;
    coachs = { waiting: false };
    failed = undefined;
    second = undefined;
    marked = [];
    flipped = false;
    coach.reset();
    explained = null;
    asking = false;
    variation.leave();
    line.reset(next.startFen, next.moves);
    // The verdict on three moves needs no search.
    if (!next.three) lookAhead(next.position, null);
    ask();
  }

  /** The position is on the board, and the Player is to move. */
  function ask(): void {
    status = 'solving';
    ready = performance.now();
  }

  async function nextOne(): Promise<void> {
    // The position the menu asked for is behind the Player: opening the page again mustn't bring it back.
    if (first) history.replaceState(history.state, '', `#/second-chances${gameId ? `?game=${gameId}` : ''}`);
    await inOne(() => {
      chance = null;
      status = 'loading';
      return load();
    });
    await landIfLost();
  }

  async function askMore(): Promise<void> {
    more = true;
    await nextOne();
  }

  /** The Player's move. One that is refuted asks them for the answer first: finding it sticks better than being told. */
  async function choose(uci: string): Promise<void> {
    if (status !== 'solving') return;
    if (three) return mark(uci);
    moveMs = performance.now() - ready;
    const asked = chance;
    if (!asked?.asksReply) return submit(uci);
    if (!line.play(uci)) return submit(uci);
    error = '';
    notice = '';
    // The reasons are ready by the time the Player has their answer, so the question costs no waiting.
    lookAhead(asked.position, uci);
    showing = false;
    checkedFrom = 'solving';
    status = 'checking';
    const refuted = await answerToFind(asked.position, rootFen, uci);
    if (gone || chance !== asked) return;
    if (!refuted) return withoutAnswer();
    canTake = refuted.takes;
    status = 'answering';
    ready = performance.now();
    await landIfLost();
  }

  /** The verdict on the move on the board, though nobody played an answer to it. */
  async function withoutAnswer(): Promise<void> {
    const { uci } = line.lastMove!;
    line.takeBack();
    const from = words;
    status = 'solving';
    await submit(uci, undefined, from);
  }

  /** Marks one of the three moves as a mistake, or takes the mark off: below the board, or by playing it there. */
  function mark(uci: string): void {
    const move = three!.find((m) => m.move.uci === playLine(rootFen, [uci])[0]?.uci)?.move.uci;
    notice = move ? '' : 'That isn’t one of the three moves.';
    if (move) marked = marked.includes(move) ? marked.filter((m) => m !== move) : [...marked, move];
  }

  function holdSecondTap(): void {
    justShown = true;
    void pastSecondTap().then(() => (justShown = false));
  }

  /** The verdict on all three. The answer to the first one the Player got wrong is played on the board. */
  async function judge(): Promise<void> {
    const about = chance!;
    notice = '';
    status = 'over';
    holdSecondTap();
    const wrong = three!.find((m) => again?.asks && m.move.uci === again.uci) ?? three!.find((m) => losesSomething(m) !== marked.includes(m.move.uci));
    if (wrong) {
      showAnswered(wrong, 0);
      // The desktop never searched it. While the Player reads the verdict is the time for it, or "why?" waits.
      coach.prepare(whyAbout());
      timer = setTimeout(() => {
        if (chance === about && line.cursor === root + 1 && !variation.active) line.goTo(root + 2);
      }, 900);
    }
    await landIfLost();
    try {
      await judgeChance(about, marked);
      void keptPlan.look();
      waiting = await waitingTries();
    } catch (err) {
      error = err instanceof ApiError ? err.message : 'Your answer could not be saved.';
    }
  }

  const showAnswered = ({ move, replies }: AnsweredMove, at: number) => show([move.uci, ...replies], at + 1);

  async function expect(reply: string): Promise<void> {
    if (status !== 'answering') return;
    const { uci } = line.lastMove!;
    const replyMs = performance.now() - ready;
    line.play(reply);
    await submit(uci, { reply, moveMs, replyMs });
  }

  /** Has a move checked, with what the Player played as the answer to it; both are on the board then. */
  async function submit(uci: string | null, look?: Look, from = status): Promise<void> {
    const asked = chance;
    if (!asked || status === 'checking') return;
    const before = status;
    error = '';
    notice = '';
    if (uci && !look) line.play(uci);
    showing = uci === null;
    if (from === 'solving' || from === 'answering' || from === 'wrong') checkedFrom = from;
    status = 'checking';
    try {
      // The verdict takes the Player's answer off the board again, often before it has got there.
      const [got] = await Promise.all([answerChance(asked.position, uci, look), look && moveSeen()]);
      waiting = await waitingTries();
      if (gone || chance !== asked) return;
      answer = got;
      void askWhy(got);
      if (!got.solution) {
        if (look) show([uci!], 1);
        if (got.move && !asksWhy) failed = { move: got.move, replies: got.replies, again: !!got.before, left: got.leftAgain };
        status = 'wrong';
        return;
      }
      void keptPlan.look();
      // Fetched before anybody can ask about it: a question that waits for it looks as if nobody heard.
      wholeMoves = elsewhere || lesson ? undefined : api.request('games.get', { gameId: asked.gameId }).then((g) => g.moves, () => asked.moves);
      toldHere = [...(gameId ? toldHere : []), root + 1];
      // Back from the game's story leads on, not to this one again.
      if (first && !gameId) history.replaceState(history.state, '', '#/second-chances');
      if (showing) holdSecondTap();
      // The Engine's line is there to step through, whichever move solved it.
      const { best } = got.solution;
      if (got.andNow) {
        show([uci!, got.replies[0]!], 2);
        status = 'next';
        return;
      }
      status = 'over';
      show(uci && uci !== best[0] ? [uci, ...got.replies] : best, 1);
    } catch (err) {
      if (gone || chance !== asked) return;
      if (err instanceof ApiError && err.code === 'not-found') {
        // The game was deleted, or its side changed, while this was on the board.
        notice = 'That game has changed, so here is another position.';
        await nextOne();
        return;
      }
      status = before;
      if (uci) line.takeBack();
      error = err instanceof ApiError ? err.message : 'That move could not be checked. Try it again.';
    }
    await landIfLost();
  }

  /** The Player's move after the opponent's best reply to the one that works, or, for null, the best one there. It counts for nothing: only the first is kept. */
  async function goOn(uci: string | null): Promise<void> {
    const asked = chance;
    if (status !== 'next' || !answer?.move) return;
    const [first, reply, next] = [answer.move.uci, answer.replies[0]!, answer.replies[1]!];
    const { fen: from } = line;
    // A position that comes up a third time is a draw, which a bare position doesn't show.
    const game = { startFen: asked!.startFen, moves: [...asked!.moves, first, reply] };
    if (uci && !line.play(uci)) return;
    error = '';
    showing = !uci;
    checkedFrom = 'next';
    status = 'checking';
    try {
      const grade = (it: string) => api.request('engine.grade', { fen: from, uci: it, ply: root + 3, game });
      let got = await grade(uci ?? next);
      // A search from here sees further than the line that led here.
      const best = got.move.candidates[0]?.uci;
      if (!uci && best && best !== got.move.uci) got = await grade(best);
      const { replies } = got;
      // Among moves that are as good, the one to name is the one that the best line on the screen goes on with.
      const there = soundOptions(got.move).find((c) => c.uci === next);
      const move = there ? { ...got.move, candidates: [there, ...got.move.candidates.filter((c) => c.uci !== next)] } : got.move;
      if (gone || chance !== asked) return;
      second = { move, replies: replies[0]?.pv ?? [], shown: !uci };
      status = 'over';
      if (showing) holdSecondTap();
      show([first, reply, move.uci, ...second.replies], 3);
      void askSecond(second);
    } catch (err) {
      if (gone || chance !== asked) return;
      // What was asked first is answered, whatever became of this.
      status = 'over';
      show([first, ...answer.replies], 1);
      error = err instanceof ApiError ? err.message : 'That move could not be checked.';
    }
    await landIfLost();
  }

  /** The same for the move they went on with. */
  async function askSecond(about: NonNullable<typeof second>): Promise<void> {
    const { move, replies } = about;
    if (!api.coachReady || isPlain({ move, sound: isSoundGrade(move.grade), replies, chance: null, further: {} }, secondWhy?.fails || secondWhy?.works)) return;
    second = { ...about, waiting: true };
    const words = await askInPlay({ job: 'try', fen: move.fenBefore, recentMoves: [], playerSide: side, moveUci: move.uci }).inTime();
    if (second?.move === move) second = { ...about, ...(words ? { words } : {}) };
  }

  /** Has the Coach say why the Player's own move works or fails. What has been read is never replaced. */
  async function askWhy(about: SecondChanceAnswer): Promise<void> {
    coachs = { waiting: false };
    const { move } = about;
    if (!move || !api.coachReady || loses || isPlain(about, whyFailed) || (move.uci === about.solution?.best[0] && about.solution.explained)) return;
    // Mostly it is written by now: the desktop asked for it while the Player was thinking.
    if (about.said) return void (coachs = { asked: true, waiting: false, words: about.said });
    coachs = { asked: true, waiting: true };
    const words = await askInPlay({ job: 'try', fen: move.fenBefore, recentMoves: [], playerSide: side, moveUci: move.uci }).inTime();
    if (answer === about) coachs = { asked: true, waiting: false, ...(words ? { words } : {}) };
  }

  async function tryAgain(): Promise<void> {
    line.reset(chance!.startFen, chance!.moves);
    answer = undefined;
    ask();
    await landIfLost();
  }

  /** Puts a line from the position on the board, `at` moves into it. */
  function show(ucis: readonly string[], at: number): void {
    clearTimeout(timer);
    variation.leave();
    line.reset(chance!.startFen, [...chance!.moves, ...ucis]);
    line.goTo(root + at);
  }

  function explore(uci: string): void {
    const to = variation.gameStep(uci, line.moves, line.cursor);
    if (to !== null) {
      variation.leave();
      line.goTo(to);
    } else variation.play(uci, { cursor: line.cursor, fen: line.fen });
  }

  function step(to: Step): void {
    const shown = variation.active ? variation.line : line;
    // The first step back is the position itself; from there the game's earlier moves are one at a time.
    const start = variation.active || line.cursor <= root ? 0 : root;
    shown.goTo({ first: start, previous: shown.cursor - 1, next: shown.cursor + 1, last: shown.moves.length }[to]);
  }

  function whyAbout(): WhyAsk {
    const about = {
      playerSide: side, hideWinningChances: true, ...(elsewhere ? { othersMoves: root } : {}),
      // Asked about the opponent's reply in the game, the Coach explained the Engine's instead. Before the end, the game's move could help to find the answer.
      ...(chance && status === 'over' && !elsewhere && !lesson ? { fromGame: chance.gameId } : {}),
    };
    if (variation.active) return { ...variation.question(line.moves), ...about };
    if (judged) return { fen: rootFen, recentMoves: line.moves.slice(0, root).map((m) => m.san), moveUci: judged.move.uci, judged: marked.includes(judged.move.uci) ? 'a mistake' : 'no mistake', ...about, label: `Why ${judged.move.san}?` };
    if (last && line.cursor !== root) return { fen: last.fenBefore, recentMoves: line.moves.slice(0, line.cursor - 1).map((m) => m.san), moveUci: last.uci, ...about, ...(whyWorks && last.fenBefore === answer?.move?.fenBefore && last.uci === answer.move.uci ? { shown: whyWorks } : {}), label: `Why ${last.san}?` };
    return { fen: line.fen, recentMoves: line.sansUntilCursor(), ...about, label: 'What are the options in this position?' };
  }

  /** Asked "What should I play instead at move 10?" beside move 23, the Coach couldn't check it: the board goes to the move of the game that they name. */
  async function toMoveNamed(question: string): Promise<boolean> {
    // Their next move is in no game: what they name beside it is from the line on the board.
    if (second && line.moves.slice(root).some((m) => namesMove(question, m.san))) return false;
    if (!chance || !solution || elsewhere || lesson || variation.active || !/\d/.test(question)) return false;
    const asked = chance;
    const moves = await wholeMoves;
    if (chance !== asked || !moves) return false;
    const at = moveAskedAbout(playLine(asked.startFen, moves), question, side);
    // The move they had to find another for has its answers beside it: see `why`.
    if (at === undefined || at === root) return false;
    show(at < root ? [] : moves.slice(root), at + 1 - root);
    return true;
  }

  async function why(question: string): Promise<void> {
    if (!chance) return;
    if (await toMoveNamed(question)) {
      explained = fen;
      return void (await coach.why(whyAbout(), question));
    }
    // The answer is about the move that the question names, or the one they explain: it is on the board with the answer.
    const lines: readonly (readonly [{ uci: string; san: string } | null | undefined, readonly string[] | undefined])[] = [
      [idea?.move, idea?.replies], [failing?.move, failing?.replies], [answer?.move, answer?.replies], [bestLine[0], solution?.best.slice(1)],
    ];
    const stays = variation.active || judged || (!idea && last && line.cursor > root && namesMove(question, last.san));
    const [move, replies] = (stays ? undefined : lines.find(([m]) => m && namesMove(question, m.san))) ?? (judged ? [judged.move, judged.replies] : lines[0]!);
    // The answer to what the app asks here, unless they ask about something else.
    const weAsked = failed?.left && invite && move === idea?.move ? `${leftAgainSays(failed.left)} ${invite}` : undefined;
    if (move && replies) show([move.uci, ...replies], 1);
    explained = fen;
    await coach.why({ ...whyAbout(), ...(weAsked ? { weAsked } : {}) }, question);
  }
</script>

{#snippet row(name: string, moves: typeof bestLine, ucis: readonly string[], label: string, isBest = false)}
  <MoveRow {name} {label} {moves} best={isBest} onpick={(i) => show(ucis, i + 1)}
    current={!variation.active && line.cursor > root && line.moves.slice(root, line.cursor).every((x, j) => x.uci === ucis[j]) ? line.cursor - root - 1 : undefined} />
{/snippet}

<!-- One row per line of play, under the board: where the Player's move goes, then what it
     leads to, then their game's move and what answers it over the best one. -->
{#snippet rows()}
  {#if !three}<div class="rows">
    {#if status === 'over' && solution}
      {#if !solution.held && !elsewhere}<!-- Not "Game": only its first move was played there. -->{@render row(solution.game.move.grade, gameLine, [solution.game.move.uci, ...solution.game.replies], `The ${place}’s move and the best answer`)}{/if}
      {#if second && second.move.uci !== answer?.replies[1]}{@const from = [answer!.move!.uci, answer!.replies[0]!]}{@const whole = [...from, second.move.uci, ...second.replies]}<MoveRow name="Then" label="Your next move and the best answer" moves={secondLine} onpick={(i) => show(whole, i + 3)}
        current={!variation.active && line.cursor > root + 2 && line.moves.slice(root, line.cursor).every((x, j) => x.uci === whole[j]) ? line.cursor - root - 3 : undefined} />{/if}
      {#if own && answer?.move}{@render row('Yours', ownLine, [answer.move.uci, ...answer.replies], 'Your line')}{/if}
      {#if solution.held}{@render row('Trap', trapLine, [solution.held.trap.move.uci, ...solution.held.trap.replies], 'The usual mistake')}{/if}
      {@render row('Best', bestLine, solution.best, 'The best line', true)}
    {:else if words === 'wrong' && answer?.move}
      {@render row('Yours', triedLine, tried, 'What happens next')}
    {:else if lookLine.length}
      <MoveRow name="Yours" label="Your move" moves={lookLine}>
        {#if status === 'next'}<span class="gap"><span class="visually-hidden">Your next move goes here</span><span aria-hidden="true">{moveNumberOf(line.fen)}{side === 'white' ? '.' : '…'} ?</span></span>{/if}
        {#if status === 'answering'}<span class="gap"><span class="visually-hidden">The answer goes here</span><span aria-hidden="true">{moveNumberOf(line.fen)}{side === 'white' ? '…' : '.'} ?</span></span>{/if}
      </MoveRow>
    {:else}
      <MoveRow name={lesson ? 'Moves' : 'Game'} label="The moves before" moves={before}>
        <span class="gap" class:busy={status === 'checking'}><span class="visually-hidden">Your move goes here</span><span aria-hidden="true">{where}{side === 'white' ? '.' : '…'} ?</span></span>
      </MoveRow>
    {/if}
  </div>{/if}
{/snippet}

<!-- Words that start with the move they are about. "Nxd5 Black plays Nxd5" would read as one move printed twice. -->
{#snippet named(san: string, reason: string, isBest = false)}
  {@const words = toYou(reason, side)}
  {@const next = /^(?:White|Black|If|Your?)\b/.test(words)}
  {next ? 'After ' : ''}<b class:san={isBest}>{san}</b>{next ? `, ${words.replace(/^(?:If|You)/, (w) => w.toLowerCase())}` : words.startsWith(`${san} `) ? words.slice(san.length) : `: ${words}`}
{/snippet}

<!-- Why the Player's own move works or fails: the Coach's words, or the app's. -->
{#snippet whyOwn(apps: string)}{#if coachs.waiting}<span class="muted">{LOOKING}</span>{:else}{coachs.words ?? toYou(apps, side)}{/if}{/snippet}

<!-- What the best move does: by its name, unless the words above are about it. -->
{#snippet whyBest()}
  {#if best && saysBest}{@const words = told(best)}<p class:coachs={coachs.asked && !own && answer?.sound && !second}>{#if own || !answer?.sound}{@render named(bestLine[0]!.san, bestSaid ?? words, true)}{:else}{@render whyOwn(words)}{/if}</p>{/if}
{/snippet}

<!-- The last line, however it ended: on the first few positions whether it returns, unless that is `told` above, and where the try is. -->
{#snippet ends(returns: boolean, told: boolean, right = false)}
  {[
    learning && !told && (returns ? `This one will be back another day${right ? ', to see if you still find it' : ''}.` : 'It won’t come back.'),
    waiting && api.state === 'offline' && !lostOnClosing() && 'Saved on this device until your desktop is back.',
  ].filter(Boolean).join(' ')}
{/snippet}

{#snippet ways()}
  <ul class="ways">
    {#each WAYS as way (way.href)}
      <li><a href={way.href}><span class="piece"><Piece role={way.role} /></span><span><b>{way.name}</b><span class="muted">{way.text}</span></span><Icon name="right" size={19} /></a></li>
    {/each}
  </ul>
{/snippet}

{#snippet aside()}
  {#if keptPlan.justDone}<PlanStepDone beside />{:else if itsLesson}<a class="to-lesson" href={`#/lesson/${itsLesson.id}`}>Lesson: {itsLesson.name}</a>{:else if enough}<strong class="enough">{enoughSaid(narrow.on)}</strong>{/if}
{/snippet}

{#if chance}
  <section class="screen board-screen chances" class:just-shown={justShown}>
    <Mast title={safeMoves ? SAFE_MOVES.name : 'Second chances'} back={{ href: '#/', text: 'Menu', label: 'Main menu' }} menu={{ label: 'More' }} onflip={() => (flipped = !flipped)}>
      {#snippet line()}<p class="head-line">{elsewhere ? 'Move' : `${lesson ? 'Lesson' : chance?.opponent} · move`} {where}</p>{/snippet}
      {#snippet tools()}{#if status === 'over' && variation.active}<VariationBar place="header" back="Undo" label="Back to the position" onback={() => variation.leave()} />{/if}{/snippet}
    </Mast>
    <div class="board-layout">
      <div class="board-col">
        <BoardBar onflip={() => (flipped = !flipped)} onstep={status === 'over' ? step : undefined} />
        <div class="board-and-bar">
          <Board
            {fen}
            orientation={flipped ? otherSide(side) : side}
            movable={status === 'solving' || status === 'next' ? side : status === 'answering' ? otherSide(side) : status === 'over' ? 'both' : 'none'}
            lastMove={last}
            arrows={explained === fen ? coach.arrows : arrows}
            highlights={explained === fen ? coach.highlights : []}
            gradeMark={variation.active ? variation.mark : words === 'wrong' && onTry ? gradeMark(answer?.move ?? undefined, answer?.move?.grade) : undefined}
            onmove={status === 'over' ? explore : status === 'answering' ? expect : status === 'next' ? goOn : choose}
            refusal={status === 'wrong' ? 'Press Try again to take the move back.' : 'One moment: your move is being checked.'}
            label="Second chance board"
          />
        </div>
      </div>
      <div class="side panel">
        {#if status === 'over' && variation.active}<VariationBar place="panel" back="Back to the position" onback={() => variation.leave()} />{/if}
        <div class="panel-body" hidden={phoneAsking}>
          <section aria-label="Second chance">
            {#if !wordsFirst}{@render rows()}{/if}
            <!-- One region for the whole exchange: a screen reader misses words that arrive in a region of their own. -->
            <div class="words" role="status" aria-atomic="false" bind:this={said}>
              {#if three}
                <ThreeMoves {three} works={chance.works} {marked} {again} asks={asksAgain} over={status === 'over'} shown={variation.active ? [] : line.moves.slice(root, line.cursor).map((m) => m.uci)} onmark={mark} onpick={showAnswered}>{@render aside()}</ThreeMoves>
                {#if status === 'over'}
                  <p class="muted">{@render ends(!judgedRight(three, marked) && chance.tried + 1 < ASKED_AT_MOST, false)}</p>
                {:else}
                  <p class="muted">{notice || `${chance.tried ? 'You have tried this one before.' : ELSEWHERE} It may be none of them, or all three.${learning ? ` After each one, look at ${SIDE_NAMES[otherSide(side)]}’s checks and captures.` : ''}`}</p>
                {/if}
              {:else if status === 'over' && solution}
                <p class="lead">
                  {#if answer?.sound && answer.move}<strong>{answer.move.san} works{!second || second.shown ? '' : isSoundGrade(second.move.grade) ? `, and so does ${second.move.san}` : `, but ${second.move.san} doesn’t`}.</strong> {#if !second}<GradeBadge grade={answer.move.grade} />{/if}{:else}<strong>{bestLine[0]?.san} was the move.</strong>{/if}
                  {@render aside()}
                </p>
                <!-- What ties this evening to an earlier one stands where it is seen. When it comes back, below, is left out for it. -->
                {#if solution.earlier}<p class="muted">{lastTime(solution.earlier, !!answer?.sound, Date.now())}{solution.done ? ' It won’t come back.' : ''}</p>{/if}
                <!-- At once, or it looks as if a move that was fine came back as a mistake. -->
                {#if solution.held && !elsewhere}<p>{answer?.repeated ? 'You played it in the game too.' : `You played ${solution.game.move.san} in the game, which works${answer?.sound ? ' too' : ''}.`}</p>{/if}
                <!-- The move named above comes first, with its reason: on a phone the rest is a scroll away. The move that goes wrong is named where its reason starts. -->
                {#if own}<p class:coachs={coachs.asked && !second}>{@render whyOwn(told(own))}</p>{/if}
                {@render whyBest()}
                {#if mateLeft}<p><b>{bestLine[0]!.san}</b> {mateLeft === 1 ? 'was mate' : `was mate in ${mateLeft}`}.</p>{/if}
                {#if second && secondWhy}
                  {@const [name, works] = [second.move.san, secondWhy.works]}
                  <p class="point"><b>{name}</b> <GradeBadge grade={second.move.grade} /> <span class="muted">{second.shown ? 'The best move' : 'Your move'} after {bestAnswer}.{second.move.uci === solution.game.move.uci ? ` In the ${place} you played it a move earlier.` : ''}</span></p>
                  <p class:coachs={second.waiting || second.words}>{#if second.waiting}<span class="muted">{LOOKING}</span>{:else}{second.words ?? toYou(secondWhy.fails || (secondWhy.best ? '' : works), side)}{/if}</p>
                  {#if secondWhy.best && works}<p>{@render named(secondWhy.best, works, true)}</p>{:else if secondWhy.best}<p><b class="san">{secondWhy.best}</b> was the move.</p>{/if}
                {/if}
                <!-- After what the moves do, which it interrupted, and before the game's move: under that nobody saw it on a phone. -->
                {#if toWorkOn && (keptWork.now === null || keptWork.now?.topic === toWorkOn)}<KeepWork topic={toWorkOn} />{/if}
                <!-- In view, and before the game's move, which may be another one. -->
                {#if invite && asksWhy}<p><strong>{invite}</strong></p>{/if}
                {#if solution.held}
                  {@const { danger, trap } = solution.held}
                  {@const level = chance.level ?? chance.standsFor?.level}
                  <p>{level === undefined ? goWrongWhereHeld(danger) : goWrongElsewhere(danger, ratingOn(profile.scale, level))}, most often with <b>{trap.move.san}</b>.</p>
                  {#if inGame}<p>{@render named(trap.move.san, whyWrong)}</p>{/if}
                {/if}
                {#if safeMoves}
                  {#if !solution.held}<p>No trap here: players rated {ratingOn(profile.scale, chance.level!)} usually play a move that works.</p>{/if}
                {:else if !solution.held}
                  <p class="point"><b>{solution.game.move.san}</b> <GradeBadge grade={solution.game.move.grade} /> <span class="muted">You played this in the {place}{lesson ? ` “${lesson}”` : ''}{chance.games > 1 ? ', and went wrong here in other games too' : ''}.</span></p>
                  <p>{solution.explained || solution.game.said || toYou(whyWrong, side)}</p>
                {/if}
                {#if invite && !asksWhy}<p><strong>{invite}</strong></p>{/if}
                <p class="muted">{@render ends(!solution.done, !!solution.earlier, answer?.sound)}</p>
                {#if playOn}<div class="button-row"><a class="button secondary" href={playOn}>Play on from here</a></div>{/if}
                {#if left > 0}<button type="button" class="whole" onclick={nextOne}>Try another move of this game first <Icon name="right" size={15} /></button>{/if}
                <!-- A game that this device fetched first has its story here too. -->
                {#if !gameId && !elsewhere && !lesson && (api.state !== 'offline' || isHere(chance.gameId))}<a class="whole" href={`#/${wholeGame}`}>Open the whole game <Icon name="right" size={15} /></a>{/if}
              {:else if words === 'wrong' && answer?.move}
                <div>
                  <p class="lead"><strong>{moveLabel(answer.move.fenBefore, answer.move.san)}</strong> <GradeBadge grade={answer.move.grade} /></p>
                  {#if answer.before}<p class="before">{playedBefore(answer.before, answer.repeated ? place : undefined, Date.now())}</p>{/if}
                  <p class:coachs={coachs.asked}>
                    {answer.expected ? whatWasExpected(answer.expected, bestAnswer, SIDE_NAMES[otherSide(side)]) : ''}
                    {@render whyOwn(whyFailed)}
                    {#if answer.leftAgain}<b>{leftAgainSays(answer.leftAgain)}</b>{/if}
                    {#if answer.repeated && !answer.before}<span class="muted">You played this in the {place} too.</span>{/if}
                  </p>
                </div>
              {:else if words === 'next'}
                <p class="lead"><strong>{answer?.move?.san} works. {SIDE_NAMES[otherSide(side)]} plays {bestAnswer}. And now?</strong></p>
              {:else if words === 'answering'}
                <!-- Somebody who works on “what can they take?” is asked just that, where it is the question. -->
                <p class="lead"><strong>{canTake && keptWork.now?.topic === 'taken' ? takeNow(SIDE_NAMES[otherSide(side)]) : `${SIDE_NAMES[otherSide(side)]} has a good answer to that.`} Play it.</strong></p>
              {:else}
                <p class="lead"><strong>{gameId ? `Find a better move for ${SIDE_NAMES[side]}.` : `What would you play for ${SIDE_NAMES[side]}?`}</strong></p>
                {#if notice}<p>{notice}</p>{/if}
                <p class="muted">
                  {#if chance.tried}You have tried this one before.{:else if lesson}From a Lesson, where your first move went wrong.{:else if chance.standsFor}{ELSEWHERE} It takes the place of one of yours that you found twice.{:else if safeMoves}{ELSEWHERE}{:else if !gameId}{fromGame(profile.knowsOpenings ? chance : { ...chance, opening: '' }, Date.now())}{/if}
                  {#if learning}{gameId || chance.tried || elsewhere || lesson ? 'More than one move may work.' : 'You may have played it well, or gone wrong.'}{/if}
                </p>
              {/if}
              {#if checking}<p class="late">{showing ? 'Getting the answer…' : 'Checking your move…'}</p>{/if}
              {#if error}<p class="error" role="alert">{error}</p>{/if}
            </div>
            {#if wordsFirst}{@render rows()}{/if}
          </section>
          {#if status === 'over' && !narrow.on}<div class="talk"><CoachPanel thread={coach} standalone /></div>{/if}
        </div>
        {#if status === 'over'}
          <AskDock thread={coach} onwhy={why} {whyAbout} about={asked ? moveLabel(asked.fenBefore, asked.san) : 'this position'}
            placeholder={asksAgain ? askJudged(judged!.move.san, marked.includes(judged!.move.uci), narrow.on) : idea ? (failed?.left ? askLooked : askThought(idea.move, narrow.on)) : askAbout(asked, narrow.on)} {invite}
            onstep={step} next={gameId ? { text: 'The whole game', short: 'The game', href: `#/${wholeGame}` } : { ...(lastToday ? { text: 'Finish', short: 'Finish' } : { text: 'Next position', short: 'Next' }), go: nextOne }} bind:asking />
        {:else if three}
          <div class="action-bar"><button type="button" class="primary" onclick={judge}>{marked.length ? 'Check' : 'None of them'}</button></div>
        {:else if learning || failed || words === 'wrong' || words === 'answering' || words === 'next'}
          <div class="action-bar">
            {#if words === 'wrong' || (failed && words === 'solving')}
              <button type="button" disabled={checking} onclick={() => submit(null)}><Icon name="bulb" /> Show me</button>
              {#if words === 'wrong'}<button type="button" disabled={checking} class="primary" onclick={tryAgain}><Icon name="retry" /> Try again</button>{/if}
            {:else if words === 'next'}
              <button type="button" disabled={checking} onclick={() => goOn(null)}><Icon name="bulb" /> Show me</button>
            {:else if words === 'answering'}
              <!-- To be asked is to hear that the move fails, so it can't be taken back unseen. -->
              <button type="button" disabled={checking} onclick={withoutAnswer}><Icon name="bulb" /> Show {SIDE_NAMES[otherSide(side)]}’s move</button>
            {:else if !failed}<p class="muted">Play your move first. Then you can see the answer.</p>{/if}
          </div>
        {/if}
      </div>
    </div>
  </section>
{:else}
  <section class="screen page narrow rest">
    <header><h1>{safeMoves ? SAFE_MOVES.name : 'Second chances'}</h1></header>
    {#if error && api.state === 'offline'}
      {#if gameId}
        <p role="status">This game is on your desktop, which can’t be reached right now.</p>
        <a class="button" href="#/second-chances">Try your other positions</a>
      {:else}
        <p role="status">Your games are on the desktop. Open the app once while it’s on, and your next positions stay on this device for when it isn’t.</p>
        <a class="button" href="#/puzzles">Try Puzzles instead</a>
      {/if}
    {:else if error}
      <p class="error" role="alert">{error}</p>
      <button type="button" onclick={load}>Try again</button>
    {:else if status === 'loading' || !found}
      <p role="status">Finding a position…</p>
    {:else if safeMoves}
      <p>You have tried {api.state === 'offline' ? 'all that this device keeps' : 'them all'}. {whenBack(found.backIn, 'The next one')}</p>
      <a class="button" href="#/puzzles">Puzzles</a>
    {:else if gameId && found.scan.running}
      <p role="status">{isHere(gameId) ? 'This device' : 'Your desktop'} is looking through this game for moves worth another try. This doesn’t use the Coach.</p>
      <div class="button-row"><a class="button secondary" href={`#/review/${gameId}?view=score&start=1`}>Open the Review</a></div>
    {:else if !found.scan.total}
      <p>{today} Positions where you went wrong in your own games come back here.</p>
      <a class="button" href="#/games/import">Import your games</a>
      {@render ways()}
    {:else if found.scan.failed && !found.scan.running && !found.fresh && found.backIn === null}
      <p class="error" role="alert">The Engine on your desktop couldn’t look through {found.scan.failed} of your {found.scan.total} games. Restart OpenChessCoach there and try again.</p>
      <button type="button" onclick={load}>Try again</button>
    {:else if found.scan.running && !found.fresh}
      <p role="status">{#if today}{today} Your desktop is looking through more of your games.{:else}Your desktop is looking through your games for positions worth another try: {found.scan.done} of {found.scan.total} done. This doesn’t use the Coach.{/if}</p>
      <progress max={found.scan.total} value={found.scan.done}></progress>
      {@render ways()}
    {:else if found.fresh || found.due}
      <p>{today} That’s enough for today.</p>
      <div class="button-row"><button type="button" class="secondary" onclick={askMore}>Keep going</button><a class="button" href="#/">Main menu</a></div>
    {:else}
      <p>{today} {found.backIn !== null ? `Nothing left for today. ${whenBack(found.backIn, 'The next one')}` : 'No Mistakes or Blunders are waiting in your last games. New ones appear as you play.'}</p>
      {@render ways()}
    {/if}
    {#if waiting && !error && !lostOnClosing()}<p class="muted">Saved on this device: {waiting} {waiting === 1 ? 'try' : 'tries'}, for your desktop when it’s back.</p>{/if}
  </section>
{/if}

<style>
  /* Without a position, a page of ruled rows, like the main menu's. */
  .rest > header { margin-bottom: 1rem; }
  .rest > p { margin: 0 0 1rem; font-size: var(--type-18); line-height: 1.4; text-wrap: pretty; }
  .ways { list-style: none; margin: 1.25rem 0 0; padding: 0; border-top: 1px solid var(--text); }
  .ways li { border-bottom: 1px solid var(--line); }
  .ways a { display: flex; align-items: center; gap: 14px; min-height: 72px; padding: 10px 0; color: var(--text); text-decoration: none; }
  .ways a:hover { color: var(--accent); }
  .ways a > span:nth-child(2) { flex: 1; }
  .ways b { display: block; margin-bottom: 2px; font-size: var(--type-18); font-weight: var(--weight-heavy); letter-spacing: var(--space-tighter); }
  .ways .muted { font-size: var(--type-15); line-height: 1.3; }
  .piece { width: 36px; flex: none; aspect-ratio: 1; }
  /* The board keeps one size from the question to the answer. */
  .chances { --panel-room: 14.5rem; }
  .rows { border-bottom: 1px solid var(--text); }
  .words + .rows { border-top: 1px solid var(--text); border-bottom: 0; }
  .gap { display: grid; place-items: center; padding: 0 0.7rem; height: 1.85rem; margin-left: 0.35rem; border-radius: var(--round-chip); background: var(--primary); color: var(--primary-text); font-weight: var(--weight-heavy); }
  .gap.busy { opacity: 0.55; transition: opacity 0s 0.4s; }
  .just-shown :global(.dock button) { pointer-events: none; }
  .words { padding-top: 0.8rem; }
  .words :global(p) { margin: 0 0 0.6rem; font-size: var(--type-15); line-height: 1.36; text-wrap: pretty; }
  .words :global(.lead) { display: flex; flex-wrap: wrap; align-items: center; gap: 0.2rem 0.6rem; margin-bottom: 0.4rem; font-size: var(--type-lead); line-height: 1.1; letter-spacing: var(--space-tightest); }
  .words :global(.lead strong) { font-weight: var(--weight-heavy); }
  /* As much room as the Coach's words mostly take, so nothing moves when they arrive while the Player reads on. */
  .coachs { min-height: 3lh; }
  .lead + .coachs { min-height: 4lh; }
  .words .before { margin-bottom: 0.3rem; }
  .words p:empty { display: none; }
  .words .point { margin-bottom: 0.15rem; padding-top: 0.2rem; }
  /* A full target for a finger that takes no more room than its line. */
  .enough { font-size: var(--type-14); letter-spacing: normal; }
  .to-lesson { display: inline-flex; align-items: center; min-height: var(--tap); margin-block: -0.75rem; font-size: var(--type-14); font-weight: var(--weight-strong); letter-spacing: normal; }
  .point b { font-size: var(--type-18); font-weight: var(--weight-heavy); letter-spacing: var(--space-tighter); }
  .point .muted { font-size: var(--type-14); }
  .san { color: var(--best-ink); }
  .whole { display: inline-flex; align-items: center; gap: 0.3rem; min-height: 44px; padding: 0; border-radius: 0; background: var(--bg); color: var(--text); font-weight: var(--weight-strong); text-decoration: none; }
  .whole:hover { text-decoration: underline; text-underline-offset: 3px; }
  .action-bar { border-top: 1px solid var(--line); }
  .action-bar p { margin: 0; align-self: center; font-size: var(--type-14); }
  .button-row { display: flex; gap: 0.5rem; flex-wrap: wrap; margin: 0.25rem 0 0.75rem; }
  progress { width: min(100%, 24rem); accent-color: var(--accent); }
  @media (min-width: 821px) {
    /* Whole above the bar, however long the words are. */
    .whole { position: sticky; bottom: 0; width: 100%; }
    .chances .side.panel > .panel-body { padding-block: 0; }
    .rows { border-top: 1px solid var(--text); margin-top: 0; }
    .words { padding-top: 1.4rem; }
    .words :global(.lead) { margin-bottom: 0.7rem; }
    .words :global(p) { font-size: var(--type-16); margin-bottom: 0.9rem; }
    .action-bar { padding-block: 10px; }
  }
  @media (max-width: 820px) {
    .chances .side.panel > .panel-body { padding-block: 0; }
    .chances .side.panel { border-top: 0; }
    .rows { margin-inline: -0.75rem; padding-inline: 0.75rem; }
    .words { padding-top: 0.5rem; }
    .words :global(.lead) { margin-bottom: 0.3rem; }
    /* The row under the board names the reply that the arrow shows. */
    .chances :global(.legend) { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
    .chances :global(.under:has(.legend):not(:has(.feedback))) { margin: 0; }
  }
</style>
