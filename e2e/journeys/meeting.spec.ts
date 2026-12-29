// Feature map: the first meeting. Once the desktop has been through the Player's games, the menu leads with what they show.
import type { Page } from '@playwright/test';
import { CoachClient } from '../../packages/backend/src/client.ts';
import { expect, test, type AppFixture } from '../fixtures/app.ts';

/** Rated games of the linked Player. As White they give their queen away on move 3 every time. */
async function playedGames(app: AppFixture, count: number): Promise<void> {
  app.app.db.prepare("UPDATE profile SET rating = 1500, rating_site = 'lichess', rating_username = 'Us'").run();
  const c = await CoachClient.connect(app.url, app.token);
  const pgn = Array.from({ length: count }, (_, i) => {
    const [white, black] = i % 2 ? ['Them', 'Us'] : ['Us', 'Them'];
    const day = new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10).replaceAll('-', '.');
    return `[White "${white}"]\n[Black "${black}"]\n[Result "0-1"]\n[UTCDate "${day}"]\n[UTCTime "18:00:00"]\n[WhiteElo "1500"]\n[BlackElo "1500"]\n[Site "https://lichess.org/abcdef${String(i).padStart(2, '0')}"]\n\n${i % 2 ? '1. e4 e5 2. Qh5 Nc6 3. Bc4 g6' : '1. e4 d5 2. exd5 Qxd5 3. Qg4 Bxg4'} 0-1`;
  }).join('\n\n');
  expect(await c.request('games.importPgns', { pgn, names: ['Us'] })).toMatchObject({ imported: count });
  await c.close();
}
const card = (page: Page) => page.getByRole('region', { name: 'Your last 61 games' });

for (const width of [1280, 390, 320]) {
  test(`at ${width}px, the menu leads once with what the Player’s games show`, { tag: width === 390 ? '@browsers' : [] }, async ({ paired: page, app }) => {
    await page.setViewportSize({ width, height: width === 1280 ? 800 : width === 390 ? 664 : 568 });
    await playedGames(app, 60); // and the seed's own
    // The desktop goes through the games by itself: nobody opened How you play.
    await page.goto(app.url);
    await expect(page.getByRole('link', { name: 'You keep playing 3. Qg4 here' })).toBeVisible({ timeout: 60_000 });
    await page.goto(`${app.url}/#/settings`);
    await page.goto(app.url);
    await expect(card(page)).toContainText('You keep playing 3. Qg4 here');
    await expect(page.getByRole('link', { name: /^Second chances \d/ })).toBeVisible();
    await card(page).getByRole('link', { name: 'See what they show' }).click();

    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Your last 61 games');
    await expect(page.getByText('you went wrong in the same position 30 of 30 times, each time with 3. Qg4.')).toBeVisible();
    await expect(page.getByRole('img', { name: 'Went wrong: Qg4' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    expect(await app.rows('coach_calls')).toEqual([]);
    const start = page.getByRole('link', { name: 'Find a better move' });
    await expect(start).toBeInViewport({ ratio: 1 });
    await start.click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Second chances');

    // Read once: from now on the menu is the usual one.
    await page.goto(app.url);
    await expect(page.getByRole('region', { name: 'Second chance' })).toBeVisible();
    await expect(page.getByText('Your last 61 games')).toHaveCount(0);
  });
}

test('with a few games, the menu doesn’t promise anything', async ({ paired: page, app }) => {
  await playedGames(app, 12);
  await page.goto(app.url);
  await expect(page.getByRole('region', { name: 'Second chance' })).toBeVisible({ timeout: 60_000 });
  await expect.poll(async () => (await app.rows('game_turns')).length).toBe(13);
  await expect(page.getByText(/^Your last \d+ games/)).toHaveCount(0);
});

test('while the games are looked through, the menu counts them in one place', async ({ paired: page, app }) => {
  await playedGames(app, 12);
  let found = false;
  await page.routeWebSocket(/\/ws\b/, (ws) => {
    const desktop = ws.connectToServer();
    const asked = new Map<number, string>();
    ws.onMessage((message) => {
      const { id, type } = JSON.parse(String(message)) as { id: number; type: string };
      asked.set(id, type);
      desktop.send(message);
    });
    desktop.onMessage((message) => {
      const m = JSON.parse(String(message)) as { id?: number; data?: Record<string, unknown> };
      const type = m.id === undefined ? undefined : asked.get(m.id);
      if (type === 'play.meeting') m.data = { looking: { done: 7, total: 120, minutes: 2 } };
      if (type === 'chances.next' && m.data) Object.assign(m.data, { scan: { done: 4, total: 40, running: true, failed: 0 }, due: 0, fresh: found ? 1 : 0 }, found ? {} : { chance: null });
      ws.send(JSON.stringify(m));
    });
  });
  await page.reload();
  const menu = page.getByRole('navigation', { name: 'Main menu' });
  const counts = menu.getByText(/\d+ of \d+/);
  await expect(counts).toHaveText('4 of 40 games');
  await expect(menu.getByRole('link', { name: /^Your games/ })).toContainText('13 games so far.');

  found = true;
  await expect(menu.getByRole('link', { name: 'Choose your move' })).toBeVisible({ timeout: 30_000 });
  await expect(counts).toHaveText('Going through them: 7 of 120, about 2 minutes left.');
});
