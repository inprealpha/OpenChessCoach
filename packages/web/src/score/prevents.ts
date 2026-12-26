// Why a better move is better when it wins nothing itself: what it does about the reply that punishes
// the move it is compared with. Read off the board, and said only where the Engine's line after the
// better move doesn't lose the piece after all. That a move develops a piece is left out:
// it is true of many moves and seldom why this one was better.
import { isLegalUci, legalMoves, piecesOf, SIDE_NAMES } from '@chess-coach/shared/chess';
import { nullMoveFen } from '@chess-coach/shared/threat';
import { guardsOf, loosePieces, pinnedBy, readLine, type LinePly, type PieceAt } from '@chess-coach/shared/coach/explain';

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

/** " and guards the pawn on e5", for a piece that gets out of reach and looks after another one: one that could be taken, or that goes in `replies`. */
function guardsToo(fen: string, line: readonly LinePly[], replies: readonly LinePly[]): string {
  const best = line[0]!;
  const goes = replies.slice(0, TAKEN_BY).filter((p) => p.side !== best.side && p.captured).map((p) => p.capturedAt);
  const other = piecesOf(fen).map((p) => ({ role: p.role, side: p.color, square: p.square }))
    .filter((p) => p.side === best.side && p.role !== 'king' && p.square !== best.from && (goes.includes(p.square) || looseOn(fen, p.square)))
    .sort((a, b) => worth(b.role) - worth(a.role))
    .find((p) => !looseOn(best.fenAfter, p.square) && stays(line, p.square) && guardsOf(best.fenAfter, p.square).some((g) => g.square === best.to) && !guardsOf(fen, p.square).some((g) => g.square === best.from));
  return other ? ` and guards the ${other.role} on ${other.square}` : '';
}

/** What `best` does for the piece that `take` wins after the move that failed: it moves it away, or guards it. */
function saves(fen: string, line: readonly LinePly[], failed: LinePly, take: LinePly, replies: readonly LinePly[]): string | undefined {
  const best = line[0]!;
  const square = take.capturedAt!;
  if (best.from === square) {
    // Guarded where it goes, it can still be in the same piece's reach.
    const reached = guardsOf(best.fenAfter, best.to, take.side).some((g) => g.role === take.role);
    if (reached || looseOn(best.fenAfter, best.to) || !stays(line, best.to)) return undefined;
    const taker = `${SIDE_NAMES[take.side]}'s ${take.role}`;
    if (guardsOf(fen, square, take.side).some((g) => g.role === take.role)) return `takes the ${take.captured} out of reach of ${taker}${guardsToo(fen, line, replies)}`;
    // Nothing on the board reaches it yet: the move that failed stood in the way, or the reply brings the taker there.
    const moved = `moves the ${take.captured} off ${square}, which ${taker}`;
    if (guardsOf(failed.fenAfter, square, take.side).some((g) => g.square === take.from)) return `${moved} reaches once the ${failed.role} on ${failed.from} moves`;
    const [reply] = readLine(best.fenAfter, [replies[0]!.uci]);
    return reply?.to === take.from && !guardsOf(reply.fenAfter, best.to, take.side).some((g) => g.square === take.from) ? `${moved} would attack from ${take.from}` : undefined;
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

/** What `best` does for one of its own pieces that could be taken already: it goes, or it is guarded now. */
function rescues(fen: string, line: readonly LinePly[], replies: readonly LinePly[], what: (role: PieceAt['role']) => boolean): string | undefined {
  const best = line[0]!;
  for (const l of loosePieces(fen).filter((x) => x.piece.side === best.side && what(x.piece.role)).sort((a, b) => worth(b.piece.role) - worth(a.piece.role))) {
    const { piece, attacker } = l;
    const by = `${SIDE_NAMES[attacker.side]}'s ${attacker.role}`;
    if (best.from === piece.square) {
      const reached = guardsOf(best.fenAfter, best.to, attacker.side).some((g) => g.role === attacker.role);
      if (!best.captured && !reached && !looseOn(best.fenAfter, best.to) && stays(line, best.to)) return `takes the ${piece.role} out of reach of ${by}${guardsToo(fen, line, replies)}`;
      continue;
    }
    if (looseOn(best.fenAfter, piece.square) || !stays(line, piece.square)) continue;
    if (best.capturedAt === attacker.square) return `takes the ${attacker.role} that attacked the ${piece.role} on ${piece.square}`;
    if (guardsOf(best.fenAfter, piece.square).some((g) => g.square === best.to)) return `guards the ${piece.role} on ${piece.square}`;
  }
  return undefined;
}
const worth = (role: PieceAt['role']) => ({ pawn: 1, knight: 3, bishop: 3, rook: 5, queen: 9, king: 0 })[role];

/** The moved piece faces one of its own kind that it didn't attack before, and either side could take: a trade on offer. */
function offers(fen: string, best: LinePly): string | undefined {
  if (!['knight', 'bishop', 'rook', 'queen'].includes(best.role) || best.captured) return undefined;
  const passed = nullMoveFen(best.fenAfter);
  if (!passed || looseOn(best.fenAfter, best.to)) return undefined;
  const take = legalMoves(best.fenAfter).map((u) => readLine(best.fenAfter, [u])[0]!).find((p) => p.capturedAt === best.to && p.role === best.role);
  if (!take || isLegalUci(fen, `${best.from}${take.from}`)) return undefined;
  const from = loosePieces(fen).find((l) => l.piece.square === best.from);
  if (!from) return `offers to trade ${best.role}s`;
  // Two knights: one that could take it, and another that now can.
  const twins = from.attacker.role === best.role;
  return `takes the ${best.role} out of reach of ${SIDE_NAMES[from.attacker.side]}'s ${from.attacker.role}${twins ? ` on ${from.attacker.square}` : ''} and offers to trade ${twins ? `it for the one on ${take.from}` : `${best.role}s`}`;
}

/** The moved piece goes for one it didn't attack before, and the other side has to move it. */
function drives(fen: string, line: readonly LinePly[]): string | undefined {
  const [best, reply] = line;
  if (!best || !reply || reply.captured || reply.role === 'king' || reply.role === 'pawn' || !looseOn(best.fenAfter, reply.from) || looseOn(fen, reply.from)) return undefined;
  if (!guardsOf(best.fenAfter, reply.from, best.side).some((g) => g.square === best.to)) return undefined;
  return `attacks ${SIDE_NAMES[reply.side]}'s ${reply.role} on ${reply.from} and drives it away`;
}

function pins(best: LinePly): string | undefined {
  const pin = best.captured || looseOn(best.fenAfter, best.to) ? undefined : pinnedBy(best.fenAfter, best.to);
  return pin && `pins ${SIDE_NAMES[pin.piece.side]}'s ${pin.piece.role} on ${pin.piece.square} to the ${pin.behind.role} on ${pin.behind.square}`;
}

/** Castling out of the way of a queen or rook on the king's file, with one piece between them at most. */
function leavesFile(fen: string, best: LinePly): string | undefined {
  if (!best.san.startsWith('O-O')) return undefined;
  const file = piecesOf(fen).filter((p) => p.square[0] === best.from[0]).sort((a, b) => (a.square < b.square ? -1 : 1));
  const king = file.findIndex((p) => p.square === best.from);
  const facing = (best.side === 'white' ? file.slice(king + 1) : file.slice(0, king).reverse()).slice(0, 2).find((p) => p.color !== best.side && (p.role === 'queen' || p.role === 'rook'));
  return facing && `takes the king off the ${best.from[0]}-file, where ${SIDE_NAMES[facing.color]}'s ${facing.role} faces it`;
}

/** "the knight on f3": a piece that a check leaves time to save, where the line saves it with the next move. */
export function gainsTime(fen: string, best: readonly string[]): string | undefined {
  const line = readLine(fen, best);
  const next = line[2];
  if (!next || !line[0]!.san.endsWith('+')) return undefined;
  const other = loosePieces(fen).map((l) => l.piece).filter((p) => p.side === next.side && p.role !== 'pawn' && p.square !== line[0]!.from).sort((a, b) => worth(b.role) - worth(a.role))[0];
  if (!other || line[1]!.capturedAt === other.square) return undefined;
  // Another check saves nothing yet: it only puts the question off.
  if (next.from !== other.square && next.san.endsWith('+')) return undefined;
  const now = next.from === other.square ? next.to : other.square;
  return looseOn(next.fenAfter, now) || !stays(line.slice(2), now) ? undefined : `the ${other.role} on ${other.square}`;
}

/** What the best move of `best` does about the reply to `failed`, as the rest of a sentence that starts with the move. */
export function prevents(fen: string, best: readonly string[], failed?: Failed): string | undefined {
  const line = readLine(fen, best);
  const [wrong] = failed ? readLine(fen, [failed.uci]) : [];
  if (!line[0] || line[0].uci === wrong?.uci) return undefined;
  const replies = wrong ? readLine(wrong.fenAfter, failed!.replies) : [];
  const take = replies.slice(0, TAKEN_BY).find((p) => p.side !== wrong!.side && p.captured);
  // Taken where the move put it: any other move avoids that.
  const saved = take && take.capturedAt !== wrong!.to ? saves(fen, line, wrong!, take, replies) : undefined;
  const mates = !!replies.at(-1)?.san.endsWith('#');
  if (saved) return saved;
  const covered = replies[0] && covers(line[0], replies[0], mates);
  if (covered) return covered;
  // The biggest first: a piece, then what the move goes for, then the king, then a pawn.
  return rescues(fen, line, replies, (role) => role !== 'pawn') ?? offers(fen, line[0]) ?? drives(fen, line) ?? pins(line[0])
    ?? leavesFile(fen, line[0]) ?? rescues(fen, line, replies, (role) => role === 'pawn');
}
