// Looks through a game for the Player's Mistakes and Blunders with an Engine alone (ADR 0016): the same
// steps on the desktop, for Second chances, and in a browser, for the page that needs no install.
import { gradeGame, type GradedMove } from './analysis.ts';
import type { KnownMistake } from './chance-answer.ts';
import { legalMoves, type Side } from './chess.ts';
import type { Engine } from './engine.ts';
import { isBadGrade } from './grader.ts';
import { isDecided } from './key-moments.ts';
import { suspects } from './second-chance.ts';

/** Deep enough to find as many mistakes as depth 14, at a tenth of the time (ADR 0016). */
export const SWEEP_DEPTH = 10;

/**
 * A quick look over a whole game: one line at depth 10 per position, about a tenth of the work of
 * a Review's search. It finds where to look, never the grade that counts.
 */
export function sweepGame(engine: Pick<Engine, 'analyse'>, moves: readonly string[], startFen: string, { depth = SWEEP_DEPTH, signal }: { depth?: number; signal?: AbortSignal } = {}): Promise<GradedMove[]> {
  const quick: Engine = {
    analyse: (fen, options) => engine.analyse(fen, { ...options, ...(signal ? { signal } : {}) }),
    bestMove: () => Promise.reject(new Error('not used')),
    threat: () => Promise.reject(new Error('not used')),
    stop: () => undefined,
    dispose: () => undefined,
  };
  return gradeGame(quick, moves, { depth: Math.min(SWEEP_DEPTH, depth), multiPv: 1 }, startFen);
}

/** Grades one move with the search that counts, and gives the Engine's lines after it, best first. */
export type GradeMove = (fen: string, uci: string, ply: number) => Promise<{ move: GradedMove; replies: readonly { pv: string[] }[] }>;

/**
 * The moves of a quick look that a proper search confirms, the biggest loss first, each as soon as it
 * is certain, so the Player can start on it while the rest is looked at.
 */
export async function* confirmMistakes(grade: GradeMove, swept: readonly GradedMove[], side: Side): AsyncGenerator<KnownMistake> {
  for (const m of suspects(swept, side).sort((a, b) => b.winLoss - a.winLoss)) {
    if (legalMoves(m.fenBefore).length < 2) continue;
    const { move, replies } = await grade(m.fenBefore, m.uci, m.ply);
    if (isBadGrade(move.grade) && !isDecided(move)) yield { ...move, replies: replies[0]?.pv ?? [] };
  }
}
