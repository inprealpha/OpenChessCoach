// Whether a move that wins let a quick checkmate go.
import type { GradedMove } from '@chess-coach/shared/analysis';

/** A mate this short is what they were asked for, not any move that still wins. */
const SHORT_MATE = 2;
export const slowerThanMate = ({ candidates, uci, san, playedScore }: Pick<GradedMove, 'candidates' | 'uci' | 'san' | 'playedScore'>): boolean => {
  const mate = candidates[0]?.score.mate ?? 0;
  if (mate <= 0 || mate > SHORT_MATE || san.endsWith('#')) return false;
  // One the Engine didn't list was scored from the position after it, where the mate is a move nearer.
  const its = candidates.find((c) => c.uci === uci)?.score.mate ?? (playedScore.mate === undefined ? 0 : playedScore.mate + 1);
  return its <= 0 || its > mate;
};
