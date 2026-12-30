// Local prompts for the move being considered. No provider is needed.
import { missedEnd, type GradedMove } from '@chess-coach/shared/analysis';
import { uciToSan } from '@chess-coach/shared/chess';
import { describeFacts, moveFacts, openingControl, type MoveFact } from '@chess-coach/shared/coach/explain';
import { movesInWords } from '@chess-coach/shared/coach/players-words';
import { isSoundGrade, standing, winningChances } from '@chess-coach/shared/grader';
import { withoutLines } from '@chess-coach/shared/kept-back';
import type { LinePoint } from '@chess-coach/shared/second-chance-why';
import { whatItAllows } from '../score/reasons.ts';
import { whatIsLeft } from './wrong-try.ts';

/** What a quiet or simple move does, said about a sound move that isn't the Lesson's. */
const PLAIN: readonly MoveFact['kind'][] = ['takes', 'promotes', 'check', 'develops', 'answers-check', 'double-attack'];

/**
 * What the app says itself after a move that isn't the Lesson's, while the Player may try again. A
 * sound move: what it does. A poor one: the same as in a game. Never the Lesson's move, nor another
 * sound one (`whatItAllows` names none).
 * `replies` is the Engine's line after the move and `further` what a few more searches found in it.
 */
export function afterOtherMove(move: GradedMove, replies: readonly string[], further: LinePoint): string {
  if (isSoundGrade(move.grade)) {
    const facts = describeFacts(moveFacts(move.fenBefore, move.uci, replies).filter((f) => PLAIN.includes(f.kind))).slice(0, 2);
    const does = facts.join(' and ') || openingControl(move.fenBefore, move.uci);
    return `${does ? `${move.san} ${does}.`.replaceAll('\'', '’') + ' It' : move.san} ${move.candidates[0]?.score.mate === 1 ? 'is a sound move, but you can give checkmate at once.' : (move.playedScore.mate ?? 0) > 0 ? 'forces checkmate. This Lesson shows another way.' : 'is a sound move. This Lesson is after another one here.'}`;
  }
  // At the depth of a game the Engine often doesn't see the slower mate that is still there.
  if ((move.candidates[0]?.score.mate ?? 0) > 0 && standing(winningChances(move.playedScore)) === 'winning') return `${move.san} is still winning, but there was a quicker way to checkmate.`;
  // The moves of the line, in brackets, go: the Player's own next one is often still the Lesson's move.
  const allows = whatItAllows(move, replies, further);
  const words = allows ? withoutLines(allows) : whatIsLeft(move, replies, further);
  // The end of the game that the move gives up comes first, unless the words are about it.
  const missed = missedWords(move);
  return !missed || saysIt(words, missed) ? words : `${missed} ${words}`;
}

/** Reason enough to a Player: nothing else that the move does counts beside it. */
export const MATE_MISSED = 'You had a forced checkmate here.';

/** That a checkmate or a draw was there, never by which move. */
export function missedWords(move: GradedMove): string | undefined {
  const end = missedEnd(move);
  return end && (end === 'checkmate' ? MATE_MISSED : 'You could have made a draw here.');
}

/** Whether these words say already that the checkmate or the draw was missed. */
export const saysIt = (words: string, missed: string): boolean => (missed.includes('draw') ? /\bdraw/i : /\b(miss\w*|had|was|were)\b[^.]*\b(check)?mate/i).test(words);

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
