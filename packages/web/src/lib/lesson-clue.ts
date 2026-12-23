// Local prompts for the move being considered. No provider is needed.
import type { GradedMove } from '@chess-coach/shared/analysis';
import { legalMoves, otherSide, piecesOf, playSan, SIDE_NAMES, turnOf, uciToSan, type PlayedMove } from '@chess-coach/shared/chess';
import { describeFact, loosePieces, moveFacts, openingControl, VALUE, type MoveFact } from '@chess-coach/shared/coach/explain';
import { movesInWords } from '@chess-coach/shared/coach/players-words';
import { isSoundGrade, standing, winningChances } from '@chess-coach/shared/grader';
import type { LinePoint } from '@chess-coach/shared/second-chance-why';
import { whatItAllows, whatToLookAt } from '../score/reasons.ts';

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

/** What a quiet or simple move does, said about a sound move that isn't the Lesson's. */
const PLAIN: readonly MoveFact['kind'][] = ['takes', 'promotes', 'check', 'develops', 'answers-check', 'double-attack'];

/**
 * What the app says itself after a move that isn't the Lesson's, while the Player may try again. A
 * sound move: what it does. A poor one: what it allows, or else the chance it passes up, or
 * a question about it. Never the Lesson's move, nor another sound one (`whatItAllows` names none).
 * `replies` is the Engine's line after the move and `further` what a few more searches found in it.
 */
export function afterOtherMove(move: GradedMove, replies: readonly string[], further: LinePoint, previous?: PlayedMove): string {
  if (isSoundGrade(move.grade)) {
    const facts = moveFacts(move.fenBefore, move.uci, replies).filter((f) => PLAIN.includes(f.kind)).slice(0, 2).map(describeFact);
    const does = facts.join(' and ') || openingControl(move.fenBefore, move.uci);
    return `${does ? `${move.san} ${does}.`.replaceAll('\'', '’') + ' It' : move.san} is a sound move. This Lesson is after another one here.`;
  }
  // At the depth of a game the Engine often doesn't see the slower mate that is still there.
  if ((move.candidates[0]?.score.mate ?? 0) > 0 && standing(winningChances(move.playedScore)) === 'winning') return `${move.san} is still winning, but there was a quicker way to checkmate.`;
  const allows = whatItAllows(move, replies, further);
  // The moves of the line, in brackets, go: the Player's own next one is often still the Lesson's move.
  if (allows) return allows.replace(/ \([^()]*\)/g, '');
  const look = whatToLookAt(move, replies);
  return look.startsWith(`${move.san} misses`) ? `${look} Look again at every check, capture and threat you have.` : lessonClue(move, previous);
}

/**
 * What the app says when the words the Player typed with another move name the Lesson's own move ("why
 * can't I just play rb8?"), and undefined when they don't. They found it, so there is nothing to keep
 * back: a Coach asked instead argued against it, since its brief never says which move is the Lesson's.
 */
export function namesLessonMove(fen: string, words: string, played: string, main: string): string | undefined {
  const uci = movesInWords(fen, words, played, Infinity).find((m) => m === main);
  const san = uci && uciToSan(fen, uci);
  return san ? `You thought of ${san} yourself, and it is a sound move here. Take this move back and try it.` : undefined;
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
  if (!legalMoves(move.fenAfter).some((uci) => /[+x]/.test(uciToSan(move.fenAfter, uci) ?? ''))) return `After ${move.san}, what does ${them} want to play next? Look for the move that helps them most.`;
  return `After ${move.san}, which checks or captures could ${them} try? Look for one that changes your plan.`;
}
