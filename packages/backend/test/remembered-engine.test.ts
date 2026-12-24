// The Engine memory `npm run verify` keeps between runs: the same answers, and never half a search.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { INITIAL_FEN } from '@chess-coach/shared/chess';
import { EngineCancelled, type Analysis, type Engine } from '@chess-coach/shared/engine';
import { expect, it, vi } from 'vitest';
import { memoryOnDisk, remembering } from '../src/verify/remembered-engine.ts';

function counted(reached = 10) {
  const analyse = vi.fn(async (fen: string): Promise<Analysis> => ({ fen, depth: reached, lines: [{ pv: ['e2e4'], score: { cp: 30 }, depth: reached }] }));
  return { analyse, engine: { analyse, stop: () => {}, dispose: () => {} } as unknown as Engine };
}

it('a later run repeats what an earlier one found, and searches anything else', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'engine-memory-'));
  const first = counted();
  const found = await remembering(first.engine, memoryOnDisk(dir)).analyse(INITIAL_FEN, { depth: 10, multiPv: 5 });
  const later = counted();
  const engine = remembering(later.engine, memoryOnDisk(dir));
  expect(await engine.analyse(INITIAL_FEN, { depth: 10, multiPv: 5 })).toEqual(found);
  expect(later.analyse).not.toHaveBeenCalled();
  await engine.analyse(INITIAL_FEN, { depth: 12, multiPv: 5 });
  await engine.analyse(INITIAL_FEN, { depth: 10, multiPv: 1 });
  await engine.analyse(INITIAL_FEN, { multiPv: 5, movetime: 10 });
  expect(later.analyse).toHaveBeenCalledTimes(3);
  await expect(engine.analyse(INITIAL_FEN, { depth: 10, multiPv: 5, signal: AbortSignal.abort() })).rejects.toThrow(EngineCancelled);
});

it('a search that was stopped early is not remembered', async () => {
  const { engine, analyse } = counted(4);
  const remembered = remembering(engine, new Map());
  await remembered.analyse(INITIAL_FEN, { depth: 10, multiPv: 5 });
  await remembered.analyse(INITIAL_FEN, { depth: 10, multiPv: 5 });
  expect(analyse).toHaveBeenCalledTimes(2);
});
