// Local prompts for the move being considered. No provider is needed.
import type { GradedMove } from '@chess-coach/shared/analysis';
import { legalMoves, otherSide, piecesOf, playSan, SIDE_NAMES, turnOf, type PlayedMove } from '@chess-coach/shared/chess';
import { loosePieces, VALUE } from '@chess-coach/shared/coach/explain';
import { isSoundGrade } from '@chess-coach/shared/grader';

/** Describe the kind of move to look for without naming a piece or square. */
export function localHint(fen: string, san: string): string {
  const clue = san.endsWith('#') ? 'Look for a check that leaves the king no escape.'
    : san.endsWith('+') ? 'Which checks would force a reply?'
    : san.includes('x') ? 'Look at your captures. What could your opponent take back?'
    : savesPiece(fen, san) ? 'Your opponent could take one of your pieces. Which one, and where is it safe?'
    : 'Look beyond checks and captures. Can a quiet move improve your position?';
  return 'Hint · ' + clue;
}

/** Whether the move takes a piece worth more than a pawn away from a square where it could be taken for nothing or for less. */
function savesPiece(fen: string, san: string): boolean {
  const move = playSan(fen, san);
  if (!move) return false;
  const side = turnOf(fen);
  const open = (at: string, position: string) => loosePieces(position).some((l) => l.piece.side === side && l.piece.role !== 'pawn' && l.piece.square === at);
  return open(move.uci.slice(0, 2), fen) && !open(move.uci.slice(2, 4), move.fenAfter);
}

export function lessonClue(move: GradedMove, previous?: PlayedMove): string {
  const them = SIDE_NAMES[otherSide(move.side)];
  if (isSoundGrade(move.grade)) return 'That works too. Try another way to reach the Lesson’s goal.';
  if (move.playedScore.mate === -1) return `Can ${them} give checkmate now? Check which squares your king can reach.`;
  const now = piecesOf(move.fenAfter);
  // A piece put where it is lost comes first: the other side takes it next.
  const landed = move.uci.slice(2, 4);
  const taken = piecesOf(move.fenBefore).find((p) => p.square === landed);
  const given = loosePieces(move.fenAfter).find((l) => l.piece.square === landed && l.piece.role !== 'pawn');
  if (given && (!taken || VALUE[taken.role] < VALUE[given.piece.role])) {
    return `${them} can take your ${given.piece.role} on ${landed}. What could you take back?`;
  }
  if (previous?.fenAfter === move.fenBefore && previous.san.includes('x')) {
    const square = previous.uci.slice(2, 4);
    const taker = now.find((p) => p.square === square && p.color !== move.side);
    const taken = piecesOf(previous.fenBefore).find((p) => p.square === square && p.color === move.side);
    if (taker && taken && legalMoves(move.fenBefore).some((uci) => uci.slice(2, 4) === square)) {
      return `Think about the ${taker.role} that took your ${taken.role}. If you wait, could it get away?`;
    }
  }
  const square = move.uci.slice(2, 4);
  const moved = now.find((p) => p.square === square);
  if (moved && legalMoves(move.fenAfter).some((uci) => uci.slice(2, 4) === square)) {
    return `${them} can take your ${moved.role} on ${square}. What could you take back?`;
  }
  if (move.san.endsWith('+')) return `How can ${them} get out of check? Look at what will still be under attack.`;
  return `After ${move.san}, which checks or captures could ${them} try? Look for one that changes your plan.`;
}
