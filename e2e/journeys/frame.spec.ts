// Feature map: every board screen on a phone, as Safari shows it with its bars. One header line, the
// whole board, and what to do now at the foot, with nothing to scroll the page for.
import type { Locator, Page } from '@playwright/test';
import { board, expect, fenOf, play, test } from '../fixtures/app.ts';
import { answerTo } from '../fixtures/second-chances.ts';

const more = (p: Page) => p.getByRole('button', { name: /^(More|Board options|Game options)$/ });

/** Wholly on the screen, and big enough for a finger. */
async function inReach(control: Locator): Promise<void> {
  await expect(control).toBeInViewport({ ratio: 1 });
  const box = (await control.boundingBox())!;
  expect(box.height).toBeGreaterThanOrEqual(44);
  expect(box.width).toBeGreaterThanOrEqual(44);
}

async function framed(p: Page, foot: Locator[]): Promise<void> {
  await expect(board(p)).toBeInViewport({ ratio: 1 });
  await expect(p.getByRole('heading', { level: 1 })).toBeInViewport({ ratio: 1 });
  await inReach(more(p));
  // The app's own header has left the screen: the board starts right under the one line.
  await expect(p.getByRole('link', { name: 'OpenChessCoach' })).not.toBeInViewport();
  for (const control of foot) await inReach(control);
  const page = await p.evaluate(() => [document.documentElement.scrollWidth - innerWidth, document.documentElement.scrollHeight - innerHeight]);
  expect(page[0]).toBeLessThanOrEqual(0);
  expect(page[1]).toBeLessThanOrEqual(0);
}

for (const viewport of [{ width: 390, height: 664 }, { width: 320, height: 568 }]) {
  test.describe(`on a ${viewport.width}×${viewport.height} phone`, { tag: '@browsers' }, () => {
    test.skip(({ browserName }) => browserName === 'firefox', 'Playwright’s Firefox stops reporting a touch pointer once the app has loaded');
    test.use({ viewport, isMobile: true, hasTouch: true });
    const button = (p: Page, name: string | RegExp) => p.getByRole('button', { name, exact: true });

    test('every screen with a board keeps its name, the board and the next step in view', async ({ paired: p, app }) => {
      await p.goto(`${app.url}/#/board`);
      await framed(p, [p.getByLabel('Your Why Question')]);
      await p.goto(`${app.url}/#/puzzles`);
      await framed(p, [button(p, 'Hint')]);
      await p.goto(`${app.url}/#/lessons`);
      await p.locator('a[href*="#/lesson/"]').first().tap();
      await button(p, 'Start the Lesson').tap();
      await framed(p, [button(p, 'Hint')]);
      await p.goto(`${app.url}/#/engine-game`);
      await button(p, 'Start the Engine Game').tap();
      await framed(p, [button(p, 'Hint')]);
      // The menu is the way to the rest of the app, and to the board's other tools.
      await more(p).tap();
      for (const name of ['Flip board', 'Main menu', 'Settings']) await inReach(p.getByRole('menuitem', { name }));
      await p.getByRole('menuitem', { name: 'Main menu' }).tap();
      await expect(p.getByRole('navigation', { name: 'Main menu' })).toBeVisible();
    });

    test('a second chance keeps the board the same size from the question to the Coach’s answer', async ({ paired: p, app }) => {
      await p.goto(`${app.url}/#/second-chances?game=1`);
      await framed(p, [button(p, 'Show me')]);
      const size = (await board(p).boundingBox())!;
      const same = async () => expect((await board(p).boundingBox())!).toEqual(size);
      // Whichever of the game's mistakes the desktop has found first.
      const mistake = await answerTo(app, await fenOf(p));
      const best = mistake.candidates[0]!;
      await play(p, mistake.uci);
      await framed(p, [button(p, 'Show me'), button(p, 'Try again')]);
      await same();
      await button(p, 'Try again').tap();
      await play(p, best.uci);
      await framed(p, [button(p, 'Ask why'), button(p, 'Next position')]);
      await same();
      await button(p, 'Ask why').tap();
      const ask = p.getByLabel('Your Why Question');
      await framed(p, [ask, button(p, 'Ask the Coach why'), button(p, 'Close question')]);
      await same();
      await button(p, 'Ask the Coach why').tap();
      await expect(p.getByRole('log')).toContainText(best.san);
      await same();
      await button(p, 'Close question').tap();
      await inReach(button(p, 'Ask why'));
      await expect(ask).toBeHidden();
    });
  });
}
