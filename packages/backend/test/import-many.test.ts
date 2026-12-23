import { describe, expect, it } from 'vitest';
import { PGN_FIXTURES } from '../../shared/test/golden.ts';
import { client, instance, rows } from './helpers.ts';

const game = (white: string, black: string, moves: string, date = '2024.01.01') => `[Event "Club night"]\n[White "${white}"]\n[Black "${black}"]\n[Date "${date}"]\n\n${moves}`;
const A = game('Me', 'Ann', '1. e4 e5 2. Nf3 Nc6 1-0');
const B = game('Bob', 'me', '1. d4 d5 2. c4 e6 0-1');
const C = game('Bob', 'Ann', '1. c4 e5 2. Nc3 Nf6 1/2-1/2');

describe('importing a PGN with several games', () => {
  it('asks whose games they are before importing any, then takes the Player’s side from their name', async () => {
    const app = await instance({ seed: 'empty' });
    const c = await client(app);
    const pgn = [A, B, C].join('\n\n');
    expect(await c.request('games.importPgns', { pgn })).toEqual({ ask: { names: ['Me', 'Ann', 'Bob'], known: 0 } });
    expect(rows(app, 'SELECT id FROM games')).toEqual([]);
    expect(await c.request('games.importPgns', { pgn, names: ['ME'] })).toEqual({ imported: 2, duplicates: 0, notYours: 1, left: [] });
    expect(rows(app, 'SELECT white, player_side FROM games ORDER BY id')).toEqual([{ white: 'Me', player_side: 'white' }, { white: 'Bob', player_side: 'black' }]);
    // Pasted again, the saved games count once and only the other one is asked about.
    expect(await c.request('games.importPgns', { pgn })).toEqual({ ask: { names: ['Bob', 'Ann'], known: 2 } });
    expect(await c.request('games.importPgns', { pgn, names: [] })).toEqual({ imported: 0, duplicates: 2, notYours: 1, left: [] });
  });

  it('asks nothing when every game has a name the app knows as the Player’s', async () => {
    const app = await instance({ seed: 'empty' });
    const c = await client(app);
    await c.request('games.importUser', { site: 'lichess', username: 'CoachVerify' });
    const pgn = `${A}\n\n${B}`.replaceAll('"Me"', '"coachverify"').replaceAll('"me"', '"CoachVerify"');
    expect(await c.request('games.importPgns', { pgn })).toEqual({ imported: 2, duplicates: 0, notYours: 0, left: [] });
  });

  it('imports the good games and says what is wrong with the others', async () => {
    const app = await instance({ seed: 'empty' });
    const c = await client(app);
    await c.request('games.importPgn', { pgn: A, playerSide: 'white' });
    const pgn = [
      game('Me', 'Ann', '1. e4 e5 2. Ke3 1-0'),
      game('Me', 'Ann', '1. e4 c5 *'),
      A.replace('1-0', '0-1'), // The saved game's moves with another result.
      B,
      B,
      '1. f4 e5 0-1',
    ].join('\n\n');
    const r = await c.request('games.importPgns', { pgn, names: ['Me'] });
    expect(r).toMatchObject({ imported: 1, duplicates: 1, notYours: 0 });
    expect(r.ask ? [] : r.left).toEqual([
      { index: 0, white: 'Me', black: 'Ann', reason: 'Move 2. Ke3 is not legal in that position.' },
      { index: 1, white: 'Me', black: 'Ann', reason: expect.stringContaining('That game has no result.') },
      { index: 2, white: 'Me', black: 'Ann', reason: expect.stringContaining('A saved game has the same moves') },
      { index: 5, white: 'White', black: 'Black', reason: expect.stringContaining('It doesn’t name the players.') },
    ]);
    // Nothing about the saved game changed.
    expect(rows(app, 'SELECT result FROM games ORDER BY id')).toEqual([{ result: '1-0' }, { result: '0-1' }]);
  });

  it('leaves a game between two of the Player’s names to them', async () => {
    const app = await instance({ seed: 'empty' });
    const c = await client(app);
    expect(await c.request('games.importPgns', { pgn: `${A}\n\n${C}`, names: ['Me', 'Ann'] })).toMatchObject({ imported: 1, notYours: 0, left: [{ index: 0, reason: expect.stringContaining('Both players') }] });
  });

  it('reads real games from Lichess, and refuses too many at once', async () => {
    const app = await instance({ seed: 'empty' });
    const c = await client(app);
    const r = await c.request('games.importPgns', { pgn: PGN_FIXTURES, names: ['bijean'] });
    expect(r).toMatchObject({ imported: 1, notYours: 7, left: [] });
    await expect(c.request('games.importPgns', { pgn: 'a'.repeat(2_000_001) })).rejects.toMatchObject({ code: 'invalid-pgn' });
  });
});
