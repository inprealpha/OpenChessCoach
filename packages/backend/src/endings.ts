// The endings a game came to, for "I keep losing endgames": what kind, and when it began. How the Player stood then is what a
// score in them has to be held against, as most of an ending's result is there when it begins.
import { parseUci } from 'chessops';
import type { Role } from 'chessops';
import { positionFromFen } from '@chess-coach/shared/chess';

/** By what is on the board beside kings and pawns. `any` is up to four pieces, both sides together. */
export const ENDINGS = ['any', 'pawns', 'rooks', 'queens', 'knights and bishops'] as const;
export type EndingKind = (typeof ENDINGS)[number];

const PIECES: Readonly<Record<Exclude<EndingKind, 'any' | 'pawns'>, readonly Role[]>> = { rooks: ['rook'], queens: ['queen'], 'knights and bishops': ['knight', 'bishop'] };
const MOST = 4;
/** So many moves by either side in a row it must last: in the middle of a trade there is one for a moment. */
const LASTS = 4;

function isEnding(kind: EndingKind, board: ReturnType<typeof positionFromFen>['board']): boolean {
  const pieces = board.occupied.diff(board.pawn).diff(board.king);
  if (pieces.size() > MOST) return false;
  if (kind === 'any') return true;
  if (kind === 'pawns') return pieces.isEmpty();
  return pieces.nonEmpty() && pieces.diff(PIECES[kind].reduce((all, role) => all.union(board[role]), board.pawn)).isEmpty();
}

/** After how many plies the first ending of this kind began; undefined where the game came to none. */
export function endingBegan(startFen: string, moves: readonly string[], kind: EndingKind): number | undefined {
  const pos = positionFromFen(startFen);
  let since = isEnding(kind, pos.board) ? 0 : undefined;
  for (const [i, uci] of moves.entries()) {
    if (since !== undefined && i - since >= LASTS) return since;
    const move = parseUci(uci);
    if (!move) return undefined;
    pos.play(move);
    since = isEnding(kind, pos.board) ? (since ?? i + 1) : undefined;
  }
  return since !== undefined && moves.length - since >= LASTS ? since : undefined;
}
