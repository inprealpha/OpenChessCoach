// The visible area inside a phone browser. The browser itself supplies the address and tab bars.
import { playUci } from '../../packages/shared/src/chess.ts';
import { board, expect, fenOf, play, square, test } from '../fixtures/app.ts';

const REVIEW = 'Review board';

test.describe('Review on an upright phone', () => {
  test.use({ viewport: { width: 393, height: 659 }, isMobile: true, hasTouch: true });

  test('the game and a saved alternative share the same position, with space for the next step', async ({ paired: page, app }) => {
    const button = (name: string) => page.getByRole('button', { name, exact: true });
    await page.goto(`${app.url}/#/review/1`);
    await button('Start the Review').tap();
    const score = page.getByRole('table', { name: 'Game score' });
    await expect(score).toBeInViewport({ ratio: 1, timeout: 90_000 });
    await expect(score.getByRole('row').nth(1)).toHaveText('Whitea3Bxf7+Bg5');
    await expect(score.getByRole('row').nth(2)).toHaveText('Blackdxe4Rxf7Qd5');
    const start = await fenOf(page);
    const saved = await app.rows('reviews');
    const calls = await app.rows('coach_calls');
    for (const size of [{ width: 320, height: 568 }, { width: 430, height: 760 }, { width: 393, height: 659 }]) {
      await page.setViewportSize(size);
      await expect(board(page)).toBeInViewport({ ratio: 1 });
      await expect(button('Ask why')).toBeInViewport({ ratio: 1 });
      await expect(button('Try axb4 48%')).toBeInViewport({ ratio: 1 });
      const dimensions = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.scrollHeight]);
      expect(dimensions).toEqual([size.width, size.height]);
    }
    expect((await board(page).boundingBox())!.width).toBeGreaterThanOrEqual(352);

    const after = playUci(start, 'a3b4')!.fenAfter;
    await button('Try axb4 48%').tap();
    await expect(board(page)).toHaveAttribute('data-fen', after);
    const fork = page.getByRole('region', { name: 'Compare your line with the game' });
    await expect(fork).toContainText('Black to move');
    await expect(fork).toContainText('Bxf7+');
    await expect(button('Back to the game')).toBeInViewport({ ratio: 1 });
    await expect(button('Play …exf3')).toBeInViewport({ ratio: 1 });
    await button('Play …exf3').tap();
    const reply = playUci(after, 'e4f3')!.fenAfter;
    await expect(board(page)).toHaveAttribute('data-fen', reply);
    await expect(fork).toContainText('White to move');
    await button('Play Qxf3').tap();
    await expect(board(page)).toHaveAttribute('data-fen', playUci(reply, 'd1f3')!.fenAfter);
    await button('Back to the game').tap();
    await expect(board(page)).toHaveAttribute('data-fen', start);
    await expect(score).toBeInViewport({ ratio: 1 });
    expect(await app.rows('reviews')).toEqual(saved);
    expect(await app.rows('coach_calls')).toEqual(calls);
  });

  test('the question and board fit above the software keyboard, and closing it preserves the draft', async ({ paired: page, app }) => {
    const button = (name: string) => page.getByRole('button', { name, exact: true });
    await page.goto(`${app.url}/#/review/1`);
    await button('Start the Review').tap();
    await expect(button('Ask why')).toBeInViewport({ timeout: 90_000 });
    await button('Ask why').tap();
    const ask = page.getByRole('textbox', { name: 'Your Why Question' });
    await expect(ask).toBeFocused();
    await ask.fill('Could the king take instead?');
    // Touch emulation has no software keyboard. Give the app the visible height supplied by
    // visualViewport on a real phone, leaving the layout viewport unchanged.
    await page.evaluate(() => document.documentElement.style.setProperty('--visible-height', '350px'));
    await expect(button('Close question')).toBeVisible();
    for (const control of [board(page), ask, button('Ask the Coach why')]) {
      const box = (await control.boundingBox())!;
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.y + box.height).toBeLessThanOrEqual(350);
      await expect(control).toBeInViewport({ ratio: 1 });
    }
    await button('Close question').tap();
    await page.evaluate(() => document.documentElement.style.removeProperty('--visible-height'));
    await button('Ask why').tap();
    await expect(ask).toHaveValue('Could the king take instead?');
  });
});

test('a move on the board can leave the saved line without changing the game', async ({ paired: page, app }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${app.url}/#/review/1`);
  await page.getByRole('button', { name: 'Start the Review' }).click();
  await expect(page.getByRole('table', { name: 'Game score' })).toBeVisible({ timeout: 90_000 });
  const start = await fenOf(page, REVIEW);
  await play(page, 'a3b4');
  const reply = page.getByRole('button', { name: 'Play …exf3' });
  await expect(reply).toBeInViewport({ ratio: 1 });
  await play(page, 'a7a6');
  await expect(reply).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Play Qxf3' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Back to the game' }).press('Enter');
  await expect(board(page)).toHaveAttribute('data-fen', start);
  await expect(square(page, 'a3')).toBeFocused();
  await expect(page.getByRole('tab', { name: 'Moments' })).toHaveAttribute('aria-selected', 'true');
});
