import { expect, it } from 'vitest';
import { ratingStories } from '../src/rating.ts';
import { client, instance } from './helpers.ts';

interface Rated { site?: 'lichess' | 'chesscom'; name?: string; event?: string; control?: string; rating: number; moved?: number }

/** An instance whose linked Lichess account is "Us", with these games on days in a row. */
async function withGames(games: Rated[]) {
  const app = await instance({ seed: 'empty' });
  app.app.db.prepare("UPDATE profile SET onboarded = 1, rating = 1500, rating_site = 'lichess', rating_username = 'Us' WHERE id = 1").run();
  const c = await client(app);
  const pgn = games.map(({ site = 'lichess', name = 'Us', event = 'Rated game', control = '600+0', rating, moved }, i) => {
    const day = new Date(Date.UTC(2025, 6, 1 + i)).toISOString().slice(0, 10).replaceAll('-', '.');
    // The Player has Black in every second game, and no two games are the same.
    const us = i % 2 ? 'Black' : 'White';
    const them = i % 2 ? 'White' : 'Black';
    const where = site === 'lichess' ? `https://lichess.org/g${String(i).padStart(7, '0')}` : 'Chess.com';
    return `[Event "${event}"]\n[Site "${where}"]\n[${us} "${name}"]\n[${them} "Them"]\n[Result "1-0"]\n[UTCDate "${day}"]\n[UTCTime "18:00:00"]\n[${us}Elo "${rating}"]\n[${them}Elo "1500"]\n[TimeControl "${control}"]\n`
      + `${moved === undefined ? '' : `[${us}RatingDiff "${moved > 0 ? '+' : ''}${moved}"]\n`}\n1. e4 e5 2. ${['Nf3', 'Nc3', 'Bc4', 'd3', 'a3', 'h3', 'g3', 'b3'][i % 8]} ${['Nc6', 'd6', 'a6', 'h6', 'g6', 'b6', 'Be7'][i % 7]} 1-0`;
  }).join('\n\n');
  await c.request('games.importPgns', { pgn, names: ['Us', 'Friend', 'Stranger'] });
  return ratingStories(app.app.db);
}
const each = (n: number, of: (i: number) => Rated) => Array.from({ length: n }, (_, i) => of(i));

it('reads the rating after each game, whichever way the site writes it', async () => {
  const [story] = await withGames(each(56, (i) => ({ rating: 1500 + 6 * i, moved: 6 })));
  expect(story).toMatchObject({ site: 'lichess', pool: 'rapid', verdict: 'up', then: 1506, now: 1836, games: 55 });
  const [chesscom] = await withGames(each(56, (i) => ({ site: 'chesscom', rating: 1500 + 8 * i })));
  expect(chesscom).toMatchObject({ site: 'chesscom', pool: 'chess_rapid', then: 1500, now: 1940 });
});

it('keeps sites and time controls apart, shows one person’s rating for each, and leaves out casual games', async () => {
  const stories = await withGames(each(48, (i) => [
    { rating: 1500 },
    { rating: 1700, control: '180+0' },
    { rating: 1100, site: 'chesscom' as const },
    { rating: 2100, site: 'chesscom' as const, name: 'Friend' },
    { rating: 2100, site: 'chesscom' as const, name: 'Friend' },
    { rating: 1900, event: 'Casual rapid game' },
  ][i % 6]!));
  expect(stories.map((s) => [s.site, s.pool, s.now, s.games, s.verdict]).sort()).toEqual([
    ['chesscom', 'chess_rapid', 1100, 8, 'early'],
    ['lichess', 'blitz', 1700, 8, 'early'],
    ['lichess', 'rapid', 1500, 8, 'early'],
  ]);
});

it('shows the rating of whoever played most where nobody has the linked username', async () => {
  const stories = await withGames(each(9, (i) => ({ site: 'chesscom', name: i % 3 ? 'Friend' : 'Stranger', rating: i % 3 ? 2100 : 900 })));
  expect(stories.map((s) => [s.now, s.games])).toEqual([[2100, 6]]);
});
