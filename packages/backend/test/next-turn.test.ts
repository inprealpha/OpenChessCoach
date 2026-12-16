import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { INITIAL_FEN, playLine } from '@chess-coach/shared/chess';
import type { Analysis } from '@chess-coach/shared/engine';
import { systemClock } from '../src/clock.ts';
import { FakeCoach } from '../src/coach/fake.ts';
import { compareNextTurn } from '../src/engine/next-turn.ts';
import { startApp } from '../src/server.ts';
import type { TemptingMovesRequest } from '../src/tempting-moves/port.ts';
import { TemptingMovesService } from '../src/tempting-moves/service.ts';

const start = { startFen: INITIAL_FEN, moves: [] };
const signal = new AbortController().signal;
const position = (...moves: string[]) => playLine(INITIAL_FEN, moves).at(-1)?.fenAfter ?? INITIAL_FEN;

function example() {
  const positions = new Map<string, Analysis>();
  function set(path: string[], scores: Record<string, number>) {
    const fen = position(...path);
    const lines = Object.entries(scores).map(([uci, cp]) => ({ pv: [uci], depth: 10, score: { cp } }));
    positions.set(fen, { fen, depth: 10, lines });
  }
  set([], { e2e4: 30, d2d4: 22 });
  const predictions = new Map<string, Map<string, number>>();
  for (const first of ['e2e4', 'd2d4']) {
    set([first], { e7e5: -20 });
    predictions.set(first, new Map([['c7c5', 0.7], ['e7e5', 0.3]]));
    for (const reply of ['e7e5', 'c7c5']) {
      set([first, reply], { g1f3: 30, b1c3: 15, a2a3: -150 });
      set([first, reply, 'h2h3'], { b8c6: 150 });
      predictions.set(first + reply, first === 'e2e4'
        ? new Map([['g1f3', 0.4], ['b1c3', 0.35], ['h2h3', 0.15], ['a2a3', 0.06], ['b2b3', 0.04]])
        : new Map([['h2h3', 0.5], ['a2a3', 0.3], ['g1f3', 0.2]]));
    }
  }
  const analyse = vi.fn(async (fen: string) => {
    const analysis = positions.get(fen);
    if (!analysis) throw new Error('Unexpected search: ' + fen);
    return analysis;
  });
  const model = {
    status: () => ({ source: 'maia', model: 'ready', detail: '' } as const),
    localPolicy: vi.fn(async (req: TemptingMovesRequest) => predictions.get(req.moves.join(''))),
  };
  const run = () => compareNextTurn(start, { analyse }, model, 1420, signal);
  return { run, set, predictions, model, analyse };
}

describe('comparing next turns', () => {
  it('keeps the Evans Gambit pair stable with normal desktop settings, cold and cached', async () => {
    const dataDir = mkdtempSync(join(tmpdir(), 'next-turn-'));
    const app = await startApp({
      dataDir, host: '127.0.0.1', port: 0, webRoot: '', verify: false,
      clock: systemClock, coach: new FakeCoach(), version: 'test',
      engine: { depth: 14, multiPv: 5, singleThread: false },
    });
    try {
      const { comparisonEngine, desktopEngine, temptingMoves } = app.context;
      expect(comparisonEngine).not.toBe(desktopEngine);
      const moves = 'e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 b2b4 c5b4 c2c3 b4a5 d2d4 e5d4 e1g1'.split(' ');
      const progress = vi.fn();
      const run = () => compareNextTurn({ ...start, moves }, comparisonEngine, temptingMoves, 1500, signal, progress);
      const first = await run();
      expect(first).toMatchObject({ lines: expect.arrayContaining([
        expect.objectContaining({ move: 'g8e7', reply: 'c3d4' }),
        expect.objectContaining({ move: 'g8f6', reply: 'e4e5' }),
      ]) });
      expect(progress.mock.calls).toEqual([[0, 2], [1, 2]]);
      expect(await run()).toEqual(first);
    } finally {
      await app.close();
      rmSync(dataDir, { recursive: true, force: true });
    }
  });

  it('checks both replies, sums Best and Good, grades one extra move and leaves the rest unknown', async () => {
    const { run, model, analyse } = example();
    const result = await run();
    expect(result.kind).toBe('ranked');
    if (!('lines' in result)) throw new Error('Missing lines');
    expect(result.sample).toBe(false);
    expect(result.rating).toBe(1420);
    expect(result.lines[0]).toMatchObject({ move: 'e2e4', reply: 'e7e5', lower: 0.75 });
    expect(result.lines[0].upper).toBeCloseTo(0.79);
    expect(result.lines[1].upper).toBeCloseTo(0.2);
    expect(analyse).toHaveBeenCalledTimes(11);
    expect(model.localPolicy).toHaveBeenCalledTimes(6);
    for (const first of ['e2e4', 'd2d4']) {
      for (const reply of ['e7e5', 'c7c5']) {
        expect(analyse).toHaveBeenCalledWith(position(first, reply, 'h2h3'), 1, signal);
        expect(model.localPolicy).toHaveBeenCalledWith({ ...start, moves: [first, reply], rating: 1420, opponentRating: 1420, signal });
      }
    }
  });

  it('ranks a ten-point gap in either order but keeps smaller gaps unranked', async () => {
    const { run, predictions } = example();
    for (const better of ['e2e4', 'd2d4']) {
      for (const gap of [0.099, 0.1]) {
        for (const first of ['e2e4', 'd2d4']) {
          const good = first === better ? 0.5 : 0.5 - gap;
          for (const reply of ['e7e5', 'c7c5']) {
            predictions.set(first + reply, new Map([['a2a3', 1 - good], ['g1f3', good]]));
          }
        }
        const result = await run();
        expect(result.kind).toBe(gap === 0.1 ? 'ranked' : 'unclear');
        if (result.kind === 'ranked') expect(result.lines[0].move).toBe(better);
      }
    }
  });

  it('does not rank if the likely reply reverses the result against strongest resistance', async () => {
    const { run, predictions } = example();
    predictions.set('e2e4c7c5', new Map([['a2a3', 1]]));
    expect(await run()).toMatchObject({ kind: 'unclear' });
  });

  it('cannot rank on checked moves alone when the unchecked weight overlaps', async () => {
    const { run, predictions } = example();
    predictions.set('d2d4e7e5', new Map([['h2h3', 0.2], ['b2b3', 0.2], ['a2a4', 0.2], ['c2c3', 0.2], ['g1f3', 0.2]]));
    expect(await run()).toMatchObject({ kind: 'unclear' });
  });

  it('withholds comparisons when only one move holds at the root or a deeper search refutes one', async () => {
    const { run, set, model } = example();
    set(['e2e4'], { e7e5: 200 });
    expect(await run()).toEqual({ kind: 'insufficient' });
    set([], { e2e4: 30, d2d4: -200 });
    expect(await run()).toEqual({ kind: 'insufficient' });
    expect(model.localPolicy).not.toHaveBeenCalled();
  });

  it('withholds a line when a reply outside both forecasts can draw by repetition', async () => {
    const { set, predictions, model, analyse } = example();
    const run = (moves: string[]) => {
      set(moves, { f3g1: 120, d2d4: 115 });
      for (const first of ['f3g1', 'd2d4']) {
        const path = [...moves, first];
        set(path, { e7e5: -115 });
        set([...path, 'e7e5'], { b1c3: 120 });
        predictions.set(path.join(''), new Map([['e7e5', 1]]));
        predictions.set([...path, 'e7e5'].slice(-7).join(''), new Map([['b1c3', 1]]));
      }
      return compareNextTurn({ ...start, moves }, { analyse }, model, 1500, signal);
    };
    // After Ng1, Black can play Ng8 instead of e5 and end the game on the third visit.
    expect(await run(['g1f3', 'g8f6'])).toMatchObject({ kind: 'unclear' });
    const cycle = ['g1f3', 'g8f6', 'f3g1', 'f6g8'];
    expect(await run([...cycle, 'g1f3', 'g8f6'])).toEqual({ kind: 'repetition', at: 'line' });
    expect(await run([...cycle, ...cycle])).toEqual({ kind: 'repetition', at: 'board' });
  });

  it('also rejects a refutation discovered on the next turn', async () => {
    const { run, set } = example();
    set(['e2e4', 'c7c5'], { g1f3: -250 });
    expect(await run()).toEqual({ kind: 'insufficient' });
  });

  it('stops without remote calls on unavailable or failed inference, and rejects illegal histories', async () => {
    const { run, predictions, analyse } = example();
    const suggest = vi.fn();
    const service = new TemptingMovesService({ fallback: { name: 'opus', suggest } });
    const request = (moves: string[]) => compareNextTurn({ ...start, moves }, { analyse }, service, 1500, signal);
    await expect(request(['e2e5'])).rejects.toMatchObject({ code: 'bad-request' });
    expect(await request(['f2f3', 'e7e5', 'g2g4', 'd8h4'])).toEqual({ kind: 'insufficient' });
    expect(await request([])).toEqual({ kind: 'unavailable' });
    expect(analyse).not.toHaveBeenCalled();
    expect(suggest).not.toHaveBeenCalled();
    predictions.delete('d2d4c7c5');
    expect(await run()).toEqual({ kind: 'unavailable' });
  });
});
