import { legalMoves, SIDE_NAMES, type PlayedMove } from '@chess-coach/shared/chess';
import { readLine } from '@chess-coach/shared/coach/explain';

export function hint(move: PlayedMove): string | undefined {
  const piece = readLine(move.fenBefore, [move.uci])[0];
  if (piece) return `Look at the ${piece.role} on ${piece.from}.`;
}

/** Only point at a recapture when the continuation on this board plays it.
 * If it does something else, give the Player that reason to pause. */
export function replyNote(move: PlayedMove, follow?: PlayedMove): string | undefined {
  const m = readLine(move.fenBefore, [move.uci])[0];
  if (!m) return;
  const who = SIDE_NAMES[m.side];
  if (m.san.endsWith('+')) return `${who} gives check with ${m.san}. How can you get out of check?`;
  if (!m.captured) return;
  const line = `${who} took your ${m.captured}`;
  if (!m.promotion && legalMoves(move.fenAfter).some(uci => uci.slice(2, 4) === m.to)) {
    const next = follow?.fenBefore === move.fenAfter && readLine(move.fenAfter, [follow.uci])[0];
    if (next && next.capturedAt === m.to) return `${line}. What can take the ${m.role} on ${m.to}?`;
    if (next && next.san.endsWith('#')) return `${line}, but ${next.san} is checkmate.`;
    if (next && next.san.endsWith('+')) return `${line}. Look for a check before taking back.`;
    if (next && next.captured) return `${line}. Can you take the ${next.captured} on ${next.capturedAt} instead?`;
    return `${line} on ${m.capturedAt}. Is it safe to take back?`;
  }
  return `${line} on ${m.capturedAt}.`;
}
