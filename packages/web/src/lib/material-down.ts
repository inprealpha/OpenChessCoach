// How far behind a side is once the captures and checks of a line are over, in words.
import { piecesOf, type Side } from '@chess-coach/shared/chess';
import { pieces, readLine, VALUE } from '@chess-coach/shared/coach/explain';

type Role = keyof typeof VALUE;
/** From the biggest down. */
export const ROLES: readonly Role[] = ['queen', 'rook', 'bishop', 'knight', 'pawn'];
const worth = (roles: readonly Role[]) => roles.reduce((n, r) => n + VALUE[r], 0);

/** The position once no piece is still to be taken back and no check to be answered. */
export function atRest(fen: string, replies: readonly string[]): string | undefined {
  const plies = readLine(fen, replies);
  return plies.find((p, i) => !p.captured && !p.san.endsWith('+') && !plies[i + 1]?.captured)?.fenAfter;
}

/** What `side` has less of than the other side, and more. */
function counted(side: Side, fen: string): { short: Role[]; over: Role[]; by: number } {
  const short: Role[] = [];
  const over: Role[] = [];
  for (const role of ROLES) {
    const all = piecesOf(fen).filter((p) => p.role === role);
    const less = all.length - 2 * all.filter((p) => p.color === side).length;
    (less > 0 ? short : over).push(...Array<Role>(Math.abs(less)).fill(role));
  }
  // A bishop against a knight is an even trade.
  for (const [a, b] of [['bishop', 'knight'], ['knight', 'bishop']] as const) {
    while (short.includes(a) && over.includes(b)) {
      short.splice(short.indexOf(a), 1);
      over.splice(over.indexOf(b), 1);
    }
  }
  return { short, over, by: worth(short) - worth(over) };
}

/** By how many pawns' worth `side` is behind in a position; below 0 when it is ahead. */
export const behind = (side: Side, fen: string): number => counted(side, fen).by;

/** Whether the end of a line still leaves `side` with less than it had before the move: a pawn that never comes back, say. */
export function costs(side: Side, before: string, after: string, replies: readonly string[]): boolean {
  const last = readLine(after, replies).slice(-2);
  return last.length > 0 && last.every((p) => behind(side, p.fenAfter) > behind(side, before));
}

/** What `side` is short of once the captures and checks of the line are over: "a rook down for a bishop". Less than `least` pawns' worth goes unsaid. */
export function down(side: Side, fen: string, replies: readonly string[], least = 2): string | undefined {
  const at = atRest(fen, replies);
  if (!at) return undefined;
  const { short, over, by } = counted(side, at);
  return by < least ? undefined : `${pieces(short)} down${over.length ? ` for ${pieces(over)}` : ''}`;
}
