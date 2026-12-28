// An iPhone in Safari: its bars leave 390×664 of the screen to the page, and slide away to give it
// back. Each screen with a board has to work at both heights, and through the change.
import type { Page } from '@playwright/test';
import { board, coachIdle, coachPanel, expect, fenOf, square, test } from '../fixtures/app.ts';
import { legalMoves } from '../../packages/shared/src/chess.ts';
import { answerTo, twoToTry } from '../fixtures/second-chances.ts';

const BARS_SHOWING = 664;
const FULL_HEIGHT = 844;

test.use({ hasTouch: true, isMobile: true });
test.skip(({ browserName }) => browserName === 'firefox', 'every browser on an iPhone is WebKit');

/**
 * The whole board and every control beside it can be used where they are: the page itself doesn't
 * scroll, and a finger on the middle of anything on show reaches it, not something drawn over it.
 */
async function usable(page: Page, height: number): Promise<void> {
  await expect.poll(() => page.evaluate(() => {
    const wrong: string[] = [];
    const { scrollWidth, scrollHeight } = document.documentElement;
    if (scrollWidth > innerWidth || scrollHeight > innerHeight) wrong.push(`the page scrolls: ${scrollWidth}×${scrollHeight}`);
    const frame = document.querySelector('.board[role="group"]')?.getBoundingClientRect();
    if (!frame || frame.top < 0 || frame.bottom > innerHeight || frame.left < 0 || frame.right > innerWidth) wrong.push('the board isn’t whole');
    else if (frame.width < innerWidth * 0.9) wrong.push(`the board is only ${frame.width} px wide`);
    for (const control of document.querySelectorAll<HTMLElement>('button, a[href], input, textarea, [role="tab"]')) {
      // A move cut off at the end of the moves track is hidden, and takes no finger.
      if (control.closest('[data-cut]')) continue;
      if (!control.checkVisibility({ visibilityProperty: true, opacityProperty: true }) || control.closest('.visually-hidden')) continue;
      const box = control.getBoundingClientRect();
      const x = box.left + box.width / 2;
      const y = box.top + box.height / 2;
      // Scrolled out of its panel: a Player scrolls to it.
      let away = !box.width || !box.height || x < 0 || y < 0 || x > innerWidth || y > innerHeight;
      for (let at = control.parentElement; at && !away; at = at.parentElement) {
        if (getComputedStyle(at).overflowY === 'visible') continue;
        const clip = at.getBoundingClientRect();
        away = y < clip.top || y > clip.bottom || x < clip.left || x > clip.right;
      }
      if (away) continue;
      const reached = document.elementFromPoint(x, y);
      const label = (control as HTMLInputElement).labels?.[0];
      if (!reached || !(control.contains(reached) || label?.contains(reached))) {
        wrong.push(`${control.getAttribute('aria-label') ?? control.textContent?.trim()} is under ${reached?.outerHTML.slice(0, 80)}`);
      }
    }
    return { height: innerHeight, wrong };
  })).toEqual({ height, wrong: [] });
}

/** Safari's bars slide away and come back: the same position stays on the board, all of it usable. */
async function throughTheBars(page: Page, height: number): Promise<void> {
  const position = await fenOf(page);
  const other = height === FULL_HEIGHT ? BARS_SHOWING : FULL_HEIGHT;
  await usable(page, height);
  for (const next of [other, height]) {
    await page.setViewportSize({ width: 390, height: next });
    await usable(page, next);
    expect(await fenOf(page)).toBe(position);
  }
}

async function tapMove(page: Page, uci: string): Promise<void> {
  await square(page, uci.slice(0, 2)).tap();
  await square(page, uci.slice(2, 4)).tap();
}
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true });

for (const height of [BARS_SHOWING, FULL_HEIGHT]) {
  test.describe(`on an iPhone at 390×${height}`, { tag: '@browsers' }, () => {
    test.use({ viewport: { width: 390, height } });

    test('a Review', async ({ paired: page, app }) => {
      await page.goto(`${app.url}/#/games`);
      await page.getByRole('link', { name: /^Review: ikatsca/ }).tap();
      await expect(button(page, 'Start the Review')).toBeEnabled();
      // Its first page: how the game went, and both ways on in the bar at the foot.
      await expect(page.getByTestId('review-summary')).toContainText('You lost with White');
      for (const way of [page.getByRole('link', { name: 'Try it first' }), button(page, 'Start the Review')]) {
        await expect(way).toBeInViewport({ ratio: 1, timeout: 60_000 });
      }
      await throughTheBars(page, height);
      await button(page, 'Review options').tap();
      for (const name of ['Ask why', 'Try this position']) await expect(page.getByRole('menuitem', { name, exact: true })).toBeInViewport({ ratio: 1 });
      await page.keyboard.press('Escape');
      await button(page, 'Start the Review').tap();
      // It opens on the costliest key moment, before the Mistake.
      const better = button(page, /^Try Ng5/);
      await expect(better).toBeInViewport({ ratio: 1, timeout: 90_000 });
      await throughTheBars(page, height);

      const before = await fenOf(page);
      await better.tap();
      // Black replies, and it is White's move again.
      await expect.poll(() => fenOf(page)).toMatch(/ w .* 13$/);
      await throughTheBars(page, height);
      await page.goBack();
      await expect.poll(() => fenOf(page)).toBe(before);

      await button(page, 'Ask why').tap();
      await button(page, 'Ask the Coach why').tap();
      await expect(coachPanel(page)).toContainText('Bg5');
      await coachIdle(page);
      await throughTheBars(page, height);
    });

    test('Second chances', async ({ paired: page, app }) => {
      await twoToTry(app);
      await page.goto(`${app.url}/#/second-chances`);
      await expect(board(page)).toHaveAccessibleName('Second chance board', { timeout: 60_000 });
      const mistake = await answerTo(app, await fenOf(page));
      await throughTheBars(page, height);
      const answer = async () => {
        await expect(page.getByText(/^(White|Black) has a good answer to that\. Play it\.$/)).toBeInViewport({ ratio: 1 });
        await tapMove(page, legalMoves(await fenOf(page))[0]!);
      };
      await tapMove(page, mistake.uci);
      await expect(page.getByRole('button', { name: /^Show (White|Black)’s move$/ })).toBeInViewport({ ratio: 1 });
      await throughTheBars(page, height);
      await answer();
      await expect(button(page, 'Try again')).toBeInViewport({ ratio: 1 });
      await throughTheBars(page, height);
      await button(page, 'Try again').tap();
      await tapMove(page, mistake.candidates[0]!.uci);
      await expect(page.getByText(`${mistake.candidates[0]!.san} works.`)).toBeInViewport();
      await throughTheBars(page, height);
      const next = button(page, /^Next( position)?$/);
      await next.tap();
      await expect(page.getByText('Play your move first. Then you can see the answer.')).toBeInViewport({ ratio: 1 });
    });

    test('an Engine Game', async ({ paired: page, app }) => {
      await page.goto(`${app.url}/#/engine-game`);
      await button(page, 'Start the Engine Game').scrollIntoViewIfNeeded();
      await button(page, 'Start the Engine Game').tap();
      const status = page.getByRole('status', { name: 'Game status' });
      await expect(status).toContainText('Your move');
      await throughTheBars(page, height);
      await tapMove(page, 'e2e4');
      await expect(status).toContainText('Your move');
      await expect(page.getByRole('list', { name: 'Moves' }).getByRole('button')).toHaveCount(2);
      await throughTheBars(page, height);
      await button(page, 'Game options').tap();
      await page.getByRole('menuitem', { name: 'Resign' }).tap();
      await button(page, 'Yes, resign').tap();
      await expect(page.getByRole('link', { name: 'Review this game' })).toBeInViewport({ ratio: 1 });
      await throughTheBars(page, height);
    });
  });
}
