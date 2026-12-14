// A checkable contrast for a Review. No searches, and no inference about what the Player saw.
import { between } from 'chessops/attacks';
import { parseSquare } from 'chessops/util';
import { isCheck, isLegalUci, piecesOf, positionFromFen, type PlayedMove } from '../chess.ts';
import { nullMoveFen } from '../threat.ts';
import { loosePieces, readLine } from './explain.ts';

// Use attacked squares, not a four-character UCI capture. A pawn on its
// seventh rank still covers both promotion squares, even when pinned.
function stillCovered(fen: string, from: string, to: string) {
  const position = positionFromFen(fen);
  return position.kingAttackers(parseSquare(to)!, position.turn, position.board.occupied).has(parseSquare(from)!);
}

/**
 * A threatened piece can offer a trade on the line of an attack. Check all three
 * moves in the saved reply, including the recapture. A line ending with the block,
 * or an attacker pinned to its king, is insufficient evidence.
 */
export function blockAndTrade(move: PlayedMove, pv: readonly string[]) {
  if (!/^[BR]/.test(move.san) || /[+#]/.test(move.san) || pv.length < 3) return;
  const [block, take, back] = readLine(move.fenAfter, pv.slice(0, 3));
  if (!block || !take || !back || block.captured || block.promotion || back.promotion) return;
  const attacker = move.uci.slice(2, 4);
  if (take.from !== attacker || take.capturedAt !== block.to || take.role !== block.role || back.capturedAt !== block.to) return;
  const passed = nullMoveFen(move.fenAfter);
  if (!passed) return;
  // The queen is attacked before the block, and the same capture is illegal after it.
  const queen = piecesOf(move.fenAfter).find(p => p.color === block.side && p.role === 'queen'
    && between(parseSquare(attacker)!, parseSquare(p.square)!).has(parseSquare(block.to)!)
    && isLegalUci(passed, attacker + p.square) && !isLegalUci(block.fenAfter, attacker + p.square));
  if (!queen) return;
  const danger = loosePieces(move.fenBefore).find(p => p.piece.square === block.from);
  if (!danger || danger.attacker.square === move.uci.slice(0, 2)
    || !isLegalUci(passed, danger.attacker.square + block.from)
    || stillCovered(block.fenAfter, danger.attacker.square, block.to)) return;
  return {
    block, take, back, queen: queen.square, danger: danger.attacker,
    fact: `moves the ${block.role} out of the attack from ${danger.attacker.square}, blocks the attack on the queen on ${queen.square} and offers a ${block.role} trade`,
  };
}

/** In the stronger line a loose piece moves and attacks a different, more valuable
 * piece which it actually takes on its next turn. Check that the old attacker can
 * no longer take it. Saying it is safe from every reply would go further. */
export function moveWithTempo(fen: string, pv: readonly string[]) {
  // An answer to check comes first, even if it happens to attack something.
  if (isCheck(fen)) return;
  const [first, reply, take] = readLine(fen, pv.slice(0, 3));
  if (!first || !reply || !take || first.captured || first.promotion || !['knight', 'bishop', 'rook'].includes(first.role)) return;
  if (take.from !== first.to || !take.captured || take.capturedAt !== take.to || take.to === reply.to) return;
  if (take.captured !== 'queen' && (take.captured !== 'rook' || first.role === 'rook')) return;
  const passed = nullMoveFen(first.fenAfter);
  if (!passed || !isLegalUci(passed, take.uci)) return;
  const victim = loosePieces(first.fenAfter).find(p => p.piece.square === take.to && p.attacker.square === first.to);
  const previous = loosePieces(fen).find(p => p.piece.square === first.from);
  if (!victim || !previous || previous.attacker.role !== 'pawn' || stillCovered(first.fenAfter, previous.attacker.square, first.to)) return;
  return {
    first, reply, take, danger: previous.attacker,
    fact: `moves the ${first.role} away from the ${previous.attacker.role} on ${previous.attacker.square} and attacks the ${take.captured} on ${take.to}`,
  };
}
