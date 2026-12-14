import { legalMoves, SIDE_NAMES, type PlayedMove } from '@chess-coach/shared/chess';
import { readLine } from '@chess-coach/shared/coach/explain';

export function hint(move: PlayedMove): string | undefined {
  const piece = readLine(move.fenBefore, [move.uci])[0];
  if (piece) return `Look at the ${piece.role} on ${piece.from}.`;
}

/** Ask what can be seen on the board. A possible capture isn't advice to make it. */
export function replyNote(move: PlayedMove): string | undefined {
  const m = readLine(move.fenBefore, [move.uci])[0];
  if (!m) return;
  const who = SIDE_NAMES[m.side];
  if (m.san.endsWith('+')) return `${who} gives check with ${m.san}. How can you get out of check?`;
  if (!m.captured) return;
  const line = `${who} took your ${m.captured}`;
  if (!m.promotion && legalMoves(move.fenAfter).some(uci => uci.slice(2, 4) === m.to)) {
    return `${line}. What can take the ${m.role} on ${m.to}?`;
  }
  return `${line} on ${m.capturedAt}.`;
}
