import { board, expect, fenOf, play, square, test } from '../fixtures/app.ts';

test.use({ seed: 'empty' });

test('flipping keeps the same line, focused square and blocked diagonal', async ({ paired: page, app }) => {
  const button = (name: string | RegExp) => page.getByRole('button', { name, exact: true });
  await page.goto(app.url + '/#/opening-switch');
  await button('Try it').click();
  await expect(page.getByText('Can your knight jump to g5?')).toBeVisible();
  await button('4.Ng5').click();
  await button('3…Nf6').click();
  const position = await fenOf(page);
  await square(page, 'f6').focus();
  await page.keyboard.press('f');
  await expect(board(page)).toHaveAttribute('data-orientation', 'black');
  await expect(board(page)).toHaveAttribute('data-fen', position);
  await expect(square(page, 'f6')).toBeFocused();
  await expect(button('4.Ng5')).toHaveAttribute('aria-pressed', 'true');
  // The stop bar must follow the knight to the lower half of the flipped board.
  const mark = await page.locator('.os-block path').first().boundingBox();
  const knight = await square(page, 'f6').boundingBox();
  expect(mark!.x).toBeGreaterThan(knight!.x);
  expect(mark!.x).toBeLessThan(knight!.x + knight!.width);
  expect(mark!.y).toBeGreaterThan(knight!.y);
  expect(mark!.y).toBeLessThan(knight!.y + knight!.height);
  await button('3…Bc5').click();
  await expect(board(page)).toHaveAttribute('data-orientation', 'black');
  await expect(page.getByRole('img', { name: 'Black can play Qxg5' })).toBeVisible();
  await button(/Play 4…Qxg5/).click();
  const end = await fenOf(page);
  await button('Italian Game').click();
  await page.keyboard.press('f');
  await expect(page.getByRole('dialog').getByText('Black at bottom')).toBeVisible();
  await button('Flip board').press('Enter');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(board(page)).toHaveAttribute('data-orientation', 'white');
  await expect(board(page)).toHaveAttribute('data-fen', end);
});

test('Pairs returns the keyboard to the opening that started practice', async ({ paired: page, app }) => {
  await page.setViewportSize({ width: 390, height: 659 });
  await page.goto(app.url + '/#/opening-switch');
  const pairs = page.getByRole('button', { name: 'Pairs', exact: true });
  for (const name of [/Defending e5/, /Try it/, /Use my games/]) {
    const start = page.getByRole('button', { name });
    await start.press('Enter');
    await pairs.press('Enter');
    await expect(start).toBeFocused();
    await expect(start).toBeInViewport({ ratio: 1 });
  }
});

test('Reset clears a selected piece and a refusal even at the starting position', async ({ paired: page, app }) => {
  await page.goto(app.url + '/#/opening-switch');
  await page.getByRole('button', { name: 'Try it' }).click();
  const reset = page.getByRole('button', { name: 'Reset' });
  const initial = await fenOf(page);
  await square(page, 'f3').click();
  await expect(square(page, 'f3')).toHaveAttribute('aria-pressed', 'true');
  await reset.click();
  await expect(square(page, 'f3')).toHaveAttribute('aria-pressed', 'false');
  await square(page, 'g5').click();
  await expect(board(page)).toHaveAttribute('data-fen', initial);
  await play(page, 'f3f4');
  const refused = page.getByText(/That move isn’t legal/);
  await expect(refused).toBeVisible();
  await reset.click();
  await expect(refused).toHaveCount(0);
});

test('choosing either active move again preserves a line played on the board', async ({ paired: page, app }) => {
  await page.goto(app.url + '/#/opening-switch');
  const button = (name: string | RegExp) => page.getByRole('button', { name, exact: true });
  await button('Try it').click();
  await button('4.Ng5').click();
  await button(/Play 4…Qxg5/).click();
  await play(page, 'd2d3');
  await expect(square(page, 'd3')).toHaveAccessibleName('d3, white pawn');
  const branch = await fenOf(page);
  for (const move of ['3…Bc5', '4.Ng5']) {
    await button(move).press('Enter');
    await expect(board(page)).toHaveAttribute('data-fen', branch);
  }
  await button('Undo').click();
  await expect(square(page, 'g5')).toHaveAccessibleName('g5, black queen');
  await expect(square(page, 'd2')).toHaveAccessibleName('d2, white pawn');
});

test.describe('a small phone in landscape', () => {
  test.use({ viewport: { width: 568, height: 320 }, hasTouch: true, isMobile: true });

  test('switching replies keeps the whole board and both rows in sight', async ({ paired: page, app }) => {
    await page.goto(app.url + '/#/opening-switch');
    const button = (name: string) => page.getByRole('button', { name, exact: true });
    await button('Try it').tap();
    await button('Italian Game').tap();
    await expect(button('Flip board')).toBeInViewport({ ratio: 1 });
    await expect(button('Back to practice')).toBeInViewport({ ratio: 1 });
    await button('Flip board').tap();
    await expect(board(page)).toHaveAttribute('data-orientation', 'black');
    await expect(page.getByText('1.e4 e5 2.Nf3 Nc6 3.Bc4')).toBeInViewport({ ratio: 1 });
    await expect(square(page, 'h1').locator('.rank')).toHaveCSS('font-size', '11px');
    await expect(square(page, 'a8').locator('.file')).toHaveCSS('font-size', '11px');
    for (const move of ['4.Ng5', '3…Nf6']) {
      await expect(button(move)).toBeInViewport({ ratio: 1 });
      await button(move).tap();
      await expect(board(page)).toBeInViewport({ ratio: 1 });
      await expect(button('3…Bc5')).toBeInViewport({ ratio: 1 });
      await expect(button('4.d3')).toBeInViewport({ ratio: 1 });
    }
    await expect(page.getByRole('img', { name: 'Highlight on f6' })).toBeInViewport({ ratio: 1 });
    await button('Reset').tap();
    await expect(board(page)).toHaveAttribute('data-orientation', 'black');
  });
});
