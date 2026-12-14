import type { GradedMove } from '@chess-coach/shared/analysis';
import { isValidFen, legalMoves, outcomeOf, positionFromFen, SIDE_NAMES } from '@chess-coach/shared/chess';
import { readLine, type LinePly } from '@chess-coach/shared/coach/explain';
import { isSoundGrade } from '@chess-coach/shared/grader';

// Both pieces must have been there before. Exclude king moves and pins
// because an attack on the board alone doesn't prove a legal capture.
function stillAttacked(fen: string, move: LinePly, reply: LinePly): boolean {
  if (move.to === reply.to || move.san.startsWith('O-') || reply.role === 'king') return false;
  const index = (s: string) => s.charCodeAt(0) - 97 + 8 * (Number(s[1]) - 1);
  const before = positionFromFen(fen);
  const from = index(reply.from), king = before.board.kingOf(reply.side)!;
  const occupied = before.board.occupied;
  return before.kingAttackers(index(reply.to), reply.side, occupied).has(from)
    && before.kingAttackers(king, move.side, occupied.without(from)).isEmpty();
}

/** One possible reply on a live variation. Prefer the search after the move.
 * An earlier search can supply a reply only on the exact branch it examined. */
export function consequence(played: GradedMove, observedReply?: string): string | undefined {
  if (isSoundGrade(played.grade)) return;
  const uci = observedReply ?? played.candidates.find(c => c.uci === played.uci && c.pv[0] === played.uci)?.pv[1];
  if (!uci || !isValidFen(played.fenBefore) || outcomeOf(played.fenBefore)) return;
  const [move, reply] = readLine(played.fenBefore, [played.uci, uci]);
  if (!move || !reply || move.side !== played.side || move.fenAfter !== played.fenAfter || outcomeOf(move.fenAfter)) return;

  const us = SIDE_NAMES[move.side], them = SIDE_NAMES[reply.side];
  const end = outcomeOf(reply.fenAfter);
  if (end?.reason === 'checkmate') return `${them} can give checkmate with ${reply.san}.`;
  if (end) return;
  const check = reply.san.endsWith('+');
  const target = reply.captured && `${us}’s ${reply.captured} on ${reply.capturedAt}`;
  if (reply.promotion) {
    const capture = target ? `take ${target} and ` : '';
    return `${them} can ${capture}promote to a ${reply.promotion} with ${reply.san}.`;
  }
  if (!target) return check ? `${them} can give check with ${reply.san}.` : undefined;
  const enPassant = reply.capturedAt !== reply.to;
  if (!check && !move.promotion && move.to === reply.to && move.captured === reply.captured) return;
  const back = legalMoves(reply.fenAfter).some(m => m.slice(2, 4) === reply.to);
  if (!check && !enPassant && reply.captured === 'pawn' && (back || move.captured)) return;
  if (!check && reply.captured !== 'pawn' && stillAttacked(played.fenBefore, move, reply)) {
    return `The ${reply.captured} on ${reply.to} is still under attack. ${them} can take it with ${reply.san}.`;
  }
  const how = (enPassant ? ' en passant' : '') + (check ? ' and give check' : '');
  const note = `${them} can take ${target}${how} with ${reply.san}.`;
  return back || check || move.captured || reply.role === 'king' ? note : `${note} ${us} can’t take back.`;
}
