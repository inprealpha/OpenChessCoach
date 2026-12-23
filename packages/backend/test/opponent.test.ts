// The opponent that plays like a person: Maia-3's chances, drawn as they come.
import { describe, expect, it } from 'vitest';
import { drawMove, opponentMove, temperature } from '../src/opponent.ts';
import { updateProfile } from '../src/profile.ts';
import type { TemptingMovesRequest } from '../src/tempting-moves/port.ts';
import { TemptingMovesService } from '../src/tempting-moves/service.ts';
import { client, instance } from './helpers.ts';

const CHANCES = new Map([['e7e5', 0.6], ['c7c5', 0.3], ['g7g5', 0.1]]);

/** A desktop whose model is in place and gives these chances. */
function withModel(chances: ReadonlyMap<string, number>, requests: TemptingMovesRequest[] = []): TemptingMovesService {
  const downloader = { path: import.meta.filename, state: () => ({ model: 'ready', detail: 'test' }), start: () => {}, stop: async () => {} };
  return new TemptingMovesService({
    local: {
      downloader: downloader as never,
      load: async () => ({
        name: 'maia',
        suggest: async (req) => {
          requests.push(req);
          return { moves: [...chances.keys()], probabilities: chances };
        },
      }),
    },
    fallback: { name: 'opus', suggest: () => Promise.reject(new Error('an opponent must never ask a language model')) },
  });
}

describe('drawing a move', () => {
  it('plays each move as often as people do, the bad ones included', () => {
    const count: Record<string, number> = {};
    for (let i = 0; i < 1000; i++) {
      const uci = drawMove(CHANCES, 1, i / 1000)!;
      count[uci] = (count[uci] ?? 0) + 1;
    }
    for (const [uci, p] of CHANCES) expect(count[uci]! / 1000).toBeCloseTo(p, 2);
  });

  it('keeps closer to the likelier moves at higher ratings', () => {
    expect([800, 1300, 1600, 1900, 2000].map(temperature)).toEqual([1, 1, 0.9, 0.8, 0.8]);
    // The bad move's share falls from 10% to 6.6%.
    expect(drawMove(CHANCES, 1, 0.92)).toBe('g7g5');
    expect(drawMove(CHANCES, 0.8, 0.92)).toBe('c7c5');
  });

  it('has a move for every number in range, and none without chances', () => {
    expect(drawMove(CHANCES, 1, 0)).toBe('e7e5');
    expect(drawMove(CHANCES, 1, 1 - Number.EPSILON)).toBe('g7g5');
    expect(drawMove(new Map(), 1, 0.5)).toBeUndefined();
  });
});

describe('the opponent on the desktop', () => {
  it('asks Maia-3 at the opponent’s rating, with the game so far', async () => {
    const requests: TemptingMovesRequest[] = [];
    expect(await opponentMove(withModel(CHANCES, requests), { moves: ['e2e4'], rating: 1400 }, undefined, () => 0.7)).toBe('c7c5');
    expect(requests).toMatchObject([{ moves: ['e2e4'], rating: 1400 }]);
  });

  it('plays on from a position that is not the usual start', async () => {
    const requests: TemptingMovesRequest[] = [];
    const startFen = '4k3/4p3/8/8/8/8/4P3/4K2R w K - 0 40';
    const replies = new Map([['e7e5', 1]]);
    expect(await opponentMove(withModel(replies, requests), { startFen, moves: ['e2e4'], rating: 1400 })).toBe('e7e5');
    expect(requests).toMatchObject([{ startFen, moves: ['e2e4'] }]);
  });

  it('gives no move without the model, so the browser’s Engine plays, and never asks a language model', async () => {
    const fallback = { name: 'opus' as const, suggest: () => Promise.reject(new Error('asked')) };
    expect(await opponentMove(new TemptingMovesService({ fallback }), { moves: ['e2e4'], rating: 1400 })).toBeNull();
  });

  it.each([
    ['a rating no opponent has', { moves: [], rating: 4 }],
    ['an illegal move', { moves: ['e2e5'], rating: 1400 }],
    ['moves that are not moves', { moves: [1], rating: 1400 }],
    ['a start that is not a position', { startFen: 'nonsense', moves: [], rating: 1400 }],
    ['a game that is over', { moves: ['f2f3', 'e7e5', 'g2g4', 'd8h4'], rating: 1400 }],
  ])('refuses %s', async (_, req) => {
    await expect(opponentMove(withModel(CHANCES), req)).rejects.toMatchObject({ code: 'bad-request' });
  });

  it('answers a paired device, and says how it plays and where the Player stands on its scale', async () => {
    const app = await instance({ temptingMoves: withModel(CHANCES) });
    const c = await client(app);
    expect(['e7e5', 'c7c5', 'g7g5']).toContain((await c.request('opponent.move', { moves: ['e2e4'], rating: 800 })).move);
    expect(await c.request('opponent.info', {})).toEqual({ human: true, rating: null });
    updateProfile(app.app.db, { rating: { site: 'chesscom', username: 'Owner', rating: 1500, pool: 'chess_rapid' } });
    expect(await c.request('opponent.info', {})).toEqual({ human: true, rating: 1620 });
  });
});
