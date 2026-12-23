// What is already known about the Player's move before the search of the position after it is done,
// so an Engine Game's opponent doesn't wait for a search that can't change what happens next.
import { gradeFromAnalyses, type GameSoFar } from './analysis.ts';
import { playUci } from './chess.ts';
import type { Analysis } from './engine.ts';
import { negateScore } from './grader.ts';

/** Deep enough that a move graded Best or Good here is almost never a Mistake in the end. */
const QUICK_DEPTH = 12;

/** The position after a move, from the search before it, when the move was one of that search's lines. */
export function analysisAfter(before: Analysis, uci: string): Analysis | undefined {
  const line = before.lines.find((l) => l.pv[0] === uci);
  const fen = line && playUci(before.fen, uci)?.fenAfter;
  return fen ? { fen, depth: before.depth, lines: [{ ...line, score: negateScore(line.score), pv: line.pv.slice(1) }] } : undefined;
}

/**
 * Whether searches still going on already show that a move is no Mistake or Blunder: the one before
 * it when that lists the move, otherwise the one after it.
 */
export function noMistake(uci: string, before: Analysis, after?: Analysis, game?: GameSoFar): boolean {
  const listed = before.lines.some((l) => l.pv[0] === uci);
  if (before.depth < QUICK_DEPTH || (!listed && (!after?.lines[0] || after.depth < QUICK_DEPTH))) return false;
  const { grade } = gradeFromAnalyses(1, uci, before, after, game);
  return grade === 'Best' || grade === 'Good';
}
