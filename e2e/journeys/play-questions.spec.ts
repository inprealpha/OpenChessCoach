// Feature map: Questions about your play, in the Player Profile (ADR 0020).
import type { Page } from '@playwright/test';
import { CoachClient } from '../../packages/backend/src/client.ts';
import { expect, test, type AppFixture } from '../fixtures/app.ts';

/** Twelve rated games of the linked Player, White and Black in turn: every White game won, every Black game lost. */
async function playedGames(app: AppFixture): Promise<void> {
  app.app.db.prepare("UPDATE profile SET rating = 1500, rating_site = 'lichess', rating_username = 'Us'").run();
  const c = await CoachClient.connect(app.url, app.token);
  const tails = ['a3 a6', 'h3 h6', 'a4 a5', 'h4 h5', 'd3 b6', 'f3 b5', 'a3 a5', 'h3 h5', 'a4 a6', 'h4 h6', 'd3 b5', 'f3 b6'];
  const pgn = Array.from({ length: 12 }, (_, i) => {
    const [white, black] = i % 2 ? ['Them', 'Us'] : ['Us', 'Them'];
    return `[White "${white}"]\n[Black "${black}"]\n[Result "1-0"]\n[UTCDate "2026.01.${String(i + 1).padStart(2, '0')}"]\n[UTCTime "18:00:00"]\n[WhiteElo "1500"]\n[BlackElo "1500"]\n\n`
      + `1. e4 e5 2. Qh5 Nc6 3. Bc4 g6 4. Qf3 Nf6 5. Qb3 Nd4 6. Bxf7+ Ke7 7. ${tails[i]} 1-0`;
  }).join('\n\n');
  expect(await c.request('games.importPgns', { pgn, names: ['Us'] })).toMatchObject({ imported: 12 });
  await c.close();
}
const questions = (page: Page) => page.getByRole('region', { name: 'Questions about your play' });

for (const width of [1280, 390, 320]) {
  test(`at ${width}px, the Player Profile answers questions from the Player's own games`, { tag: width === 390 ? '@browsers' : [] }, async ({ paired: page, app }) => {
    await page.setViewportSize({ width, height: width === 1280 ? 800 : width === 390 ? 664 : 568 });
    await playedGames(app);
    await page.goto(`${app.url}/#/profile`);
    const region = questions(page);
    await expect(region.getByRole('heading', { level: 3 })).toHaveCount(4);
    await region.getByRole('button', { name: 'More questions' }).click();

    // Six wins as White and six losses as Black: more than luck, and still no trait.
    const black = region.getByRole('button', { name: 'Am I worse with Black?' });
    await black.click();
    await expect(black).toHaveAttribute('aria-expanded', 'true');
    await expect(region.getByText('It looks that way so far, but it probably isn’t so.')).toBeVisible();
    await expect(region.getByText('You scored 0% as Black (6 games).', { exact: false })).toBeVisible();
    // Nothing is looked through for a question about results.
    expect((await app.rows('game_turns')).length).toBeLessThan(12);

    // A question about the moves follows the Engine through the games.
    await region.getByRole('button', { name: 'Do I leave pieces to be taken?' }).click();
    await expect(region.getByText(/^In 1[23] games you left something to be taken \d+ times/)).toBeVisible({ timeout: 60_000 });
    await expect(region.getByText(/Your desktop has looked through/)).toHaveCount(0);
    expect((await app.rows('game_turns')).length).toBeGreaterThanOrEqual(12);
    expect(await app.rows('coach_calls')).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);

    await black.click();
    await expect(region.getByText('It looks that way so far, but it probably isn’t so.')).toHaveCount(0);
  });
}

test('an answer leads to a position of that kind to play again', async ({ paired: page, app }) => {
  await playedGames(app);
  await page.goto(`${app.url}/#/`);
  await expect.poll(async () => (await app.rows('game_scans')).length, { timeout: 60_000 }).toBeGreaterThanOrEqual(12);
  await page.goto(`${app.url}/#/profile`);
  await questions(page).getByRole('button', { name: 'More questions' }).click();
  await questions(page).getByRole('button', { name: 'When do my mistakes happen?' }).click();
  const again = questions(page).getByRole('link', { name: 'Play one of these positions again' });
  const position = decodeURIComponent((await again.getAttribute('href'))!.split('position=')[1]!);
  await again.click();
  await expect(page.getByRole('group', { name: 'Second chance board' }).or(page.getByLabel('Second chance board')).first()).toBeVisible();
  expect((await app.rows<{ position: string }>('second_chances')).map((r) => r.position)).toContain(position);
});
