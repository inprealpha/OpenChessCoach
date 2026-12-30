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
