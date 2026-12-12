// A comparison on the free Board, never a change to a Move Grade. A likely reply can
// add a test of the line but never replace the Engine's strongest resistance.
import { candidatesFrom, gradeFromAnalyses } from '@chess-coach/shared/analysis';
import { isValidFen, legalMoves, outcomeOfLine, playLine, playUci, type PlayedMove } from '@chess-coach/shared/chess';
import { gradeMove, negateScore, type MoveGrade } from '@chess-coach/shared/grader';
import type { NextTurnComparison, NextTurnLine, RequestBody } from '@chess-coach/shared/protocol';
import { AppError } from '../errors.ts';
import type { TemptingMovesService } from '../tempting-moves/service.ts';
import type { EngineService } from './service.ts';

const sound = (grade: MoveGrade) => grade === 'Best' || grade === 'Good';
// Even disjoint ranges a few percentage points apart are too close to call.
const MIN_GAP = 0.1;

function compareRanges(a: NextTurnLine, b: NextTurnLine, sample: boolean, rating: number): NextTurnComparison {
  // A gap like 0.5 - 0.4 rounds just below 0.1 in binary floating point.
  const ahead = (x: NextTurnLine, y: NextTurnLine) => x.lower - y.upper >= MIN_GAP - Number.EPSILON;
  if (ahead(a, b)) return { kind: 'ranked', lines: [a, b], sample, rating };
  if (ahead(b, a)) return { kind: 'ranked', lines: [b, a], sample, rating };
  return { kind: 'unclear', lines: [a, b], sample, rating };
}

export async function compareNextTurn(
  { startFen, moves }: RequestBody<'engine.nextTurn'>,
  engine: Pick<EngineService, 'analyse'>,
  model: Pick<TemptingMovesService, 'localPolicy' | 'status'>,
  rating: number,
  signal: AbortSignal,
  progress?: (done: number, total: number) => void,
): Promise<NextTurnComparison> {
  if (typeof startFen !== 'string' || !isValidFen(startFen) || !Array.isArray(moves) || moves.length > 512 || !moves.every((m) => typeof m === 'string')) {
    throw new AppError('bad-request', 'The position or moves are not valid.');
  }
  const history = playLine(startFen, moves);
  if (history.length !== moves.length) throw new AppError('bad-request', 'The moves do not lead to a legal position.');
  const insufficient = { kind: 'insufficient' } as const;
  const unavailable = { kind: 'unavailable' } as const;
  const end = (path: PlayedMove[]): NextTurnComparison | undefined => {
    const outcome = outcomeOfLine(startFen, path);
    if (!outcome) return;
    return outcome.reason === 'repetition'
      ? { kind: 'repetition', at: path.length === history.length ? 'board' : 'line' }
      : insufficient;
  };
  const boardEnd = end(history);
  if (boardEnd) return boardEnd;
  const source = model.status().source;
  if (source === 'opus') return unavailable;
  const fen = history.at(-1)?.fenAfter ?? startFen;
  const analyse = (position: string, multiPv?: number) => engine.analyse(position, multiPv, signal);
  const root = await analyse(fen);
  const best = root.lines[0]?.score;
  if (!best || best.mate !== undefined) return insufficient;
  const choices = candidatesFrom(root).filter(({ uci, score }) =>
    score.mate === undefined && sound(gradeFromAnalyses(1, uci, root, undefined, { startFen, moves: history }).grade),
  );
  if (choices.length < 2) return insufficient;

  // Maia reads only the last eight positions, including the hypothetical moves.
  const policy = (path: PlayedMove[]) => {
    const tail = path.slice(-7);
    return model.localPolicy({ startFen: tail[0]!.fenBefore, moves: tail.map((m) => m.uci), rating, opponentRating: rating, signal });
  };

  const lines: NextTurnLine[] = [];
  for (const { uci } of choices.slice(0, 2)) {
    progress?.(lines.length, 2);
    const first = playUci(fen, uci)!;
    const path = [...history, first];
    const firstEnd = end(path);
    if (firstEnd) return firstEnd;
    const response = await analyse(first.fenAfter);
    const strongest = candidatesFrom(response)[0];
    // A deeper refutation takes precedence over apparent ease at the root.
    if (!strongest || strongest.score.mate !== undefined ||
      !sound(gradeMove({ best, played: negateScore(strongest.score), isTopMove: false, givesMate: false }).grade)) return insufficient;
    // The Engine sees only the FEN. A third occurrence can beat or tie its best reply.
    if (strongest.score.cp <= 0 && legalMoves(first.fenAfter).some((move) =>
      outcomeOfLine(startFen, [...path, playUci(first.fenAfter, move)!])?.reason === 'repetition',
    )) return { kind: 'repetition', at: 'line' };
    const plausible = (await policy(path))?.keys().next().value;
    if (!plausible) return unavailable;
    const line = { move: uci, reply: strongest.uci, lower: 1, upper: 0 };
    for (const reply of new Set([strongest.uci, plausible])) {
      const second = playUci(first.fenAfter, reply);
      if (!second) return insufficient;
      const nextPath = [...path, second];
      const replyEnd = end(nextPath);
      if (replyEnd) return replyEnd;
      const weights = await policy(nextPath);
      if (!weights?.size) return unavailable;
      const next = await analyse(second.fenAfter);
      const nextBest = next.lines[0]?.score;
      if (!nextBest || !sound(gradeMove({ best, played: nextBest, isTopMove: false, givesMate: false }).grade)) return insufficient;
      const checked = new Set(candidatesFrom(next).map((m) => m.uci));
      if (!checked.size) return insufficient;
      // All cached candidates plus at most one more search per reply (11 positions total).
      // Never renormalise: an unchecked move might be good or bad.
      let good = 0;
      let bad = 0;
      let extra = false;
      for (const [move, weight] of weights) {
        let after;
        if (!checked.has(move)) {
          if (extra) continue;
          extra = true;
          after = await analyse(playUci(second.fenAfter, move)!.fenAfter, 1);
        }
        const { grade } = gradeFromAnalyses(1, move, next, after, { startFen, moves: nextPath });
        if (sound(grade)) good += weight;
        else bad += weight;
      }
      // Show the strongest reply, but require the ranking to survive every checked reply.
      line.lower = Math.min(line.lower, good);
      line.upper = Math.max(line.upper, good, 1 - bad);
    }
    lines.push(line);
  }
  return compareRanges(lines[0]!, lines[1]!, source === 'fake', rating);
}
