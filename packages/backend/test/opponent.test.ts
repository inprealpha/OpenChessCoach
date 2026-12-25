// The opponent that plays like a person: Maia-3's chances, drawn as they come.
import { INITIAL_FEN } from '@chess-coach/shared/chess';
import { offeredOpponent, READ_AT, readLevel } from '@chess-coach/shared/player-level';
import type { EngineGameRecord } from '@chess-coach/shared/protocol';
import { describe, expect, it, vi } from 'vitest';
import { opponentMove } from '../src/opponent.ts';
import { updateProfile } from '../src/profile.ts';
import type { TemptingMovesRequest } from '../src/tempting-moves/port.ts';
import { knownPlayerMaiaRating } from '../src/tempting-moves/rating.ts';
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
    expect(await c.request('opponent.info', {})).toEqual({ human: true, rating: null, asksReply: true, level: { start: 1200, linked: false, games: [] } });
    updateProfile(app.app.db, { rating: { site: 'chesscom', username: 'Owner', rating: 1500, pool: 'chess_rapid' } });
    expect(await c.request('opponent.info', {})).toEqual({ human: true, rating: 1620, asksReply: true, level: { start: 1620, linked: true, games: [] } });
  });

  it('starts from the rating the Player Profile shows, also from a time control that doesn’t convert', async () => {
    const app = await instance();
    const c = await client(app);
    updateProfile(app.app.db, { rating: { site: 'lichess', username: 'Owner', rating: 1200, pool: 'classical' } });
    const { level } = await c.request('opponent.info', {});
    expect(level).toEqual({ start: 1200, linked: false, games: [] });
    expect(offeredOpponent(level)).toEqual({ strength: 1200 });
    expect((await c.request('profile.get', {})).lichessRating).toBe(1200);
  });

  /** Maia-3 as if the Player were rated 800: their moves are likeliest there. */
  const likeAt800 = async (app: Awaited<ReturnType<typeof instance>>, asked: TemptingMovesRequest[] = []) => {
    app.app.context.temptingMoves.suggestMaia = async (req) => {
      asked.push(req);
      const p = Math.exp(-1 - Math.abs(req.rating! - 800) / 400);
      return { moves: [], probabilities: new Map([['e2e4', p], ['f2f3', p / 2], ['g1f3', p]]) };
    };
    return asked;
  };
  const playedGame = (n: number, over: Partial<EngineGameRecord> = {}): EngineGameRecord => {
    const at = new Date(Date.UTC(2026, 0, 1, n)).toISOString();
    return { clientId: `level-game-${n}`, playerSide: 'white', strength: 1200, moves: ['e2e4', 'e7e5', 'g1f3', 'b8c6'], result: '0-1', termination: 'resignation', startedAt: at, finishedAt: at, ...over };
  };

  it('reads the Player’s own moves once a game is over, a move they took back in place of the second try', async () => {
    const app = await instance({ temptingMoves: withModel(CHANCES) });
    const asked = await likeAt800(app);
    const c = await client(app);
    await c.request('games.saveEngineGame', { game: playedGame(1, { looks: [{ position: INITIAL_FEN, uci: 'f2f3', at: '2026-01-01T01:00:00.000Z', takenBack: true }] }) });
    const { level } = await c.request('opponent.info', {});
    // Two moves, each at the four ratings, both read with the game so far.
    expect(asked.filter((r) => r.moves.length % 2 === 0).map((r) => [r.moves.length, r.rating])).toEqual(expect.arrayContaining([0, 2].flatMap((ply) => READ_AT.map((at) => [ply, at]))));
    expect(level.games).toHaveLength(1);
    // The move taken back (half as likely) and then the other: the second try isn't in it.
    expect(level.games[0]).toMatchObject({ strength: 1200, score: -1 });
    expect(level.games[0]!.moves![1]).toBeCloseTo(-2 + Math.log(0.5), 2);
    const reads = () => asked.filter((r) => r.rating !== undefined).length;
    const before = reads();
    await c.request('opponent.info', {});
    expect(reads()).toBe(before);
  });

  it('reads the moves while the game is on, so nothing is left to read when it ends', async () => {
    const app = await instance({ temptingMoves: withModel(CHANCES) });
    const asked = await likeAt800(app);
    const c = await client(app);
    // The first move was taken back, and what the Player played first is what counts.
    for (const moves of [['f2f3'], ['e2e4'], ['e2e4', 'e7e5', 'g1f3']]) await c.request('opponent.heard', { moves });
    expect(asked.map((r) => [r.moves.length, r.rating])).toEqual([0, 0, 2].flatMap((ply) => READ_AT.map((at) => [ply, at])));
    asked.length = 0;
    await c.request('games.saveEngineGame', { game: playedGame(1, { looks: [{ position: INITIAL_FEN, uci: 'f2f3', at: '2026-01-01T01:00:00.000Z', takenBack: true }] }) });
    const { level } = await c.request('opponent.info', {});
    expect(level.games[0]!.moves![1]).toBeCloseTo(-2 + Math.log(0.5), 2);
    expect(asked.filter((r) => r.rating !== undefined)).toEqual([]);
    await expect(c.request('opponent.heard', { moves: ['e2e5'] })).rejects.toMatchObject({ code: 'bad-request' });
  });

  it('uses that level wherever the Player has no linked rating', async () => {
    const app = await instance({ temptingMoves: withModel(CHANCES) });
    await likeAt800(app);
    const c = await client(app);
    expect(knownPlayerMaiaRating(app.app.db)).toBeUndefined();
    for (const n of [1, 2, 3]) await c.request('games.saveEngineGame', { game: playedGame(n) });
    // Several games are read without anybody waiting.
    const { level, rating } = await vi.waitFor(async () => {
      const info = await c.request('opponent.info', {});
      expect(info.level.games.filter((g) => g.moves)).toHaveLength(3);
      return info;
    });
    const read = readLevel(level);
    expect(read).toBeLessThan(1000);
    // The number itself moves a little after every game, so only a linked rating is shown as "You are about".
    expect(rating).toBeNull();
    expect(knownPlayerMaiaRating(app.app.db)).toBe(read);
    expect((await c.request('profile.get', {})).lichessRating).toBe(read);
    updateProfile(app.app.db, { rating: { site: 'lichess', username: 'Owner', rating: 1700, pool: 'blitz' } });
    expect(knownPlayerMaiaRating(app.app.db)).toBe(1700);
  });

  it('goes by the level the Player picks, at once, and by the games after that', async () => {
    const app = await instance({ temptingMoves: withModel(CHANCES) });
    const c = await client(app);
    const offered = async () => offeredOpponent((await c.request('opponent.info', {})).level).strength;
    for (const n of [1, 2, 3]) await c.request('games.saveEngineGame', { game: playedGame(n) });
    const before = await offered();
    await c.request('profile.update', { level: 'beginner' });
    const picked = await c.request('opponent.info', {});
    expect(picked.level.games).toEqual([]);
    expect(await offered()).toBeLessThan(before);
    // Saving the same level again isn't picking it.
    await c.request('games.saveEngineGame', { game: playedGame(4) });
    await c.request('profile.update', { level: 'beginner' });
    expect((await c.request('opponent.info', {})).level.games).toHaveLength(1);
  });

  it('goes by the results without the model, and leaves playing on and the Engine at full strength out', async () => {
    const app = await instance();
    const c = await client(app);
    await c.request('games.saveEngineGame', { game: playedGame(1, { startFen: '4k3/4p3/8/8/8/8/4P3/4K2R w K - 0 40', moves: [] }) });
    await c.request('games.saveEngineGame', { game: playedGame(2, { strength: 4 }) });
    const offered = async () => offeredOpponent((await c.request('opponent.info', {})).level);
    expect(await offered()).toEqual({ strength: 1200 });
    let last = 0;
    for (const n of [3, 4, 5]) last = (await c.request('games.saveEngineGame', { game: playedGame(n) })).game.id;
    expect(await offered()).toMatchObject({ from: 1200 });
    await c.request('games.delete', { gameId: last });
    expect((await c.request('opponent.info', {})).level.games).toEqual([{ strength: 1200, score: -1 }, { strength: 1200, score: -1 }]);
  });
});
