import { describe, expect, it, vi } from 'vitest';
import { INITIAL_FEN, playLine } from '@chess-coach/shared/chess';
import type { Analysis } from '@chess-coach/shared/engine';
import { compareNextTurn } from '../src/engine/next-turn.ts';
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
  it('checks both replies, sums Best and Good, grades one extra move and leaves the rest unknown', async () => {
    const { run, model, analyse } = example();
    const result = await run();
    expect(result.kind).toBe('ranked');
    if (!('lines' in result)) throw new Error('Missing lines');
    expect(result.sample).toBe(false);
    expect(result.lines[0]).toMatchObject({ move: 'e2e4', reply: 'e7e5', lower: 0.75 });
    expect(result.lines[0].upper).toBeCloseTo(0.79);
    expect(result.lines[1].upper).toBeCloseTo(0.2);
    expect(analyse).toHaveBeenCalledTimes(11);
    expect(model.localPolicy).toHaveBeenCalledTimes(6);
    for (const first of ['e2e4', 'd2d4']) {
      for (const reply of ['e7e5', 'c7c5']) {
        expect(model.localPolicy).toHaveBeenCalledWith({ ...start, moves: [first, reply], rating: 1420, opponentRating: 1420, signal });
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
