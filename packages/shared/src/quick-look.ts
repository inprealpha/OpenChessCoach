// What is already known about the Player's move before the search of the position after it is done,
// so an Engine Game's opponent doesn't wait for a search that can't change what happens next.
import { gradeFromAnalyses, type GameSoFar } from './analysis.ts';
import type { Analysis } from './engine.ts';
import { isBadGrade } from './grader.ts';
import { losesQueen } from './material-down.ts';

/** Deep enough that a move graded Inaccuracy or better here is almost never a Blunder in the end: 1 in 598. */
const QUICK_DEPTH = 12;

/**
 * Whether searches still going on already show that a move is no Blunder and keeps the queen: the one before it when
 * that lists the move, otherwise the one after it. A Mistake here waits: 1 in 11 ends as a Blunder.
 */
export function noBlunder(uci: string, before: Analysis, after?: Analysis, game?: GameSoFar): boolean {
  const listed = before.lines.some((l) => l.pv[0] === uci);
  if (before.depth < QUICK_DEPTH || (!listed && (!after?.lines[0] || after.depth < QUICK_DEPTH))) return false;
  const graded = gradeFromAnalyses(1, uci, before, after, game);
  const replies = before.lines.find((l) => l.pv[0] === uci)?.pv.slice(1) ?? after?.lines[0]?.pv ?? [];
  return !isBadGrade(graded.grade) && !losesQueen(graded, replies);
}
