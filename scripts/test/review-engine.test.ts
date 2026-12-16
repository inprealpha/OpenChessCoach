import { expect, it, vi } from 'vitest';
import type { Engine } from '@chess-coach/shared/engine';
import { reviewEngine } from '../../e2e/fixtures/review-engine.ts';

const search = { depth: 10, multiPv: 5 };
const result = { fen: 'a', depth: 10, lines: [{ score: { cp: 5 }, pv: ['e2e4'], depth: 10 }] };

function fixture() {
  const analyse = vi.fn<Engine['analyse']>(async () => structuredClone(result));
  const start = reviewEngine(async () => ({
    analyse, bestMove: vi.fn(), threat: vi.fn(), stop: vi.fn(), dispose: vi.fn(),
  }));
  return { start, analyse };
}

it('reuses the exact search but no mutable lines between Review journeys', async () => {
  const { start, analyse } = fixture();
  const first = await start();
  const second = await start();
  (await first.analyse('a', search)).lines[0]!.pv.pop();
  (await second.analyse('a', search)).lines.pop();
  expect(await second.analyse('a', search)).toEqual(result);
  expect(analyse).toHaveBeenCalledTimes(1);

  await second.analyse('b', search);
  await second.analyse('a', { ...search, multiPv: 1 });
  await second.analyse('a', { ...search, depth: 9 });
  await second.analyse('a', { ...search, signal: AbortSignal.abort() });
  await second.analyse('a', { ...search, movetime: 10 });
  await second.analyse('a', { ...search, nodes: 100 });
  await second.analyse('a', search, vi.fn());
  expect(analyse).toHaveBeenCalledTimes(8);
});

it('does not save failed or incomplete searches', async () => {
  const { start, analyse } = fixture();
  analyse.mockRejectedValueOnce(new Error('failed')).mockResolvedValueOnce({ ...result, depth: 6 });
  const engine = await start();
  await expect(engine.analyse('a', search)).rejects.toThrow('failed');
  expect((await engine.analyse('a', search)).depth).toBe(6);
  expect(await engine.analyse('a', search)).toEqual(result);
  expect(analyse).toHaveBeenCalledTimes(3);
});
