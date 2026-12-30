// Feature map: Offline mode, a game just lost. The computer sleeps, the Player has just lost a game on
// their phone: the phone fetches it, finds the first mistake and grades the game by itself (lib/game-here.svelte.ts).
import { updateProfile } from '../../packages/backend/src/profile.ts';
import { startVerifyInstance } from '../../packages/backend/src/verify/instance.ts';
import { connection, expect, play, storedOnDevice, test } from '../fixtures/app.ts';

const line = ({ id, at, opponent, moves, result }: { id: string; at: number; opponent: string; moves: string; result: string }) => JSON.stringify({
  id, status: 'resign', variant: 'standard', createdAt: at,
  pgn: `[Site "https://lichess.org/${id}"]\n[White "Owner"]\n[Black "${opponent}"]\n[Result "${result}"]\n[Termination "Normal"]\n\n${moves} ${result}\n`,
});
// By the device's own clock: it asks for the games since the desktop last did.
const drawn = { id: 'earlier1', at: Date.now() - 3 * 3_600_000, opponent: 'marta_k', moves: '1. c4 c5 2. Nc3 Nc6 3. Nf3 Nf6', result: '1/2-1/2' };
const lost = { id: 'justlost', at: Date.now() - 600_000, opponent: 'newest_rival', moves: '1. e4 e5 2. Qh5 Nc6 3. Bc4 g6 4. Qg5 Qxg5', result: '0-1' };

let games = [drawn];
const answer = (url: string) => {
  const since = Number(new URL(url).searchParams.get('since') ?? 0);
  return games.filter((g) => g.at >= since).map(line).join('\n');
};
const site = ((input) => Promise.resolve(new Response(String(input).includes('/api/user/') ? JSON.stringify({ id: 'owner', username: 'Owner', perfs: { rapid: { games: 40, rating: 1500 } } }) : answer(String(input))))) as typeof fetch;

test.use({ appOptions: { fetch: site }, viewport: { width: 390, height: 664 } });

test('a game lost while the computer sleeps is tried again and reviewed on the phone alone, and the computer hears of it', { tag: '@browsers' }, async ({ page, context, app }) => {
  games = [drawn];
  app.clock.advance(Date.now() - app.clock.now().getTime());
  updateProfile(app.app.db, { rating: { site: 'lichess', username: 'Owner', rating: 1500, pool: 'rapid' } });
  // Not a route: Safari's engine doesn't show it what a page with a service worker asks other sites.
  await context.exposeFunction('lichess', answer);
  await context.addInitScript(() => {
    const real = window.fetch;
    window.fetch = async (input, init) => {
      if (!String(input).startsWith('https://lichess.org/')) return real(input, init);
      // Any other header would make the browser ask first, which Lichess refuses.
      if (Object.keys(init?.headers ?? {}).join() !== 'accept') throw new TypeError('Failed to fetch');
      return new Response(await (window as unknown as { lichess(url: string): Promise<string> }).lichess(String(input)));
    };
  });
  await page.goto(`${app.url}/#pair=${app.code}`);
  await expect(connection(page)).toHaveText(/Desktop connected/);
  await expect.poll(async () => (await storedOnDevice(page, 'chances') as { through?: number } | null)?.through ?? 0, { timeout: 30_000 }).toBeGreaterThanOrEqual(drawn.at);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await expect(connection(page)).toHaveText(/Desktop connected/);
  const { dataDir } = app;
  const { port } = app.app;
  await app.stop({ keepData: true });
  await expect(connection(page)).toHaveText(/Desktop offline/);

  games = [drawn, lost];
  await page.reload();
  const next = page.getByRole('navigation', { name: 'Main menu' }).getByRole('region').first();
  await expect(next).toContainText('You lost to newest_rival', { timeout: 20_000 });
  await next.getByRole('link', { name: 'Choose your move' }).click();
  await expect(page.getByText(/^(Find a better move|What would you play) for White[.?]$/)).toBeVisible();
  await play(page, 'h5f3', 'Second chance board');
  await expect(page.getByRole('main')).toContainText(/works|better|Good|Best/i);
  // The small link where this device had found more to try by then, and the big one where it hadn't yet.
  await page.getByRole('link', { name: /^(Open the whole|The( whole)?) game/ }).first().click();
  await expect(page).toHaveURL(/#\/review\/-\d+/);
  await expect(page.getByText('Offline copy · Grades saved')).toBeVisible({ timeout: 60_000 });

  // Back, the desktop fetches the game itself, and counts what was tried here.
  const back = await startVerifyInstance({ dataDir, port, fetch: site });
  // It asked the site a minute ago at most.
  back.clock.advance(Date.now() + 60_000 - back.clock.now().getTime());
  try {
    await page.goto(`${app.url}/`);
    await expect(connection(page)).toHaveText(/Desktop connected/, { timeout: 15_000 });
    await expect.poll(() => back.app.db.prepare('SELECT uci FROM chance_tries').all(), { timeout: 60_000 }).toEqual([{ uci: 'h5f3' }]);
    await expect(page.getByRole('navigation', { name: 'Main menu' })).not.toContainText('You lost to newest_rival');
    await expect.poll(() => storedOnDevice(page, 'game-here')).toBeFalsy();
  } finally {
    await back.stop();
  }
});
