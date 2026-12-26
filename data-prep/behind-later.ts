// What the Engine's line shows a while after a move, for choosing moves that lose nothing (three-moves.ts).
import type { Side } from '@chess-coach/shared/chess';
import { readLine, VALUE } from '@chess-coach/shared/coach/explain';
import type { Score } from '@chess-coach/shared/engine';
import { behind } from '../packages/web/src/lib/material-down.ts';

/**
 * Whether `side` has less than before a move within the first `shown` half-moves of its line, and never
 * gets it back: also where the opponent's first answer is a quiet one, and the line is at rest before it.
 */
export function staysBehind(side: Side, before: string, after: string, replies: readonly string[], shown: number): boolean {
  const lines = [after, ...readLine(after, replies).map((p) => p.fenAfter)].map((fen) => behind(side, fen) > behind(side, before));
  const last = lines.lastIndexOf(false);
  return last < shown - 1 && lines.length > shown;
}

/** Whether a line that goes badly for `side` ends with a piece or more gone for good, however late: in some positions every move loses the queen. */
export function losesLater(side: Side, before: string, after: string, replies: readonly string[], score: Score): boolean {
  const last = readLine(after, replies).slice(-3).map((p) => behind(side, p.fenAfter) - behind(side, before));
  return (score.cp ?? 0) < -100 && last.length === 3 && Math.min(...last) >= VALUE.knight;
}
