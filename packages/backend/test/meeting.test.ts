import { expect, it } from 'vitest';
import { lookIdle } from '../src/player-picture.ts';
import { client, instance } from './helpers.ts';

const QUEEN = '1. e4 d5 2. exd5 Qxd5 3. Qg4 Bxg4';
const REPLIES = ['a6', 'b6', 'c6', 'd6', 'e6', 'g6', 'h6', 'Na6', 'Nc6', 'Nf6'];

/** An instance of a linked Player with this many short games, who gives the queen the same way in three of them. */
async function withGames(count: number) {
  const app = await instance({ seed: 'empty' });
  const c = await client(app);
  app.app.db.prepare("UPDATE profile SET onboarded = 1, rating = 1500, rating_site = 'lichess', rating_username = 'Us' WHERE id = 1").run();
  const add = async (i: number) => {
    const moves = i < 3 ? QUEEN : `1. ${i % 2 ? 'd4' : 'Nf3'} ${REPLIES[i % 10]} 2. ${['g3', 'e3', 'c3', 'b3', 'Nc3', 'h3'][Math.floor(i / 10)]}`;
    const day = new Date(Date.UTC(2026, 0, i + 1)).toISOString().slice(0, 10).replaceAll('-', '.');
    await c.request('games.importPgn', { pgn: `[White "Us"]\n[Black "Them"]\n[Result "1/2-1/2"]\n[UTCDate "${day}"]\n[WhiteElo "1500"]\n[BlackElo "1500"]\n\n${moves} 1/2-1/2` });
  };
  for (let i = 0; i < count; i++) await add(i);
  return { app, c, add };
}

it('goes through the games as soon as the menu asks, then leads with what keeps going wrong until the Player has read it', async () => {
  const { app, c, add } = await withGames(52);
  const news = () => c.request('play.meeting', {});
  // The games from before the first month are fetched first, however long that takes.
  await expect.poll(news).toMatchObject({ looking: { total: 52 } });
  await lookIdle(app.app.context);
  await expect.poll(news).toMatchObject({ ready: { games: 52, title: 'You keep playing 3. Qg4 here', board: { side: 'white', played: { san: 'Qg4' } } } });

  // A game that arrives now is looked through as well, and doesn't send the menu back to waiting.
  await add(52);
  expect(await news()).toMatchObject({ ready: {} });
  await lookIdle(app.app.context);

  const { wrong } = await c.request('play.readMeeting', {});
  expect(wrong).toMatchObject({ says: expect.stringContaining('you went wrong in the same position 3 of 3 times') as string, board: { played: { uci: 'd1g4' } } });
  expect((await c.request('chances.next', { position: wrong!.again! })).chance).toMatchObject({ position: wrong!.again });
  expect(await news()).toBeNull();
  // The screen itself still opens, from the browser’s history.
  expect(await c.request('play.readMeeting', {})).toMatchObject({ games: 53 });
});

it('promises nothing to a Player with too few games', async () => {
  const { app, c } = await withGames(5);
  await expect.poll(async () => { await lookIdle(app.app.context); return c.request('play.meeting', {}); }).toBeNull();
});
