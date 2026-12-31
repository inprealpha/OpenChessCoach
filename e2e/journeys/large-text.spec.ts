// With a phone's text set large, a board fills the window and its words stand below it: what the app asks or answers comes into view (lib/large-text.ts).
import type { Page } from '@playwright/test';
import { CoachClient } from '../../packages/backend/src/client.ts';
import { legalMoves } from '../../packages/shared/src/chess.ts';
import { boxOf, connection, expect, fenOf, play, test } from '../fixtures/app.ts';
import { everyFrame } from '../fixtures/frames.ts';
import { late } from '../fixtures/late.ts';
import { playedGames } from '../fixtures/played-games.ts';
import { answerTo, toNextMove, twoToTry } from '../fixtures/second-chances.ts';

test.describe('on a small phone with large text', { tag: '@browsers' }, () => {
  test.use({ viewport: { width: 375, height: 553 }, hasTouch: true, isMobile: true });
  test.skip(({ browserName }) => browserName === 'firefox', 'Playwright’s Firefox can’t act as a phone');
  test.beforeEach(({ page }) => page.addInitScript(() => document.addEventListener('DOMContentLoaded', () => { document.documentElement.style.fontSize = '150%'; })));

  /** The words stand between the top of the window and the buttons at its foot. A press on the board scrolls nothing itself. */
  const inSight = (page: Page, words: string) => expect.poll(() => page.locator(words).evaluate((el) => {
    const [at, buttons] = [el.getBoundingClientRect(), document.querySelector('.action-bar, .actions')!.getBoundingClientRect()];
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

  test('a second chance asks for the next move over the buttons', async ({ paired: page, app }) => {
    await twoToTry(app);
    await page.goto(`${app.url}/#/second-chances?game=1`);
    await page.reload();
    await expect(page.locator('.words .lead')).toHaveText(/^Find a better move for /);
    await page.evaluate(() => scrollTo(0, 0));
    const { wrong } = await toNextMove(page, app);
    await inSight(page, '.words .lead');
    await play(page, wrong.uci);
    await expect(page.locator('.words .lead')).toContainText(`, but ${wrong.san} doesn’t.`);
    await inSight(page, '.words .lead + p');
  });

  test('how the last evening went comes without moving the menu’s rows', async ({ paired: page, app }) => {
    await playedGames(app);
    await expect.poll(async () => (await app.rows('game_turns')).length, { timeout: 60_000 }).toBe(61);
    const c = await CoachClient.connect(app.url, app.token);
    await c.request('play.keepWork', { topic: 'taken' });
    await c.close();
    await page.goto(app.url);
    await expect(page.getByText('You are working on this.')).toBeVisible();
    app.app.db.prepare('UPDATE games SET played_at = ? WHERE id IN (SELECT id FROM games ORDER BY played_at DESC, id DESC LIMIT 3)').run(new Date(app.app.context.clock.now().getTime() + 1000).toISOString());
    await late(page, 1200, 'play.work');
    await page.reload();
    await expect(page.getByRole('link', { name: /^You are working on:/ })).toBeVisible();
    const row = () => [...document.querySelectorAll('.activities li')].find((r) => r.textContent!.includes('Lessons'))?.getBoundingClientRect().top ?? null;
    const seen = await everyFrame(page, row, () => expect(page.getByText('In 1 of today’s 3 games you lost a piece you left hanging: a queen.')).toBeVisible({ timeout: 10_000 }));
    expect(seen.filter((at) => at !== null)).toHaveLength(1);
  });

  test('on the smallest phone the app’s name ends before the light that says the desktop is there', async ({ paired: page, app }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto(app.url);
    await expect(connection(page)).toHaveText(/Desktop connected/);
    expect(await page.locator('.brand').evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
  });

  test('what a threat comes to is said without moving the board', async ({ paired: page, app }) => {
    await page.goto(`${app.url}/#/board`);
    const threat = page.getByRole('button', { name: 'Show threat' });
    const { y } = await boxOf(page.locator('.board').first());
    await threat.click();
    await expect(threat).toContainText('No threat');
    expect((await boxOf(page.locator('.board').first())).y).toBe(y);
  });

  test('a resigned game’s result comes into view at once, not by way of the top of the page', async ({ paired: page, app }) => {
    await late(page, 1000, 'games.saveEngineGame');
    await page.goto(`${app.url}/#/engine-game`);
    await page.reload();
    await page.getByRole('button', { name: 'Start the Engine Game' }).click();
    await play(page, 'e2e4');
    await expect(page.getByRole('list', { name: 'Moves' }).getByRole('button')).toHaveCount(2);
    await page.getByRole('button', { name: 'Game options' }).click();
    await page.getByRole('menuitem', { name: 'Resign' }).click();
    const yes = page.getByRole('button', { name: 'Yes, resign' });
    await yes.scrollIntoViewIfNeeded();
    const scrolled = () => (document.querySelector('.game-status.ended') ? Math.round(scrollY) : null);
    const seen = await everyFrame(page, scrolled, async () => {
      await yes.click();
      await expect(page.getByRole('link', { name: 'Review this game' })).toBeVisible();
    });
    const once = seen.filter((y) => y !== null);
    expect(once.length).toBeGreaterThan(0);
    for (const y of once) expect(y).toBeGreaterThan(50);
    await inSight(page, '.game-status .live');
  });

  test('what came of a move of their own in a Review stands over the buttons', async ({ paired: page, app }) => {
    await page.goto(`${app.url}/#/review/1?ply=23`);
    await page.reload();
    await expect.poll(() => fenOf(page)).toMatch(/^r1bq2k1.* w /);
    // It leaves the knight on f3 to be taken.
    await play(page, 'c1e3');
    await expect(page.locator('.caption')).toContainText('Is it safe to take back?', { timeout: 15_000 });
    await inSight(page, '.caption');
  });
});
