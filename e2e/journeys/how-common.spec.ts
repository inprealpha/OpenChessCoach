// Feature map: how many players at the Player's level go wrong too, in a Review and a second chance (ADR 0026).
import type { AppFixture } from '../fixtures/app.ts';
import { board, connection, expect, fenOf, finishedReview, reviewMade, test } from '../fixtures/app.ts';
import { answerTo, tryMove } from '../fixtures/second-chances.ts';

/** Verify mode has no Maia-3: here, its estimate is that eight in ten make the game's own two mistakes and the
 * others the best move. Estimates that high run a little over real players, so the app says seven. */
async function mostGoWrong(app: AppFixture): Promise<void> {
  const { temptingMoves } = app.app.context;
  const game = (await app.rows<{ moves: string }>('games'))[0]!.moves.split(' ');
  const best: Record<number, string> = { 20: 'a3b4', 22: 'f3g5' };
  temptingMoves.status = () => ({ source: 'maia', model: 'ready', detail: '' });
  temptingMoves.suggestMaia = async ({ moves }) => {
    const other = best[moves.length];
    return !other ? undefined : { moves: [], probabilities: new Map([[game[moves.length]!, 0.8], [other, 0.2]]) };
  };
}

const SAID = 'About 7 in 10 players at your level go wrong here too.';

for (const width of [1280, 390]) {
  const height = width === 1280 ? 800 : 664;
  test(`at ${width}px, a Review says a common mistake is common, after the reason`, async ({ page, app }) => {
    await page.setViewportSize({ width, height });
    await mostGoWrong(app);
    await page.goto(`${app.url}/#pair=${app.code}`);
    await expect(connection(page)).toHaveText(/Desktop connected/);
    await finishedReview(app);
    const calls = (await app.rows('coach_calls')).length;
    await page.goto(`${app.url}/#/review/1?ply=21`);
    await reviewMade(page);
    const said = page.getByText(SAID);
    // On a phone the reason opens from the line under the board.
    if (width === 390) await page.getByRole('button', { name: /^Bxf7\+ was a mistake/ }).click();
    await expect(said).toBeInViewport({ ratio: 1 });
    // A sound move has nothing to say.
    await page.goto(`${app.url}/#/review/1?ply=1`);
    await page.reload();
    await reviewMade(page);
    await expect(page.getByText('at your level')).toHaveCount(0);
    expect((await app.rows('coach_calls')).length).toBe(calls);
  });

  test(`at ${width}px, a second chance says it only once the position is over`, async ({ page, app }) => {
    await page.setViewportSize({ width, height });
    await mostGoWrong(app);
    await page.goto(`${app.url}/#pair=${app.code}`);
    await expect.poll(async () => (await app.rows('game_scans')).length, { timeout: 30_000 }).toBe(1);
    await page.goto(`${app.url}/#/second-chances`);
    await expect(board(page)).toHaveAccessibleName('Second chance board');
    const mistake = await answerTo(app, await fenOf(page));
    await tryMove(page, mistake.uci);
    await expect(page.getByText('You played this in the game too.')).toBeInViewport();
    await expect(page.getByText('at your level')).toHaveCount(0);
    await page.getByRole('button', { name: 'Show me' }).click();
    const said = page.getByText(SAID);
    await expect(said).toBeVisible();
    await said.scrollIntoViewIfNeeded();
    await expect(said).toBeInViewport({ ratio: 1 });
    expect(await app.rows('coach_calls')).toEqual([]);
  });
}
