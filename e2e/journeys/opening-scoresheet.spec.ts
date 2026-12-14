import { board, expect, fenOf, test } from '../fixtures/app.ts';

test('one return from Opening switch restores the same Review position, side and draft', async ({ paired: page, app }) => {
  const button = (name: string | RegExp) => page.getByRole('button', { name, exact: true });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(app.url + '/#/games');
  await page.getByRole('link', { name: /^Review: ikatsca/ }).click();
  await button('Start the Review').click();
  await expect(button('Review options')).toBeVisible({ timeout: 90_000 });
  await button('Next moment').click();
  await button('Flip board').click();
  const position = await fenOf(page);
  const draft = page.getByRole('textbox', { name: 'Your Why Question' });
  await draft.fill('What changed on f7?');
  const calls = await app.rows('coach_calls');
  await page.getByRole('link', { name: 'Practice', exact: true }).click();
  await page.getByRole('link', { name: /Opening switch/ }).click();
  const back = button('Back to Review');

  async function checkReturn() {
    await expect(back).toHaveCount(1);
    await expect(back).toBeInViewport({ ratio: 1 });
    const box = (await back.boundingBox())!;
    expect(box.x).toBeLessThanOrEqual(24);
    expect(box.y).toBeLessThanOrEqual(8);
    expect(box.height).toBeGreaterThanOrEqual(44);
    const title = (await page.getByRole('heading', { level: 1 }).getByRole('button').boundingBox())!;
    expect(title.y).toBe(box.y);
    expect(title.height).toBe(box.height);
    await expect(board(page, 'Review board')).toHaveCount(0);
  }

  await expect(button('Try it')).toBeVisible();
  await checkReturn();
  await button('Use my games').click();
  await button('Choose one finished game').click();
  await button(/bijean vs ikatsca/).click();
  await page.setViewportSize({ width: 320, height: 568 });
  await checkReturn();
  await button('I played White').click();
  await expect(button('Refresh')).toBeInViewport({ ratio: 1 });
  await checkReturn();
  await button('Compare').click();
  await button('4.c3').click();
  await expect(board(page)).toHaveAttribute('data-orientation', 'white');
  await checkReturn();
  await button('Games').click();
  await button('Compare').click();
  await page.setViewportSize({ width: 1280, height: 800 });
  await checkReturn();
  await back.click();
  await expect(button('Review options')).toBeVisible();
  await expect(board(page)).toHaveAttribute('data-fen', position);
  await expect(board(page)).toHaveAttribute('data-orientation', 'black');
  await expect(draft).toHaveValue('What changed on f7?');
  expect(await app.rows('coach_calls')).toEqual(calls);
  await page.goBack();
  await expect(page).toHaveURL(/#\/games$/);
});

test.describe('Installed practice', () => {
  test.use({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true, colorScheme: 'dark' });

  test('shared board and controls clear safe areas in both orientations', async ({ paired: page, app, browserName }) => {
    const button = (name: string | RegExp) => page.getByRole('button', { name, exact: true });
    await page.goto(app.url + '/#/opening-switch');
    await expect(button('Back to Review')).toHaveCount(0);
    await expect(button('Try it')).toHaveCSS('font-family', /Inter/);
    await button('Try it').tap();
    await button('4.Ng5').tap();
    await expect(page.locator('.os-choices .piece image')).toHaveCount(5);
    await expect(page.locator('.os').first()).toHaveCSS('background-color',
      await page.locator('body').evaluate(el => getComputedStyle(el).backgroundColor));

    // Chromium exposes the actual env() insets. WebKit lets us set the corresponding app variables.
    const cdp = browserName === 'chromium' ? await page.context().newCDPSession(page) : null;
    for (const portrait of [true, false]) {
      const [width, height, top, side, bottom] = portrait ? [393, 852, 59, 0, 34] : [852, 393, 0, 59, 21];
      await page.setViewportSize({ width, height });
      const insets = { top, left: side, right: side, bottom };
      if (cdp) await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets });
      else await page.evaluate(edges => {
        for (const [edge, n] of Object.entries(edges)) document.documentElement.style.setProperty('--safe-' + edge, n + 'px');
      }, insets);
      await expect.poll(() => page.locator('.os').boundingBox()).toEqual({
        x: side, y: top, width: width - 2 * side, height: height - top - bottom,
      });
      const note = button(/The queen can take/);
      await note.tap();
      for (const element of [button('Pairs'), button('Reset'), board(page), button('4.d3'), button('3…Bc5'), button(/Play 4…Qxg5/)]) {
        const box = (await element.boundingBox())!;
        expect(Math.min(box.x - side, box.y - top, width - side - box.x - box.width, height - bottom - box.y - box.height)).toBeGreaterThanOrEqual(-1);
        expect(box.height).toBeGreaterThanOrEqual(44);
      }
      await expect(page.locator('body')).toHaveJSProperty('scrollHeight', height);
      await note.tap();
      await button('Italian Game').tap();
      await expect(button('Back to practice')).toBeInViewport({ ratio: 1 });
      await button('Flip board').tap();
    }
    await expect(board(page)).toHaveAttribute('data-orientation', 'white');
  });
});
