<script lang="ts">
  import { flushSync, tick, untrack, type Snippet } from 'svelte';
  import { moveLabel, moveNumberOf, otherSide, outcomeOfLine, SIDE_NAMES, turnOf, type PlayedMove, type Side } from '@chess-coach/shared/chess';
  import { compareReply, replyQuestion } from '@chess-coach/shared/reply-comparison';
  import { REVIEW_REFLECTIONS } from '@chess-coach/shared/coach/types';
  import type { GameDetail, Review } from '@chess-coach/shared/protocol';
  import { scoreAfterPly } from '@chess-coach/shared/position-score';
  import { winningChancesFor } from '@chess-coach/shared/winning-chances';
  import FlipButton from '../components/FlipButton.svelte';
  import MenuButton from '../components/MenuButton.svelte';
  import Piece from '../components/Piece.svelte';
  import StepButtons from '../components/StepButtons.svelte';
  import ThreatButton from '../components/ThreatButton.svelte';
  import type { Visit } from '../lib/visit.svelte.ts';
  import { api } from '../lib/api.svelte.ts';
  import type { CoachThread } from '../lib/coach.svelte.ts';
  import type { Line } from '../lib/game.svelte.ts';
  import type { BoardArrow } from '../lib/arrows.ts';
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
  import TestingMove from './TestingMove.svelte';
  import WhyFirst from './WhyFirst.svelte';
  import { chances, checkedPair, continuation, gameInfo, material, notation, options, scoreMoves, value } from './score.ts';
  import { boardNote, comparePrompt, recaptureMate, shortMate } from '../lib/review-words.ts';
  import { moveTrace } from '../lib/move-trace.ts';
  import { winningDecision } from '@chess-coach/shared/key-moments';
  import { isSoundGrade } from '@chess-coach/shared/grader';
  import { goWrongWhereHeld, wentWrongToo } from '@chess-coach/shared/how-common';
  import CoachWriting from '../components/CoachWriting.svelte';
  import { nextMoment, OVERVIEW } from '../lib/coach-parts.ts';
  import { movePointsStore } from '../lib/move-points.svelte.ts';
  import { heldMovesStore } from '../lib/held-moves.svelte.ts';
  import { testingMovesStore } from '../lib/testing-moves.svelte.ts';
  import { askYourself, explainMove, whyAnswerFails } from './reasons.ts';
  import { hint, replyNote as afterReply } from './trial-note.ts';
  import { consequence } from './consequence.ts';
  import type { AutoReply } from './auto-reply.svelte.ts';
  import ReviewReturn from '../components/ReviewReturn.svelte';
  import { whyFirst } from './why-first.ts';

  let {
    reviewingOwnSide, game, review, line, variation, orientation, boardFen, shownIndex, coach, diagram, conversation, pending, starting, begin, threats,
    onpick, onstep, ongoto, ontry, onmove, oninsert, onreply, opponent, oninspect, stored, onreturn, onask, onflip, onskip, movable, onutility,
    questionStep: questions, writing, onwrite, opened,
    bookmark = $bindable(), expanded = $bindable(false), lineExpanded = $bindable(false), page, onpage, onclose,
  }: {
    reviewingOwnSide: boolean; game: GameDetail; review: Review; line: Line; variation: Variation; orientation: Side; boardFen: string;
    shownIndex: number; coach: CoachThread; diagram: Snippet<[BoardArrow[], (text: string) => void, (uci: string) => void]>; conversation: Snippet; pending: Snippet;
    /** While there is no Review: how to start it, or how far it is, where the explanation will be. */
    starting?: Snippet;
    /** What to do now while there is no Review, in the bar at the foot. */
    begin?: Snippet;
    threats: ThreatView;
    onpick: (ply: number, before: boolean) => void; onstep: (step: Step) => void; ongoto: (cursor: number) => void;
    ontry: (path: string[], uci?: string) => void; onmove: (uci?: string, candidate?: boolean) => void;
    oninsert: (uci: string) => void; onreply: () => void; opponent: AutoReply; onreturn: () => void;
    stored: Variation | undefined; oninspect: (cursor?: number) => void;
    onutility: (e: MouseEvent) => void;
    questionStep: Visit<boolean>;
    /** Whether the Coach is writing about a key moment, by its ply, or the overview; and asks for it again. */
    writing: (part: number) => 'writing' | 'failed' | undefined; onwrite: (part: number) => void;
    /** The key moments opened so far, by ply. */
    opened: ReadonlySet<number>;
    bookmark: { ply: number; top: number; pawns: boolean };
    expanded: boolean; lineExpanded: boolean;
    /** What is open one step above the game. */
    page?: 'summary' | 'switch' | 'why'; onpage: (page: 'summary' | 'switch' | 'why', source?: string) => void; onclose: () => void;
    onask: (question: string) => void; onflip: () => void; onskip?: () => void; movable: boolean;
  } = $props();

  const compact = new MediaQuery('(max-width: 979px), (max-height: 559px), (max-width: 1139px) and (orientation: portrait)');
  const phone = $derived(compact.current);
  // The two player strips and controls need 307px above a board with 44px squares.
  const short = new MediaQuery('(max-width: 565px) and (max-height: 658px)');
  const info = $derived(gameInfo(game));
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
  const index = $derived(review.moments.findIndex((m) => m.ply === current));
  const prev = $derived(review.moments.findLast((m) => m.ply < current));
  const next = $derived(nextMoment(review.moments, current, opened) ?? (current ? undefined : review.moments[0]));
  const label = $derived(here ? moveLabel(here.fenBefore, here.san) : 'Start');
  const played = $derived(focus ? chances(review, current, side) : undefined);
  const previous = $derived(chances(review, current - 1, side));
  const choices = $derived(focus ? options(review, focus, side) : []);
  const best = $derived(choices.find((o) => o.best));
  const first = $derived(best?.moves[0]);

  const comparable = $derived(focus?.grade === 'Good' && !!played && !!best && !best.played
    && !best.chances.mate && !played.mate && best.chances.short === played.short);
  const boardChange = $derived(!moment && !own && boardNote(review.moves, current));

  // A candidate line is context for testing a move. A replay of the
  // same moves later is a conditional, never a second recommendation.
  const pairForBest = $derived(checkedPair(moment, first, choices));
  const flag = $derived(pairForBest?.[0]?.weaker);
  const mates = $derived(focus?.playedScore.mate !== undefined || focus?.candidates[0]?.score.mate !== undefined);
  const timing = $derived(!mates && !flag && moment ? (whyFirst(review.moves, current) ?? whyFirst(review.moves, current, { reply: 'played' })) : undefined);
  const replies = $derived(review.moves[current]?.candidates.map((c) => c.uci) ?? []);
  // Why a move that wasn't sound fails: the Coach's words where it wrote some, else what the board and
  // the Engine's lines show.
  const points = $derived(movePointsStore.of(review, current));
  const explained = $derived(focus && explainMove(review.moves, current, points));
  const common = $derived(points?.common === undefined ? undefined : wentWrongToo(points.common));
  // Words that arrive while the Player reads the checked reason go below it: nothing being read is
  // swapped for something else. Opened again, the move leads with them.
  let openedWithWords = $state(false);
  $effect.pre(() => {
    void current;
    untrack(() => { openedWithWords = !!moment?.explanation; });
  });
  const later = $derived(!openedWithWords && explained?.fails ? moment?.explanation : undefined);
  const reason = $derived(later ? explained?.fails : moment?.explanation || explained?.fails);
  // Beside the checked reason only: the Coach's words may give another one.
  const habit = $derived(reviewingOwnSide && reason && reason === explained?.fails
    ? askYourself(review.moves, current, side, (ply) => movePointsStore.of(review, ply)) : undefined);
  $effect(() => {
    if (explained && !own && api.state === 'online') void movePointsStore.ask(review, current);
  });
  /** Asked once a game, on one of the Player's own sound moves (ADR 0026). */
  const testing = $derived(reviewingOwnSide ? testingMovesStore.of(review) : undefined);
  $effect(() => {
    if (!reviewingOwnSide || starting || !review.createdAt || api.state !== 'online') return;
    void testingMovesStore.ask(review);
    void heldMovesStore.ask(review);
  });
  /** Said once a game, about the hardest move the Player got right (ADR 0027). */
  const held = $derived(reviewingOwnSide ? heldMovesStore.of(review) : undefined);
  const praise = $derived(held?.ply === current && !reason ? {
    usual: `${goWrongWhereHeld(held.danger)}, most often with ${held.trap.move.san}.`,
    why: whyAnswerFails(held.trap.move, held.trap.replies, held.trap.further),
    line: [held.trap.move.uci, ...held.trap.replies.slice(0, 1)],
  } : undefined);
  /** The Player opened the question and hasn't picked: the best move, the grades and the comparison wait. */
  const choosing = $derived(!own && testingMovesStore.waiting(review, current));
  $effect(() => {
    if (testing && current !== testing.ply) testingMovesStore.leave();
  });
  let compareButton = $state<HTMLButtonElement>();
  let trialButton = $state<HTMLButtonElement>();
  let askButton = $state<HTMLButtonElement>();

  let menuButton = $state<ReturnType<typeof MenuButton>>();
  let sampleCard = $state<HTMLDialogElement>();
  export function restoreFocus(source: string): void {
    const target = source === 'trial' ? trialButton : source === 'why' ? compareButton :
      source ? document.querySelector<HTMLElement>(source) : undefined;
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
  const outcome = $derived(result?.winner ? `${SIDE_NAMES[result.winner]} wins` : result ? 'Draw' : '');
  const stamp = $derived(outcome || (opponent.waiting ? `${turn} is thinking…` : `${turn} to play`));
  const ready = $derived(own && !path.moves.length);
  const trialTitle = $derived(stored ? 'In the game' : ready ? 'Try a move' : 'Your line');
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
  const checked = $derived(own && !stored ? checkedPair(
    review.moments.find((m) => m.ply === branch?.ply), path.moves[0], tryOptions,
  ) : undefined);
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
  const twoReplies = $derived(!hideReply && !opponent.waiting && !end && path.cursor === 1 && path.moves.length <= 2 ? checked : undefined);
  const questionForReplies = $derived(twoReplies && path.moves[0] && replyQuestion(path.moves[0], twoReplies));
  const otherLine = $derived.by(() => {
    const [start, reply] = path.moves;
    if (!checked || !start || !reply || path.cursor !== 2 || checked[1]?.uci !== reply.uci) return;
    const saved = tryOptions.find(o => o.moves[0]?.uci === start.uci)?.moves;
    const previous = saved?.[1], choice = saved?.[2];
    if (!previous || !choice) return;
    const trial = compareReply(game.startFen, history.slice(0, -1), previous, choice, reply.uci);
    if (!trial) return;
    const setup = `The Review shows ${previous.san} ${choice.san}.`;
    return trial.kind === 'same' ? `${setup} Would you still play ${trial.answer.san} after ${reply.san}?` : `${setup} ${trial.reason}`;
  });
  // The reply that arrived after the choice can be retried. Never replace
  // a later move that the Player actually entered to offer a comparison.
  const fourth = $derived(path.moves.length === 4 && opponent.isReply(path.moves[3]));
  const comparison = $derived.by(() => {
    const [, reply, choice] = path.moves;
    if (!checked || (path.moves.length !== 3 && !fourth) || !reply || !choice || !checked.some(r => r.uci === reply.uci)) return;
    const other = checked.find(r => r.uci !== reply.uci);
    if (other) return compareReply(game.startFen, history.slice(0, (variation.from ?? 0) + 1), reply, choice, other.uci);
  });
  const replay = $derived(!hideReply && path.cursor === 3 ? comparison : undefined);
  const compareAt = $derived(!hideReply && checked && !end && path.atEnd && !opponent.waiting
    ? path.cursor === 2 ? 1 : fourth && comparison ? 3 : undefined
    : undefined);
  const sameMove = $derived(replay?.kind === 'same' ? replay : undefined);

  function swapReply(): void {
    if (!sameMove) return;
    const { alternate, answer } = sameMove;
    playing = false;
    ongoto(1);
    oninsert(alternate.uci);
    oninsert(answer.uci);
    if (details) details.scrollTop = 0;
  }

  // The grade names the decision. The score must agree with the board
  // now, including a mate distance that shortened with the reply.
  const evaluated = $derived(!end && variation.shownGrade ? scoreAfterPly([variation.shownGrade], 1) : undefined);
  const mark = $derived(evaluated ? winningChancesFor(evaluated.score, evaluated.pov, side) : undefined);

  const asking = $derived(!!questions.shown);
  let playing = $state(false);
  let ask = $state<HTMLElement>();
  let warning = $state('');
  let replyOptions = $state<HTMLElement>();

  function showWarning(text: string): void {
    warning = text;
    if (text) void tick().then(() => { if (details) details.scrollTop = 0; });
  }

  function compareReplies(): void {
    playing = false;
    if (compareAt) ongoto(compareAt);
    void tick().then(() => replyOptions?.querySelector('button')?.focus());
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
  const summarising = $derived(!own && !starting && (page === 'summary' || !current));
  const waiting = $derived(!own && !!starting);
  const full = $derived(phone && (own ? lineExpanded : waiting || expanded || page === 'summary') && !asking);
  const question = $derived(phone && asking);
  const prompt = $derived(own ? path.lastMove : here);
  const about = $derived(prompt ? moveLabel(prompt.fenBefore, prompt.san) : 'this position');
  const openNote = $derived.by(() => {
    if (warning) return warning;
    if (own) {
      if (end) return end;
      if (stored) {
        const at = (variation.from ?? 0) + path.cursor;
        return boardNote(review.moves, at) ?? (path.lastMove ? comparePrompt(review.moves[at - 1]!) : 'Choose a move in either line to compare.');
      }
      if (opponent.waiting) return `${turn} is choosing a reply to ${path.lastMove?.san}.`;
      if (hideReply) return 'Find a way out of check.';
      if (opponent.failed) return `No reply came through. Play ${turn} or try again.`;
      const last = variation.shownGrade;
      const finish = last && shortMate(history, history.length, last, last.replyUci);
      if (hideMove && suggestion?.san.endsWith('#')) return `${turn} has mate in one. Can you find it?`;
      if (finish && !hideMove) return finish;
      const trap = recaptureMate(history, history.length);
      if (trap) return trap.text;
      if (resume && !twoReplies && !replay) return `Play ${turn}’s move or ask for a reply.`;
      if (twoReplies?.[0]?.weaker) return `The later search found a stronger reply. Compare ${twoReplies[0].label} with ${twoReplies[1]?.label}.`;
      if (twoReplies) return questionForReplies || 'Two searches found different replies. Play one, then compare.';
      if (otherLine && !hideMove) return otherLine;
      if (replay) return replay.kind === 'changed' ? replay.reason : replay.note;
      const response = reply ?? (suggestion ? path.lastMove : undefined);
      if (response) {
        if (history.at(-2)?.san.endsWith('+')) {
          const answer = moveTrace(response, history.at(-2));
          if (answer?.kind === 'escape' || answer?.kind === 'block') return answer.text;
        }
        const note = afterReply(response, follow);
        if (note) return note;
      }
      if (hideMove && path.lastMove) return moveTrace(path.lastMove, history.at(-2))?.text ?? `What would you play as ${turn}?`;
      if (tried && !reply && !isSoundGrade(tried.grade)) {
        return consequence(tried, tried.replyUci) ?? comparePrompt(tried);
      }
      if (path.lastMove && (reply || (tried && tried.playedScore.mate === undefined && isSoundGrade(tried.grade)))) {
        const fact = moveTrace(path.lastMove, history.at(-2));
        if (fact) return fact.text;
      }
      if (!opponent.enabled) return follow ? `Try ${follow.san} or play a reply of your own.` : `You play both sides. ${turn} to move.`;
      if (turnOf(boardFen) !== plays) return path.atEnd ? `Move a piece for ${turn}.` : `Choose another reply for ${turn}, or step forward.`;
      return `Your move as ${turn}. ${SIDE_NAMES[otherSide(plays)]} will reply.`;
    }
    if (end && !before) return end;
    if (reason) return reason;
    if (praise) return `You got this right. ${praise.usual}`;
    if (boardChange) return boardChange;
    if (focus) return comparePrompt(focus);
    if (here) return 'This saved Review has no grade for this move. Try a move or ask the Coach about it.';
    if (win) return 'You found a winning combination. Try it again with the next moves hidden.';
    if (review.overview) return review.overview.text;
    return review.moments.length ? 'Step through the game or go straight to a key moment.' : 'No key moments. Play a move here or step through the game.';
  });

  // Read here, the position can't be asked as new in Second chances today. One stepped over isn't read.
  const READING = 1000;
  $effect(() => {
    if (!held || choosing || !(summarising ? !phone || full : praise && !own)) return;
    const timer = setTimeout(() => heldMovesStore.read(review), READING);
    return () => clearTimeout(timer);
  });

  /** What a look at the screen shows beside a move once it is on the board, for a Player who hears it: its grade and the reason. */
  const spoken = $derived.by(() => {
    if (warning) return warning;
    if (own) return ready || stored || opponent.waiting || tried === undefined ? '' : [tried && `${decisionLabel}, ${tried.grade}.`, openNote].filter(Boolean).join(' ');
    return (moment || praise) && !choosing && !summarising && !waiting && focus ? `${label}, ${focus.grade}. ${openNote}` : '';
  });

  function pick(ply: number, pre = true): void {
    playing = false;
    if (asking) questions.close();
    if (page === 'summary') onclose();
    onpick(ply, pre);
    if (details) details.scrollTop = 0;
  }

  /** The question is under the move it is about, with the board before that move, and comes into view. */
  let toTesting = false;
  function openTesting(): void {
    if (!testing) return;
    pick(testing.ply);
    testingMovesStore.open(review);
    expanded = true;
    toTesting = true;
  }

  function cameForTesting(): boolean {
    const came = toTesting;
    toTesting = false;
    return came;
  }

  /** A move picked in the summary: on a phone the board and its choices come back with it. */
  function pickFromSummary(ply: number): void {
    expanded = false;
    pick(ply, ply === held?.ply || review.moments.some((m) => m.ply === ply));
  }

  function summarise(source?: string): void {
    playing = false;
    if (phone || current) onpage('summary', source);
  }

  function askTheCoach(question: string): void {
    if (phone) openQuestion();
    onask(question);
  }

  function step(where: Step): void {
    playing = false;
    onstep(where);
    if (details) details.scrollTop = 0;
  }

  function tryMove(uci: string): void {
    playing = false;
    if (asking) questions.close();
    onmove(uci, true);
  }

  function findWin(): void {
    if (!win) return;
    pick(win.ply);
    startTrial();
  }

  function startTrial(): void {
    playing = false;
    hintShown = false;
    onmove();
  }

  function retry(): void {
    playing = false;
    hintShown = false;
    revealed = undefined;
    const at = retryAt;
    ongoto(at);
    path.takeBack(path.moves.length - at);
    variation.graded = variation.graded.slice(0, at);
    lineExpanded = false;
  }

  function play(uci: string): void {
    playing = false;
    hintShown = false;
    onmove(uci);
  }

  function read(): void {
    playing = false;
    if (own) lineExpanded = true;
    else expanded = true;
    void tick().then(() => details?.focus({ preventScroll: true }));
  }

  function closeNote(): void {
    if (own) lineExpanded = false;
    else if (page === 'summary') { onclose(); return; }
    else {
      testingMovesStore.leave();
      expanded = false;
      bookmark.top = 0;
    }
    void tick().then(() => caption?.focus({ preventScroll: true }));
  }

  function back(): void {
    playing = false;
    lineExpanded = false;
    onreturn();
  }

  function openQuestion(): void {
    opponent.stop();
    playing = false;
    flushSync(() => questions.open(true));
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
    if (closed && (!document.activeElement || document.activeElement === document.body)) askButton?.focus({ preventScroll: true });
  });

  function escape(e: KeyboardEvent): void {
    if (e.defaultPrevented || e.key !== 'Escape' || page === 'why' || document.querySelector('dialog[open], [role="menu"]')) return;
    if (question) closeQuestion();
    else if (page === 'summary' || (full && !waiting)) closeNote();
    else if (stored) oninspect();
    else if (own) back();
  }

  function autoplay(): void {
    opponent.stop();
    if (playing) { playing = false; return; }
    if (own ? path.atEnd : shownIndex === moves.length) step('first');
    playing = true;
  }

  $effect(() => {
    if (!playing) return;
    if (phone) { playing = false; return; }
    const timer = setInterval(() => {
      if (own ? path.atEnd : shownIndex === moves.length) playing = false;
      else onstep('next');
    }, 1150);
    return () => clearInterval(timer);
  });

  $effect(() => void threatSetting.load());

  // iOS can pan the visual viewport when focusing an input without changing
  // the layout viewport. Use the visible rectangle only while asking.
  let visible = $state<number>();
  let offset = $state(0);
  $effect(() => {
    const v = window.visualViewport;
    if (!question || !v) return;
    function resize() {
      visible = v?.height;
      offset = v?.offsetTop ?? 0;
    }
    resize();
    v.addEventListener('resize', resize);
    v.addEventListener('scroll', resize);
    return () => {
      v.removeEventListener('resize', resize);
      v.removeEventListener('scroll', resize);
    };
  });
</script>

{#snippet menu()}
  <MenuButton bind:this={menuButton} text="⋯" label="Review options">
    {#if !own && !waiting && (phone || current)}<button type="button" role="menuitem" onclick={() => summarise()}>{phone ? 'Summary and all moves' : 'Game summary'}</button>{/if}
    {#if game.source === 'sample' && !own}
      <button type="button" role="menuitem" onclick={() => sampleCard?.showModal()}>Save sample puzzle…</button>
    {/if}
    {#if onskip}<button type="button" role="menuitem" onclick={onskip}>Switch sides</button>{/if}
    {#if !own}
      <button type="button" role="menuitem" onclick={() => opponent.toggle()}>Auto reply · {opponent.enabled ? 'On' : 'Off'}</button>
    {/if}
    {#if phone}
      <button type="button" role="menuitem" onclick={onflip}>Flip board</button>
      <button type="button" role="menuitem" onclick={() => threatSetting.toggle()}>Show threat · {threatSetting.on ? 'On' : 'Off'}</button>
      <a role="menuitem" href="#/lessons" onclick={onutility}>Lessons</a>
      <a role="menuitem" href="#/board" onclick={onutility}>Board</a>
      <a role="menuitem" href="#/settings" onclick={onutility}>Settings</a>
      <a role="menuitem" href="#/">Main menu</a>
    {/if}
    {#if waiting && begin}
      {#if phone && api.coach.provider !== 'off'}<button type="button" role="menuitem" onclick={openQuestion}>Ask why</button>{/if}
      {#if movable}<button type="button" role="menuitem" onclick={startTrial}>Try this position</button>{/if}
    {/if}
    {#if phone}<a role="menuitem" href="#/profile" onclick={onutility}>Player Profile</a>{/if}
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
        <span class="state">{info.result}</span>
      {:else if own}
        <h1>{prompt ? about : 'Your line'}</h1>
        <span class="state">{reply ? stamp : tried?.grade ?? trialTitle}</span>
        {#if !reply}<span class="change">{mark ? value(mark) : ''}</span>{/if}
      {:else}
        <h1>{label}{choosing ? '' : notation(focus?.grade)}</h1>
        {#if focus && !choosing}<span class="state">{focus.grade}</span>{/if}
        {#if previous && played && !choosing}<span class="change">{value(previous)} → {value(played)}</span>{/if}
      {/if}
      <button type="button" class="tool done" aria-expanded="true" aria-controls="score-details" onclick={closeNote}>Done</button>
    {:else}
      {#if !phone && !own}
        <a class="logo" href="#/"><span><Piece role="knight" /></span>OpenChessCoach</a>
      {/if}
      {#if own}
        <ReviewReturn onback={back} />
      {:else if phone}
        <a href="#/games" class="games"><Icon name="left" /> Games</a>
      {/if}
      {#if phone}{@render title()}{:else}
        <Places route="review" onpractice={onutility} />
        <nav class="tools" aria-label="Tools">
          <a href="#/board" onclick={onutility} aria-label="Board" title="Board"><Icon name="board" size={21} /></a>
          <a href="#/profile" onclick={onutility} aria-label="Player Profile" title="Player Profile"><Icon name="person" size={22} /></a>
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
              <span>{own && replaced ? `vs ${moveLabel(replaced.fenBefore, replaced.san)}` : info.title}</span> · {stamp}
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
              <span>{waiting ? `${game.white} · ${game.black}` : review.commentaryPending && api.coach.provider === 'off' ? 'Grades saved · Engine only' : [info.clock, info.result].filter(Boolean).join(' · ')}</span>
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
      <StepButtons only="back" onfirst={() => step('first')} onprevious={() => step('previous')} onnext={() => step('next')} onlast={() => step('last')} />
      <button type="button" class="tool" aria-label={playing ? 'Pause' : 'Play through moves'} onclick={autoplay}><Icon name={playing ? 'pause' : 'play'} /></button>
      <StepButtons only="on" onfirst={() => step('first')} onprevious={() => step('previous')} onnext={() => step('next')} onlast={() => step('last')} />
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

{#snippet pair()}
  {#if focus && played}
    <div class="pair" class:single={!first || !best || best.played}>
      <button type="button" class="choice" aria-label={`${before ? 'Show after' : 'Show before'} ${label}, ${focus.grade}. ${played.text}`}
        onclick={() => pick(current, !before)}>
        <span class="name">
          <strong class:long={label.length + notation(focus.grade).length > 10}>{label}{notation(focus.grade)}</strong>
          <span>{best?.played ? 'Played · Best' : 'Played'}</span>
        </span>
        {@render reading(played)}
      </button>
      {#if first && best && !best.played}
        <button type="button" class="choice best" aria-label={`Try ${first.san}, ${comparable ? 'also good' : 'best'}. ${best.chances.text}`} data-trial="best" onclick={() => tryMove(first.uci)}>
          <span class="name"><strong class:long={first.label.length > 10}>{first.label}{comparable ? '' : '!'}</strong><span>{comparable ? 'Also good' : 'Best'}</span></span>
          {@render reading(best.chances)}
        </button>
      {/if}
    </div>
  {:else if here}
    <h2 class="start">{label} · Not graded</h2>
  {:else if win}
    <div class="start"><button type="button" onclick={findWin}>Find the win as {SIDE_NAMES[side]}</button></div>
  {:else}
    <h2 class="start">{review.moments.length ? 'Start of the game' : 'No key moments'}</h2>
  {/if}
{/snippet}

{#snippet marked(text: string)}
  {#each text.replace(/(\b\d+(?:\.{1,3}|…)) (?=[KQRBNabcdefghO])/g, '$1\u00a0').split(/(\b(?:[KQRBN]?[a-h1-8]?x?[a-h][1-8](?:=[QRBN])?|O-O(?:-O)?)[+#]?)/) as part, index (index)}
    {#if index % 2}<strong>{part}</strong>{:else}{part}{/if}
  {/each}
{/snippet}

{#snippet whyFirstButton()}
  {#if timing}
    <button type="button" class="tool compare" bind:this={compareButton} onclick={() => { playing = false; onpage('why', 'why'); }}>
      <Icon name="flip" />{timing.now.length === 3 ? `Why ${first?.san} first?` : 'What changes if I wait?'} <Icon name="right" size={15} />
    </button>
  {/if}
{/snippet}

{#snippet explanation()}
  {#if summarising}
    <Summary {game} {review} {moves} {current} {through} withMoves={phone} onpick={pickFromSummary} {onskip} onwin={win && !current ? findWin : undefined} testing={testing && review.moves[testing.ply - 1]} ontesting={openTesting} {held}
      writing={writing(OVERVIEW)} onwrite={() => onwrite(OVERVIEW)} />
  {:else if focus && played}
    {#if !choosing}
      <section class="words" class:paired={phone && !!timing} aria-label="Move comparison">
        {#if !phone}
          <div class="point game-move">
            <button type="button" class="tool played" aria-label={`${label}${notation(focus.grade)}, Show the move played`} onclick={() => pick(current, false)}>{label}{notation(focus.grade)}</button>
            <small>{focus.grade}</small>
            <span>{#if previous}<span class="muted">{value(previous)}</span> → {/if} <b>{value(played)}</b></span>
          </div>
        {/if}
        <p>{@render marked(praise ? ['You got this right.', boardChange, praise.usual, praise.why].filter(Boolean).join(' ') : reason ?? openNote)}{reason && common ? ` ${common}` : ''}</p>
        {#if praise}
          <button type="button" class="secondary trap" onclick={() => ontry(praise.line)}>Show it on the board</button>
        {/if}
        {#if habit}<p class="habit">Before a move like this, ask: <b>{habit}</b></p>{/if}
        {#if moment}
          <div class="coach-words" aria-live="polite">
            {#if later}<p>{@render marked(later)}</p>
            {:else}<CoachWriting state={writing(moment.ply)} about="this move" onretry={() => onwrite(current)} />{/if}
          </div>
        {/if}

        {#if best && first && !best.played}
          <div class="point best">
            <button type="button" class="tool" data-trial="best" onclick={() => tryMove(first!.uci)}
              aria-label={`Try ${first.san}, ${comparable ? 'also good' : 'best move'}`}>{first.label}{comparable ? '' : '!'}</button>
            <small>{comparable ? 'Also good' : 'Best'}</small>
            <b>{value(best.chances)}</b>
          </div>
          {#if pairForBest && flag}<p>The Review line gives <b>{pairForBest[0]?.label}</b>. A later search favours <b>{pairForBest[1]?.label}</b>.</p>
          {:else if explained?.works}<p>{@render marked(explained.works)}</p>
          {:else if !explained && best.moves[1]}<p>One reply to <b>{first.san}</b> is <b>{best.moves[1].label}</b>.</p>{/if}
        {/if}
        {#if !phone}{@render whyFirstButton()}{/if}
      </section>
    {/if}
    {#if testing && (choosing || (testing.ply === current && testingMovesStore.answered(review)))}
      <TestingMove {testing} {side} picked={testingMovesStore.answered(review)} onpick={(uci) => testingMovesStore.answer(review, uci)} onshow={ontry}
        arrived={cameForTesting} />
    {/if}
    {#if !choosing}
      <Lines bind:pawns={bookmark.pawns} options={choices} panel={details} {side} ontry={tryMove} why={phone && timing ? whyFirstButton : undefined} />
      <p class="readings">{player}’s chances are estimates. Each row shows one possible line.</p>
      {#if reviewingOwnSide && moment && api.coach.provider !== 'off'}
        <details class="reflection"><summary>Questions to ask about this move</summary>
          {#each REVIEW_REFLECTIONS as question (question)}
            <button type="button" class="secondary" disabled={!api.coachReady || coach.busy} onclick={() => askTheCoach(question)}>{question}</button>
          {/each}
        </details>
      {/if}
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

{#snippet actions()}
  <div class="actions">
    {#if waiting && begin}
      {@render begin()}
    {:else}
    {#if phone && !ready}
      {#if api.coach.provider === 'off'}
        <a href="#/settings" onclick={onutility} class="light ask" aria-label="Coach off, open Settings">Coach off</a>
      {:else}
        <button type="button" class="light ask" bind:this={askButton} onclick={openQuestion}>Ask why</button>
      {/if}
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
        <button type="button" class="light" onclick={retry}><Icon name="retry" size={17} /> Retry</button>
      {:else}
        <button type="button" class="light" onclick={() => step('next')}>Next move</button>
      {/if}
      <button type="button" role="switch" aria-checked={opponent.enabled} aria-label="Auto reply"
        class="auto" class:light={!opponent.enabled} title={opponent.enabled ? 'Turn off to play both sides' : 'Turn on automatic replies'}
        onclick={toggleReplies}>Auto reply <i aria-hidden="true"></i></button>
    {:else if full && !waiting}
      {#if summarising && current}
        <button type="button" class="primary" onclick={closeNote}>Back to {label}</button>
      {:else if summarising && next}
        <button type="button" class="primary" onclick={() => pickFromSummary(next.ply)}>{opened.size ? 'Next' : 'First'} key moment <Icon name="arrow" /></button>
      {:else if first && !best?.played && !choosing}
        <button type="button" class="primary" data-trial="footer" onclick={() => tryMove(first!.uci)}>Try {first.san} <Icon name="arrow" /></button>
      {:else}
        <button type="button" class="primary" onclick={closeNote}>Back to the board</button>
      {/if}
    {:else if phone}
      {#if waiting}{:else if review.moments.length}
        <div class="moments" role="group" aria-label="Key moments">
          {@render walk('prev')}
          <span>
            {index >= 0 ? 'Moment' : 'Moments'}
            <b>{index >= 0 ? `${index + 1} / ${review.moments.length}` : review.moments.length}</b>
          </span>
          {@render walk('next')}
        </div>
      {:else}
        <button type="button" class="light" onclick={() => summarise()}>All moves</button>
      {/if}
      {#if movable}
        <button type="button" class={waiting ? 'light' : 'primary'} bind:this={trialButton} onclick={startTrial}>Try a move</button>
      {:else}
        <button type="button" class="primary" onclick={() => pick(current)}>Before</button>
      {/if}
    {:else}
      {#if movable}
        <button type="button" class="secondary" bind:this={trialButton} onclick={startTrial}><Icon name="retry" size={17} /> Try this position</button>
      {:else}
        <button type="button" class="secondary" onclick={() => pick(current)}>Before this move</button>
      {/if}
      {#if waiting}{:else if page === 'summary'}
        <button type="button" onclick={onclose}>Back to {label}</button>
      {:else if next}
        <button type="button" onclick={() => pick(next!.ply)}>{current || opened.size ? 'Next moment' : 'First key moment'} <Icon name="arrow" /></button>
      {:else if current}
        <button type="button" onclick={() => summarise()}>Game summary <Icon name="book" /></button>
      {/if}
    {/if}
    {/if}
  </div>
{/snippet}

{#snippet branchMoves()}
  {#if twoReplies}
    <div class="replies" bind:this={replyOptions} role="group" aria-label="Two replies">
      {#each twoReplies as reply (reply.uci)}
        <button type="button" class="tool" onclick={() => onmove(reply.uci)}>
          <i class:check={reply.arrow.kind === 'alt'}></i>{reply.label}
          <span>{reply.weaker ?? reply.source}</span><Icon name="right" size={15} />
        </button>
      {/each}
    </div>
  {:else if sameMove && checked && path.moves[1] && path.moves[2]}
    <div class="replies replay" bind:this={replyOptions} role="group" aria-label="Same move after two replies">
      {#each checked as r (r.uci)}
        {@const here = path.moves[1].uci === r.uci}
        {@const response = here ? path.moves[2].san : sameMove.answer.san}
        <button type="button" class="tool" aria-current={here ? 'step' : undefined}
          aria-label={here ? `Step back to ${r.label}, before ${response}` : `Try ${response} after ${r.label}`}
          onclick={() => here ? ongoto(2) : swapReply()}>
          <b>{r.label}</b><i></i>{moveLabel(path.moves[2].fenBefore, response)}
          <span>{here ? 'On board' : 'Try here'}</span><Icon name="right" size={15} />
        </button>
      {/each}
    </div>
  {:else}
    <Branch game={hideGameMove ? line.moves.slice(0, history.length) : line.moves} branch={stored ?? variation} {split} inspecting={stored ? path.cursor : undefined} {oninspect}
      reveal={hideReply ? showReply : undefined}
      next={stored || hideReply || opponent.waiting || suggestion ? undefined : follow}
      ongoto={(cursor) => { if (stored) oninspect(); ongoto(cursor); }} onnext={play} />
  {/if}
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
      {#if mark}<span title={mark.text}>{reply ? 'After ' + reply.san + ' · ' : ''}{mark.mate ? value(mark) : `${player} ${value(mark)}`}</span>{/if}
    </p>
  {:else if path.cursor && tried === undefined}
    <p role="status">Checking {decisionLabel}…</p>
  {/if}
  {#if !warning}<p class="branch-note">{openNote}</p>{/if}
  {#if sameMove}
    {#if sameMove.detail}<p>{sameMove.detail}</p>{/if}
    <p>Tap the shaded row to step back. Compare how the same move works in each position.</p>
  {/if}
  {#if twoReplies}
    <p>The first reply is in the saved line. The second came up when the Coach checked the position after your move. They may differ in strength.</p>
  {/if}
  {@render nextMove(false)}
  {#if compareAt}
    <button type="button" class="light" onclick={compareReplies}>Compare {compareAt === 3 ? path.moves[2]?.san : 'replies'}</button>
  {/if}
  {#if stored}
    <p class="readings">Choose a move in Yours to switch back. Playing here starts a new line.</p>
  {:else}
  <p class="readings">{opponent.enabled ? 'Turn off Auto reply to play both sides. ' : ''}Your saved game stays the same.</p>
  {/if}
{/snippet}

<svelte:window onkeydown={escape} />

{#if game.source === 'sample'}
  <!-- A fixed public position. The download never captures the Player's screen or game data. -->
  <dialog class="sample-card" bind:this={sampleCard} aria-label="Sample puzzle preview" onclose={() => menuButton?.focus()}>
    <img src="/sample-question.png" alt="Black to move after 11. Bxf7+. Should you take back with the king or the rook?" />
    <form method="dialog">
      <button class="secondary">Close</button>
      <a download="OpenChessCoach-King-or-rook.png" href="/sample-question.png">Save image</a>
    </form>
  </dialog>
{/if}

{#if page === 'why' && timing}
  <WhyFirst proof={timing} {replies} {side} onback={onclose} onplay={ontry} />
{:else}
  <FlipButton keysOnly {onflip} />
  {#if phone}
    <StepButtons only="keys" onfirst={() => step('first')} onprevious={() => step('previous')} onnext={() => step('next')} onlast={() => step('last')} />
  {/if}
  <section class="folio" class:full class:question class:own class:ready class:waiting class:small={short.current}
    style:--visual-height={question && visible ? visible + 'px' : undefined}
    style:--offset={question ? offset + 'px' : undefined}>
    {@render heading()}
    <div class="desk">
      {#if !phone}
        <Scores {review} {moves} {game} {current} through={ready || hideReply || hideGameMove ? history.length : through} result={info.result} onpick={pick} onsummary={() => summarise('.record .summary')} {title} />
      {/if}

      <div class="centre">
        {#if !full && !question && !short.current}
          <Players {game} {trying} side={otherSide(orientation)} {info} {taken} />
        {/if}
        <div class="diagram" role="group" aria-label="Position" onpointerdown={() => playing = false} onfocusin={() => playing = false}>
          {@render diagram(twoReplies?.map((r) => r.arrow) ?? [], showWarning, play)}
        </div>
        {#if full}
          {@render turnBar()}
        {:else if !question && !short.current}
          <Players {game} {trying} side={orientation} {info} {taken} turn={stamp} before={!own && before && here ? moveNumberOf(here.fenBefore) : undefined} />
        {/if}
        {#if !phone}{@render steps()}{/if}
      </div>

      <div class="commentary" class:desktop={!phone}>
        {#if !phone}
          <header class="subject">
            <h2>{own ? trialTitle : waiting ? 'Review' : summarising ? 'Game summary' : moment ? 'Key moment' : 'Move review'}</h2>
            {#if own && path.moves[0]}
              <span>from move {moveNumberOf(path.moves[0].fenBefore)}</span>
            {:else if !own}
              {#if index >= 0 && !summarising}<span>{index + 1} / {review.moments.length}</span>{/if}
              {#if review.moments.length}<div>{@render walk('prev')}{@render walk('next')}</div>{/if}
            {/if}
          </header>
        {/if}
        {#if !question}
          {#if ready}
            {@render invitation()}
          {:else if phone && !full}
            {@const shortcut = !own && before && !warning && timing?.now.length === 3 && first && focus?.side === side}
            {#if own}
              {@render branchMoves()}
            {:else}
              <Ribbon {review} {moves} {through} {current} {shownIndex} onstep={step} onpick={(ply) => pick(ply, review.moments.some((m) => m.ply === ply))} />
              {@render pair()}
            {/if}
            <div class="summary">
              <button type="button" class="tool caption" aria-expanded="false" bind:this={caption} onclick={read}>
                <span class:warning={!!warning}>
                  {openNote}
                </span>
                <Icon name="right" size={16} />
              </button>
              {#if shortcut}
                {@render whyFirstButton()}
              {:else if own && compareAt}
                <button type="button" class="tool compare" onclick={compareReplies}>Compare {compareAt === 3 ? path.moves[2]?.san : 'replies'}</button>
              {:else if own}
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
          <div class="ask-panel" onfocusin={() => { playing = false; opponent.stop(); }} bind:this={ask} class:answered={coach.entries.length !== 0 || !api.coachReady}>
            {@render conversation()}
          </div>
        {/if}
      </div>
    </div>
    <!-- After the board, which says the move first. -->
    <p class="visually-hidden" role="status">{spoken}</p>
  </section>
{/if}

<style>
  .sample-card { padding: 12px; border: 1px solid var(--line); border-radius: 14px; background: var(--panel); }
  .sample-card::backdrop { background: rgb(0 0 0 / 45%); }
  .sample-card img { display: block; width: min(420px, 100vw - 64px, 80dvh - 100px); margin: auto; border-radius: 6px; }
  .sample-card form { display: flex; justify-content: space-between; align-items: center; gap: 12px; margin: 12px 0 0; }
  .sample-card a { display: flex; align-items: center; padding: 0 14px; background: var(--primary); color: var(--primary-text); border-radius: 8px; text-decoration: none; }
  .sample-card :is(a, button) { min-height: 44px; font-weight: 600; }
  .folio {
    --edge: clamp(12px, 5vw - 42px, 20px); --head: 54px; --bar: 42px; --foot: 50px;
    --viewport: var(--usable-height);
    --board-max: clamp(300px, min(calc(var(--viewport) - 200px), calc(var(--usable-width) - 532px), calc(66vw - 190px)), 760px);
    height: var(--viewport); letter-spacing: -.025em; font-size: 16px; font-weight: 460;
  }
  .mast, .mast a, .title, .title > span, nav, .tool, .transport, .subject, .subject div, .point, .actions, .actions button {
    display: flex; align-items: center;
  }
  a, .tool { color: var(--text); text-decoration: none; background: none; padding: 0; gap: 6px; font-weight: 585; }
  a:hover { text-decoration: underline; text-underline-offset: 3px; }
  .tool { justify-content: center; border-radius: 5px; }
  .tool:focus-visible, .choice:focus-visible, .actions button:focus-visible { outline-offset: -2px; }
  .tool:hover:not(:disabled) { background: var(--inset); }
  .mast { height: var(--head); border-bottom: 1px solid var(--text); padding-inline: var(--edge) 8px; font-size: 14px; gap: 16px; }
  .mast a { min-height: 44px; }
  .mast .logo { font-size: 20px; font-weight: 790; letter-spacing: -.06em; margin-right: clamp(6px, 2vw, 30px); gap: 9px; }
  .logo span { width: 32px; height: 32px; }
  .title { min-width: 0; margin-right: auto; flex-direction: column; align-items: flex-start; gap: 1px; }
  .title :is(h1, span) { max-width: 100%; white-space: nowrap; text-overflow: ellipsis; overflow: hidden; }
  .title > span { color: var(--muted); }
  .title > span:not(.compact-turn) { display: block; color: var(--muted); font-size: 12.5px; line-height: 1.2; }
  h1 { font-size: 17px; line-height: 1.15; margin: 0; letter-spacing: -.035em; font-weight: 740; }
  .mast h1 { font-size: 16px; font-weight: 720; }
  .mast .title { margin: 0; }
  .state { color: var(--muted); font-size: 13px; }
  .tools { margin-left: auto; }
  .tools a { width: var(--tap); justify-content: center; border-radius: 8px; }
  .tools a:hover { background: var(--inset); }
  .mast :global(.menu-button .secondary) { display: flex; justify-content: center; align-items: center; border: 0; font-size: 0; padding: 0; height: 44px; width: 44px; }
  .mast :global(.menu-button .secondary)::before { content: ''; width: 3.5px; height: 3.5px; background: currentColor; border-radius: 50%; box-shadow: -7px 0, 7px 0; }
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
  .warning { color: var(--danger); font-weight: 580; }
  .diagram :global(.board) { border-radius: 0; }
  .diagram :global(.under) { position: absolute; top: 100%; width: 100%; margin: 0; padding: 0; min-height: 0; z-index: 5; pointer-events: none; }
  .diagram :global(.legend), .diagram :global(.board-status) { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  .diagram :global(.keys) { background: var(--bg); padding: 4px; min-height: var(--bar); width: 100%; text-align: center; }
  .diagram :global(.board:focus-visible) { outline-offset: -3px; }
  .transport { border-top: 1px solid var(--text); font-size: 14px; }
  .transport .tool { min-width: 40px; height: 40px; }
  .stepper { margin: auto; display: flex; align-items: center; }
  .stepper :global(.step) { border: 0; padding: 0; height: 40px; width: 44px; }
  .stepper :global(.step:hover) { background: var(--inset); }
  /* The board's column has no room for the words. The arrow and the button's title say what it found. */
  .transport :global(.threat-button) { display: flex; align-items: center; justify-content: center; min-width: 40px; height: 40px; padding: 0 6px; border: 0; }
  .transport :global(.threat-button:not([aria-pressed='true'])) { background: none; }
  .transport :global(.threat-button .t-icon) { display: block; }
  .transport :global(.threat-button :is(.words-long, .words-short)) { display: none; }
  .when { font-size: 13px; padding-inline: 6px; }
  .when[aria-pressed=false] { color: var(--muted); font-weight: 460; }
  .when + .when { border-left: 1px solid var(--line); border-radius: 0; }
  .verdict { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; flex-wrap: wrap; font-weight: 600; }
  /* WebKit rounds the width of a scrolling region to a whole pixel.
     Fit each complete row inside the analysis column on fractional grids. */
  .desktop { container: commentary / size; width: round(down, 100%, 1px); }
  .commentary { display: flex; flex-direction: column; min-height: 0; min-width: 0; }
  .subject { height: var(--bar); border-bottom: 2px solid var(--text); flex: none; gap: 14px; }
  .subject span { color: var(--muted); font: 13px var(--mono); }
  h2 { font-size: 18px; margin: 0; font-weight: 725; }
  .subject div { margin-left: auto; }
  .subject button { width: 40px; height: 38px; }
  .detail { min-height: 0; flex: 1; overflow-y: auto; overscroll-behavior: contain; scrollbar-width: thin; }
  .detail:focus-visible { outline: none; }
  p { margin: 0; line-height: 1.4; overflow-wrap: anywhere; }
  .point { gap: 9px; min-height: 54px; padding-top: 6px; line-height: 1.1; }
  .game-move { color: var(--played-ink); }
  .point > :last-child { margin-left: auto; font-size: 17px; letter-spacing: -.035em; text-align: right; min-width: 0; }
  .point .tool { font-variant-numeric: proportional-nums; color: inherit; font-size: clamp(23px, 2.25vw, 30px); letter-spacing: -.055em; font-weight: 760; white-space: nowrap; }
  .point .tool, .point small { align-self: baseline; }
  .point .tool { min-height: 42px; }
  .point small { font-size: 13px; font-weight: 600; }
  .words p { font-size: 15.75px; line-height: 1.32; font-weight: 475; text-wrap: pretty; }
  .words strong { font-weight: 680; }
  .point + p { padding-bottom: 18px; }
  /* Belongs to the reason above it, not to the move below. */
  .words p.habit { margin-top: -6px; padding-bottom: 16px; }
  .trap { min-height: 40px; margin-block: 8px 16px; }
  .desktop .trap { margin-top: -6px; }
  @media (pointer: coarse) { .trap { min-height: 44px; } }
  .coach-words:has(:global(p)) { margin-top: -8px; padding-bottom: 14px; }
  .coach-words :global(p) { margin: 0; }
  .point.best { color: var(--accent); border-top: 1px solid var(--line); }
  .compare { justify-content: start; height: 44px; width: 100%; border-top: 1px solid var(--line); border-radius: 0; font-size: 15px; gap: 10px; }
  .compare :global(svg:last-child) { margin-left: auto; }
  .readings { color: var(--muted); font-size: 14px; padding-block: 24px 12px; }
  .start button { min-height: 44px; }
  .reflection button { display: block; width: 100%; min-height: 44px; margin-bottom: 8px; text-align: left; }
  details { border-top: 1px solid var(--line); }
  details summary { padding-block: 10px; cursor: pointer; font-weight: 620; }
  .actions { min-height: 58px; flex: none; gap: 12px; }
  .waiting .actions { align-items: flex-end; padding-bottom: 8px; }
  .actions button { flex: 1; gap: 7px; justify-content: center; min-height: 41px; font-size: 14px; white-space: nowrap; padding: 5px; }
  .light { background: var(--inset); color: var(--text); }
  .invitation { flex: 1; display: flex; flex-direction: column; justify-content: start; }
  .lead { display: flex; align-items: center; justify-content: center; gap: 12px; min-height: 48px; font-size: 15px; color: var(--muted); border-bottom: 1px solid var(--line); }
  .lead span:last-of-type { background: var(--inset); color: var(--text); font-weight: 650; padding: 3px 6px; border-radius: 5px; }
  .prompt { padding-block: 22px; }
  .prompt strong { font-size: 21px; letter-spacing: -.04em; font-weight: 700; }
  .prompt p { font-size: 16px; margin: 5px 0 0; letter-spacing: -.02em; }
  .actions .auto { flex: 1.65; }
  .auto i { display: flex; flex: none; width: 32px; height: 20px; align-items: center; padding: 2px; border-radius: 16px; background: var(--muted); }
  .auto i::before { content: ''; height: 16px; width: 16px; border-radius: 50%; background: var(--bg); }
  .auto[aria-checked="true"] i { background: var(--primary-text); justify-content: end; }
  .auto[aria-checked="true"] i::before { background: var(--primary); }
  .replies { padding-top: 4px; }
  .replies button { padding: 0 6px; gap: 10px; height: 46px; width: 100%; border-radius: 0; border-top: 1px solid var(--line); font-size: 18px; font-weight: 710; letter-spacing: -.035em; }
  .replies button:last-child { border-bottom: 1px solid var(--line); }
  .replies i { width: 9px; height: 9px; background: var(--arrow-reply); }
  .replies .check { background: var(--arrow-alt); }
  .replies span { font-size: 14px; font-weight: 510; margin-left: auto; color: var(--muted); letter-spacing: -.015em; }
  .replay button { font-size: 16px; gap: 7px; white-space: nowrap; }
  .replay b { min-width: 30%; text-align: left; }
  .replay i { height: 1px; width: 7%; background: var(--muted); }
  .replay :global(svg) { flex: none; }
  .replay [aria-current] { background: var(--inset); }
  @media (max-width: 365px) {
    .replay button { font-size: 14px; padding: 0 3px; gap: 5px; }
    .replay span { font-size: 13px; }
  }
  .branch-note { margin-block: 12px; }
  .branch-note + p { margin-block: 8px; }
  .own .detail p { margin-block: 8px; }
  .ask-panel { display: flex; border-top: 1px solid var(--text); min-height: var(--foot); max-height: 54%; }
  .ask-panel :global(.coach) { min-height: 0; width: 100%; display: flex; border: 0; box-shadow: none; background: none; padding: 8px 0 0; gap: 6px; }
  .ask-panel :global(.coach header.idle), .ask-panel :global(.coach .long) { display: none; }
  .ask-panel :global(.coach .short) { display: inline; }
  .ask-panel :global(form) { flex-wrap: nowrap; gap: 8px; }
  .ask-panel :global(.thumb-row) { min-width: 0; }
  .ask-panel :global(form input), .ask-panel :global(button[type=submit]) { font-size: 14px; min-height: 38px; padding: 6px 10px; }
  .ask-panel :global(form input) { background: transparent; }
  .ask-panel:not(.answered) { height: var(--foot); }
  .ask-panel:not(.answered) :global(.coach) { gap: 0; }
  .ask-panel:has(:global(.chars-left:not([hidden]))) { height: auto; }
  .ask-panel :global(form input::placeholder) { color: var(--muted); }
  .ask-panel :global(button[type=submit]) { white-space: nowrap; background: var(--inset); color: var(--text); font-weight: 650; }
  .ask-panel :global(button[type=submit]::after) { content: ' ↵'; }
  .ask-panel :global(.log) { max-height: 230px; }
  @container commentary (max-height: 720px) {
    .words p { font-size: 15px; line-height: 1.29; }
    .point { min-height: 40px; padding: 0; }
    .compare { height: 40px; }
    .point .tool { font-size: 23px; min-height: 40px; }
    .point small { font-size: 12px; }
    .point > :last-child { font-size: 15px; }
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
    .point > :last-child { font-size: 14px; }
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
      display: flex; flex-direction: column; min-height: 505px; font-size: 15.5px;
    }
    .mast { height: var(--head); flex: none; padding-inline: 6px; border-bottom: 0; box-shadow: inset 0 -1px var(--line); font-size: 15px; display: grid; grid-template-columns: 79px minmax(0, 1fr) 79px; gap: 0; }
    .mast .title { flex-direction: column; align-items: center; gap: 1px; border-left: 0; padding: 0; position: relative; }
    .mast .title h1 { font-weight: 755; font-size: calc(16.5px + var(--room) * .021); line-height: 1.1; max-width: 100%; }
    .mast .title :is(span, .saved) { font-size: calc(12px + var(--room) * .011); line-height: 1.1; }
    .mast .saved { color: var(--accent); text-decoration: underline; text-underline-offset: 2px; font-weight: 510; }
    .mast .saved::before { content: ''; position: absolute; inset: 50% 0 auto; transform: translateY(-50%); height: 44px; }
    .mast :global(.menu-button) { justify-self: end; }
    .mast a, .mast > button { gap: 3px; justify-content: start; min-height: 44px; font-weight: 555; }
    .mast .tool { padding: 0; }
    .desk { display: flex; flex-direction: column; gap: 0; flex: 1; min-height: 0; padding: 0; width: min(100%, 552px); }
    .centre { display: flex; flex-direction: column; flex: none; align-self: stretch; }
    .diagram { flex: none; }
    .diagram :global(.under) { height: 1px; overflow: hidden; clip-path: inset(50%); }
    .commentary { flex: 1; }
    .actions { min-height: var(--foot); gap: 8px; padding: 0 8px 3px; }
    .actions :is(button, a) { height: max(44px, calc(var(--foot) - 9px)); max-height: 50px; border-radius: 13px; padding: 0; font-size: 16px; font-weight: 660; }
    .actions a { flex: 1; display: flex; align-items: center; justify-content: center; text-align: center; }
    .actions:has(.moments) .ask { flex: 1.6; }
    .actions .moments { display: flex; align-items: center; justify-content: space-between; flex: 2.55; background: var(--inset); border-radius: 13px; }
    .moments span { flex: 1; text-align: center; font-size: 11.5px; line-height: 1.1; }
    .moments b { display: block; font-weight: 665; font-size: 15px; white-space: nowrap; }
    .actions .jump { flex: 0 0 44px; background: none; }
    .actions .moments + .primary { flex: 1.95; }
    .actions button:disabled { opacity: 1; }
    .actions button:disabled :global(svg) { opacity: .38; }
    .actions .primary { flex: 1.75; }
    .pair { display: grid; grid-template-columns: 1fr 1fr; height: var(--pair); flex: none; margin-inline: 10px; padding-block: calc(4px + var(--room) * .06); border-block: 1px solid var(--line); }
    .pair.single { grid-template-columns: 1fr; }
    .choice { min-width: 0; text-align: left; border-radius: 0; background: none; padding: 0 0 0 8px; color: var(--text); line-height: 1.05; }
    .name { display: flex; gap: 6px; align-items: baseline; white-space: nowrap; }
    .name span { font-size: calc(11.5px + var(--room) * .004); font-weight: 590; }
    .choice strong { display: block; font-variant-numeric: proportional-nums; font-size: calc(22px + var(--room) * .04); font-weight: 785; letter-spacing: -.052em; white-space: nowrap; }
    .choice strong.long { font-size: 17px; }
    .choice .name:has(.long) { gap: 4px; }
    .pair { container: reading-label / inline-size; }
    .choice small { display: block; font: 500 min(2.7cqw, 11px)/1.2 var(--mono); text-transform: uppercase; letter-spacing: .04em; margin: calc(2px + var(--room) * .024) 0 1px; }
    .choice small span + span { display: none; }
    @container reading-label (max-width: 346px) {
      .choice small { font-size: 10px; }
      .choice small span:first-child { display: none; }
      .choice small span + span { display: inline; }
    }
    .choice b { font-weight: 510; font-size: calc(20px + var(--room) * .039); letter-spacing: -.03em; }
    .choice b.mate { font-size: 16px; }
    .choice.best { padding-left: 19px; border-left: 1px solid var(--line); }
    .choice.best .name { color: var(--accent); }
    .choice:hover, .caption:hover { background: color-mix(in srgb, var(--inset) 45%, transparent); }
    .summary { display: flex; align-items: center; flex: 1; min-height: var(--summary); container: annotation / inline-size; }
    .caption { text-align: left; align-items: center; padding-inline: var(--edge) 9px; flex: 1; align-self: stretch; min-width: 0; font-size: calc(15px + var(--room) * .014); font-weight: 510; letter-spacing: -.024em; line-height: 1.235; gap: 4px; }
    .caption span { flex: 1; overflow: hidden; display: -webkit-box; line-clamp: 2; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
    .caption :global(svg) { color: var(--muted); }
    .summary .compare {
      width: auto; padding: 0 var(--edge) 0 12px; border: 0; border-left: 1px solid var(--line);
      font-size: 14px; font-weight: 650; color: var(--accent); text-decoration: underline; text-underline-offset: 3px;
    }
    .summary .compare :global(svg) { display: none; }
    @container annotation (max-width: 374px) {
      .summary .compare { padding-inline: 10px; }
    }
    .start { display: flex; align-items: center; min-height: var(--pair); padding-inline: var(--edge); border-block: 1px solid var(--line); }
    .detail { padding: 0 var(--edge); }
    .replies { margin-inline: var(--edge); }
    .full .replies { margin-inline: 0; }
    .branch-note { margin-block: 8px 0; line-height: 1.3; }

    .full {
      --head: 44px; --foot: 53px;
      /* Keep 142px for reading, then grow the board to 44px squares before giving the note more room. */
      --board-max: min(var(--usable-width), 500px, max(198px, min(352px, var(--viewport) - 283px), var(--viewport) - 363px));
    }
    .full:not(.waiting) .mast, .question .mast { padding-left: 14px; display: flex; gap: 9px; }
    .full .mast h1, .question .mast h1 { font-size: 17px; }
    .full .change { margin-left: auto; font-size: 14px; white-space: nowrap; font-weight: 620; }
    .full .mast .done { margin-left: auto; }
    .full .mast .change + .done { margin-left: 0; }
    .mast .done { padding: 0 9px; font-weight: 665; }
    .full .detail { container: reading / size; border-top: 1px solid var(--text); padding-top: 8px; mask-image: linear-gradient(black calc(100% - 8px), transparent); }
    @container reading (max-height: 270px) {
      .paired { min-height: calc(100% - 54px); }
      .compare { border: 0; padding-right: 12px; height: auto; min-height: 44px; text-align: left; }
      .compare :global(svg:first-child) { display: none; }
    }
    .full .detail > :last-child { margin-bottom: 12px; }
    .full .actions { border-top: 1px solid var(--line); }
    .turn-bar { display: flex; gap: 10px; align-items: center; justify-content: space-between; height: 44px; padding-inline: var(--edge); font-size: 13px; }
    .turn-bar button { min-height: 44px; min-width: 44px; color: var(--muted); }
    .point { min-height: 42px; padding: 0; }
    .point .tool { font-size: 21px; min-height: 44px; }
    .readings { padding-top: 12px; }
    .point + p, .words > p:first-child { padding-bottom: 12px; }
    .words p { font-size: 15px; }
    @media (max-height: 700px) {
      .full .detail { padding-top: 0; }
    }
    @container reading (max-height: 198px) {
      .words > p:first-child, .words .point + p { padding-bottom: 0; font-size: 14px; line-height: 1.15; }
      .words p.habit { margin-top: 5px; padding-bottom: 6px; font-size: 14px; line-height: 1.2; }
    }
    p { line-height: 1.32; }
    .ready .lead { border-top: 1px solid var(--line); }
    .prompt { display: flex; flex-direction: column; justify-content: center; flex: 1; padding: 0 var(--edge); }
    .prompt strong { font-size: clamp(17px, 4.85vw, 21px); line-height: 1.14; }
    .prompt p { margin-top: 4px; line-height: 1.2; font-size: clamp(14px, 4.1vw, 17px); }
    .own .actions .auto { flex: 1.74; gap: 6px; }
    .own .actions .auto i { width: clamp(27px, 8.1vw, 32px); }
    .small .lead { gap: 8px; font-size: 14px; }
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
      --top: max(var(--offset), var(--safe-top));
      --bottom: min(100dvh - var(--safe-bottom), var(--offset) + var(--visual-height, 100dvh));
      --viewport: calc(var(--bottom) - var(--top));
      inset: var(--top) var(--safe-right) auto var(--safe-left);
      position: fixed; min-height: 0; background: var(--bg); z-index: 6;
    }
    .question:has(.answered) { --board-max: min(95vw, 374px, max(100px, calc(var(--viewport) - 260px))); }
    /* Keep the same line box before the count appears, so the input and
       Ask stay under the player’s thumb as they type or erase a character. */
    .question .ask-panel :global(.chars-left[hidden]) { display: block; visibility: hidden; }
    .question .mast .state { white-space: nowrap; }
    .question .mast .tool { width: 44px; flex: none; margin-left: auto; justify-content: center; }
    .question .ask-panel { height: auto; flex: 1; max-height: none; min-height: 0; padding-inline: 8px; border: 0; }
    .ask-panel :global(.coach) { padding: 8px 0; max-height: none; justify-content: end; }
    .ask-panel :global(.thumb-row) { flex: none; }
    .ask-panel :global(form input), .ask-panel :global(button[type=submit]) { min-height: 44px; font-size: 16px; border-radius: 12px; }
    .ask-panel :global(form input) { border-color: var(--text); }
    .ask-panel :global(button[type=submit]) { color: var(--primary-text); background: var(--primary); }
    .ask-panel :global(button[type=submit]::after) { display: none; }
    .ask-panel :global(.log) { max-height: none; }
    .ask-panel :global(.log-actions), .ask-panel :global(.read-all) { display: none; }
  }
  /* One short header replaces both player strips. */
  .small:not(.question) { --bar: 0px; --pair: 50px; min-height: 437px; }
  .small .title .compact-turn { max-width: 100%; white-space: nowrap; }
  .small .compact-turn span { flex: 0 1 auto; display: block; overflow: hidden; text-overflow: ellipsis; }
  .small .choice strong { font-size: 19px; margin-bottom: 2px; }
  .small .choice strong.long { font-size: 15px; }
  .small .choice b { font-size: 15px; font-weight: 590; }
  .small .choice small { display: inline; margin: 0 0 0 3px; font: inherit; font-size: 12px; text-transform: none; color: var(--muted); letter-spacing: -.015em; }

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
    .question .mast { padding: 0 3px; }
    .question .ask-panel { padding: 0; }
    .mast .state { display: none; }
    .choice strong { font-size: clamp(19px, 2.7vw, 24px); }
    .choice strong.long { font-size: 16px; }
    .caption { overflow: auto; font-size: clamp(15px, 2.2vw, 18px); }
    .caption span { -webkit-line-clamp: 3; line-clamp: 3; }
    .actions { padding-inline: 0; }
    .actions :is(button, a) { flex-basis: 44px; font-size: 15px; }
    .actions .primary { flex-basis: 100px; }
    @media (max-height: 318px) {
      .caption span { line-clamp: 2; -webkit-line-clamp: 2; }
      .caption { font-size: 15px; }
    }
  }
  @media (max-width: 420px) and (min-height: 820px) {
    .caption span { line-clamp: 3; -webkit-line-clamp: 3; }
  }
  @media (max-width: 360px) {
    .choice { padding-left: 6px; }
    .choice.best { padding-left: 10px; }
    .choice strong { font-size: 20px; }
    .choice strong.long { font-size: 16px; }
    .caption { font-size: 14px; }
    .mast .title h1 { font-size: 15px; }
    .full .mast .state { display: none; }
    .actions :is(button, a) { font-size: 14px; }
    .actions .moments { flex: 0 0 136px; }
    .moments span { font-size: 10px; }
    .moments b { font-size: 13px; }
    .name span { font-size: 10.75px; }
  }

  /* With large text (lib/large-text.ts) the board comes first and the words follow whole, on a page that
     scrolls. Nothing here has a height of its own but the board, and the buttons stay at the foot. */
  :global(html.page-scrolls) .folio:not(.question) {
    height: auto; min-height: var(--viewport); --pair: auto;
    --board-max: min(var(--usable-width), 500px, calc(var(--viewport) - 1rem));
    .mast { height: auto; min-height: var(--head); display: flex; gap: 8px; }
    .mast .title { flex: 1; margin: 0; }
    .mast .state { display: none; }
    .mast h1 { white-space: normal; }
    .mast .title :is(h1, span) { white-space: normal; text-align: center; }
    .commentary { flex: 1 0 auto; }
    .pair { height: auto; grid-template-columns: 1fr; padding-block: 0; }
    .choice { padding: 8px; }
    .choice.best { padding-left: 8px; border-left: 0; border-top: 1px solid var(--line); }
    .choice small { font-size: 12px; margin-block: 4px; }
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
