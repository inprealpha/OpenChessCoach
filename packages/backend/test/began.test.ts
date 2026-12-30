import { expect, it } from 'vitest';
import { INITIAL_FEN } from '@chess-coach/shared/chess';
import type { Db } from '../src/db.ts';
import { sinceTheyBegan } from '../src/began.ts';
import { instance } from './helpers.ts';

const DAY = 86_400_000;

const ratedGame = (db: Db, at: number, rating: number, opponent = 1500) => db.prepare(`INSERT INTO games (kind, source, source_id, pgn, start_fen, moves, white, black, player_side, result, opening, played_at, imported_at)
  VALUES ('imported', 'lichess', ?, ?, ?, 'e2e4 e7e5', 'Us', 'Them', 'white', '1-0', 'Open Game', ?, '2026-01-01T00:00:00.000Z')`).run(
  `r${at}`, `[Event "Rated game"]\n[Site "https://lichess.org/r${at}"]\n[White "Us"]\n[Black "Them"]\n[WhiteElo "${rating}"]\n[BlackElo "${opponent}"]\n[TimeControl "600+0"]\n\n1. e4 e5 1-0`, INITIAL_FEN, new Date(at).toISOString());

it('says of a rating that was still finding its level what it is judged from', async () => {
  const app = await instance({ seed: 'empty' });
  const { db, context } = app.app;
  const began = Date.parse('2026-01-01T00:00:00.000Z');
  db.prepare("UPDATE profile SET rating = 1500, rating_site = 'lichess', rating_username = 'Us' WHERE id = 1").run();
  // Down by 40 a game from 1500 to 900, then up and down by 6 around it.
  for (let n = -1; n < 130; n++) ratedGame(db, began + n * 3_600_000, n < 15 ? 1500 - 40 * Math.max(0, n) : 900 + 6 * (n % 2));
  app.clock.advance(began + 20 * DAY - app.clock.now().getTime());
  const [line] = sinceTheyBegan(context);
  expect(line).toContain('no clear change');
  expect(line).not.toContain('1500');
  expect(line).toMatch(/Lichess rapid rating 90\d on 3 January 2026, 90\d now, \d\d rated games later: no clear change\./);
});

it('counts every game since, also of somebody who has played more than a thousand', async () => {
  const app = await instance({ seed: 'empty' });
  const { db, context } = app.app;
  const began = Date.parse('2026-01-01T00:00:00.000Z');
  for (let n = 1; n <= 1100; n++) ratedGame(db, began + n * 600_000, 1500);
  app.clock.advance(began + 20 * DAY - app.clock.now().getTime());
  expect(sinceTheyBegan(context)[0]).toContain('20 days ago: 1100 games.');
});

it('tells the Coach what happened since the Player began with the app, from the second week on', async () => {
  const app = await instance({ seed: 'empty' });
  const { db, context } = app.app;
  const began = app.clock.now().getTime();
  const day = (n: number) => new Date(began + n * DAY).toISOString();
  db.prepare("UPDATE profile SET rating = 1500, rating_site = 'lichess', rating_username = 'Us' WHERE id = 1").run();
  const add = (n: number, rating: number) => db.prepare(`INSERT INTO games (kind, source, source_id, pgn, start_fen, moves, white, black, player_side, result, opening, played_at, imported_at)
    VALUES ('imported', 'lichess', ?, ?, ?, 'e2e4 e7e5', 'Us', 'Them', 'white', '1-0', 'Open Game', ?, ?)`).run(
    `g${n}`, `[Event "Rated game"]\n[Site "https://lichess.org/abcdef${n}"]\n[White "Us"]\n[Black "Them"]\n[WhiteElo "${rating}"]\n[BlackElo "1500"]\n[TimeControl "600+0"]\n\n1. e4 e5 1-0`, INITIAL_FEN, day(n), day(Math.max(0, n)));
  // Up 300 points before they began, and down 20 since.
  add(-60, 1200);
  add(-1, 1500);
  add(5, 1480);
  const attempt = db.prepare('INSERT INTO chance_tries (position, at, uci, grade, first, repeated) VALUES (?, ?, ?, ?, 1, 0)');
  attempt.run('one', day(1), 'e2e4', 'Best');
  attempt.run('two', day(1), 'e2e4', 'Blunder');
  attempt.run('two', day(5), 'e2e4', 'Best');
  app.clock.advance(6 * DAY);
  expect(sinceTheyBegan(context)).toEqual([]);
  app.clock.advance(2 * DAY);
  expect(sinceTheyBegan(context)).toEqual([expect.stringMatching(
    /^Since they began with this app, on .*, 8 days ago: 1 game\. Lichess rapid rating 1500 then, 1480 now, 1 rated game later: too few to say whether that is more than luck\. In Second chances they tried 2 positions for the first time, 1 right at once, and tried one that came back on a later day 1 time, 1 right at once\.$/)]);
});
