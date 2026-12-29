// Feature map: the piece of work the Player agreed to, on the main menu.
import type { Page } from '@playwright/test';
import { CoachClient } from '../../packages/backend/src/client.ts';
import { expect, play, test, type AppFixture } from '../fixtures/app.ts';

/** 60 rated games of the linked Player. As White they give their queen away on move 3 every time. */
async function playedGames(app: AppFixture): Promise<void> {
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
/** The newest games, as if they were played from now on. */
const playedSince = (app: AppFixture, count: number) => app.app.db.prepare('UPDATE games SET played_at = ? WHERE id IN (SELECT id FROM games ORDER BY played_at DESC, id DESC LIMIT ?)').run(new Date(app.app.context.clock.now().getTime() + 1000).toISOString(), count);
const line = (page: Page) => page.getByRole('link', { name: /^You are working on:/ });

for (const width of [1280, 390, 320]) {
  test(`at ${width}px, what the Player agrees to work on stays on the menu until they drop it`, { tag: width === 390 ? '@browsers' : [] }, async ({ paired: page, app }) => {
    await page.setViewportSize({ width, height: width === 1280 ? 800 : width === 390 ? 664 : 568 });
    await playedGames(app);
    await page.goto(app.url);
    await expect(page.getByRole('link', { name: 'You keep playing 3. Qg4 here' })).toBeVisible({ timeout: 60_000 });
    await expect(line(page)).toHaveCount(0);

    // Once they have found a better move than the one that left something to be taken, they are asked.
    await page.goto(`${app.url}/#/meeting`);
    await page.getByRole('link', { name: 'Find a better move' }).click();
    await expect(page.getByText('What would you play for White?')).toBeVisible();
    const keep = page.getByRole('button', { name: 'Yes, work on it' });
    await expect(keep).toHaveCount(0);
    await play(page, 'b1c3');
    await expect(page.getByText('Nc3 works.')).toBeVisible();
    await keep.click();
    await expect(page.getByText('On your main menu: “Before each move: what can be taken?”')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Take it off the menu' })).toBeFocused();

    // The next evening, after three games.
    playedSince(app, 3);
    await page.goto(app.url);
    await expect(line(page)).toHaveText('Before each move: what can be taken? 3 games since: left something in 1.');
    await expect(line(page)).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole('link', { name: /^Your games/ })).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);

   
    await line(page).click();
    const region = page.getByRole('region', { name: 'How you play' });
    await expect(region.getByRole('heading', { name: 'You are working on' })).toBeInViewport();
   
    await expect(region.getByRole('link', { name: 'Practise Safe moves' })).toBeVisible();
    // It is also what the app would have them do, and is said once.
    await expect(region.getByRole('heading', { name: 'What to work on' })).toHaveCount(0);
    await expect(region.getByText(/^In \d+ games you left a piece or pawn to be taken/)).toBeVisible();
    await region.getByRole('button', { name: 'Take it off the menu' }).click();
    await expect(region.getByRole('heading', { name: 'You are working on' })).toHaveCount(0);
    await page.goto(app.url);
    await expect(page.getByRole('link', { name: /^Your games/ })).toBeVisible();
    await expect(line(page)).toHaveCount(0);
  });
}

test('an answer of the Coach’s can be kept on the menu too', async ({ paired: page, app }) => {
  await playedGames(app);
  await page.goto(`${app.url}/#/profile`);
  const region = page.getByRole('region', { name: 'How you play' });
  await expect(region.getByText('What do you think costs you most games?')).toBeVisible({ timeout: 60_000 });
  app.coach.script({ kind: 'reply', reply: { text: 'Keep an eye on your clock.', start: 'Keep in mind: Don’t run out of time' } });
  await region.getByRole('textbox', { name: 'Your question' }).fill('What should I work on?');
  await region.getByRole('button', { name: 'Ask the Coach' }).click();
  await expect(region.getByText('Keep an eye on your clock.')).toBeVisible();
  await region.locator('.coach').getByRole('button', { name: 'Work on this in my games' }).click();
  // Something else in its place: one at a time.
  await expect(region.getByRole('heading', { name: 'You are working on' })).toBeVisible();
  await region.locator('.work').getByRole('button', { name: 'Work on this instead' }).click();
  await expect(region.getByText('Your next game counts.')).toBeVisible();
  await region.locator('.coach').getByRole('button', { name: 'Work on this instead' }).click();
  await page.goto(app.url);
  await expect(line(page)).toHaveText('Don’t run out of time Your next game counts.');
});
