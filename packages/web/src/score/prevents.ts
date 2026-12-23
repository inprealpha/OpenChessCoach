// Why a better move is better when it wins nothing itself: what it does about the reply that punishes
// the move it is compared with. Read off the board, and said only where the Engine's line after the
// better move doesn't lose the piece after all (ADR 0009). That a move develops a piece is left out:
// it is true of many moves and seldom why this one was better.
import { isLegalUci, SIDE_NAMES } from '@chess-coach/shared/chess';
import { guardsOf, loosePieces, readLine, type LinePly } from '@chess-coach/shared/coach/explain';

/** A move that fails, and the Engine's line that answers it. */
export interface Failed {
  uci: string;
  replies: readonly string[];
}

/** A piece that goes later than this in the reply's line isn't what the reply is about. */
const TAKEN_BY = 4;
/** How far the better move's line is read to see that the piece stays. */
const STAYS = 6;

const looseOn = (fen: string, square: string) => loosePieces(fen).some((l) => l.piece.square === square);
const stays = (line: readonly LinePly[], square: string) => !line.slice(1, 1 + STAYS).some((p) => p.capturedAt === square);

/** What `best` does for the piece that `take` wins after the move that failed: it moves it away, or guards it. */
function saves(fen: string, line: readonly LinePly[], failed: LinePly, take: LinePly): string | undefined {
  const best = line[0]!;
  const square = take.capturedAt!;
  if (best.from === square) {
    // Guarded where it goes, it can still be in the same piece's reach.
    const reached = guardsOf(best.fenAfter, best.to, take.side).some((g) => g.role === take.role);
    return reached || looseOn(best.fenAfter, best.to) || !stays(line, best.to) ? undefined : `takes the ${take.captured} out of reach of ${SIDE_NAMES[take.side]}'s ${take.role}`;
  }
  if (!looseOn(failed.fenAfter, square) || looseOn(best.fenAfter, square) || !stays(line, square)) return undefined;
  const before = guardsOf(fen, square);
  const added = guardsOf(best.fenAfter, square).filter((g) => !before.some((b) => b.square === (g.square === best.to ? best.from : g.square)));
  const own = added.find((g) => g.square === best.to);
  if (own) return `guards the ${take.captured} on ${square}`;
  return added[0] && `lets the ${added[0].role} on ${added[0].square} guard the ${take.captured} on ${square}`;
}

/** How `best` keeps the reply from its square: it stands there, or could take what goes there. */
function covers(best: LinePly, reply: LinePly, mates: boolean): string | undefined {
  if (reply.captured || reply.role === 'king') return undefined;
  const piece = `${SIDE_NAMES[reply.side]}'s ${reply.role}`;
  if (best.to === reply.to) return `keeps ${piece} off ${reply.to}`;
  const [there] = isLegalUci(best.fenAfter, reply.uci) ? readLine(best.fenAfter, [reply.uci]) : [];
  if (!there || !looseOn(there.fenAfter, reply.to) || looseOn(reply.fenAfter, reply.to)) return undefined;
  const before = guardsOf(reply.fenAfter, reply.to, best.side);
  const now = guardsOf(there.fenAfter, reply.to, best.side);
  if (now.some((g) => g.square === best.to) && !before.some((b) => b.square === best.from)) return `covers ${reply.to}, where ${piece} would go`;
  // That the move played stopped a piece guarding the square is said of that move, except where all it says is mate.
  const kept = mates && now.find((g) => g.square !== best.to && !before.some((b) => b.square === g.square));
  return kept ? `keeps the ${kept.role} on ${kept.square} covering ${reply.to}, where ${piece} would go` : undefined;
}

/** What the best move of `best` does about the reply to `failed`, as the rest of a sentence that starts with the move. */
export function prevents(fen: string, best: readonly string[], failed: Failed): string | undefined {
  const line = readLine(fen, best);
  const [wrong] = readLine(fen, [failed.uci]);
  if (!line[0] || !wrong || line[0].uci === wrong.uci) return undefined;
  const replies = readLine(wrong.fenAfter, failed.replies);
  if (!replies[0]) return undefined;
  const take = replies.slice(0, TAKEN_BY).find((p) => p.side !== wrong.side && p.captured);
  // Taken where the move put it: any other move avoids that.
  const saved = take && take.capturedAt !== wrong.to ? saves(fen, line, wrong, take) : undefined;
  return saved ?? covers(line[0], replies[0], !!replies.at(-1)?.san.endsWith('#'));
}
