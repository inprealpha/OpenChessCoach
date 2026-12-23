// The public Italian Game has a small, reproducible Stockfish cache. Recompute
// grades from the lines with the current rules. A different position, search
// depth, or even the same PGN pasted by the Player goes through the live Engine.
import { gradeFromAnalyses, type GradedMove, type GradeOptions } from '@chess-coach/shared/analysis';
import { playLine } from '@chess-coach/shared/chess';
import type { Analysis } from '@chess-coach/shared/engine';
import type { GameDetail } from '@chess-coach/shared/protocol';
import cache from '../../../data/sample-review.json' with { type: 'json' };

export function sampleGrades(game: GameDetail, settings: GradeOptions): GradedMove[] | undefined {
  if (game.source !== 'sample' || settings.depth !== cache.depth || settings.multiPv !== cache.multiPv) return;
  const positions: Analysis[] = cache.positions;
  if (positions.length !== game.moves.length + 1 || positions[0]?.fen !== game.startFen) return;
  const moves = playLine(game.startFen, game.moves);
  if (moves.length !== game.moves.length || moves.some((m, i) => positions[i + 1]?.fen !== m.fenAfter)) return;
  return moves.map((m, i) => gradeFromAnalyses(i + 1, m.uci, positions[i]!, positions[i + 1], {
    startFen: game.startFen, moves: moves.slice(0, i),
  }));
}
