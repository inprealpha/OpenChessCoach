import { expect, it } from 'vitest';
import { INITIAL_FEN } from '@chess-coach/shared/chess';
import { sinceTheyBegan } from '../src/began.ts';
import { instance } from './helpers.ts';

const DAY = 86_400_000;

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
    /^Since they began with this app, on .*, 8 days ago: 1 game\. Lichess rapid rating 1500 then, 1480 now, 1 rated game later: too few to say whether that is more than luck\. In Second chances they tried 3 of their own positions, 2 right at once; 1 of these had come back from an earlier day, 1 right\.$/)]);
});
