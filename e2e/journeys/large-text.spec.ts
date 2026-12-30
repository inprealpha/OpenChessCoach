// With a phone's text set large, a board fills the window and its words stand below it: what the app asks or answers comes into view (lib/large-text.ts).
import type { Page } from '@playwright/test';
import { legalMoves } from '../../packages/shared/src/chess.ts';
import { expect, fenOf, play, test } from '../fixtures/app.ts';
import { answerTo, twoToTry } from '../fixtures/second-chances.ts';

test.describe('on a small phone with large text', { tag: '@browsers' }, () => {
  test.use({ viewport: { width: 375, height: 553 }, hasTouch: true, isMobile: true });
  test.skip(({ browserName }) => browserName === 'firefox', 'Playwright’s Firefox can’t act as a phone');
  test.beforeEach(({ page }) => page.addInitScript(() => document.addEventListener('DOMContentLoaded', () => { document.documentElement.style.fontSize = '150%'; })));

  /** The words stand between the top of the window and the buttons at its foot. A press on the board scrolls nothing itself. */
  const inSight = (page: Page, words: string) => expect.poll(() => page.locator(words).evaluate((el) => {
    const [at, buttons] = [el.getBoundingClientRect(), document.querySelector('.action-bar')!.getBoundingClientRect()];
    return at.height > 0 && at.top >= -1 && at.bottom <= buttons.top + 1 && buttons.bottom <= innerHeight + 1;
  })).toBe(true);

  test('a game that stops at a Blunder shows its question over the buttons, with the board', async ({ paired: page, app }) => {
    await page.goto(`${app.url}/#/engine-game`);
    await page.reload();
    await page.getByRole('radio', { name: 'About 800' }).check();
    await page.getByRole('button', { name: 'Start the Engine Game' }).click();
    await play(page, 'e2e4');
    await expect(page.getByRole('list', { name: 'Moves' }).getByRole('button')).toHaveCount(2);
    await play(page, 'f1a6');
    await expect(page.locator('.game-status .turn')).toHaveText(/ (play|take) now\?$/);
    await inSight(page, '.game-status .turn');
    await expect(page.locator('.board').first()).toBeInViewport({ ratio: 0.9 });
  });

  test('a finished Puzzle shows how it went and why, and how many are done, whole', async ({ paired: page, app }) => {
    await page.goto(`${app.url}/#/puzzles`);
    await page.reload();
    const count = page.locator('#puzzle-progress');
    await expect(count).toBeVisible();
    expect(await count.evaluate((el) => [el.scrollWidth - el.clientWidth, el.scrollHeight - el.clientHeight])).toEqual([0, 0]);
    await page.getByRole('button', { name: 'Hint' }).click();
    // They look at the whole board once more.
    await page.evaluate(() => scrollTo(0, 0));
    await page.getByRole('button', { name: 'Show the solution' }).click();
    await expect(page.locator('.verdict')).toContainText('The solution is on the board.', { timeout: 15_000 });
    await inSight(page, '.verdict');
  });

  test('a second chance shows that the move fails, and then why', async ({ paired: page, app }) => {
    await twoToTry(app);
    await page.goto(`${app.url}/#/second-chances`);
    await page.reload();
    await expect(page.locator('.words .lead')).toHaveText(/^What would you play for /);
    await play(page, (await answerTo(app, await fenOf(page))).uci);
    await expect(page.locator('.words .lead')).toHaveText(/ has a good answer to that\. Play it\.$/);
    await inSight(page, '.words .lead');
    await play(page, legalMoves(await fenOf(page))[0]!);
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
    await inSight(page, '.words .lead');
    // And the first words of the reason.
    await expect(page.locator('.words .lead + p')).toBeInViewport({ ratio: 0.5 });
    await page.getByRole('button', { name: 'Show me' }).click();
    await expect(page.locator('.words .lead')).toContainText(' was the move.');
    await inSight(page, '.words .lead + p');
  });
});
