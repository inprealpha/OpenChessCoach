import type { Analysis, Engine } from '@chess-coach/shared/engine';
import { createNodeEngine } from '../../packages/backend/src/engine/node-engine.ts';

// Opt in only where grading is setup, never when exercising the Engine or Review lifecycle.
// Single-threaded Stockfish clears its history before each search. Keep only completed
// fixed-depth results within this Playwright worker, never a promise or a test-owned object.
export function reviewEngine(start: () => Promise<Engine> = () => createNodeEngine(1)) {
  const results = new Map<string, Analysis>();
  return async (): Promise<Engine> => {
    const engine = await start();
    return {
      async analyse(fen, options, progress) {
        const { depth, multiPv, signal, nodes, movetime } = options;
        if (!depth || signal || progress || nodes !== undefined || movetime !== undefined) {
          return engine.analyse(fen, options, progress);
        }
        const key = JSON.stringify([fen, depth, multiPv]);
        const hit = results.get(key);
        if (hit) return structuredClone(hit);
        const analysis = await engine.analyse(fen, options);
        if (analysis.depth === depth) results.set(key, structuredClone(analysis));
        return analysis;
      },
      bestMove: engine.bestMove.bind(engine),
      threat: engine.threat.bind(engine),
      stop: engine.stop.bind(engine),
      dispose: engine.dispose.bind(engine),
    };
  };
}
