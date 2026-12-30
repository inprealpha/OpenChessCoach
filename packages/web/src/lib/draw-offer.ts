// Whether the opponent of an Engine Game takes a draw that the Player offers.
import type { Side } from '@chess-coach/shared/chess';
import type { Score } from '@chess-coach/shared/engine';
import { GRADE_THRESHOLDS, MATERIAL_FLOOR_CP, scoreToCp, winningChances } from '@chess-coach/shared/grader';
import { behind } from '@chess-coach/shared/material-down';

/**
 * As a person would: when it is a piece or more behind (the Grader's material floor) or facing mate, or from
 * move 20 in a level game, where neither side is an Inaccuracy's worth of winning chances ahead. A small edge in
 * the opening is no reason to stop. Nor is a level score for somebody a piece ahead on the board: it took one a bishop and a knight up.
 * `score` is from its own side.
 */
export function acceptsDraw(score: Score, fen: string, playerSide: Side, plies: number): boolean {
  if (scoreToCp(score) <= -MATERIAL_FLOOR_CP) return true;
  return plies >= 40 && behind(playerSide, fen) * 100 < MATERIAL_FLOOR_CP && Math.abs(winningChances(score)) < GRADE_THRESHOLDS.Inaccuracy;
}
