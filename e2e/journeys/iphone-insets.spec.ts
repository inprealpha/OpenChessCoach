import type { Locator, Page } from '@playwright/test';
import { board, expect, finishedReview, reviewMade, test } from '../fixtures/app.ts';

type Rect = { left: number; top: number; right: number; bottom: number };

// A smaller frame could pass every containment check while counting a cutout twice.
async function fits(page: Page, area: Rect, ...controls: Locator[]) {
  await expect.poll(() => page.locator('.folio').evaluate(el => {
    const { left, top, right, bottom } = el.getBoundingClientRect();
    return { left, top, right, bottom };
  })).toEqual(area);
  for (const target of [page.locator('.folio .mast'), board(page), ...controls]) {
    await expect(target).toBeVisible();
    const { x, y, width, height } = (await target.boundingBox())!;
    const clearance = Math.min(x - area.left, y - area.top, area.right - x - width, area.bottom - y - height);
    expect(clearance, target.toString()).toBeGreaterThanOrEqual(-1);
  }
  const overflow = await page.evaluate(() => Math.max(
    document.documentElement.scrollWidth - innerWidth, document.documentElement.scrollHeight - innerHeight,
  ));
  expect(overflow).toBeLessThanOrEqual(1);
}

// iOS can shorten the visual viewport, then pan it without resizing the layout viewport.
async function keyboard(page: Page, height?: number, offsetTop = 0) {
  await page.evaluate(({ height, offsetTop }) => {
    const view = window.visualViewport!;
    for (const [key, value] of Object.entries({ height, offsetTop })) {
      if (height === undefined) Reflect.deleteProperty(view, key);
      else Object.defineProperty(view, key, { configurable: true, value });
    }
    view.dispatchEvent(new Event(offsetTop ? 'scroll' : 'resize'));
  }, { height, offsetTop });
}

test.use({ hasTouch: true, isMobile: true, viewport: { width: 393, height: 852 } });

test('the Ask dock clears the keyboard below a camera cutout', { tag: '@browsers' }, async ({ paired: page, app }) => {
  await page.goto(app.url + '/#/board');
  await page.evaluate(() => document.documentElement.style.setProperty('--safe-top', '59px'));
  const question = page.getByLabel('Your Why Question');
  await question.tap();
  await keyboard(page, 380);
  await expect.poll(async () => {
    const ask = (await question.boundingBox())!;
    return ask.y + ask.height;
  }, { timeout: 3000 }).toBeLessThanOrEqual(380);
});

// Also measured there: Safari scrolls a box to just above the keyboard's own bar, where its address then lies over it.
test('a name typed low on the page isn’t under Safari’s address, and the Player can scroll on', { tag: '@browsers' }, async ({ paired: page, app }) => {
  await page.setViewportSize({ width: 375, height: 549 });
  await page.goto(`${app.url}/#/engine-game?somebody=1`);
  const name = page.getByRole('textbox', { name: 'Their username' });
  await name.focus();
  const bottom = () => name.evaluate((box) => box.getBoundingClientRect().bottom);
  await name.evaluate((box) => {
    document.documentElement.style.paddingBottom = '400px';
    scrollBy(0, box.getBoundingClientRect().bottom - 320);
  });
  expect(Math.round(await bottom())).toBe(320);
  await keyboard(page, 287);
  await expect.poll(bottom).toBeLessThanOrEqual(287);
  await page.waitForTimeout(700);
  await page.evaluate(() => scrollBy(0, -100));
  await keyboard(page, 287, 1);
  await page.waitForTimeout(200);
  expect(await bottom()).toBeGreaterThan(287);
});

// Measured in the real Safari of iOS 26: the keyboard shortens innerHeight too, and Safari scrolls the
// page to the box that was tapped, which took the board off the screen.
for (const [where, name] of [['board', 'Your Why Question'], ['lesson/caro-kann', 'Explain your thinking (optional)']] as const) {
  test(`the board stays above the keyboard while typing in ${where}`, { tag: '@browsers' }, async ({ paired: page, app }) => {
    await page.goto(`${app.url}/#/${where}`);
    if (where !== 'board') await page.getByRole('button', { name: 'Start the Lesson' }).tap();
    const box = page.getByLabel(name);
    await box.tap();
    await page.evaluate(() => {
      document.documentElement.style.paddingBottom = '400px';
      window.scrollTo(0, 320);
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: 476 });
    });
    await keyboard(page, 476);
    for (const part of [board(page), box]) {
      await expect.poll(async () => {
        const { y, height } = (await part.boundingBox())!;
        return y >= 0 && y + height <= 476;
      }).toBe(true);
    }
    // The keyboard slides away for a moment before Safari says so; the board has its size back at once.
    await box.blur();
    await expect.poll(() => page.evaluate(() => document.documentElement.style.getPropertyValue('--visible-height'))).toBe('');
  });
}

test('the Scoresheet clears the camera, home indicator and keyboard through rotation', async ({ paired: page, app, browserName }) => {
  const button = (name: string | RegExp) => page.getByRole('button', { name, exact: true });
  await finishedReview(app);
  await page.goto(`${app.url}/#/games`);
  await expect(page.locator('meta[name=viewport]')).toHaveAttribute('content', /viewport-fit\s*=\s*cover/);
  await page.goto(`${app.url}/#/review/1?ply=21`);
  await reviewMade(page);

  // Chromium can exercise the real env() declarations. Playwright WebKit has no cutout emulator.
  const cdp = browserName === 'chromium' ? await page.context().newCDPSession(page) : null;
  async function resize(width: number, height: number, top = 0, sides = 0, bottom = 0) {
    await page.setViewportSize({ width, height });
    const insets = { left: sides, top, right: sides, bottom };
    if (cdp) await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets });
    else await page.evaluate(values => {
      const style = document.documentElement.style;
      for (const [edge, px] of Object.entries(values)) {
        if (px) style.setProperty(`--safe-${edge}`, `${px}px`);
        else style.removeProperty(`--safe-${edge}`);
      }
    }, insets);
    return { left: sides, top, right: width - sides, bottom: height - bottom };
  }

  const caption = button(/^Bxf7\+ was a mistake/);
  const ask = button('Ask why');
  const question = page.getByLabel('Your Why Question');
  const asking = [button('Close question'), question, button('Ask the Coach why')];
  const review = [button('Review options'), caption, ask, button('Previous key moment'), button('Next key moment'), button('Try a move')];
  const detail = [button('Close'), page.getByRole('region', { name: 'Move details' }), ask, button('Try axb4')];
  for (const portrait of [true, false]) {
    const area = portrait ? await resize(393, 852, 59, 0, 34) : await resize(852, 393, 0, 59, 21);
    await fits(page, area, ...review);
    await caption.tap();
    await fits(page, area, ...detail);
    await ask.tap();
    await expect(question).toBeFocused();
    await fits(page, area, ...asking);
    const height = portrait ? 335 : 187;
    const top = portrait ? 85 : 22;
    await keyboard(page, height);
    await fits(page, { ...area, bottom: height }, ...asking);
    await keyboard(page, height, top);
    await fits(page, { ...area, top, bottom: top + height }, ...asking);
    await keyboard(page);
    await fits(page, area, ...asking);
    await button('Close question').tap();
    await fits(page, area, ...detail);
    await button('Close').tap();
  }
  await fits(page, await resize(393, 659), ...review);
  await fits(page, await resize(1280, 800), button('Review options'));
  await expect(page.locator('body')).toHaveCSS('padding', '0px');
});
