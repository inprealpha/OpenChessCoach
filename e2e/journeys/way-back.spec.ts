// The way back in a screen's top line leads to where the Player came from, and the browser's Back goes on from there.
import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import type { NewPosition } from '../../packages/backend/src/new-positions.ts';
import { expect, setUp, test } from '../fixtures/app.ts';

const newPositions = (JSON.parse(readFileSync(new URL('../../data/new-positions.json', import.meta.url), 'utf8')) as { positions: NewPosition[] }).positions;
test.use({ seed: 'empty', appOptions: { newPositions } });

const heading = (page: Page, name: string) => page.getByRole('heading', { name, level: 1, exact: true });
const back = (page: Page) => page.getByRole('main').locator('a.back');

/** Follows a link in the app to `path`, as the menu's goal, a Lesson's end or the Coach's advice does. */
async function open(page: Page, path: string, name: string): Promise<void> {
  await page.evaluate((to) => {
    const link = Object.assign(document.createElement('a'), { href: `#/${to}` });
    document.body.append(link);
    link.click();
    link.remove();
  }, path);
  await expect(heading(page, name)).toBeVisible();
}

/** Safari's swipe: the browser has already drawn the step it goes to when the page hears of it. */
async function swipeBack(page: Page): Promise<void> {
  await page.evaluate(() => {
    addEventListener('popstate', (e) => Object.defineProperty(e, 'hasUAVisualTransition', { value: true }), { once: true, capture: true });
    history.back();
  });
}

test('the way back from the first screen after pairing is the menu, and the code is kept nowhere', async ({ paired: page }) => {
  await page.evaluate(() => { location.hash = '#/puzzles/safe-moves'; });
  await expect(heading(page, 'Safe moves')).toBeVisible();
  await expect(back(page)).toHaveAttribute('href', '#/');
  expect(await page.evaluate(() => JSON.stringify({ ...sessionStorage }))).not.toContain('pair=');
});

for (const [width, height] of [[1280, 800], [390, 664]] as const) {
  test.describe(`at ${width}px`, { tag: width === 390 ? '@browsers' : [] }, () => {
    test.beforeEach(async ({ paired: page, app }) => {
      await page.setViewportSize({ width, height });
      await setUp(page);
      await page.goto(`${app.url}/#/`);
      await expect(heading(page, 'Main menu')).toBeVisible();
    });

    test('Safe moves opened from the menu leads back to it, not to a Puzzle nobody asked for', async ({ paired: page }) => {
      await open(page, 'puzzles/safe-moves', 'Safe moves');
      await expect(back(page)).toHaveText('Menu');
      await back(page).click();
      await expect(heading(page, 'Main menu')).toBeVisible();
      // The button took a step back, so Forward leads on again.
      await page.goForward();
      await expect(heading(page, 'Safe moves')).toBeVisible();
      await swipeBack(page);
      await expect(heading(page, 'Main menu')).toBeVisible();
    });

    test('from Safe moves to its Lesson and back, by the button, the browser and a swipe, also after a reload', async ({ paired: page }) => {
      await open(page, 'puzzles/safe-moves', 'Safe moves');
      const leave = {
        button: () => back(page).click(),
        browser: () => page.goBack(),
        swipe: () => swipeBack(page),
      };
      for (const by of Object.values(leave)) {
        await open(page, 'lesson/blunder-check', 'Blunder check');
        await expect(back(page)).toHaveText('Safe moves');
        await by();
        await expect(heading(page, 'Safe moves')).toBeVisible();
        await expect(back(page)).toHaveText('Menu');
      }
      await open(page, 'lesson/blunder-check', 'Blunder check');
      // As a browser's own button does it: Playwright's reload adds a step in Firefox, with nothing in its state.
      await Promise.all([page.waitForEvent('load'), page.evaluate(() => { setTimeout(() => location.reload()); })]);
      await expect(heading(page, 'Blunder check')).toBeVisible();
      await back(page).click();
      await expect(heading(page, 'Safe moves')).toBeVisible();
      await page.goBack();
      await expect(heading(page, 'Main menu')).toBeVisible();
    });

    test('after two Lessons in a row, back is the list they were chosen from, and more taps go no further', async ({ paired: page }) => {
      await open(page, 'lessons', 'Lessons');
      await open(page, 'lesson/blunder-check', 'Blunder check');
      await open(page, 'lesson/italian-game', 'Italian Game');
      await expect(back(page)).toHaveText('Lessons');
      // The second and third come while the Lesson still shows: before the browser has gone back, and after.
      // A further step would have come within the second.
      await back(page).evaluate((link: HTMLElement) => new Promise<void>((done) => {
        addEventListener('hashchange', () => { link.click(); setTimeout(done, 1000); }, { once: true });
        link.click();
        link.click();
      }));
      await expect(heading(page, 'Lessons')).toBeVisible();
      await page.goBack();
      await expect(heading(page, 'Main menu')).toBeVisible();
    });
  });
}
