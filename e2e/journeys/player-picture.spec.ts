// Feature map: How you play, in the Player Profile.
import type { Page } from '@playwright/test';
import { CoachClient } from '../../packages/backend/src/client.ts';
import { expect, test, type AppFixture } from '../fixtures/app.ts';

/** Twelve rated games of the linked Player: as White they give their queen away on move 3 every time, as Black they did so twice on move 2 and have known better since. */
async function playedGames(app: AppFixture): Promise<void> {
  app.app.db.prepare("UPDATE profile SET rating = 1500, rating_site = 'lichess', rating_username = 'Us'").run();
  const c = await CoachClient.connect(app.url, app.token);
  const pgn = Array.from({ length: 12 }, (_, i) => {
    const [white, black] = i % 2 ? ['Them', 'Us'] : ['Us', 'Them'];
    const moves = i % 2 === 0 ? '1. e4 d5 2. exd5 Qxd5 3. Qg4 Bxg4' : i < 4 ? '1. e4 e5 2. Qh5 g6 3. Qxe5+ Qe7' : '1. e4 e5 2. Qh5 Nc6 3. Bc4 g6';
    return `[White "${white}"]\n[Black "${black}"]\n[Result "0-1"]\n[UTCDate "2026.01.${String(i + 1).padStart(2, '0')}"]\n[UTCTime "18:00:00"]\n[WhiteElo "1500"]\n[BlackElo "1500"]\n\n${moves} 0-1`;
  }).join('\n\n');
  expect(await c.request('games.importPgns', { pgn, names: ['Us'] })).toMatchObject({ imported: 12 });
  await c.close();
}
const section = (page: Page) => page.getByRole('region', { name: 'How you play' });

for (const width of [1280, 390, 320]) {
  test(`at ${width}px, the Player Profile shows what repeats, what is over, and answers a question about it`, { tag: width === 390 ? '@browsers' : [] }, async ({ paired: page, app }) => {
    await page.setViewportSize({ width, height: width === 1280 ? 800 : width === 390 ? 664 : 568 });
    await playedGames(app);
    await page.goto(`${app.url}/#/profile`);
    const region = section(page);
    await expect(region.getByText('You went wrong in the same position 6 of 6 times, last with 3. Qg4.')).toBeVisible({ timeout: 60_000 });
    await expect(region.getByText('You went wrong in the same position 2 times, last with 2… g6. You haven’t in the 4 times since.')).toBeVisible();
    await expect(region.getByRole('heading', { level: 3, name: /^What/ })).toHaveText(['What goes well', 'What goes wrong']);
    await expect(region.getByText(/Your desktop has looked through/)).toHaveCount(0);
    // What twelve short games can't show is said to be open.
    await region.getByText('Also counted').click();
    await expect(region.getByRole('heading', { name: 'Long games too early to say' })).toBeVisible();
    await expect(region.getByText(/It takes at least 5 rated games on each side of move 40\./)).toBeVisible();
    expect(await app.rows('coach_calls')).toEqual([]);

    await region.getByRole('textbox', { name: 'Your question' }).fill('Am I repeating any mistakes?');
    await region.getByRole('button', { name: 'Ask the Coach' }).click();
    const answer = region.getByText(/Counted in your games/);
    await expect(answer).toBeVisible();
    // The page scrolls, so the answer stands there whole.
    expect(await answer.evaluate((e) => e.parentElement!.scrollHeight - e.parentElement!.clientHeight)).toBeLessThanOrEqual(1);
    expect(await app.rows<{ job: string }>('coach_calls')).toMatchObject([{ job: 'about-player' }]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  });
}

for (const width of [1280, 390]) {
  test(`at ${width}px, pressing Ask twice doesn’t cancel the question`, async ({ paired: page, app }) => {
    await page.setViewportSize({ width, height: width === 1280 ? 800 : 664 });
    await playedGames(app);
    const answer = app.coach.ask.bind(app.coach);
    app.coach.ask = async (...call) => {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      return answer(...call);
    };
    await page.goto(`${app.url}/#/profile`);
    const ask = section(page).getByRole('button', { name: 'Ask the Coach' });
    await expect(ask).toBeVisible({ timeout: 60_000 });
    await ask.scrollIntoViewIfNeeded();
    const { x, y, width: w, height: h } = (await ask.boundingBox())!;
    await page.mouse.click(x + w / 2, y + h / 2);
    await page.waitForTimeout(200);
    await page.mouse.click(x + w / 2, y + h / 2);
    await expect(section(page).getByText(/Counted in your games/)).toBeVisible();
    await expect(section(page).getByText('Coach request cancelled.')).toHaveCount(0);
  });
}

test('“Your mistakes” follows the count while the Player Profile stays open', async ({ paired: page, app }) => {
  await playedGames(app);
  await page.goto(`${app.url}/#/profile`);
  const mistakes = page.getByRole('region', { name: 'Your mistakes' });
  await expect(mistakes.getByText('Shows once your desktop has looked through 5 of your games.')).toBeVisible();
  await expect(mistakes.getByText(/over your last 13 games\./)).toBeVisible({ timeout: 60_000 });
});

test('a position the Player keeps going wrong in is one press from trying it again', async ({ paired: page, app }) => {
  await playedGames(app);
  await page.goto(`${app.url}/#/profile`);
  const again = section(page).getByRole('link', { name: 'Try it again' });
  await expect(again).toHaveCount(1, { timeout: 60_000 });
  const position = decodeURIComponent((await again.getAttribute('href'))!.split('position=')[1]!);
  await again.click();
  await expect(page.getByRole('group', { name: 'Second chance board' }).or(page.getByLabel('Second chance board')).first()).toBeVisible();
  expect((await app.rows<{ position: string }>('second_chances')).map((r) => r.position)).toContain(position);
});
