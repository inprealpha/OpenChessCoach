// The opponent that plays like a person: Maia-3's chances, drawn as they come.
import { describe, expect, it } from 'vitest';
import { opponentMove } from '../src/opponent.ts';
import { updateProfile } from '../src/profile.ts';
import type { TemptingMovesRequest } from '../src/tempting-moves/port.ts';
import { TemptingMovesService } from '../src/tempting-moves/service.ts';
import { client, instance } from './helpers.ts';

const CHANCES = new Map([['e7e5', 0.6], ['c7c5', 0.3], ['g7g5', 0.1]]);

/** A desktop whose model is in place and gives these chances. */
function withModel(chances: ReadonlyMap<string, number>, requests: TemptingMovesRequest[] = []): TemptingMovesService {
  const downloader = { path: import.meta.filename, state: () => ({ model: 'ready', detail: 'test' }), start: () => {}, stop: async () => {}, readModel: () => new Uint8Array() };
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
  });
}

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

  it('gives no move without the model, so the browser’s Engine plays, and never uses another picker', async () => {
    const model = { name: 'fake' as const, suggest: () => Promise.reject(new Error('asked')) };
    expect(await opponentMove(new TemptingMovesService({ model }), { moves: ['e2e4'], rating: 1400 })).toBeNull();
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
    expect(await c.request('opponent.info', {})).toEqual({ human: true, rating: null, asksReply: true, next: null });
    updateProfile(app.app.db, { rating: { site: 'chesscom', username: 'Owner', rating: 1500, pool: 'chess_rapid' } });
    expect(await c.request('opponent.info', {})).toEqual({ human: true, rating: 1620, asksReply: true, next: null });
  });

  it('offers the opponent the finished Engine Games lead to, and leaves playing on out', async () => {
    const app = await instance({ temptingMoves: withModel(CHANCES) });
    const c = await client(app);
    let n = 0;
    const lose = async (playerSide: 'white' | 'black', startFen?: string) => {
      const at = new Date(Date.UTC(2026, 0, 1, ++n)).toISOString();
      const game = { clientId: `lost-game-${n}`, playerSide, strength: 1000, moves: [], result: playerSide === 'white' ? '0-1' : '1-0', termination: 'resignation', startedAt: at, finishedAt: at, ...(startFen ? { startFen } : {}) } as const;
      return (await c.request('games.saveEngineGame', { game: { ...game, moves: [...game.moves] } })).game.id;
    };
    const next = async () => (await c.request('opponent.info', {})).next;
    await lose('white');
    await lose('black');
    await lose('white', '4k3/4p3/8/8/8/8/4P3/4K2R w K - 0 40');
    expect(await next()).toEqual({ strength: 1000, ahead: -2 });
    const last = await lose('black');
    expect(await next()).toEqual({ strength: 800, ahead: 0, from: 1000 });
    await c.request('games.delete', { gameId: last });
    expect(await next()).toEqual({ strength: 1000, ahead: -2 });
  });
});
