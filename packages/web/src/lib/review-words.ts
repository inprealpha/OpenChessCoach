// Write about this move on this board. The game's eventual opening is unknown
// at an earlier position. No game id, result, player profile or search is needed.
import type { GradedMove } from '@chess-coach/shared/analysis';
import { INITIAL_FEN, legalMoves, otherSide, outcomeOfLine, playLine, playUci, positionKey, SIDE_NAMES, type PlayedMove } from '@chess-coach/shared/chess';
import { blockAndTrade, moveWithTempo } from '@chess-coach/shared/coach/review-idea';
import { gradeMove, isBadGrade, isSoundGrade } from '@chess-coach/shared/grader';
import { moveTrace } from './move-trace.ts';
import notes from './opening-notes.json' with { type: 'json' };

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

/** If a natural recapture allows immediate mate on that very square, prove it
 * by playing both captures. This is one possibility, never a forced sequence.
 * The played move and both replies must survive repetition and draw checks. */
export function recaptureMate(history: readonly GradedMove[], ply: number) {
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
      return {
        take, mate,
        text: `If ${SIDE_NAMES[otherSide(move.side)]} takes back with ${take.san}, ${SIDE_NAMES[move.side]} has checkmate with ${mate.san}.`,
      };
    }
  }
}

/** A short observation for an ordinary move, visible with the resulting position.
 * Never let an unrelated attack become an explanation of a mistake. */
export function boardNote(history: readonly GradedMove[], ply: number): string | undefined {
  const m = history[ply - 1];
  if (!m || !isSoundGrade(m.grade)) return;
  if (ply === history.length && outcomeOfLine(history[0]!.fenBefore, history)) return;
  // Even the best move can leave mate in one. Prefer the Engine's reply,
  // but verify mate on this board without looking ahead in the game.
  if (m.playedScore?.mate === -1) {
    const reply = m.candidates.find(c => c.uci === m.uci && c.pv[0] === m.uci)?.pv[1];
    const replies = legalMoves(m.fenAfter);
    if (reply) replies.unshift(reply);
    for (const uci of replies) {
      const mate = playUci(m.fenAfter, uci);
      if (!mate?.san.endsWith('#')) continue;
      const forced = legalMoves(m.fenBefore).length === 1 ? `${m.san} is the only legal move. ` : '';
      return `${forced}${SIDE_NAMES[otherSide(m.side)]} has checkmate with ${mate.san}.`;
    }
    return;
  }
  const opening = openingNote(history, ply);
  if (opening) return opening;
  return recaptureMate(history, ply)?.text ?? moveTrace(m, history[ply - 2])?.text;
}

/** When there is a real choice, invite a comparison in place of reciting a grade. */
export function comparePrompt(move: GradedMove): string {
  const other = move.candidates.find(c => c.uci !== move.uci);
  if (other) return `What changes if ${SIDE_NAMES[move.side]} plays ${other.san} instead of ${move.san}?`;
  return `See the line after ${move.san}.`;
}

export function tradeNote(history: readonly GradedMove[], ply: number) {
  const m = history[ply - 1], response = history[ply];
  if (!m || !isBadGrade(m.grade) || response?.fenBefore !== m.fenAfter) return;
  const best = m.candidates[0], top = response.candidates[0];
  if (!best || best.uci === m.uci || best.pv[0] !== best.uci || !top || top.score.mate !== undefined) return;
  if (best.score.mate !== undefined || m.playedScore.mate !== undefined) return;
  const plan = moveWithTempo(m.fenBefore, best.pv);
  if (!plan) return;
  for (const c of response.candidates) {
    if (c.uci !== c.pv[0] || c.score.mate !== undefined) continue;
    const grade = gradeMove({ best: top.score, played: c.score, isTopMove: c.uci === top.uci, givesMate: false });
    if (!isSoundGrade(grade.grade)) continue;
    const example = blockAndTrade(m, c.pv);
    if (!example) continue;
    const { block, take, back, queen, danger } = example;
    const reply = (block.side === 'black' ? '…' : '') + block.san;
    return {
      caption: `${reply} can shield the queen.`,
      block: { ...block, fenBefore: m.fenAfter },
      short: `${m.san} was a ${m.grade.toLowerCase()}. ${reply} blocks the attack on the queen and offers a ${block.role} trade.`,
      played: `${SIDE_NAMES[block.side]} can play ${reply} to block the attack on the queen on ${queen}. The ${block.role} escapes the ${danger.role} on ${danger.square}. One possible trade is ${take.san} ${back.san}.`,
      better: `${plan.first.san} ${plan.fact}.`,
    };
  }
}
