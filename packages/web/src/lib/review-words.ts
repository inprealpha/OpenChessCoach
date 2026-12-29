// Write about this move on this board. The game's eventual opening is unknown
// at an earlier position. No game id, result, player profile or search is needed.
import type { GradedMove } from '@chess-coach/shared/analysis';
import { INITIAL_FEN, legalMoves, otherSide, outcomeOfLine, piecesOf, playLine, playUci, positionKey, SIDE_NAMES, turnOf, type PlayedMove, type Side } from '@chess-coach/shared/chess';
import { isSoundGrade } from '@chess-coach/shared/grader';
import { soundButLoses } from '@chess-coach/shared/material-down';
import { repliesTo } from '@chess-coach/shared/second-chance-why';
import { whyRight } from '../score/reasons.ts';
import { moveTrace } from './move-trace.ts';
import { toYou } from './to-you.ts';
import notes from './opening-notes.json' with { type: 'json' };
import plans from './opening-plans.json' with { type: 'json' };

// Only replay the small group ending in this move, once per shared client.
const groups = new Map<string, Map<string, string>>();
const key = (m: PlayedMove) => positionKey(m.fenBefore) + ' ' + m.uci;

/** Use the position before the move. Two captures can produce the same board
 * and have taken different pieces. Transpositions to the same decision count. */
export function openingNote(history: readonly PlayedMove[], ply: number): string | undefined {
  const move = history[ply - 1];
  if (!move || ply > 24 || history[0]?.fenBefore !== INITIAL_FEN) return;
  let book = groups.get(move.uci);
  if (!book) {
    book = new Map();
    for (const n of notes) {
      if (!n.moves.endsWith(move.uci)) continue;
      book.set(key(playLine(INITIAL_FEN, n.moves.split(' ')).at(-1)!), n.text);
    }
    groups.set(move.uci, book);
  }
  const id = key(move);
  if (history.slice(0, ply - 1).some(other => key(other) === id)) return;
  return book.get(id);
}

const noteOf = new Map(notes.map((n) => [n.moves, n.text]));
/** The games behind the plans were sorted by the last note in their first ten half-moves. */
const SETTLED = 10;
/** For so many half-moves after that a plan may still be said. */
const PLAN_TURNS = 5;
const ROLES: Partial<Record<string, string>> = { N: 'knight', B: 'bishop', R: 'rook', Q: 'queen', K: 'king' };
interface Plan {
  moves: string;
  side: string;
  steps: string[];
  text: string;
  /** What `text` speaks of, as a FEN writes it: "Pd4" is White's pawn on d4, "Pd" one on the d-file, "n" any knight of Black's. */
  needs?: string[];
}
/** Whether a move in `fen` makes a plan's step, such as "Nd7". */
const makes = (step: string, fen: string, { uci }: Pick<PlayedMove, 'uci'>) => uci.slice(2, 4) === step.slice(-2) && piecesOf(fen).find((p) => p.square === uci.slice(0, 2))?.role === (ROLES[step[0]!] ?? 'pawn');

/** The plan for the last note of the opening, told at `ply`, unless one of its steps was made in the first `now` moves. */
function planAt(history: readonly PlayedMove[], ply: number, side: Side, now: number): Plan | undefined {
  const note = ply <= SETTLED && openingNote(history, ply);
  if (!note) return;
  for (let later = ply + 1; later <= Math.min(SETTLED, history.length); later++) if (openingNote(history, later)) return;
  const plan = (plans as Plan[]).find((p) => p.side === side && noteOf.get(p.moves) === note);
  if (!plan) return;
  // Made and gone counts too: a pawn that went to d4 and was traded there can't go again.
  if (plan.steps.some((step) => history.slice(0, now).some((m) => turnOf(m.fenBefore) === side && makes(step, m.fenBefore, m)))) return;
  const pieces = piecesOf(history[now - 1]!.fenAfter);
  const there = (piece: string) => pieces.some((p) => p.color === (piece[0]! < 'a' ? 'white' : 'black') && p.role === (ROLES[piece[0]!.toUpperCase()] ?? 'pawn') && p.square.includes(piece.slice(1)));
  return (plan.needs ?? []).every(there) ? plan : undefined;
}

/**
 * What strong players often do next with this side, counted in real games (docs/research/opening-plans.md).
 * Only at the last note of the opening: after an earlier one the game went another way, where the step
 * may not fit. Nothing once one of the steps was made.
 */
export const openingPlan = (history: readonly PlayedMove[], ply: number, side: Side): string | undefined => planAt(history, ply, side, ply)?.text;

/**
 * The same for a game that is being played, at the Player's first turns once it is settled which opening it is, with the
 * moves that would make a step of it now. In 6,266 real games 3 in 10 plans had only a step that was a Mistake at that
 * moment, so the plan is said once one of `now` is sound, and not before.
 */
export function planToPlay(history: readonly PlayedMove[], side: Side): { text: string; now: string[] } | undefined {
  const fen = history.at(-1)?.fenAfter;
  if (!fen || turnOf(fen) !== side || history.length < SETTLED || history.length > SETTLED + PLAN_TURNS) return;
  for (let ply = SETTLED; ply > 0; ply--) {
    const plan = planAt(history, ply, side, history.length);
    const now = plan && legalMoves(fen).filter((uci) => plan.steps.some((step) => makes(step, fen, { uci })));
    if (now?.length) return { text: plan!.text, now };
  }
}

/** If a natural recapture allows immediate mate on that very square, prove it
 * by playing both captures. This is one possibility, never a forced sequence.
 * The played move and both replies must survive repetition and draw checks. */
export function recaptureMate(history: readonly PlayedMove[], ply: number) {
  const move = history[ply - 1];
  if (!move || !move.san.includes('x') || move.san.endsWith('#')) return;
  const square = move.uci.slice(2, 4);
  const replies = (fen: string) => legalMoves(fen).filter(m => m.slice(2, 4) === square);
  for (const uci of replies(move.fenAfter)) {
    const take = playUci(move.fenAfter, uci);
    if (!take?.san.includes('x') || take.san.endsWith('#')) continue;
    for (const answer of replies(take.fenAfter)) {
      const mate = playUci(take.fenAfter, answer);
      if (!mate?.san.endsWith('#')) continue;
      const prefix = history.slice(0, ply);
      const start = prefix[0]!.fenBefore;
      if (outcomeOfLine(start, prefix) || outcomeOfLine(start, [...prefix, take])) continue;
      const side = turnOf(move.fenBefore);
      return {
        take, mate,
        text: `If ${SIDE_NAMES[otherSide(side)]} takes back with ${take.san}, ${SIDE_NAMES[side]} has checkmate with ${mate.san}.`,
      };
    }
  }
}

/** Show the actual finish before talking about a piece en prise. A score
 * alone cannot establish which replies are forced or whether a repetition
 * ends the line. Check the position before naming any continuation. */
export function shortMate(history: readonly PlayedMove[], ply: number, m: GradedMove, observed?: string): string | undefined {
  const mate = m.playedScore?.mate;
  if (!mate || Math.abs(mate) > 2) return;
  const reply = observed ?? m.candidates.find(c => c.uci === m.uci && c.pv[0] === m.uci)?.pv[1];
  if (mate === -1) {
    const replies = legalMoves(m.fenAfter);
    if (reply) replies.unshift(reply);
    for (const uci of replies) {
      const finish = playUci(m.fenAfter, uci);
      if (!finish?.san.endsWith('#')) continue;
      const forced = legalMoves(m.fenBefore).length === 1 ? `${m.san} is the only legal move. ` : '';
      return `${forced}${SIDE_NAMES[otherSide(m.side)]} has checkmate with ${finish.san}.`;
    }
    return;
  }
  // A check now, or a check the other side can give next, with only one escape.
  const check = mate === 2 ? m : mate === -2 && reply ? playUci(m.fenAfter, reply) : undefined;
  if (!check?.san.endsWith('+')) return;
  const replies = legalMoves(check.fenAfter);
  if (replies.length !== 1) return;
  const escape = playUci(check.fenAfter, replies[0]!)!;
  const past = history.slice(0, ply);
  const start = past[0]!.fenBefore;
  if (check !== m) {
    past.push(check);
    if (outcomeOfLine(start, past)) return;
  }
  if (outcomeOfLine(start, [...past, escape])) return;
  for (const uci of legalMoves(escape.fenAfter)) {
    const finish = playUci(escape.fenAfter, uci);
    if (finish?.san.endsWith('#')) {
      return `Only ${escape.san} answers ${check.san}. Then ${finish.san} is checkmate.`;
    }
  }
}

/** The search of the next position may prefer another reply. Where the one that was played takes the piece, and the Player can't take back, the piece is gone all the same. */
function losesToReply(m: GradedMove, reply: PlayedMove | undefined): string | undefined {
  const line = m.candidates.find((c) => c.uci === m.uci)?.pv.slice(1) ?? [];
  if (!reply?.san.includes('x') || reply.uci !== line[0]) return;
  const takesBack = legalMoves(reply.fenAfter).some((uci) => uci.slice(2, 4) === reply.uci.slice(2, 4));
  return takesBack ? undefined : soundButLoses(m, line);
}

/** A short observation for an ordinary move, visible with the resulting position.
 * Never let an unrelated attack become an explanation of a mistake. */
export function boardNote(history: readonly GradedMove[], ply: number, side?: Side | null): string | undefined {
  const m = history[ply - 1];
  if (!m || !isSoundGrade(m.grade)) return;
  if (ply === history.length && outcomeOfLine(history[0]!.fenBefore, history)) return;
  const finish = shortMate(history, ply, m);
  // The Opening's notes stay as they are: they are about the Opening.
  const say = (words: string | undefined) => words && toYou(words, side);
  if (finish || m.playedScore?.mate === -1) return say(finish);
  const loses = m.side === side && (soundButLoses(m, repliesTo(history, ply)) ?? losesToReply(m, history[ply]));
  if (loses) return say(loses);
  const opening = openingNote(history, ply);
  if (opening) return [opening, side && openingPlan(history, ply, side)].filter(Boolean).join(' ');
  return say(recaptureMate(history, ply)?.text ?? (m.san.includes('x') ? captureNote(history, ply) : undefined) ?? moveTrace(m, history[ply - 2])?.text);
}

/** What a move that takes something took. The line after it doesn't count what the other side has just taken, so then nobody "wins" anything. */
function captureNote(history: readonly GradedMove[], ply: number): string | undefined {
  const m = history[ply - 1]!, prior = history[ply - 2];
  const square = m.uci.slice(2, 4);
  const on = (fen: string) => piecesOf(fen).find((p) => p.square === square);
  const lost = prior?.uci.slice(2, 4) === square && on(prior.fenBefore);
  if (lost) return `${m.san} takes the ${on(m.fenBefore)!.role} that took ${SIDE_NAMES[lost.color]}’s ${lost.role}.`;
  const line = m.candidates.find((c) => c.uci === m.uci)?.pv.slice(1) ?? history[ply]?.candidates[0]?.pv ?? [];
  const said = whyRight(m.fenBefore, m.uci, line, m.playedScore).why.filter((s) => !prior?.san.includes('x') || !s.includes(' wins ')).join(' ');
  // The line is the Engine's: what it takes back, the game may have left.
  return (history[ply]?.uci === line[0] ? said : said.replace(/ takes back the /, ' can take back the ')) || undefined;
}
