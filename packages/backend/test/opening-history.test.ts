import { expect, it, vi } from 'vitest';
import { parsePgnGames, parseSinglePgn } from '@chess-coach/shared/pgn';
import { transaction } from '../src/db.ts';
import { deleteGame, importSiteGame, openingHistory } from '../src/games.ts';
import { updateProfile } from '../src/profile.ts';
import { recordedFetch } from '../src/verify/recorded-sites.ts';
import { client, instance, rows } from './helpers.ts';

const lichess = { site: 'lichess', username: 'CoachVerify' } as const;
const chesscom = { site: 'chesscom', username: 'CoachVerify' } as const;

it('reads only the linked site, on the recorded side, and follows changes and deletions immediately', async () => {
  const app = await instance({ seed: 'empty' });
  const c = await client(app);
  const history = () => c.request('games.openingHistory', {});
  expect(await history()).toEqual({ linked: false, games: [] });
  await c.request('games.importUser', lichess);
  await c.request('games.importUser', chesscom);
  expect(await history()).toEqual({ linked: false, games: [] });
  await c.request('profile.update', { rating: lichess });
  // The first two games were played on the same day. The third was as Black.
  const { games } = await history();
  expect(games).toEqual([
    { id: 3, playerSide: 'black', date: '2013-01-01', moves: 'e2e4 e7e5 g1f3 d7d6 b1c3 c8g4 h2h3 g4h5 g2g4 h5g6'.split(' ') },
    { id: 2, playerSide: 'white', date: '2012-12-31', moves: 'e2e4 d7d5 e4d5 d8d5 d2d3 e7e5 b1c3 f8b4 c1d2 b4c3'.split(' ') },
    { id: 1, playerSide: 'white', date: '2012-12-31', moves: 'e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 a2a3 d8f6 b2b4 c5b6'.split(' ') },
  ]);
  await c.request('games.setSide', { gameId: 3, playerSide: 'white' });
  expect((await history()).games).toEqual(games.slice(1));
  await c.request('games.setSide', { gameId: 3, playerSide: 'black' });
  await c.request('games.delete', { gameId: 1 });
  await c.request('games.importUser', lichess);
  expect((await history()).games).toEqual(games.slice(0, 2));
  // The same name on chess.com, with a different case, is a separate account.
  await c.request('profile.update', { rating: chesscom });
  expect((await history()).games.map((g) => g.id)).toEqual([6, 5, 4]);
  await c.request('profile.update', { rating: null });
  expect(await history()).toEqual({ linked: false, games: [] });
});

it('ignores client-supplied identity, game, grade and moves, and never exports PGNs or calls a model', async () => {
  const fetch = vi.fn(recordedFetch({
    'https://lichess.org/api/user/Friend': { status: 200, body: { perfs: {} } },
    'https://lichess.org/api/games/user/Friend': {
      status: 200, body: JSON.stringify({ id: 'friend01', status: 'resign', pgn: '[White "Friend"]\n[Black "PrivateOpponent"]\n\n1. d4 d5 2. c4 1-0' }),
    },
  }));
  const app = await instance({ seed: 'empty', fetch });
  const c = await client(app);
  const friend = { site: 'lichess', username: 'Friend' } as const;
  await c.request('games.importUser', friend);
  await c.request('games.importSample', {});
  await c.request('games.saveEngineGame', {
    game: {
      clientId: 'engine01', playerSide: 'white', strength: 1, moves: ['e2e4', 'e7e5', 'g1f3'],
      result: '1-0', termination: 'resignation', startedAt: '2026-01-01T12:00:00Z', finishedAt: '2026-01-01T12:01:00Z',
    },
  });
  await c.request('profile.update', { rating: lichess });
  const pgn = '[Site "https://lichess.org/pasted01"]\n[White "CoachVerify"]\n[Black "Friend"]\n\n1. e4 e5 2. Nf3 Nc6 1-0';
  const { game } = await c.request('games.importPgn', { pgn, playerSide: 'white' });
  await c.request('games.get', { gameId: game.id });
  const forged = { ...friend, gameId: game.id, playerSide: 'black', moves: ['a2a4'], grade: 'Best', pgn, limit: 99999 } as never;
  expect(await c.request('games.openingHistory', forged)).toEqual({ linked: true, games: [] });
  await c.request('profile.update', { rating: friend });
  fetch.mockClear();
  const search = vi.spyOn(app.app.context.desktopEngine, 'analyse');
  const predict = vi.spyOn(app.app.context.temptingMoves, 'suggestMaia');
  const result = await c.request('games.openingHistory', forged);
  expect(result).toEqual({ linked: true, games: [{ id: 1, playerSide: 'white', date: null, moves: ['d2d4', 'd7d5', 'c2c4'] }] });
  expect(fetch).not.toHaveBeenCalled();
  expect(search).not.toHaveBeenCalled();
  expect(predict).not.toHaveBeenCalled();
  expect(rows(app, 'SELECT * FROM coach_calls')).toEqual([]);
  const changes = rows(app, 'SELECT total_changes()');
  expect(openingHistory(app.app.db)).toEqual(result);
  expect(rows(app, 'SELECT total_changes()')).toEqual(changes);
});

it('requires a named side, a normal start, a result and two choices, and never treats import time as play time', async () => {
  const app = await instance({ seed: 'empty' });
  const db = app.app.db;
  updateProfile(db, { rating: { site: 'lichess', username: 'White', rating: 1400 } });
  const add = (id: string, head: string, body = '1. e4 e5 2. Nf3 Nc6 1-0') => {
    const pgn = `${head}\n\n${body}`;
    const game = parsePgnGames(pgn)[0]!;
    importSiteGame(db, app.clock, 'lichess', id, game, 'White', pgn);
  };
  const names = '[White "WHITE"]\n[Black "Another"]';
  add('missing', '[Black "Another"]');
  add('ambiguous', '[White "White"]\n[Black "WHITE"]');
  add('unfinished', names, '1. e4 e5 2. Nf3 Nc6 *');
  add('empty', names, '1-0');
  add('short', names, '1. e4 e5 0-1');
  add('one-black', '[Black "White"]', '1. e4 e5 2. Nf3 0-1');
  add('position', `${names}\n[FEN "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1"]`, '1... e5 2. Nf3 Nc6 3. Bb5 0-1');
  expect(openingHistory(db)).toEqual({ linked: true, games: [] });
  add('invalid', `${names}\n[Date "2025.02.29"]`);
  add('undated', names);
  add('leap', `${names}\n[Date "2024.02.29"]`);
  add('old', '[White "Another"]\n[Black "White"]\n[Date "1999.10.10"]', '1. e4 e5 2. Nf3 Nc6 1/2-1/2');
  expect(openingHistory(db).games.map((g) => [g.playerSide, g.date])).toEqual([
    ['white', null], ['white', null], ['white', '2024-02-29'], ['black', '1999-10-10'],
  ]);
});

it('counts a chess.com game once if imported under both URL and UUID, and keeps real repeats', async () => {
  const app = await instance({ seed: 'empty' });
  const db = app.app.db;
  updateProfile(db, { rating: { ...chesscom, rating: 1400 } });
  const url = 'https://www.chess.com/game/live/123';
  const add = (id: string, link?: string) => {
    const tag = link ? `[Link "${link}"]\n` : '';
    const pgn = `${tag}[White "CoachVerify"]\n[Black "One"]\n[UTCDate "2026.01.01"]\n\n1. e4 e5 2. Nf3 Nc6 1-0`;
    importSiteGame(db, app.clock, 'chesscom', id, parseSinglePgn(pgn), chesscom.username, pgn);
  };
  add(url);
  add('first-uuid', url);
  add('second-uuid', `${url}4`);
  // New imports deduplicate by the canonical site link before a second row can be created.
  expect(rows(app, 'SELECT id FROM games ORDER BY id')).toEqual([{ id: 1 }, { id: 2 }]);
  expect(openingHistory(db).games.map((g) => g.id)).toEqual([2, 1]);
  // Older installs can still have both forms. Opening history must deduplicate those too.
  db.prepare(`INSERT INTO games (kind, source, source_id, pgn, start_fen, moves, white, black, player_side, result, opening, played_at, imported_at)
    SELECT kind, source, 'first-uuid', ? || char(10) || pgn, start_fen, moves, white, black, player_side, result, opening, played_at, imported_at
    FROM games WHERE id = 1`).run(`[Link "${url}"]`);
  expect(openingHistory(db).games.map((g) => g.id)).toEqual([3, 2]);
});

it('bounds both the reply and the game-list window when another account has a large archive', async () => {
  const app = await instance({ seed: 'empty' });
  const db = app.app.db;
  updateProfile(db, { rating: { ...lichess, rating: 1400 } });
  const add = (username: string, count: number) => {
    const pgn = `[White "${username}"]\n[Black "Two"]\n\n1. e4 e5 2. Nf3 Nc6 1-0`;
    const game = parseSinglePgn(pgn);
    transaction(db, () => {
      for (let i = 0; i < count; i++) importSiteGame(db, app.clock, 'lichess', username + i, game, username, pgn);
    });
  };
  add(lichess.username, 151);
  const { games, cutoff } = openingHistory(db);
  expect(games).toHaveLength(150);
  expect(games.at(-1)?.id).toBe(2);
  expect(cutoff).toEqual({ limit: 'games', uncertain: true });
  add('Other', 1999);
  expect(openingHistory(db).games.map((g) => g.id)).toEqual([151]);
  expect(openingHistory(db).cutoff).toEqual({ limit: 'list', uncertain: true });
});

it('only flags a cut when an extra game exists and distinguishes earlier days from a split day', async () => {
  const app = await instance({ seed: 'empty' });
  const db = app.app.db;
  updateProfile(db, { rating: { ...lichess, rating: 1400 } });
  function add(name: string, day: string, count: number, prefix: string) {
    const pgn = `[White "${name}"]\n[Black "Two"]\n[UTCDate "2026.10.${day}"]\n\n1. e4 e5 2. Nf3 Nc6 1-0`;
    const game = parseSinglePgn(pgn);
    transaction(db, () => {
      for (let i = 0; i < count; i++) importSiteGame(db, app.clock, 'lichess', prefix + i, game, name, pgn);
    });
  }
  add(lichess.username, '30', 1, 'older');
  add(lichess.username, '31', 150, 'new');
  expect(openingHistory(db).cutoff).toEqual({ limit: 'games', uncertain: false });
  deleteGame(db, 1);
  expect(openingHistory(db).cutoff).toBeUndefined();
  add(lichess.username, '31', 1, 'same');
  expect(openingHistory(db).cutoff).toEqual({ limit: 'games', uncertain: true });
  add('Other', '31', 1850, 'other');
  expect(openingHistory(db).cutoff).toEqual({ limit: 'list', uncertain: true });
  deleteGame(db, 2);
  expect(openingHistory(db).cutoff).toBeUndefined();
  add('Other', '30', 1, 'oldest');
  expect(openingHistory(db).cutoff).toEqual({ limit: 'list', uncertain: false });
});
