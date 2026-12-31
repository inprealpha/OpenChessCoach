<script lang="ts">
  import { flushSync, onDestroy, tick, untrack, type Snippet } from 'svelte';
  import { moveLabel, moveNumberOf, otherSide, outcomeOfLine, SIDE_NAMES, turnOf, type PlayedMove, type Side } from '@chess-coach/shared/chess';
  import { REVIEW_REFLECTIONS } from '@chess-coach/shared/coach/types';
  import type { GameDetail, KeyMoment, Review } from '@chess-coach/shared/protocol';
  import { scoreAfterPly } from '@chess-coach/shared/position-score';
  import { winningChancesFor } from '@chess-coach/shared/winning-chances';
  import FlipButton from '../components/FlipButton.svelte';
  import { SIGNS, signs } from '../lib/signs.svelte.ts';
  import MenuButton from '../components/MenuButton.svelte';
  import Piece from '../components/Piece.svelte';
  import StepButtons from '../components/StepButtons.svelte';
  import ThreatButton from '../components/ThreatButton.svelte';
  import type { Visit } from '../lib/visit.svelte.ts';
  import { api } from '../lib/api.svelte.ts';
  import { router } from '../lib/router.svelte.ts';
  import { wayBack } from '../lib/way-back.ts';
  import type { CoachThread } from '../lib/coach.svelte.ts';
  import type { Line } from '../lib/game.svelte.ts';
  import { MediaQuery } from 'svelte/reactivity';
  import { ending } from '../lib/ending.ts';
  import { threatSetting, type ThreatView } from '../lib/threat.svelte.ts';
  import type { Step, Variation } from '../lib/variation.svelte.ts';
  import Branch from './Branch.svelte';
  import Icon from './Icon.svelte';
  import Lines from './Lines.svelte';
  import Places from '../components/Places.svelte';
  import Players from './Players.svelte';
  import Ribbon from './Ribbon.svelte';
  import Scores from './Scores.svelte';
  import Summary from './Summary.svelte';
  import { profile } from '../lib/profile.svelte.ts';
  import { chances, continuation, gameInfo, material, notation, options, ranOutWith, resignedWith, scoreMoves, value, valueSpoken, worstMoment } from './score.ts';
  import { boardNote, recaptureMate, shortMate } from '../lib/review-words.ts';
  import { moveTrace } from '../lib/move-trace.ts';
  import { endingMove } from '@chess-coach/shared/how-it-ended';
  import { resignedEarly } from '@chess-coach/shared/resigning';
  import { leftOut, winningDecision } from '@chess-coach/shared/key-moments';
  import { isSoundGrade } from '@chess-coach/shared/grader';
  import { gameTimes, timeSays } from '@chess-coach/shared/move-times';
  import { wonButNotWon } from '@chess-coach/shared/overview';
  import { wentWrongToo } from '@chess-coach/shared/how-common';
  import CoachWriting from '../components/CoachWriting.svelte';
  import { nextMoment, OVERVIEW, wayThrough } from '../lib/coach-parts.ts';
  import { movePointsStore } from '../lib/move-points.svelte.ts';
  import { LOOKING } from '../lib/in-play.ts';
  import { thinMoves } from '../lib/thin-moves.svelte.ts';
  import { toYou } from '../lib/to-you.ts';
  import { explainMove } from './explain-move.ts';
  import { saysOfTaking, whyNotTaken } from './reasons.ts';
  import { showWords } from '../lib/large-text.ts';
  import { reviewUnderBoard } from '../lib/narrow.svelte.ts';
  import { hint, replyNote as afterReply } from './trial-note.ts';
  import { consequence } from './consequence.ts';
  import type { AutoReply } from './auto-reply.svelte.ts';
  import ReviewReturn from '../components/ReviewReturn.svelte';

  let {
    reviewingOwnSide, game, review, line, variation, orientation, boardFen, shownIndex, coach, diagram, conversation, pending, starting, begin, threats,
    onpick, onstep, ongoto, onmove, onreply, opponent, oninspect, stored, onreturn, onask, onflip, movable, onutility,
    questionStep: questions, talking, ontalked, writing, onwrite, opened, way, onall,
    bookmark = $bindable(), expanded = $bindable(false), lineExpanded = $bindable(false), page, onpage, onclose,
  }: {
    reviewingOwnSide: boolean; game: GameDetail; review: Review; line: Line; variation: Variation; orientation: Side; boardFen: string;
    shownIndex: number; coach: CoachThread; diagram: Snippet<[(text: string) => void, (uci: string) => void]>; conversation: Snippet; pending: Snippet;
    /** While there is no Review: how to start it, or how far it is, where the explanation will be. */
    starting?: Snippet;
    /** What to do now while there is no Review, in the bar at the foot. */
    begin?: Snippet;
    threats: ThreatView;
    onpick: (ply: number, before: boolean) => void; onstep: (step: Step) => void; ongoto: (cursor: number) => void;
    onmove: (uci?: string, candidate?: boolean) => void;
    onreply: () => void; opponent: AutoReply; onreturn: () => void;
    stored: Variation | undefined; oninspect: (cursor?: number) => void;
    onutility: (e: MouseEvent) => void;
    questionStep: Visit<'move' | 'game'>;
    /** The Coach's board, in the place of the game's while it shows something; and the way back. */
    talking?: Snippet; ontalked: () => void;
    /** Whether the Coach is writing about a key moment, by its ply, or the overview; and asks for it again. */
    writing: (part: number) => 'writing' | 'failed' | undefined; onwrite: (part: number) => void;
    /** The key moments opened so far or just tried, by ply. */
    opened: ReadonlySet<number>;
    /** The key moments the Review leads through, in its order, and what asks for the others. */
    way: readonly KeyMoment[]; onall: () => void;
    bookmark: { ply: number; top: number; pawns: boolean; compare: boolean };
    expanded: boolean; lineExpanded: boolean;
    /** What is open one step above the game. */
    page?: 'summary'; onpage: (page: 'summary', source?: string) => void; onclose: () => void;
    onask: (question: string) => void; onflip: () => void; movable: boolean;
  } = $props();

  const phone = $derived(reviewUnderBoard.current);
  // The two player strips and controls need 307px above a board with 44px squares.
  const short = new MediaQuery('(max-width: 565px) and (max-height: 658px)');
  const info = $derived(gameInfo(game, profile.knowsOpenings));
  const side = $derived(game.playerSide);
  const player = $derived(SIDE_NAMES[side]);
  const own = $derived(variation.active);
  const path = $derived(variation.line);
  const current = $derived(line.cursor);
  const moves = $derived(scoreMoves(line.moves, review));
  /** The selected move of the game, graded or not. */
  const here = $derived(line.moves[current - 1]);
  /** The grades are saved, and the Coach can't add its explanations for now. */
  const unexplained = $derived(review.commentaryPending && api.state !== 'offline' && api.coach.provider !== 'off' && !api.coachReady);
  const focus = $derived(review.moves[current - 1]);
  const before = $derived(current > shownIndex);
  const win = $derived(!review.moments.length && game.result === (side === 'white' ? '1-0' : '0-1')
    ? winningDecision(review.moves, side) : undefined);
  // Keep the solution out of both move lists until the player chooses to
  // read through the game. An active trial has its own concealed history.
  const through = $derived(!current && win ? win.ply - 1 : undefined);
  const moment = $derived(review.moments.find((m) => m.ply === current));
  const ownMoments = $derived(reviewingOwnSide ? review.moments.map((m) => m.ply).filter((ply) => review.moves[ply - 1]?.side === side) : []);
  /** The Player's own, of those the Review leads with. */
  const leading = $derived(wayThrough(review, false).map((m) => m.ply).filter((ply) => ownMoments.includes(ply)));
  const worst = $derived(!!moment && moment.ply === worstMoment(review)?.ply);
  const index = $derived(way.findIndex((m) => m.ply === current));
  /** Reached with Next, though it was played before the one just looked at: without a word, three of three simulated beginners thought the numbers ran backwards. */
  const earlier = $derived(index > 0 && way[index]!.ply < way[index - 1]!.ply);
  const prev = $derived(index < 0 ? review.moments.findLast((m) => m.ply < current) : way[index - 1]);
  const next = $derived(nextMoment(way, current, opened) ?? (current ? undefined : way[0]));
  /** Whether they know another key moment already: `opened` can hold a move of theirs that isn't one. */
  const further = $derived(way.some((m) => m !== next && opened.has(m.ply)));
  const label = $derived(here ? moveLabel(here.fenBefore, here.san) : 'Start');
  const played = $derived(focus ? chances(review, current, side) : undefined);
  const choices = $derived(focus ? options(review, focus, side) : []);
  const best = $derived(choices.find((o) => o.best));
  const first = $derived(best?.moves[0]);

  const comparable = $derived(focus?.grade === 'Good' && !!played && !!best && !best.played
    && !best.chances.mate && !played.mate && best.chances.short === played.short);
  const boardChange = $derived(!moment && !own && boardNote(review.moves, current, side));

  // Why a move that wasn't sound fails: the Coach's words where it wrote some, else what the board and
  // the Engine's lines show.
  const points = $derived(movePointsStore.of(review, current));
  const explained = $derived(focus && explainMove(review.moves, current, points, side));
  // The checked reason is there at once. The Coach's words say the same and more, so they take its place.
  const checked = $derived(moment?.explanation || toYou(explained?.fails ?? '', side) || undefined);
  /** The words are about to be better ones: their place is kept, and they show once. */
  const unsettled = $derived(!own && !!explained && !moment?.explanation && movePointsStore.soon(review, current));
  /** A mistake with no reason to show: the Coach says it, once the Player stays on the move. */
  const thin = $derived(!unsettled && !!explained && !checked && !moment && reviewingOwnSide);
  const coachSays = $derived(thin ? thinMoves.said(review, current) : undefined);
  const reason = $derived(checked ?? (coachSays || undefined));
  /** Why the better move's piece can't just be taken, unless it has been said. */
  const free = $derived.by(() => {
    const answer = points?.free;
    return answer && !saysOfTaking(moment?.explanation || (explained?.works ?? ''), answer) ? whyNotTaken(answer) : undefined;
  });
  /** The mistake most players at this level make too, of those the Review leads with. Known once these have been looked at. */
  const commonest = $derived.by(() => {
    if (!reviewingOwnSide) return;
    const all = leading.map((ply) => ({ ply, common: movePointsStore.of(review, ply)?.common ?? 0, known: !!movePointsStore.of(review, ply) }));
    return all.every((m) => m.known) ? all.reduce<typeof all[number] | undefined>((most, m) => (m.common > (most?.common ?? 0) ? m : most), undefined) : undefined;
  });
  /** Said at the last key moment, where the count ends. */
  const others = $derived(reviewingOwnSide ? leftOut(review.moves, game.playerSide, review.moments) : undefined);
  const times = $derived(gameTimes(game.pgn));
  /**
   * One line more, at most, beside why the move failed and what was better. A second kind
   * of line goes after this one, for where it says nothing, and not beside it. `free` is one such line.
   */
  const more = $derived((way.length === review.moments.length && current === way.at(-1)?.ply ? others : undefined) ?? (free ? undefined
    : (focus && ownMoments.includes(current) ? timeSays(times, focus) : undefined) ?? (commonest?.ply === current ? wentWrongToo(commonest.common) : undefined)));
  $effect(() => {
    // One that the saved lines say nothing about can still get its words.
    movePointsStore.reading(review, reason || explained?.works ? current : undefined);
    if (own || api.state !== 'online') return;
    if (explained) void movePointsStore.ask(review, current);
    // What else has words of this kind, the next ones first: a Player who steps through the game meets them all.
    const rest = review.moves.flatMap((m, i) => (isSoundGrade(m.grade) ? [] : [i + 1]));
    movePointsStore.askAhead(review, [...leading, ...rest.filter((ply) => ply > current), ...rest]);
  });
  onDestroy(() => movePointsStore.reading());
  const asksCoach = $derived(thin && !own && page !== 'summary' && !starting && api.state === 'online' && api.coachReady && api.coach.inPlay);
  // By its name: what the Coach writes about a key moment meanwhile makes the Review a new object, and the move the same.
  const stays = $derived(asksCoach ? `${review.gameId} ${review.createdAt} ${current}` : undefined);
  $effect(() => {
    if (stays) return untrack(() => thinMoves.open(review, focus!, side));
  });
  const looking = $derived(asksCoach && coachSays === undefined);
  let trialButton = $state<HTMLButtonElement>();
  let askButton = $state<HTMLButtonElement>();

  let menuButton = $state<ReturnType<typeof MenuButton>>();
  export function restoreFocus(source: string): void {
    const target = source === 'trial' ? trialButton : source ? document.querySelector<HTMLElement>(source) : undefined;
    // Keep a keyboard launcher in view even if the pane changed size.
    if (target) target.focus();
    else menuButton?.focus();
  }

  const history = $derived([...line.moves.slice(0, variation.from ?? shownIndex), ...own ? path.moves.slice(0, path.cursor) : []]);
  const taken = $derived(material(history, boardFen));
  const turn = $derived(SIDE_NAMES[turnOf(boardFen)]);
  // The players can play on after a claimable draw. In a recorded
  // game, a later move is evidence the game did not end here.
  const result = $derived(!own && shownIndex < line.moves.length ? undefined : outcomeOfLine(game.startFen, history));
  const end = $derived(ending(result));
  /** Under the summary the board shows how the game ended. A resignation or the clock leaves no sign of that on it. */
  const ended = $derived(own || current || !shownIndex ? '' : ({ '1-0': 'White wins', '0-1': 'Black wins', '1/2-1/2': 'Draw' }[game.result] ?? ''));
  const outcome = $derived(result?.winner ? `${SIDE_NAMES[result.winner]} wins` : result ? 'Draw' : ended);
  const stamp = $derived(outcome || (opponent.waiting ? `${turn} is thinking…` : `${turn} to play`));
  const ready = $derived(own && !path.moves.length);
  const trialTitle = $derived(stored ? 'In the game' : ready ? 'Try a move' : 'Your line');
  const from = $derived(wayBack(router.route, router.trail, { href: '#/games', text: 'Games' }));
  const cameFrom = $derived(ready && history.length ? history.at(-1) : undefined);
  const reply = $derived(own && opponent.isReply(path.lastMove) ? path.lastMove : undefined);
  const retryAt = $derived(Math.max(0, path.cursor - (reply ? 2 : 1)));
  const plays = $derived((stored ?? variation).side);
  const trying = $derived<Side | 'both' | undefined>(own && !stored ? (opponent.enabled ? plays : 'both') : undefined);
  const resume = $derived(own && !stored && opponent.enabled && !opponent.waiting && !end && path.atEnd && turnOf(boardFen) !== plays);
  function toggleReplies(): void {
    opponent.toggle();
    if (resume) onreply();
  }
  let hintShown = $state(false);
  const branch = $derived(review.moves[variation.from ?? -1]);
  const split = $derived(own ? (stored?.line ?? path).moves.findIndex((m, i) => m.uci !== line.moves[(variation.from ?? 0) + i]?.uci) : -1);
  const replaced = $derived(stored || split < 0 || split >= path.cursor ? undefined : line.moves[(variation.from ?? 0) + split]);
  const tryOptions = $derived(own && branch ? options(review, branch, side) : []);
  const follow = $derived(own && !end && path.atEnd ? continuation(tryOptions, path.moves) : undefined);
  // An automatic move is context for the last decision, never a grade for the Player.
  const decision = $derived(reply ? path.moves[retryAt] : path.lastMove);
  const decisionLabel = $derived(decision && moveLabel(decision.fenBefore, decision.san));
  const tried = $derived(reply ? variation.graded[retryAt] : variation.shownGrade);
  // In manual analysis the Player might want to find the reply. Keep it
  // within reach without printing it beside the very check they replayed.
  let revealed = $state.raw<PlayedMove>();
  const replayCheck = $derived(own && !stored && (split < 0 || split >= path.cursor) && path.lastMove?.san.endsWith('+') && !end && !opponent.waiting);
  const hideReply = $derived(replayCheck && !opponent.enabled && path.atEnd && path.lastMove !== revealed &&
    (!!follow || history.length < line.moves.length));
  // The opponent's reply puts the choice back with the Player. Keep the
  // continuation out of both the note and the move strip until requested.
  const suggestion = $derived(!stored && !hideReply && turnOf(boardFen) === plays ? follow : undefined);
  const hideMove = $derived(!!suggestion && path.lastMove !== revealed);
  const hideGameMove = $derived(hideMove && split < 0 && line.moves[history.length]?.uci === suggestion?.uci);
  function showReply() {
    revealed = path.lastMove;
    void tick().then(() => document.querySelector<HTMLButtonElement>('.fork .proposed, .fork .played button[tabindex="0"]')?.focus({ preventScroll: true }));
  }
  // The grade names the decision. The score must agree with the board
  // now, including a mate distance that shortened with the reply.
  const evaluated = $derived(!end && variation.shownGrade ? scoreAfterPly([variation.shownGrade], 1) : undefined);
  const mark = $derived(evaluated ? winningChancesFor(evaluated.score, evaluated.pov, side, { rating: profile.lichessRating, before: evaluated.before }) : undefined);

  const asking = $derived(!!questions.shown);
  let ask = $state<HTMLElement>();
  let warning = $state('');

  function showWarning(text: string): void {
    warning = text;
    if (text) void tick().then(() => { if (details) details.scrollTop = 0; });
  }

  let caption = $state<HTMLButtonElement>();
  let details = $state<HTMLElement>();
  // A question or a trial can replace the pane without changing the game move.
  // Restore after the table and disclosure have both determined their height.
  $effect(() => {
    const panel = details;
    if (!panel) return;
    const place = own || page === 'summary' ? undefined : bookmark;
    const top = place ? untrack(() => place.top) : 0;
    panel.scrollTop = top;
    if (!place) return;
    // The comparison table adds the space above it once it has been measured: go back down to the end.
    if (panel.scrollTop < top) void tick().then(() => { panel.scrollTop = top; });
    const remember = () => { place.top = panel.scrollTop; };
    panel.addEventListener('scroll', remember);
    return () => panel.removeEventListener('scroll', remember);
  });
  // The start of the game has no move to explain, so it shows the summary.
  const summarisable = $derived(!own && !starting);
  const summarising = $derived(summarisable && (page === 'summary' || !current));
  /** The summary, with no key moment on the way left to open: the Review is over. */
  const finished = $derived(summarising && !next);
  const waiting = $derived(!own && !!starting);
  /** Under the summary of their own game the Player asks about all of it. */
  const asksGame = $derived(summarising && reviewingOwnSide);
  /** With the Coach off there is nobody to ask (the same rule as AskDock), and before the first move of somebody else's game nothing to ask about. */
  const askable = $derived(api.coach.provider !== 'off' && (own || line.cursor > 0 || asksGame));
  const full = $derived(phone && (own ? lineExpanded : waiting || expanded || page === 'summary') && !asking);
  const question = $derived(phone && asking);
  const coachs = $derived(!phone || question ? talking : undefined);
  const prompt = $derived(own ? path.lastMove : here);
  const about = $derived(questions.shown === 'game' ? 'this game' : prompt ? moveLabel(prompt.fenBefore, prompt.san) : 'this position');
  const openNote = $derived.by(() => {
    if (warning) return warning;
    if (own) {
      if (end) return end;
      if (stored) {
        const at = (variation.from ?? 0) + path.cursor;
        return boardNote(review.moves, at, side) ?? (path.lastMove ? '' : 'Choose a move in either line to compare.');
      }
      if (opponent.waiting) return `${turn} is choosing a reply to ${path.lastMove?.san}.`;
      if (hideReply) return 'Find a way out of check.';
      if (opponent.failed) return `No reply came through. Play ${turn} or try again.`;
      // Playing both sides, the Player is neither.
      const you = opponent.enabled ? plays : undefined;
      const last = variation.shownGrade;
      const finish = last && shortMate(history, history.length, last, last.replyUci);
      if (hideMove && suggestion?.san.endsWith('#')) return `${turn} has mate in one. Can you find it?`;
      if (finish && !hideMove) return toYou(finish, you);
      const trap = recaptureMate(history, history.length);
      if (trap) return toYou(trap.text, you);
      if (resume) return `Play ${turn}’s move or ask for a reply.`;
      const response = reply ?? (suggestion ? path.lastMove : undefined);
      if (response) {
        if (history.at(-2)?.san.endsWith('+')) {
          const answer = moveTrace(response, history.at(-2));
          if (answer?.kind === 'escape' || answer?.kind === 'block') return toYou(answer.text, you);
        }
        const note = afterReply(response, follow);
        if (note) return note;
      }
      if (hideMove && path.lastMove) return toYou(moveTrace(path.lastMove, history.at(-2))?.text ?? '', you) || `What would you play as ${turn}?`;
      if (tried && !reply && !isSoundGrade(tried.grade)) {
        return toYou(consequence(tried, tried.replyUci) ?? '', you);
      }
      if (path.lastMove && (reply || (tried && tried.playedScore.mate === undefined && isSoundGrade(tried.grade)))) {
        const fact = moveTrace(path.lastMove, history.at(-2));
        if (fact) return toYou(fact.text, you);
      }
      if (!opponent.enabled) return follow ? `Try ${follow.san} or play a reply of your own.` : `You play both sides. ${turn} to move.`;
      if (turnOf(boardFen) !== plays) return path.atEnd ? `Move a piece for ${turn}.` : `Choose another reply for ${turn}, or step forward.`;
      return `Your move as ${turn}. ${SIDE_NAMES[otherSide(plays)]} will reply.`;
    }
    if (end && current && !before) return end;
    if (reason) return reason;
    if (looking) return LOOKING;
    if (boardChange) return boardChange;
    // Nothing true to say about the move: the better one can still speak, and otherwise the grade and the chances do.
    if (focus) return toYou(explained?.works ?? '', side);
    if (here) return 'This saved Review has no grade for this move. Try a move or ask the Coach about it.';
    if (win) return 'You found a winning combination. Try it again with the next moves hidden.';
    const ended = ranOutWith(game, review) ?? wonButNotWon(game, review)?.text ?? (resignedEarly(game, review) ? resignedWith(game, review) : undefined);
    if (ended) return ended;
    if (review.overview) return review.overview.text;
    return review.moments.length ? 'Step through the game or go straight to a key moment.' : 'Play a move here or step through the game.';
  });

  /** What stands under the move in the panel, where the better move has its own words below it. */
  const words = $derived(reason ?? (explained ? '' : openNote));

  /** What a look at the screen shows beside a move once it is on the board, for a Player who hears it: its grade and the reason. */
  const spoken = $derived.by(() => {
    if (warning) return warning;
    if (unsettled) return '';
    if (own) return ready || stored || opponent.waiting || tried === undefined ? '' : [tried && `${decisionLabel}, ${tried.grade}.`, openNote].filter(Boolean).join(' ');
    return moment && !summarising && !waiting && focus ? `${label}, ${focus.grade}. ${openNote}`.trim() : '';
  });

  function pick(ply: number, pre = true): void {
    if (asking) questions.close();
    if (page === 'summary') onclose();
    onpick(ply, pre);
    if (details) details.scrollTop = 0;
  }

  let toBoard = $state(false);
  // With large text the page itself scrolls, and the board would open at the summary's place, its top cut off.
  $effect(() => {
    if (!toBoard || summarising) return;
    toBoard = false;
    void tick().then(() => scrollTo(0, 0));
  });

  /** A move picked in the summary: on a phone the board and its choices come back with it. */
  function pickFromSummary(ply: number): void {
    expanded = false;
    toBoard = true;
    pick(ply, ply === endingMove(review)?.ply || review.moments.some((m) => m.ply === ply));
  }

  /** A move of this game that the Coach shows: on a phone the question and the summary it was asked from close first. */
  export async function goTo(ply: number): Promise<void> {
    if (question) {
      const closed = new Promise((done) => window.addEventListener('hashchange', done, { once: true }));
      questions.close();
      await closed;
      await tick();
    }
    pickFromSummary(ply);
  }

  function summarise(source?: string): void {
    onpage('summary', source);
  }

  function askTheCoach(question: string): void {
    if (phone) openQuestion();
    onask(question);
  }

  function step(where: Step): void {
    onstep(where);
    if (details) details.scrollTop = 0;
  }

  function tryMove(uci: string): void {
    if (asking) questions.close();
    onmove(uci, true);
  }

  function findWin(): void {
    if (!win) return;
    pick(win.ply);
    startTrial();
  }

  function startTrial(): void {
    hintShown = false;
    onmove();
  }

  function retry(): void {
    hintShown = false;
    revealed = undefined;
    const at = retryAt;
    ongoto(at);
    path.takeBack(path.moves.length - at);
    variation.graded = variation.graded.slice(0, at);
    lineExpanded = false;
  }

  function play(uci: string): void {
    hintShown = false;
    onmove(uci);
  }

  function read(): void {
    if (own) lineExpanded = true;
    else {
      movePointsStore.opened();
      expanded = true;
    }
    void tick().then(() => details?.focus({ preventScroll: true }));
  }

  function closeNote(): void {
    if (own) lineExpanded = false;
    else if (page === 'summary') { onclose(); return; }
    else {
      expanded = false;
      bookmark.top = 0;
    }
    void tick().then(() => caption?.focus({ preventScroll: true }));
  }

  function back(): void {
    lineExpanded = false;
    onreturn();
  }

  function openQuestion(): void {
    opponent.stop();
    flushSync(() => questions.open(asksGame ? 'game' : 'move'));
    ask?.querySelector('input')?.focus({ preventScroll: true });
  }

  function closeQuestion(): void {
    if (asking) questions.close();
    ask?.querySelector('input')?.blur();
  }

  // The question closes with a step back in the history, which takes a moment, or by the browser's own Back.
  let asked = false;
  $effect(() => {
    const closed = asked && !question;
    asked = question;
    // The arrows belong to the answer, which is no longer on the screen.
    if (closed) { coach.clearAnnotations(); ontalked(); }
    if (closed && (!document.activeElement || document.activeElement === document.body)) askButton?.focus({ preventScroll: true });
  });

  function escape(e: KeyboardEvent): void {
    if (e.defaultPrevented || e.key !== 'Escape' || document.querySelector('dialog[open], [role="menu"]')) return;
    if (coachs) ontalked();
    else if (question) closeQuestion();
    else if (page === 'summary' || (full && !waiting)) closeNote();
    else if (stored) oninspect();
    else if (own) back();
  }

  // What came of a move of their own.
  $effect(() => {
    if (own && openNote && !question) void showWords(() => caption);
  });

  $effect(() => void threatSetting.load());
</script>

{#snippet menu()}
  <MenuButton bind:this={menuButton} label="Review options">
    {#if !own && !waiting && (phone || current)}<button type="button" role="menuitem" onclick={() => summarise()}>{phone ? 'Summary and all moves' : 'Game summary'}</button>{/if}
    {#if phone}
      <button type="button" role="menuitem" onclick={onflip}>Flip board</button>
      <button type="button" role="menuitem" onclick={() => threatSetting.toggle()}>Show threat · {threatSetting.on ? 'On' : 'Off'}</button>
      <a role="menuitem" href="#/lessons" onclick={onutility}>Lessons</a>
      <a role="menuitem" href="#/settings" onclick={onutility}>Settings</a>
      <a role="menuitem" href="#/">Main menu</a>
    {/if}
    {#if waiting && begin}
      {#if phone && askable}<button type="button" role="menuitem" onclick={openQuestion}>Ask why</button>{/if}
      {#if movable}<button type="button" role="menuitem" onclick={startTrial}>Try this position</button>{/if}
    {/if}
    {#if phone}<a role="menuitem" href="#/profile" onclick={onutility}>Player Profile</a>{/if}
    <button type="button" role="menuitem" onclick={() => signs.show(() => menuButton?.focus())}>{SIGNS}</button>
    <span class="state">{api.state === 'online' ? 'Desktop connected' : 'Desktop offline'}</span>
  </MenuButton>
{/snippet}

{#snippet heading()}
  <header class="mast">
    {#if question}
      <h1>Ask about {about}</h1>
      <span class="state">{outcome || turn + ' to play'}</span>
      <button type="button" class="tool" aria-label="Close question" onclick={closeQuestion}><Icon name="close" /></button>
    {:else if full && !waiting}
      {#if summarising}
        <h1>Game summary</h1>
        <span class="state">{reviewingOwnSide ? { '1-0': side === 'white' ? 'You won' : 'You lost', '0-1': side === 'black' ? 'You won' : 'You lost', '1/2-1/2': 'A draw' }[game.result] ?? info.result : info.result}</span>
      {:else if own}
        <h1>{prompt ? about : 'Your line'}</h1>
        <span class="state">{reply ? stamp : tried?.grade ?? trialTitle}</span>
        {#if !reply}<span class="change">{mark ? value(mark) : ''}</span>{/if}
      {:else}
        <h1>{label}{notation(focus?.grade)}</h1>
        {#if focus}<span class="state">{focus.grade}</span>{/if}
        {#if played}<span class="change">{value(played)}</span>{/if}
      {/if}
      <button type="button" class="tool done" aria-label="Close" aria-expanded="true" aria-controls="score-details" onclick={closeNote}><Icon name="close" /></button>
    {:else}
      {#if !phone && !own}
        <a class="logo" href="#/"><span><Piece role="knight" /></span>OpenChessCoach</a>
      {/if}
      {#if own}
        <ReviewReturn onback={back} />
      {:else if phone}
        <a href={from.href} class="games" aria-label={from.label} onclick={(e) => router.goBack(e, from.steps)}><Icon name="left" /> {from.text}</a>
      {/if}
      {#if phone}{@render title()}{:else}
        <Places route="review" onpractice={onutility} />
        <nav class="tools" aria-label="Tools">
          <a href="#/profile" onclick={onutility} aria-label="How you play: Player Profile" title="Player Profile"><Icon name="person" size={22} /><span>How you play</span></a>
          <a href="#/settings" onclick={onutility} aria-label="Settings" title="Settings"><Icon name="sliders" size={21} /></a>
        </nav>
      {/if}
      {@render menu()}
    {/if}
  </header>
{/snippet}

<!-- The game's name: in a phone's top line, and over the moves on a desktop. -->
{#snippet title()}
      <div class="title">
        {#if short.current}
          <h1 title={info.opening}>{own ? trialTitle : `${game.white} · ${game.black}`}</h1>
          <span class="compact-turn" role="status">
            {#if !own && unexplained}
              <button class="tool saved" type="button" aria-label="Grades saved · Coach options" onclick={read}>Coach options</button> · {stamp}
            {:else if !own && api.state === 'offline'}
              <span>Offline copy</span> · {stamp}
            {:else}
              {#if own && replaced}<span>vs {moveLabel(replaced.fenBefore, replaced.san)}</span> · {:else if !info.onlyNames}<span>{info.title}</span> · {/if}{stamp}
            {/if}
          </span>
        {:else}
          <h1 title={info.opening}>{own && phone ? trialTitle : info.title}</h1>
          {#if phone}
            {#if own}
              <span>{replaced ? `Instead of ${moveLabel(replaced.fenBefore, replaced.san)}` : path.lastMove ? `After ${about}` : cameFrom ? `After ${moveLabel(cameFrom.fenBefore, cameFrom.san)}` : 'Start of line'}</span>
            {:else if api.state === 'offline'}
              <span>Offline copy · Grades saved</span>
            {:else if unexplained}
              <button class="tool saved" type="button" onclick={read}>Grades saved · Coach options</button>
            {:else}
              <span>{waiting ? `${game.white} · ${game.black}` : [info.clock, info.result].filter(Boolean).join(' · ')}</span>
            {/if}
          {:else}
            <span>{[info.code, info.clock, info.date].filter(Boolean).join(' · ')}</span>
          {/if}
        {/if}
      </div>
{/snippet}

{#snippet turnBar()}
  <div class="turn-bar">
    {#if waiting}
      <button type="button" class="tool" aria-label="Previous move" disabled={!shownIndex} onclick={() => step('previous')}><Icon name="left" /></button>
      <span>{label}</span>
      <button type="button" class="tool" aria-label="Next move" disabled={shownIndex === moves.length} onclick={() => step('next')}><Icon name="right" /></button>
    {:else if own}
      <button type="button" class="tool" aria-label="Previous move in your line" disabled={!path.cursor} onclick={() => step('previous')}><Icon name="left" /></button>
      <span>{path.cursor} / {path.moves.length}</span>
      <button type="button" class="tool" aria-label="Next move in your line" disabled={path.atEnd} onclick={() => step('next')}><Icon name="right" /></button>
    {:else if here}
      <button type="button" class="tool" aria-label={before ? 'Show after move' : 'Show before move'} onclick={() => pick(current, !before)}>
        <Icon name="left" size={15} />{before ? 'Before' : 'After'} {moveNumberOf(here.fenBefore)} <Icon name="right" size={15} />
      </button>
    {/if}
    <b>{outcome || turn + ' to play'}</b>
  </div>
{/snippet}

{#snippet steps()}
  <div class="transport">
    <button type="button" class="tool" aria-label="Flip board" title="Flip board" onclick={onflip}><Icon name="flip" /></button>
    <ThreatButton view={threats} />
    <div class="stepper">
      <StepButtons onfirst={() => step('first')} onprevious={() => step('previous')} onnext={() => step('next')} onlast={() => step('last')} />
    </div>
    {#if !own && here}
      <button type="button" class="tool when" aria-pressed={before} onclick={() => pick(current, true)}>Before</button>
      <button type="button" class="tool when" aria-pressed={!before} onclick={() => pick(current, false)}>After</button>
    {/if}
  </div>
{/snippet}

{#snippet reading(chance: ReturnType<typeof winningChancesFor>)}
  {#if short.current}
    <b class:mate={!!chance.mate}>{value(chance)}</b>
    {#if !chance.mate}<small>{player} to win</small>{/if}
  {:else}
    <small>
      {#if chance.mate}Forced mate{:else}
        <span>{player}’s winning chances</span><span>{player} to win</span>
      {/if}
    </small>
    <b class:mate={!!chance.mate}>{value(chance)}</b>
  {/if}
{/snippet}

{#snippet whose(chance: ReturnType<typeof winningChancesFor>)}
  <!-- After the opponent's move the better one leaves the Player less, which needs their colour beside the number. -->
  <b>{focus?.side === side || chance.mate ? '' : `${player} `}{value(chance)}</b>
{/snippet}

<!-- On a phone the move takes the size that leaves room for the word: “15… Nxd5?? Played” ran into the best move beside it. -->
{#snippet name(move: string, word: string)}
  <span class="name" style:--move={move.length} style:--word={word.length}><strong class:long={move.length > 10}>{move}</strong><span>{word}</span></span>
{/snippet}

{#snippet pair()}
  {#if focus && played}
    <div class="pair" class:single={!first || !best || best.played}>
      <button type="button" class="choice" aria-label={`${before ? 'Show after' : 'Show before'} ${label}, ${focus.grade}. ${valueSpoken(played)}`}
        onclick={() => pick(current, !before)}>
        {@render name(label + notation(focus.grade), best?.played ? 'Played · Best' : 'Played')}
        {@render reading(played)}
      </button>
      {#if first && best && !best.played}
        <button type="button" class="choice best" aria-label={`Try ${first.san}, ${comparable ? 'also good' : 'best'}. ${valueSpoken(best.chances)}`} data-trial="best" onclick={() => tryMove(first.uci)}>
          {@render name(`${first.label}${comparable ? '' : '!'}`, comparable ? 'Also good' : 'Best')}
          {@render reading(best.chances)}
        </button>
      {/if}
    </div>
  {:else if here}
    <h2 class="start">{label} · Not graded</h2>
  {:else if win}
    <div class="start"><button type="button" onclick={findWin}>Find the win as {SIDE_NAMES[side]}</button></div>
  {:else}
    <h2 class="start">{review.moments.length ? `${shownIndex ? 'End' : 'Start'} of the game` : resignedEarly(game, review) ? 'Resigned too early' : ranOutWith(game, review) ? 'Lost on time' : 'No key moments'}</h2>
  {/if}
{/snippet}

{#snippet marked(text: string)}
  {#each text.replace(/(\b\d+(?:\.{1,3}|…)) (?=[KQRBNabcdefghO])/g, '$1\u00a0').split(/(\b(?:[KQRBN]?[a-h1-8]?x?[a-h][1-8](?:=[QRBN])?|O-O(?:-O)?)[+#]?)/) as part, index (index)}
    {#if index % 2}<strong>{part}</strong>{:else}{part}{/if}
  {/each}
{/snippet}

{#snippet explanation()}
  {#if summarising}
    <Summary {game} {review} {way} {onall} {moves} {current} {through} withMoves={phone} onpick={pickFromSummary} onwin={win && !current ? findWin : undefined}
      writing={writing(OVERVIEW)} onwrite={() => onwrite(OVERVIEW)} />
  {:else if focus && played}
    <section class="words" class:unsettled aria-label="Move comparison">
      {#if !phone}
        <div class="point game-move">
          <button type="button" class="tool played" aria-label={`${label}${notation(focus.grade)}, Show the move played`} onclick={() => pick(current, false)}>{label}{notation(focus.grade)}</button>
          <small>{focus.grade}</small>
          {@render whose(played)}
        </div>
      {/if}
      {#if looking || coachSays}<p class="coachs" class:muted={looking} aria-live="polite">{#if looking}{LOOKING}{:else}{@render marked(coachSays!)}{/if}</p>
      {:else if words}<p>{@render marked(words)}</p>{/if}
      {#if moment}
        <div class="coach-words" aria-live="polite">
          {#if !moment.explanation}<CoachWriting state={writing(moment.ply)} about="this move" onretry={() => onwrite(current)} />{/if}
        </div>
      {/if}

      {#if best && first && !best.played}
        <div class="point best">
          <button type="button" class="tool" data-trial="best" onclick={() => tryMove(first!.uci)}
            aria-label={`Try ${first.san}, ${comparable ? 'also good' : 'best move'}`}>{first.label}{comparable ? '' : '!'}</button>
          <small>{comparable ? 'Also good' : 'Best'}</small>
          {@render whose(best.chances)}
        </div>
        <!-- The Coach names the better move itself: under "You missed Nxe5, which takes a pawn" stood "Nxe5 takes Black’s pawn". -->
        {#if explained?.works && !moment?.explanation && !looking && !coachSays}<p>{@render marked(toYou(explained.works, side))}</p>{/if}
        {#if free}<p>{@render marked(toYou(free, side))}</p>{/if}
      {/if}
      {#if more}<p class="more">{more}</p>{/if}
    </section>
    <Lines bind:open={bookmark.compare} bind:pawns={bookmark.pawns} options={choices} panel={details} {side} ontry={tryMove} />
    {#if reviewingOwnSide && moment && api.coach.provider !== 'off'}
      <details class="reflection"><summary>Questions to ask about this move</summary>
        {#each REVIEW_REFLECTIONS as question (question)}
          <button type="button" class="secondary" disabled={!api.coachReady || coach.busy} onclick={() => askTheCoach(question)}>{question}</button>
        {/each}
      </details>
    {/if}
  {:else}
    <p class="branch-note">{openNote}</p>
  {/if}
{/snippet}

{#snippet walk(which: 'prev' | 'next')}
  {@const back = which === 'prev'}
  {@const dest = back ? prev : next}
  {#if phone && !back && !next}
    <button type="button" class="tool jump" aria-label="Game summary" onclick={() => summarise()}><Icon name="book" size={24} /></button>
  {:else}
    <button type="button" class="tool jump" disabled={!dest} aria-label={back ? 'Previous key moment' : 'Next key moment'}
      onclick={() => dest && pick(dest.ply)}>
      <Icon name={phone ? 'skip' : back ? 'left' : 'right'} reverse={phone && back} size={phone ? 24 : 18} />
    </button>
  {/if}
{/snippet}

<!-- The main menu leads with what is worth doing next. -->
{#snippet menuNext()}<a class="button primary" href="#/">Main menu <Icon name="arrow" /></a>{/snippet}

{#snippet actions()}
  <div class="actions">
    {#if waiting && begin}
      {@render begin()}
    {:else}
    {#if phone && !ready && askable}
      <button type="button" class="light ask" bind:this={askButton} onclick={openQuestion}>{asksGame ? 'Ask' : 'Ask why'}</button>
    {/if}
    {#if stored}
      <button type="button" class="primary" onclick={() => oninspect()}>Back to your line</button>
    {:else if own}
      {#if ready}
        {#if phone}<button type="button" class="light" onclick={onflip}><Icon name="flip" size={17} /> Flip</button>{/if}
        {#if tryOptions[0]?.moves[0]}
          <button type="button" class="light" aria-pressed={hintShown} onclick={() => hintShown = !hintShown}>{hintShown ? 'Hide hint' : 'Hint'}</button>
        {/if}
      {:else if resume}
        <button type="button" class="light" onclick={onreply}>Get reply</button>
      {:else if path.cursor}
        <button type="button" class="light" onclick={retry}>{#if !phone}<Icon name="retry" size={17} />{/if} Take back</button>
      {:else}
        <button type="button" class="light" onclick={() => step('next')}>Next move</button>
      {/if}
      <button type="button" role="switch" aria-checked={opponent.enabled} aria-label="Auto reply"
        class="auto" class:light={!opponent.enabled} title={opponent.enabled ? 'Turn off to play both sides' : 'Turn on automatic replies'}
        onclick={toggleReplies}>Auto reply <i aria-hidden="true"></i></button>
    {:else if full && !waiting}
      {#if finished}
        {@render menuNext()}
      {:else if summarising && current}
        <button type="button" class="primary" onclick={closeNote}>Back to {label}</button>
      {:else if summarising && next}
        <button type="button" class="primary" onclick={() => pickFromSummary(next.ply)}>{further ? 'Next key moment' : next.ply === worstMoment(review)?.ply ? 'Worst moment' : 'Key moment'} <Icon name="arrow" /></button>
      {:else if first && !best?.played}
        <button type="button" class="primary" data-trial="footer" onclick={() => tryMove(first!.uci)}>Try {first.san} <Icon name="arrow" /></button>
      {:else}
        <button type="button" class="primary" onclick={closeNote}>Back to the board</button>
      {/if}
    {:else if phone}
      {#if waiting}{:else if review.moments.length}
        <div class="moments" role="group" aria-label="Key moments">
          {@render walk('prev')}
          <span>
            {index < 0 ? 'Moments' : earlier ? 'Earlier' : 'Moment'}
            <b>{index >= 0 ? `${index + 1} / ${way.length}` : way.length}</b>
          </span>
          {@render walk('next')}
        </div>
      {:else}
        <button type="button" class="light" onclick={() => summarise()}>All moves</button>
      {/if}
      {#if movable}
        <button type="button" class={waiting ? 'light' : 'primary'} bind:this={trialButton} onclick={startTrial}>Try a move</button>
      {:else}
        <button type="button" class={waiting ? 'light' : 'primary'} onclick={() => pick(current)}>Before</button>
      {/if}
    {:else}
      {#if coachs}<!-- Its board can be tried on as it stands; this button would start from the game's. -->
      {:else if summarising}<!-- Under the summary nobody wants to try a move. -->
        {#if finished && current}<button type="button" class="light" onclick={onclose}>Back to {label}</button>{/if}
      {:else if movable}
        <button type="button" class="light" bind:this={trialButton} onclick={startTrial}><Icon name="retry" size={17} /> Try this position</button>
      {:else}
        <button type="button" class="light" onclick={() => pick(current)}>Before this move</button>
      {/if}
      {#if waiting}{:else if finished}
        {@render menuNext()}
      {:else if page === 'summary'}
        <button type="button" onclick={onclose}>Back to {label}</button>
      {:else if next}
        <button type="button" onclick={() => pick(next!.ply)}>{current || further ? 'Next moment' : next.ply === worstMoment(review)?.ply ? 'Worst moment' : 'Key moment'} <Icon name="arrow" /></button>
      {:else if current}
        <button type="button" onclick={() => summarise()}>Game summary <Icon name="book" /></button>
      {/if}
    {/if}
    {/if}
  </div>
{/snippet}

{#snippet branchMoves()}
  <Branch game={hideGameMove ? line.moves.slice(0, history.length) : line.moves} branch={stored ?? variation} {split} inspecting={stored ? path.cursor : undefined} {oninspect}
    reveal={hideReply ? showReply : undefined}
    next={stored || hideReply || opponent.waiting || suggestion ? undefined : follow}
    ongoto={(cursor) => { if (stored) oninspect(); ongoto(cursor); }} onnext={play} />
{/snippet}

{#snippet invitation()}
  <div class="invitation">
    <div class="lead" aria-label="Last game moves">
      {#each history.slice(-4) as m, i (i)}
        <span>{!i || turnOf(m.fenBefore) === 'white' ? moveLabel(m.fenBefore, m.san) : m.san}</span>
      {/each}
      {#if !history.length}Starting position{/if}
    </div>
    <div class="prompt">
      <strong>{win && branch === win ? `Can you find the win for ${turn}?` : `What would you play as ${turn}?`}</strong>
      <p role="status">{hintShown && tryOptions[0]?.moves[0] ? hint(tryOptions[0].moves[0]) :
        opponent.enabled ? `Move a piece. ${SIDE_NAMES[otherSide(plays)]} will reply.` : 'Move a piece. You play both sides.'}</p>
    </div>
  </div>
{/snippet}

{#snippet nextMove(inCaption: boolean)}
  {#if suggestion}
    <button type="button" class={inCaption ? 'tool compare' : 'light'} aria-live="polite"
      onclick={() => { if (hideMove) revealed = path.lastMove; else play(suggestion!.uci); }}>
      {hideMove ? 'Reveal move' : `Play ${suggestion.san}`}
    </button>
  {/if}
{/snippet}

{#snippet ownLine()}
  {@render branchMoves()}
  {#if tried}
    <p class="verdict">
      <strong>{decisionLabel} · {tried.grade}</strong>
      {#if mark}<span title={valueSpoken(mark)}>{reply ? 'After ' + reply.san + ' · ' : ''}{mark.mate ? value(mark) : `${player} ${value(mark)}`}</span>{/if}
    </p>
  {:else if path.cursor && tried === undefined}
    <p role="status">Checking {decisionLabel}…</p>
  {/if}
  {#if !warning && openNote}<p class="branch-note">{openNote}</p>{/if}
  {@render nextMove(false)}
  {#if stored}
    <p class="readings">Choose a move in Yours to switch back. Playing here starts a new line.</p>
  {:else}
  <p class="readings">{opponent.enabled ? 'Turn off Auto reply to play both sides. ' : ''}Your saved game stays the same.</p>
  {/if}
{/snippet}

<svelte:window onkeydown={escape} />

{#if !coachs}<FlipButton keysOnly {onflip} />{/if}
{#if phone && !coachs}
  <StepButtons only="keys" onfirst={() => step('first')} onprevious={() => step('previous')} onnext={() => step('next')} onlast={() => step('last')} />
{/if}
<section class="folio" class:full class:question class:talking={coachs} class:own class:ready class:waiting class:small={short.current}>
  {#if !(question && coachs)}{@render heading()}{/if}
  <div class="desk">
    {#if !phone}
      <Scores {review} {moves} {game} {current} through={ready || hideReply || hideGameMove ? history.length : through} result={info.result} onpick={pick} onsummary={() => summarise('.record .summary')} {summarisable} {title} />
    {/if}

    <div class="centre">
      {#if coachs}{@render coachs()}{:else}
      {#if !full && !question && !short.current}
        <Players {game} {trying} side={otherSide(orientation)} {info} {taken} />
      {/if}
      <div class="diagram" role="group" aria-label="Position">
        {@render diagram(showWarning, play)}
      </div>
      {#if full}
        {@render turnBar()}
      {:else if !question && !short.current}
        <Players {game} {trying} side={orientation} {info} {taken} turn={stamp} before={!own && before && here ? moveNumberOf(here.fenBefore) : undefined} />
      {/if}
      {#if !phone}{@render steps()}{/if}
      {/if}
    </div>

    <div class="commentary" class:desktop={!phone}>
      {#if !phone}
        <header class="subject">
          <h2>{own ? trialTitle : waiting ? 'Review' : summarising ? 'Game summary' : worst ? 'Worst moment' : earlier ? 'Earlier in the game' : moment ? 'Key moment' : 'Move review'}</h2>
          {#if own && path.moves[0]}
            <span>from move {moveNumberOf(path.moves[0].fenBefore)}</span>
          {:else if !own}
            {#if index >= 0 && !summarising}<span>{index + 1} / {way.length}</span>{/if}
            {#if review.moments.length}<div>{@render walk('prev')}{@render walk('next')}</div>{/if}
          {/if}
        </header>
      {/if}
      {#if !question}
        {#if ready}
          {@render invitation()}
        {:else if phone && !full}
          {#if own}
            {@render branchMoves()}
          {:else}
            <Ribbon {review} {moves} {through} {current} {shownIndex} onstep={step} onpick={(ply) => pick(ply, review.moments.some((m) => m.ply === ply))} />
            {@render pair()}
          {/if}
          <div class="summary">
            <button type="button" class="tool caption" aria-expanded="false" bind:this={caption} onclick={read}>
              <span class:warning={!!warning} class:unsettled={unsettled && !warning}>
                {openNote || (own ? 'Your line in detail' : 'Compare moves')}
              </span>
              <Icon name="right" size={16} />
            </button>
            {#if own}
              {@render nextMove(true)}
            {/if}
          </div>
        {:else}
          <div class="detail" id="score-details" role="region" aria-label={own ? 'Your line in detail' : waiting ? 'Review' : summarising ? 'Summary' : 'Move details'} tabindex="-1" bind:this={details}>
            {#if !own && !waiting}{@render pending()}{/if}
            {#if warning}<p class="warning">{warning}</p>{/if}
            {#if own}{@render ownLine()}{:else if starting}{@render starting()}{:else}{@render explanation()}{/if}
          </div>
        {/if}
        {@render actions()}
      {/if}
      {#if !phone || question}
        <div class="ask-panel" onfocusin={() => opponent.stop()} bind:this={ask} class:answered={coach.entries.length !== 0 || !api.coachReady}>
          {@render conversation()}
        </div>
      {/if}
    </div>
  </div>
  <!-- After the board, which says the move first. -->
  <p class="visually-hidden" role="status">{spoken}</p>
</section>

<style>
  .folio {
    --edge: clamp(12px, 5vw - 42px, 20px); --head: 54px; --bar: 42px; --foot: 50px;
    --viewport: var(--usable-height);
    --board-max: clamp(300px, min(calc(var(--viewport) - 200px), calc(var(--usable-width) - 532px), calc(66vw - 190px)), 760px);
    height: var(--viewport); letter-spacing: var(--space-tight); font-size: var(--type-16); font-weight: var(--weight-text);
  }
  .mast, .mast a, .title, .title > span, nav, .tool, .transport, .subject, .subject div, .point, .actions, .actions :is(button, a) {
    display: flex; align-items: center;
  }
  a, .tool { color: var(--text); text-decoration: none; background: none; padding: 0; gap: 6px; font-weight: var(--weight-strong); }
  a:hover { text-decoration: underline; text-underline-offset: 3px; }
  .tool { justify-content: center; border-radius: var(--round-chip); }
  .tool:focus-visible, .choice:focus-visible, .actions :is(button, a):focus-visible { outline-offset: -2px; }
  .tool:hover:not(:disabled) { background: var(--inset); }
  .mast { height: var(--head); border-bottom: 1px solid var(--text); padding-inline: var(--edge) 8px; font-size: var(--type-14); gap: 16px; }
  .mast a { min-height: 44px; }
  .mast .logo { font-size: var(--type-20); font-weight: var(--weight-heavy); letter-spacing: var(--space-tightest); margin-right: clamp(6px, 2vw, 30px); gap: 9px; }
  .logo span { width: 32px; height: 32px; }
  .title { min-width: 0; margin-right: auto; flex-direction: column; align-items: flex-start; gap: 1px; }
  .title :is(h1, span) { max-width: 100%; white-space: nowrap; text-overflow: ellipsis; overflow: hidden; }
  .title > span { color: var(--muted); }
  .title > span:not(.compact-turn) { display: block; font-size: var(--type-12); line-height: 1.2; }
  h1 { font-size: var(--type-16); line-height: 1.15; margin: 0; letter-spacing: var(--space-tighter); font-weight: var(--weight-heavy); }
  .state { color: var(--muted); font-size: var(--type-13); }
  .tools { margin-left: auto; }
  .tools a { min-width: var(--tap); white-space: nowrap; justify-content: center; border-radius: var(--round-field); }
  .tools a:hover { background: var(--inset); text-decoration: none; }
  .tools a:has(span) { padding-inline: 8px; font-size: var(--type-15); font-weight: var(--weight-medium); }
  .mast :global(.menu-button .secondary) { border: 0; padding: 0; height: 44px; width: 44px; }
  .mast :global(.menu) { bottom: auto; top: 100%; min-width: 220px; max-height: calc(var(--viewport) - 80px); overflow-y: auto; }
  .mast :global(.menu a), .mast :global(.menu .state) { padding: 6px 14px; }
  .mast :global(.menu .state) { border-top: 1px solid var(--line); }
  .desk {
    display: grid; grid-template-columns: minmax(185px, .62fr) var(--board-max) minmax(292px, 1fr); gap: var(--edge);
    /* In a tall window keep the saved moves and analysis readable beyond
       the width-limited board. The board stays centred between the rails. */
    grid-template-rows: min(calc(var(--viewport) - 66px), calc(var(--board-max) + 340px));
    padding: 6px var(--edge); max-width: 1540px; margin-inline: auto;
  }
  .centre { display: grid; align-self: center; grid-template-rows: var(--bar) var(--board-max) var(--bar) var(--foot); }
  .diagram { width: var(--board-max); place-self: center; }
  /* The words under the Coach's board can take more lines than the strips they replace. */
  .talking .centre { display: block; }
  .centre :global(.talk-board) { width: calc(var(--board-max) - 36px); max-width: 100%; margin-inline: auto; }
  .warning { color: var(--danger); font-weight: var(--weight-strong); }
  .diagram :global(.under) { position: absolute; top: 100%; width: 100%; margin: 0; padding: 0; min-height: 0; z-index: 5; pointer-events: none; }
  .diagram :global(.legend), .diagram :global(.board-status) { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  .diagram :global(.keys) { background: var(--bg); padding: 4px; min-height: var(--bar); width: 100%; text-align: center; }
  .diagram :global(.board:focus-visible) { outline-offset: -3px; }
  .transport { border-top: 1px solid var(--text); font-size: var(--type-14); }
  .transport .tool { min-width: 40px; height: 40px; }
  .stepper { margin: auto; display: flex; align-items: center; }
  .stepper :global(.step) { border: 0; padding: 0; height: 40px; width: 44px; }
  .stepper :global(.step:hover) { background: var(--inset); }
  .transport :global(.threat-button) { display: flex; align-items: center; justify-content: center; min-width: 40px; height: 40px; padding: 0 6px; border: 0; }
  .when { font-size: var(--type-13); padding-inline: 6px; }
  .when[aria-pressed=false] { color: var(--muted); font-weight: var(--weight-text); }
  .when + .when { border-left: 1px solid var(--line); border-radius: 0; }
  .verdict { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; flex-wrap: wrap; font-weight: var(--weight-strong); }
  /* WebKit rounds the width of a scrolling region to a whole pixel.
     Fit each complete row inside the analysis column on fractional grids. */
  .desktop { container: commentary / size; width: round(down, 100%, 1px); }
  .commentary { display: flex; flex-direction: column; min-height: 0; min-width: 0; }
  .subject { height: var(--bar); border-bottom: 2px solid var(--text); flex: none; gap: 14px; }
  .subject span { color: var(--muted); font: var(--type-13) var(--mono); }
  h2 { font-size: var(--type-18); margin: 0; font-weight: var(--weight-heavy); }
  .subject div { margin-left: auto; }
  .subject button { width: 40px; height: 38px; }
  .detail { position: relative; min-height: 0; flex: 1; overflow-y: auto; overscroll-behavior: contain; scrollbar-width: thin; }
  .detail:focus-visible { outline: none; }
  p { margin: 0; line-height: 1.4; overflow-wrap: anywhere; }
  .point { gap: 9px; min-height: 54px; padding-top: 6px; line-height: 1.1; }
  .game-move { color: var(--played-ink); }
  .point > :last-child { margin-left: auto; font-size: var(--type-16); letter-spacing: var(--space-tighter); text-align: right; min-width: 0; }
  .point .tool { font-variant-numeric: proportional-nums; color: inherit; font-size: clamp(23px, 2.25vw, 30px); letter-spacing: var(--space-tightest); font-weight: var(--weight-heavy); white-space: nowrap; }
  .point .tool, .point small { align-self: baseline; }
  .point .tool { min-height: 42px; }
  .point small { font-size: var(--type-13); font-weight: var(--weight-strong); }
  /* What stands below keeps its place while the Coach looks. */
  .coachs { min-height: 3lh; }
  span.unsettled, .unsettled > p { visibility: hidden; }
  .words p { font-size: var(--type-16); line-height: 1.32; font-weight: var(--weight-text); text-wrap: pretty; }
  .words p.more { padding-block: 10px 14px; border-top: 1px solid var(--line); }
  .point + p { padding-bottom: 18px; }
  .words > p:has(+ .coach-words :global(p)) { padding-bottom: 4px; }
  .coach-words:has(:global(p)) { padding-bottom: 14px; }
  .coach-words :global(p) { margin: 0; }
  .point.best { color: var(--best-ink); border-top: 1px solid var(--line); }
  .compare { scroll-margin: 4px; justify-content: start; height: 44px; width: 100%; border-top: 1px solid var(--line); border-radius: 0; font-size: var(--type-15); gap: 10px; }
  .readings { color: var(--muted); font-size: var(--type-14); padding-block: 24px 12px; }
  .start button { min-height: 44px; }
  .reflection button { display: block; width: 100%; min-height: 44px; margin-bottom: 8px; text-align: left; }
  details { border-top: 1px solid var(--line); }
  details summary { padding-block: 10px; cursor: pointer; font-weight: var(--weight-strong); }
  .actions { min-height: 58px; flex: none; gap: 12px; }
  .actions a.primary, .actions a.primary:hover { background: var(--primary); color: var(--primary-text); text-decoration: none; }
  .waiting .actions { align-items: flex-end; padding-bottom: 8px; }
  .actions :is(button, a) { flex: 1; gap: 7px; justify-content: center; min-height: 41px; font-size: var(--type-14); white-space: nowrap; padding: 5px; }
  .light { background: var(--inset); color: var(--text); }
  .invitation { flex: 1; display: flex; flex-direction: column; justify-content: start; }
  .lead { display: flex; align-items: center; justify-content: center; gap: 12px; min-height: 48px; font-size: var(--type-15); color: var(--muted); border-bottom: 1px solid var(--line); }
  .lead span:last-of-type { background: var(--inset); color: var(--text); font-weight: var(--weight-bold); padding: 3px 6px; border-radius: var(--round-chip); }
  .prompt { padding-block: 22px; }
  .prompt strong { font-size: var(--type-20); letter-spacing: var(--space-tighter); font-weight: var(--weight-bold); }
  .prompt p { font-size: var(--type-16); margin: 5px 0 0; letter-spacing: var(--space-tight); }
  .actions .auto { flex: 1.65; }
  .auto i { display: flex; flex: none; width: 32px; height: 20px; align-items: center; padding: 2px; border-radius: 16px; background: var(--muted); }
  .auto i::before { content: ''; height: 16px; width: 16px; border-radius: 50%; background: var(--bg); }
  .auto[aria-checked="true"] i { background: var(--primary-text); justify-content: end; }
  .auto[aria-checked="true"] i::before { background: var(--primary); }
  .own .detail p { margin-block: 8px; }
  .ask-panel { display: flex; border-top: 1px solid var(--text); min-height: var(--foot); max-height: 54%; }
  .ask-panel :global(.coach) { min-height: 0; width: 100%; border: 0; padding: 8px 0 0; gap: 6px; }
  .ask-panel :global(.coach .long) { display: none; }
  .ask-panel :global(.coach .short) { display: inline; }
  .ask-panel :global(form) { flex-wrap: nowrap; gap: 8px; }
  .ask-panel :global(.thumb-row) { min-width: 0; }
  .ask-panel :global(form input), .ask-panel :global(button[type=submit]) { font-size: var(--type-14); min-height: 38px; padding: 6px 10px; }
  .ask-panel :global(form input) { background: transparent; }
  .ask-panel:not(.answered) :global(.coach) { gap: 0; }
  .ask-panel :global(button[type=submit]) { white-space: nowrap; background: var(--inset); color: var(--text); font-weight: var(--weight-bold); }
  .ask-panel :global(button[type=submit]::after) { content: ''; display: inline-block; width: 1em; height: 1em; margin-left: .3em; vertical-align: -.15em; background: currentColor; mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2.2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M20 5v8H5m5-5l-5 5 5 5'/%3E%3C/svg%3E") center / contain no-repeat; }
  .ask-panel :global(.log) { max-height: 230px; }
  @container commentary (max-height: 720px) {
    .words p { font-size: var(--type-15); line-height: 1.29; }
    .point { min-height: 40px; padding: 0; }
    .compare { height: 40px; }
    .point .tool { font-size: var(--type-23); min-height: 40px; }
    .point small { font-size: var(--type-12); }
    .point > :last-child { font-size: var(--type-15); }
    .point + p { padding-bottom: 10px; }
    .detail { mask-image: linear-gradient(black calc(100% - 9px), transparent); }
    .detail > :last-child { margin-bottom: 11px; }
  }
  @media (min-width: 980px) and (max-width: 1110px) {
    .mast { gap: 8px; }
    .mast .logo span { display: none; }
    .stepper :global(.step) { width: 32px; }
    .transport .tool { min-width: 28px; padding-inline: 2px; }
    .transport .when { padding-inline: 7px; }
    .point > :last-child { font-size: var(--type-14); }
  }
  @media (pointer: coarse) {
    .transport .tool, .stepper :global(.step) { min-width: 44px; height: 44px; padding-inline: 2px; }
    .point .tool, .subject button { min-height: 44px; min-width: 44px; }
    .actions button, .detail > .light, .compare { min-height: 44px; }
  }
  @media (max-width: 979px), (max-height: 559px), (max-width: 1139px) and (orientation: portrait) {
    .folio {
      /* Grow the board first. As the browser's toolbars recede, spend
         the spare height on type and controls without resizing in jumps. */
      --room: clamp(0px, var(--usable-height) - clamp(695px, var(--usable-width) + 307px, 859px), 140px);
      --edge: clamp(12px, 4.1vw, 22px);
      --head: calc(44px + var(--room) * .085);
      --bar: calc(24px + var(--room) * .078);
      --ribbon: calc(46px + var(--room) * .142);
      --ribbon-size: calc(13.3px + var(--room) * .003);
      --pair: calc(70px + var(--room) * .25);
      --summary: calc(46px + var(--room) * .21);
      --foot: calc(53px + var(--room) * .172);
      --chrome: calc(var(--head) + 2 * var(--bar) + var(--ribbon) + var(--pair) + var(--summary) + var(--foot));
      --board-max: min(var(--usable-width), max(198px, calc(var(--viewport) - var(--chrome))), 552px);
      display: flex; flex-direction: column; min-height: 505px; font-size: var(--type-15);
    }
    .mast { height: var(--head); flex: none; padding-inline: 6px; border-bottom: 0; box-shadow: inset 0 -1px var(--line); font-size: var(--type-15); display: grid; grid-template-columns: 79px minmax(0, 1fr) 79px; gap: 0; }
    /* The padding keeps the tail of a "g" clear of the clipping. */
    .mast h1 { max-width: 100%; padding-block: 0.15em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .mast .title { flex-direction: column; align-items: center; gap: 1px; border-left: 0; margin: 0; padding: 0; position: relative; }
    .mast .title h1 { font-weight: var(--weight-heavy); font-size: calc(16.5px + var(--room) * .021); line-height: 1.1; }
    .mast .title :is(span, .saved) { font-size: calc(12px + var(--room) * .011); line-height: 1.1; }
    .mast .saved { color: var(--accent); text-decoration: underline; text-underline-offset: 2px; font-weight: var(--weight-medium); }
    .mast .saved::before { content: ''; position: absolute; inset: 50% 0 auto; transform: translateY(-50%); height: 44px; }
    .mast :global(.menu-button) { justify-self: end; }
    .mast a, .mast > button { gap: 3px; justify-content: start; min-height: 44px; font-weight: var(--weight-medium); }
    .desk { display: flex; flex-direction: column; gap: 0; flex: 1; min-height: 0; padding: 0; width: min(100%, 552px); }
    .centre { display: flex; flex-direction: column; flex: none; align-self: stretch; }
    .diagram { flex: none; }
    .diagram :global(.under) { height: 1px; overflow: hidden; clip-path: inset(50%); }
    .commentary { flex: 1; }
    .actions { min-height: var(--foot); gap: 8px; padding: 0 8px 3px; }
    .actions :is(button, a) { height: max(44px, calc(var(--foot) - 9px)); max-height: 50px; border-radius: var(--round); padding: 0; font-size: var(--type-16); font-weight: var(--weight-bold); }
    .actions a { flex: 1; display: flex; align-items: center; justify-content: center; text-align: center; }
    .actions:has(.moments) .ask { flex: 1.6; }
    .actions .moments { display: flex; align-items: center; justify-content: space-between; flex: 2.55; background: var(--inset); border-radius: var(--round); }
    .moments span { flex: 1; text-align: center; font-size: var(--type-12); line-height: 1.1; }
    .moments b { display: block; font-weight: var(--weight-bold); font-size: var(--type-15); white-space: nowrap; }
    .actions .jump { flex: 0 0 44px; background: none; }
    .actions .moments + .primary { flex: 1.95; }
    .actions button:disabled { opacity: 1; }
    .actions button:disabled :global(svg) { opacity: .38; }
    .actions .primary { flex: 1.75; }
    .pair { display: grid; grid-template-columns: 1fr 1fr; height: var(--pair); flex: none; margin-inline: 10px; padding-block: calc(4px + var(--room) * .06); border-block: 1px solid var(--line); --half: 50cqi; --full: calc(22px + var(--room) * .04); }
    .pair.single { grid-template-columns: 1fr; --half: 100cqi; }
    .choice { min-width: 0; text-align: left; border-radius: 0; background: none; padding: 0 0 0 8px; color: var(--text); line-height: 1.05; }
    .name { display: flex; gap: 6px; align-items: baseline; white-space: nowrap; }
    .name span { font-size: calc(11.5px + var(--room) * .004); font-weight: var(--weight-strong); }
    .choice strong { display: block; font-variant-numeric: proportional-nums; font-size: min(var(--full), calc((var(--half) - 28px - var(--word) * 7.2px) / var(--move) / .56)); line-height: calc(var(--full) * 1.05); font-weight: var(--weight-heavy); letter-spacing: var(--space-tightest); white-space: nowrap; }
    .pair { container: reading-label / inline-size; }
    .choice small { display: block; font: 500 min(2.7cqw, 11px)/1.2 var(--mono); text-transform: uppercase; letter-spacing: var(--space-wide); margin: calc(2px + var(--room) * .024) 0 1px; }
    .choice small span + span { display: none; }
    @container reading-label (max-width: 346px) {
      .choice small { font-size: var(--type-11); }
      .choice small span:first-child { display: none; }
      .choice small span + span { display: inline; }
    }
    .choice b { font-weight: var(--weight-medium); font-size: calc(20px + var(--room) * .039); letter-spacing: var(--space-tight); }
    .choice b.mate { font-size: var(--type-16); }
    .choice.best { padding-left: 19px; border-left: 1px solid var(--line); }
    .choice.best .name { color: var(--best-ink); }
    .choice:hover, .caption:hover { background: color-mix(in srgb, var(--inset) 45%, transparent); }
    .summary { display: flex; align-items: center; flex: 1; min-height: var(--summary); container: annotation / inline-size; }
    .caption { text-align: left; align-items: center; padding-inline: var(--edge) 9px; flex: 1; align-self: stretch; min-width: 0; font-size: calc(15px + var(--room) * .014); font-weight: var(--weight-medium); letter-spacing: var(--space-tight); line-height: 1.235; gap: 4px; }
    .caption span { flex: 1; overflow: hidden; display: -webkit-box; line-clamp: 2; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
    .caption :global(svg) { color: var(--muted); }
    .summary .compare {
      width: auto; padding: 0 var(--edge) 0 12px; border: 0; border-left: 1px solid var(--line);
      font-size: var(--type-14); font-weight: var(--weight-bold); color: var(--accent); text-decoration: underline; text-underline-offset: 3px;
    }
    @container annotation (max-width: 374px) {
      .summary .compare { padding-inline: 10px; }
    }
    .start { display: flex; align-items: center; min-height: var(--pair); padding-inline: var(--edge); border-block: 1px solid var(--line); }
    .detail { padding: 0 var(--edge); }
    .branch-note { line-height: 1.3; }

    .full {
      --head: 44px; --foot: 53px;
      /* Keep 142px for reading, then grow the board to 44px squares before giving the note more room. */
      --board-max: min(var(--usable-width), 500px, max(198px, min(352px, var(--viewport) - 283px), var(--viewport) - 363px));
    }
    .full:not(.waiting) .mast, .question .mast { padding-left: 14px; display: flex; gap: 9px; }
    .full .mast h1, .question .mast h1 { font-size: var(--type-16); }
    .full .change { margin-left: auto; font-size: var(--type-14); white-space: nowrap; font-weight: var(--weight-strong); }
    .full .mast .done { margin-left: auto; }
    .full .mast .change + .done { margin-left: 0; }
    .mast .done { min-width: 44px; }
    .full .detail { container: reading / size; border-top: 1px solid var(--text); padding-top: 8px; mask-image: linear-gradient(black calc(100% - 8px), transparent); }
    .full .detail > :last-child { margin-bottom: 12px; }
    .full .actions { border-top: 1px solid var(--line); }
    .turn-bar { display: flex; gap: 10px; align-items: center; justify-content: space-between; height: 44px; padding-inline: var(--edge); font-size: var(--type-13); }
    .turn-bar button { min-height: 44px; min-width: 44px; color: var(--muted); }
    .point { min-height: 42px; padding: 0; }
    .point .tool { font-size: var(--type-20); min-height: 44px; }
    .readings { padding-top: 12px; }
    .point + p, .words > p:first-child { padding-bottom: 12px; }
    .words p { font-size: var(--type-15); }
    @media (max-height: 700px) {
      .full .detail { padding-top: 0; }
    }
    @container reading (max-height: 198px) {
      .words > p:first-child, .words .point + p { padding-bottom: 0; font-size: var(--type-14); line-height: 1.15; }
      .words p.more { padding-bottom: 6px; font-size: var(--type-14); line-height: 1.2; }
    }
    p { line-height: 1.32; }
    .ready .lead { border-top: 1px solid var(--line); }
    .prompt { display: flex; flex-direction: column; justify-content: center; flex: 1; padding: 0 var(--edge); }
    .prompt strong { font-size: clamp(17px, 4.85vw, 21px); line-height: 1.14; }
    .prompt p { margin-top: 4px; line-height: 1.2; font-size: clamp(14px, 4.1vw, 17px); }
    .own .actions .auto { flex: 1.74; gap: 6px; }
    .own .actions .auto i { width: clamp(27px, 8.1vw, 32px); }
    .small .lead { gap: 8px; font-size: var(--type-14); }
    .small .actions .auto { gap: 4px; }
    .small .actions button { gap: 3px; }
    .own .actions .ask { flex: 1.1; }
    .own .turn-bar b { margin-left: auto; }
    .own .turn-bar { justify-content: start; gap: 2px; padding-left: 4px; }
    .own .actions :is(button, a) { font-size: clamp(13px, 3.8vw, 16px); }

    .question {
      /* Reserve the counter line from the first keystroke. Appearing at 50
         characters left must neither move the board nor cover the last rank. */
      --head: 44px;
      --board-max: min(var(--usable-width), 390px, max(80px, var(--viewport) - 104px - 1.25rem));
      /* When the keyboard pans the page, use the intersection of
         the visible rectangle and the cutout-free part of the screen. */
      --top: max(var(--visible-top, 0px), var(--safe-top));
      --bottom: min(100dvh - var(--safe-bottom), var(--visible-top, 0px) + var(--visible-height, 100dvh));
      --viewport: calc(var(--bottom) - var(--top));
      inset: var(--top) var(--safe-right) auto var(--safe-left);
      position: fixed; min-height: 0; background: var(--bg); z-index: 6;
    }
    .question:has(.answered) { --board-max: min(var(--usable-width), 390px, max(100px, calc(var(--viewport) - 260px))); }
    .question.talking { --board-max: min(var(--usable-width), 390px, max(180px, calc(var(--viewport) - 20.6rem))); }
    .talking .centre :global(.talk-board) { width: 100%; }
    .talking .centre :global(.talk-board > .wrap) { width: var(--board-max); max-width: 100%; margin-inline: auto; }
    .talking .centre :global(.talk-board > :not(.wrap)) { padding-inline: 14px; }
    /* Keep the same line box before the count appears, so the input and
       Ask stay under the player’s thumb as they type or erase a character. */
    .question .ask-panel :global(.chars-left[hidden]) { display: block; visibility: hidden; }
    .question .mast .state { white-space: nowrap; }
    .question .mast .tool { width: 44px; flex: none; margin-left: auto; justify-content: center; }
    .question .ask-panel { height: auto; flex: 1; max-height: none; min-height: 0; padding-inline: 8px; border: 0; }
    .ask-panel :global(.coach) { padding: 8px 0; max-height: none; justify-content: end; }
    .ask-panel :global(.thumb-row) { flex: none; }
    .ask-panel :global(form input), .ask-panel :global(button[type=submit]) { min-height: 44px; font-size: var(--type-16); border-radius: var(--round); }
    .ask-panel :global(form input) { border-color: var(--text); }
    .ask-panel :global(button[type=submit]) { color: var(--primary-text); background: var(--primary); }
    .ask-panel :global(button[type=submit]::after) { display: none; }
    .ask-panel :global(.log) { max-height: none; }
    /* Little room is left under the Coach's board, and what was said before showed as a cut line over the question. */
    .talking .ask-panel :global(.log:has(> .streaming) > .earlier:not([open])) { display: none; }
    .ask-panel :global(.read-all) { display: none; }
  }
  /* One short header replaces both player strips. */
  .small:not(.question) { --bar: 0px; --pair: 50px; min-height: 437px; }
  .small .compact-turn span { flex: 0 1 auto; padding-right: .25em; display: block; overflow: hidden; text-overflow: ellipsis; }
  .small .pair { --full: var(--type-20); }
  .small .choice strong { margin-bottom: 2px; }
  .small .choice b { font-size: var(--type-15); font-weight: var(--weight-strong); }
  .small .choice small { display: inline; margin: 0 0 0 3px; font: inherit; font-size: var(--type-12); text-transform: none; color: var(--muted); letter-spacing: var(--space-text); }

  /* Safari's bars can leave under 300px above the keyboard or under
     400px in landscape. Move the controls to the right of the board. */
  @media (min-width: 566px) and (max-height: 559px), (min-width: 738px) and (max-width: 979px) and (orientation: landscape) {
    .folio {
      --room: clamp(0px, (var(--viewport) - 300px) * .8, 90px);
      --edge: 12px;
      --gap: clamp(8px, 1.7vw, 22px);
      --left: min(calc(var(--viewport) - 2 * var(--bar)), 49vw, calc(var(--usable-width) - 332px));
      --board-max: var(--left);
      min-height: 265px; display: grid; grid-template-columns: var(--left) minmax(0, 550px);
      grid-template-rows: var(--head) minmax(0,1fr); justify-content: center;
      padding-inline: var(--gap); column-gap: var(--gap);
    }
    .folio.full { --board-max: var(--left); }
    .mast { grid-column: 2; }
    .desk { display: contents; }
    .centre { grid-column: 1; grid-row: 1 / -1; justify-content: center; min-width: 0; }
    .commentary { grid-area: 2 / 2; max-height: 548px; }
    .folio.question {
      --left: min(calc(var(--viewport) - 6px), 46vw, calc(var(--usable-width) - 323px));
      --board-max: var(--left); min-height: 0;
    }
    .folio.question.talking { --left: min(46vw, calc(var(--usable-width) - 323px)); }
    .question.talking .commentary { grid-row: 1 / -1; }
    /* The column is wider than the board, so that the words under it take one line. */
    .talking .centre :global(.talk-board > .wrap) { width: calc(var(--viewport) - 156px); }
    .talking .centre :global(.talk-board > :not(.wrap)) { padding-inline: 4px; }
    .question .mast { padding: 0 3px; }
    .question .ask-panel { padding: 0; }
    .mast .state { display: none; }
    .pair { --full: clamp(19px, 2.7vw, 24px); }
    .caption { overflow: auto; font-size: clamp(15px, 2.2vw, 18px); }
    .caption span { -webkit-line-clamp: 3; line-clamp: 3; }
    .actions { padding-inline: 0; }
    .actions :is(button, a) { flex-basis: 44px; font-size: var(--type-15); }
    .actions .primary { flex-basis: 100px; }
    @media (max-height: 318px) {
      .caption span { line-clamp: 2; -webkit-line-clamp: 2; }
      .caption { font-size: var(--type-15); }
    }
  }
  @media (max-width: 420px) and (min-height: 820px) {
    .caption span { line-clamp: 3; -webkit-line-clamp: 3; }
  }
  @media (max-width: 360px) {
    .choice { padding-left: 6px; }
    .choice.best { padding-left: 10px; }
    .pair { --full: var(--type-20); }
    .caption { font-size: var(--type-14); }
    .mast .title h1 { font-size: var(--type-15); }
    .full .mast .state { display: none; }
    .actions :is(button, a) { font-size: var(--type-14); }
    .actions .moments { flex: 0 0 136px; }
    .moments span { font-size: var(--type-11); }
    .moments b { font-size: var(--type-13); }
    .name span { font-size: var(--type-11); }
  }

  /* With large text (lib/large-text.ts) the board comes first and the words follow whole, on a page that
     scrolls. Nothing here has a height of its own but the board, and the buttons stay at the foot. */
  :global(html.page-scrolls) .folio:not(.question) {
    height: auto; min-height: var(--viewport); --pair: auto;
    --board-max: min(var(--usable-width), 500px, calc(var(--viewport) - 1rem));
    .mast { height: auto; min-height: var(--head); display: flex; gap: 8px; }
    .mast .title { flex: 1; }
    .mast .state { display: none; }
    .mast h1 { white-space: normal; }
    .mast .title :is(h1, span) { white-space: normal; text-align: center; }
    .commentary { flex: 1 0 auto; }
    .pair { height: auto; grid-template-columns: 1fr; padding-block: 0; --half: 100cqi; }
    .choice { padding: 8px; }
    .choice.best { padding-left: 8px; border-left: 0; border-top: 1px solid var(--line); }
    .choice small { font-size: var(--type-12); margin-block: 4px; }
    .summary { flex-direction: column; align-items: stretch; }
    .summary .compare { justify-content: center; border-left: 0; border-top: 1px solid var(--line); }
    .caption { padding-block: 8px; }
    .caption span { display: block; }
    .detail > .light { display: block; margin-block: 8px; }
    .detail { overflow: visible; mask-image: none; container-type: inline-size; }
    .turn-bar { height: auto; min-height: 44px; }
    .actions { position: sticky; bottom: 0; z-index: 4; flex-wrap: wrap; padding-block: 6px; background: var(--bg); }
    .actions :is(button, a) { flex: 1 1 0; min-width: min-content; height: auto; min-height: 44px; max-height: none; padding-inline: 10px; }
    .actions .jump { flex: 0 0 44px; padding: 0; }
    .actions .moments { flex: 1 1 0; min-width: min-content; }
    /* In a window this low they would cover half of it. */
    @media (max-height: 400px) { .actions { position: static; } }
  }
  :global(html.page-scrolls) .question {
    .mast { height: auto; min-height: var(--head); }
    .mast h1 { white-space: normal; }
    .mast .state { display: none; }
  }
</style>
