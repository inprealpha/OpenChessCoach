// A Player with enough games for the app to say something about their play.
import { CoachClient } from '../../packages/backend/src/client.ts';
import { expect, type AppFixture } from './app.ts';

/** 60 rated games of the linked Player. As White they give their queen away on move 3 every time. */
export async function playedGames(app: AppFixture): Promise<void> {
  app.app.db.prepare("UPDATE profile SET rating = 1500, rating_site = 'lichess', rating_username = 'Us'").run();
  const c = await CoachClient.connect(app.url, app.token);
  const pgn = Array.from({ length: 60 }, (_, i) => {
    const [white, black] = i % 2 ? ['Them', 'Us'] : ['Us', 'Them'];
    const day = new Date(Date.UTC(2025, 6, 1 + i)).toISOString().slice(0, 10).replaceAll('-', '.');
    return `[White "${white}"]\n[Black "${black}"]\n[Result "0-1"]\n[UTCDate "${day}"]\n[UTCTime "18:00:00"]\n[WhiteElo "1500"]\n[BlackElo "1500"]\n[Site "https://lichess.org/abcdef${String(i).padStart(2, '0')}"]\n\n${i % 2 ? '1. e4 e5 2. Qh5 Nc6 3. Bc4 g6' : '1. e4 d5 2. exd5 Qxd5 3. Qg4 Bxg4'} 0-1`;
  }).join('\n\n');
  expect(await c.request('games.importPgns', { pgn, names: ['Us'] })).toMatchObject({ imported: 60 });
  await c.close();
}

/** The Review of the newest game that they lost as White. */
export function lostReview(app: AppFixture): string {
  const { id } = app.app.db.prepare("SELECT id FROM games WHERE player_side = 'white' AND white = 'Us' ORDER BY played_at DESC, id DESC").get() as { id: number };
  return `${app.url}/#/review/${id}?view=score&start=1&ply=0`;
}

/** Imports lost games in which White was winning, against Sam and then Kim, and waits until the app offers to win them after all. Gives their numbers. */
export async function gotAway(app: AppFixture, count: 1 | 2 = 1): Promise<number[]> {
  const desktop = await CoachClient.connect(app.url, app.token);
  const ids: number[] = [];
  for (const [black, moves] of [['Sam', '1. e4 e5 2. Qh5 Qg5 3. Qxg5 Nc6 4. Qxg7 Bxg7'], ['Kim', '1. e4 e5 2. Nf3 Nc6 3. Bc4 Qg5 4. Nxg5 d6 5. Qg4 Bxg4']].slice(0, count)) {
    const { game } = await desktop.request('games.importPgn', { pgn: `[White "Alex"]\n[Black "${black}"]\n\n${moves} 0-1`, playerSide: 'white' });
    await desktop.request('chances.next', { gameId: game.id });
    ids.push(game.id);
  }
  await expect.poll(async () => (await desktop.request('play.letGo', {})).all, { timeout: 30_000 }).toBe(count);
  await desktop.close();
  return ids;
}
