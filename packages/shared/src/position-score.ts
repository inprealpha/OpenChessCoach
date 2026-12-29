// The score of a position in a Review: one number per position, read by the Winning Chances bar,
// the Winning Chances graph and the key moments alike, so they never disagree.
// A position reached by a graded move takes the score that move's Move Grade was computed from:
// no new data and no Engine run.
import type { GradedMove } from './analysis.ts';
import { outcomeOf, turnOf, type Side } from './chess.ts';
import { canLoseRookOrQueen } from './coach/explain.ts';
import type { Score } from './engine.ts';

export interface PositionScore {
  score: Score;
  /** The side whose point of view `score` is from. */
  pov: Side;
  /** The best the mover had before the move that led here, from the same point of view: Winning Chances count it too (`afterMove`). */
  before?: Score;
}

/** A finished game needs no Engine: checkmate is mate on the board, anything else is a draw. */
export function finishedScore(fen: string): PositionScore | null {
  const outcome = outcomeOf(fen);
  if (!outcome) return null;
  return { score: outcome.reason === 'checkmate' ? { mate: 0 } : { cp: 0 }, pov: turnOf(fen) };
}

/**
 * The position after a candidate's first move. The Engine counts the winner's moves to mate,
 * including this one only when the mover wins. Only the board can establish checkmate.
 */
export function scoreAfterCandidate(side: Side, fenAfter: string, score: Score): PositionScore {
  const done = finishedScore(fenAfter);
  if (done) return done;
  if (score.mate !== undefined && score.mate > 1) return { score: { mate: score.mate - 1 }, pov: side };
  return { score, pov: side };
}

/**
 * A score with what the mover had `before` the move: Winning Chances count that too, as opponents often miss the best
 * reply. Not where they hardly do: a mate in one, or a rook or queen that can simply be taken. There players
 * scored 10 points less than the number said (docs/research/winning-chances.md): "96% to 36%" for a queen given to a
 * lone king. Nor where the game is over.
 */
export function afterMove(at: PositionScore, fenAfter: string, mover: Side, before: Score | undefined): PositionScore {
  const matedNext = at.pov === mover && at.score.mate === -1;
  return !before || matedNext || finishedScore(fenAfter) || canLoseRookOrQueen(fenAfter, mover) ? at : { ...at, before };
}

/**
 * The score of the position `ply` plies into a graded game: after a move, the score that graded
 * it (its `playedScore`, from the mover's point of view); at the start, the Engine's best line
 * there. Null outside the game.
 */
export function scoreAfterPly(moves: readonly GradedMove[], ply: number): PositionScore | null {
  if (ply === 0) {
    const first = moves[0];
    const best = first?.candidates[0];
    return first && best ? { score: best.score, pov: first.side } : null;
  }
  const move = moves[ply - 1];
  if (!move || ply < 0) return null;
  const { side, fenAfter, playedScore } = move;
  // gradeFromAnalyses uses the matching candidate or, for an unlisted move, a search that
  // already starts after it. Match by value so the same rule works on a saved Review.
  const at = playedScore.mate !== undefined && move.candidates.find((c) => c.uci === move.uci)?.score.mate === playedScore.mate
    ? scoreAfterCandidate(side, fenAfter, playedScore)
    : finishedScore(fenAfter) ?? { score: playedScore, pov: side };
  const best = move.candidates[0];
  // Nobody misses a draw by repetition: 19 of 19 took it.
  return move.repeats ? at : afterMove(at, fenAfter, side, best?.score);
}
