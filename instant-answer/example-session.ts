// Supply the build's private readings and identity once when loading the exercises.
// The example name selects an index. The game and search must still match exactly.
import type { CounterplayExample, counterplaySession } from '@chess-coach/shared/counterplay';
import type { Engine, Score } from '@chess-coach/shared/engine';

type Reading = [restricted: boolean, move: string, score: Score, depth: number];
type Position = [suffix: string[], fen: string, lines: Reading[]];
export interface ExampleReadings {
  digest: string;
  nodes: number;
  cards: Record<CounterplayExample, { startFen: string; moves: string[]; positions: Position[] }>;
}

export function prepareExamples(
  session: typeof counterplaySession, digest: string | undefined, readings: ExampleReadings,
) {
  return (name: CounterplayExample, live: Engine['analyse']) => {
    if (!digest || digest !== readings.digest || !Object.hasOwn(readings.cards, name)) return session(live);
    const { startFen, moves, positions } = readings.cards[name];
    const indexed = new Map(positions.map(([suffix, fen, lines]) => [JSON.stringify([fen, [...moves, ...suffix]]), lines]));
    return session((fen, options, onProgress) => {
      const { history, searchMoves } = options;
      if (!onProgress && history?.startFen === startFen && options.nodes === readings.nodes && options.multiPv === 1 &&
          options.clearHash && options.reproducible && options.depth === undefined && options.movetime === undefined &&
          (searchMoves === undefined || (searchMoves.length === 1 && typeof searchMoves[0] === 'string'))) {
        const lines = indexed.get(JSON.stringify([fen, history.moves]));
        const found = lines?.find(([forced, move]) => (forced ? move : undefined) === searchMoves?.[0]);
        if (found) {
          // The checker uses just the first move. Never expose this as general analysis.
          const [, move, score, depth] = found;
          return Promise.resolve({ fen, depth, lines: [{ pv: [move], score, depth }] });
        }
      }
      return live(fen, options, onProgress);
    });
  };
}
