import { drawExplanation, type GradedMove } from '@chess-coach/shared/analysis';
import type { CoachAsk } from '@chess-coach/shared/coach/types';
import { scoreAfterPly } from '@chess-coach/shared/position-score';

/** The scores a Review shows either side of the move at `ply`, so the Coach quotes them. */
export function reviewScores(graded: readonly GradedMove[], ply: number): Pick<CoachAsk, 'positionBefore' | 'positionAfter'> {
  const m = graded[ply - 1];
  const best = m?.candidates[0];
  const before = m && best && { score: best.score, pov: m.side };
  const after = scoreAfterPly(graded, ply);
  return { ...(before ? { positionBefore: before } : {}), ...(after ? { positionAfter: after } : {}) };
}

// One account of the move for both the key moment and a later Why Question.
// The saved grade and lines already take the whole game's history into account.
export function reviewMoveFacts(graded: readonly GradedMove[], ply: number) {
  const m = graded[ply - 1]!;
  const draw = drawExplanation(graded, ply);
  return {
    move: { uci: m.uci, san: m.san, grade: m.grade, playedScore: m.playedScore, ...(draw ? { draw } : {}) },
    candidates: m.candidates,
    replies: draw ? [] : graded[ply]?.candidates ?? [],
    ...reviewScores(graded, ply),
  };
}

export function withReviewFacts(graded: readonly GradedMove[], ask: CoachAsk): CoachAsk {
  const index = graded.findIndex((m) => m.fenBefore === ask.fen && m.uci === ask.move?.uci);
  if (index < 0) return ask;
  const facts = reviewMoveFacts(graded, index + 1);
  return {
    ...ask,
    ...facts,
    recentMoves: graded.slice(0, index).map((m) => m.san),
    // If the game stopped early (for example on resignation) the Engine still has a reply.
    replies: facts.move.draw ? [] : graded[index + 1]?.candidates ?? ask.replies ?? [],
  };
}
