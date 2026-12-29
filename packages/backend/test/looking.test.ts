// How far the desktop is with the Player's games, as the menu asks: asking is what starts it.
import { expect, it } from 'vitest';
import { lookIdle } from '../src/player-picture.ts';
import { client, instance } from './helpers.ts';

it('goes through the games as soon as the menu asks, and says nothing once little is left', async () => {
  const app = await instance({ seed: 'empty' });
  const c = await client(app);
  app.app.db.prepare("UPDATE profile SET onboarded = 1, rating = 1500, rating_site = 'lichess', rating_username = 'Us' WHERE id = 1").run();
  const add = (i: number) => c.request('games.importPgn', { pgn: `[White "Us"]\n[Black "Them"]\n[Result "1/2-1/2"]\n[UTCDate "2026.01.${String(i + 1).padStart(2, '0')}"]\n[WhiteElo "1500"]\n[BlackElo "1500"]\n\n1. ${['e4', 'd4', 'c4', 'Nf3'][i % 4]} ${['a6', 'b6', 'c6', 'd6', 'e6'][i % 5]} 1/2-1/2` });
  for (let i = 0; i < 16; i++) await add(i);
  const looking = () => c.request('play.looking', {});
  await expect.poll(looking).toMatchObject({ total: 16 });
  await lookIdle(app.app.context);
  await expect.poll(looking).toBeNull();
  // A game that arrives now is looked through as well, without a word.
  await add(16);
  expect(await looking()).toBeNull();
  await lookIdle(app.app.context);
  expect(app.app.db.prepare('SELECT count(*) AS n FROM game_turns').get()).toEqual({ n: 17 });
});
