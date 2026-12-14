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
    const score = page.getByRole('table', { name: 'Moves around this moment' });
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

  test('a tap anywhere on the description reveals the note beside a playable board', async ({ paired: page, app }) => {
    const button = (name: RegExp) => page.getByRole('button', { name });
    const explanation = page.getByRole('region', { name: 'Explanation for 11. Bxf7+' });
    const caption = button(/^Take the bishop\. If …exf3, play Qxf3\./);
    await page.goto(`${app.url}/#/review/1`);
    await button(/^Start the Review$/).tap();
    await expect(caption).toBeInViewport({ ratio: 1, timeout: 90_000 });
    const start = await fenOf(page);
    const calls = await app.rows('coach_calls');
    const chances = page.getByRole('region', { name: 'White’s winning chances after each move' });
    await expect(chances).toContainText('White 35%');
    await expect(chances).toContainText('White 48%');
    for (const [width, height, minimum] of [[393, 659, 304], [375, 635, 280], [390, 844, 346]] as const) {
      await page.setViewportSize({ width, height });
      const full = (await board(page).boundingBox())!.width;
      for (const point of [0.03, 0.5, 0.96]) {
        const bounds = (await caption.boundingBox())!;
        expect(bounds.height).toBeGreaterThanOrEqual(44);
        await page.touchscreen.tap(bounds.x + bounds.width * point, bounds.y + bounds.height - 12);
        await expect(explanation).toBeInViewport({ ratio: 1 });
        await expect(explanation).toContainText('Bxf7+');
        await expect(explanation).toContainText('axb4');
        await expect(board(page)).toHaveAttribute('data-fen', start);
        await expect(board(page)).toBeInViewport({ ratio: 1 });
        expect((await board(page).boundingBox())!.width).toBeGreaterThanOrEqual(minimum);
        await expect(button(/^Ask why$/)).toBeInViewport({ ratio: 1 });
        await expect(button(/^Try axb4/)).toBeInViewport({ ratio: 1 });
        await button(/Bxf7\+.*Less$/).tap();
        await expect(explanation).toHaveCount(0);
        await expect(caption).toBeInViewport({ ratio: 1 });
        expect((await board(page).boundingBox())!.width).toBe(full);
      }
    }
    // Touching the comparison also opens the explanation. Leave it by playing directly.
    const area = (await chances.boundingBox())!;
    await page.touchscreen.tap(area.x + area.width / 2, area.y + area.height / 2);
    await expect(explanation).toBeInViewport({ ratio: 1 });
    await square(page, 'a3').tap();
    await square(page, 'b4').tap();
    await expect(explanation).toHaveCount(0);
    await button(/^Black can take the knight on f3/).tap();
    const line = page.getByRole('region', { name: 'Explanation for 11. axb4' });
    await expect(line).toContainText('White can take back with Qxf3.');
    await expect(line).toContainText('Engine line');
    await expect(board(page)).toBeInViewport({ ratio: 1 });
    await expect(button(/^Play …exf3$/)).toBeInViewport({ ratio: 1 });
    await button(/^Play …exf3$/).tap();
    await expect(line).toHaveCount(0);
    await button(/^Back to the game$/).tap();
    await expect(board(page)).toHaveAttribute('data-fen', start);
    await expect(caption).toBeInViewport({ ratio: 1 });
    expect(await app.rows('coach_calls')).toEqual(calls);
  });

  test('large text and safe insets leave the moment, its reply and both arrows in reach', async ({ paired: page, app }) => {
    const button = (name: RegExp) => page.getByRole('button', { name });
    await page.goto(`${app.url}/#/review/1`);
    await button(/^Start the Review$/).tap();
    const tryMove = button(/^Try axb4/);
    await expect(tryMove).toBeVisible({ timeout: 90_000 });
    const fits = async (width: number, height: number) => {
      await expect.poll(() => page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.scrollHeight])).toEqual([width, height]);
      for (const control of [board(page), button(/^Previous key moment$/), button(/^Next key moment$/)]) {
        await expect(control).toBeInViewport({ ratio: 1 });
      }
    };
    for (const [width, height, css] of [
      [390, 844, '--inset-t:59px;--inset-b:34px'],
      [393, 659, 'font-size:150%'],
      [320, 568, 'font-size:200%'],
    ] as const) {
      await page.setViewportSize({ width, height });
      const style = await page.addStyleTag({ content: `:root { ${css} }` });
      await fits(width, height);
      await expect(tryMove).toBeInViewport({ ratio: 1 });
      await button(/^Take the bishop/).tap();
      const notes = page.getByRole('region', { name: 'Explanation for 11. Bxf7+' });
      await expect(notes).toBeInViewport({ ratio: 1 });
      expect((await notes.boundingBox())!.height).toBeGreaterThan(60);
      await tryMove.tap();
      await fits(width, height);
      const reply = button(/^Play …exf3$/);
      await expect(reply).toBeInViewport({ ratio: 1 });
      await button(/^Black can take the knight/).tap();
      await expect(page.getByRole('region', { name: 'Explanation for 11. axb4' })).toBeInViewport({ ratio: 1 });
      await expect(reply).toBeInViewport({ ratio: 1 });
      await button(/^Back to the game$/).tap();
      await style.evaluate((element) => element.remove());
    }
  });

  test('the move, notes and next action stay beside the board on a sideways phone', async ({ paired: page, app }) => {
    const button = (name: RegExp) => page.getByRole('button', { name });
    await page.goto(`${app.url}/#/review/1`);
    await button(/^Start the Review$/).tap();
    const tryMove = button(/^Try axb4/);
    await expect(tryMove).toBeVisible({ timeout: 90_000 });
    const start = await fenOf(page);
    for (const [width, height] of [[844, 390], [812, 375], [667, 375], [568, 320]] as const) {
      await page.setViewportSize({ width, height });
      await expect(board(page)).toBeInViewport({ ratio: 1 });
      await expect(tryMove).toBeInViewport({ ratio: 1 });
      await expect(button(/^Ask the Coach why$/)).toBeInViewport({ ratio: 1 });
      await expect(button(/^Ask why$/)).toHaveCount(0);
      if (height > 320) await expect(page.getByRole('table', { name: 'Moves around this moment' })).toBeInViewport({ ratio: 1 });
      await tryMove.tap();
      await expect(board(page)).toHaveAttribute('data-fen', playUci(start, 'a3b4')!.fenAfter);
      await expect(button(/^Play …exf3$/)).toBeInViewport({ ratio: 1 });
      await button(/^Back to the game$/).tap();
      await expect(board(page)).toHaveAttribute('data-fen', start);
    }
    const caption = button(/^Take the bishop\./);
    await caption.tap();
    const text = page.getByRole('region', { name: 'Explanation for 11. Bxf7+' });
    await text.press('End');
    await expect.poll(() => text.evaluate((p) => p.scrollTop)).toBeGreaterThan(0);
    await expect(tryMove).toBeInViewport({ ratio: 1 });
    await expect(board(page)).toBeInViewport({ ratio: 1 });
    await expect(board(page)).toHaveAttribute('data-fen', start);
    await page.keyboard.press('Escape');
    await expect(caption).toBeFocused();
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
    const position = await fenOf(page);
    // Turning sideways with Safari's keyboard up must never step the game
    // or replace the focused field. The keyboard is shallower on its side.
    const visibleHeight = () => page.evaluate(() => document.documentElement.style.getPropertyValue('--visible-height'));
    await page.setViewportSize({ width: 844, height: 390 });
    // Let the real resize event finish before emulating the keyboard height.
    await expect.poll(visibleHeight).toBe('390px');
    await page.evaluate(() => document.documentElement.style.setProperty('--visible-height', '182px'));
    for (const key of ['Home', 'ArrowRight', 'ArrowLeft', 'End']) await ask.press(key);
    await expect(board(page)).toHaveAttribute('data-fen', position);
    await expect(ask).toBeFocused();
    for (const control of [board(page), ask, button('Ask the Coach why')]) {
      const box = (await control.boundingBox())!;
      expect(box.y + box.height).toBeLessThanOrEqual(182);
    }
    await page.setViewportSize({ width: 393, height: 659 });
    await expect.poll(visibleHeight).toBe('659px');
    await page.evaluate(() => document.documentElement.style.setProperty('--visible-height', '350px'));
    await expect(ask).toBeFocused();
    await expect(ask).toHaveValue('Could the king take instead?');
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
  await expect(page.getByRole('table', { name: 'Moves around this moment' })).toBeVisible({ timeout: 90_000 });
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

test('the keyboard can enter and leave a line or a long move list in one step', async ({ paired: page, app }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${app.url}/#/review/1`);
  await page.getByRole('button', { name: 'Start the Review' }).click();
  const score = page.getByRole('table', { name: 'Moves around this moment' });
  await expect(score).toBeVisible({ timeout: 90_000 });
  const start = await fenOf(page);
  await page.getByRole('button', { name: /^Try axb4/ }).press('Enter');
  await expect(page.getByRole('button', { name: 'Back to the game' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(square(page, 'a3')).toBeFocused();
  await expect(board(page)).toHaveAttribute('data-fen', start);
  await expect(score.locator('button[tabindex="0"]')).toHaveCount(1);
  await score.getByRole('button', { name: 'See position after 11. Bxf7+' }).press('ArrowRight');
  await expect(score.getByRole('button', { name: 'See position after 12. Bg5' })).toBeFocused();
  await expect(board(page)).toHaveAttribute('data-fen', start);
  await page.keyboard.press('Enter');
  await expect(square(page, 'g5')).toBeFocused();
  await page.getByRole('tab', { name: 'Moves' }).click();
  const moves = page.getByRole('list', { name: 'Moves' });
  await expect(moves.locator('button[tabindex="0"]')).toHaveCount(1);
  await moves.getByRole('button', { name: /^Move 12\. Bg5/ }).press('ArrowLeft');
  await expect(moves.getByRole('button', { name: /^Move 11… Rxf7/ })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(moves.locator(':focus')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(800);
});

test('playing the recorded move and opening notes preserves the correct position and move row', async ({ paired: page, app }) => {
  await page.setViewportSize({ width: 393, height: 659 });
  await page.goto(`${app.url}/#/review/1`);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await button('Start the Review').click();
  await expect(button('Try axb4 48%')).toBeVisible({ timeout: 90_000 });
  const start = await fenOf(page);
  await play(page, 'c4f7');
  await expect(button('Back to the game')).toHaveCount(0);
  await expect(board(page)).toHaveAttribute('data-fen', playUci(start, 'c4f7')!.fenAfter);
  await button('Pull the panel up').click();
  await page.getByRole('tab', { name: 'Moves' }).click();
  await button('Let the panel down').click();
  const moves = page.getByRole('list', { name: 'Moves' });
  await expect(moves.getByRole('button', { name: /^Move 11\. Bxf7\+/ })).toBeInViewport({ ratio: 0.98 });
  await button('Previous move').click();
  await expect(board(page)).toHaveAttribute('data-fen', start);
  await button('Pull the panel up').click();
  await button('Show the board full size').click();
  await expect(moves.getByRole('button', { name: /^Move 10… dxe4/ })).toBeInViewport({ ratio: 0.98 });
  await expect(board(page)).toHaveAttribute('data-fen', start);
  await page.keyboard.press('Home');
  const initial = await fenOf(page);
  await expect(square(page, 'e2')).toHaveAccessibleName('e2, white pawn');
  await button('Pull the panel up').click();
  await button('Show the board full size').click();
  await expect(board(page)).toHaveAttribute('data-fen', initial);
  await expect(moves.getByRole('button', { name: /^Move 1\. e4/ })).toBeInViewport({ ratio: 0.98 });
});
