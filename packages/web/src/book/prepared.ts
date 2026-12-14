// Public Lichess examples (CC0) only. Regenerate with node scripts/prepare-counterplay.ts.
// Supply raw Stockfish readings to the ordinary grader. Never cache a verdict.
import { counterplaySession, type CounterplayExample, type CounterplaySession } from '@chess-coach/shared/counterplay';
import type { Engine, Score } from '@chess-coach/shared/engine';
import data from './prepared.json' with { type: 'json' };

declare const __COUNTERPLAY_ENGINE__: string;

type Reading = [restricted: boolean, move: string, score: Score, depth: number];
type Position = [suffix: string[], fen: string, lines: Reading[]];
export interface PreparedReadings {
  digest: string;
  nodes: number;
  cards: Record<CounterplayExample, { startFen: string; moves: readonly string[]; positions: Position[] }>;
}

// JSON imports infer arrays rather than tuples. The generator supplies the
// schema and the replay test exercises every reading in this file.
const readings = data as unknown as PreparedReadings;

/** The caller starts the browser Engine lazily on a miss. Keep the one-move
 * projection private to this session. It isn't a complete analysis line. */
export function preparedExample(name: CounterplayExample, fallback: Engine['analyse']): CounterplaySession {
  if (typeof __COUNTERPLAY_ENGINE__ === 'undefined' || __COUNTERPLAY_ENGINE__ !== readings.digest ||
      !Object.hasOwn(readings.cards, name)) return counterplaySession(fallback);
  const { startFen, moves, positions } = readings.cards[name];
  const index = new Map(positions.map(([suffix, fen, lines]) => [JSON.stringify([fen, [...moves, ...suffix]]), lines]));
  return counterplaySession((fen, options, onProgress) => {
    const { history, searchMoves } = options;
    if (!onProgress && history?.startFen === startFen && options.nodes === readings.nodes && options.multiPv === 1 &&
        options.clearHash && options.reproducible && options.depth === undefined && options.movetime === undefined &&
        (searchMoves === undefined || searchMoves.length === 1)) {
      const lines = index.get(JSON.stringify([fen, history.moves]));
      const hit = lines?.find(([forced, move]) => (forced ? move : undefined) === searchMoves?.[0]);
      if (hit) {
        const [, move, score, depth] = hit;
        return Promise.resolve({ fen, depth, lines: [{ pv: [move], score, depth }] });
      }
    }
    return fallback(fen, options, onProgress);
  });
}
