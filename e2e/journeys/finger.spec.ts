// A finger that lands beside the square it was aimed at, on the board of a phone.
import type { Page } from '@playwright/test';
import { INITIAL_FEN, playUci } from '../../packages/shared/src/chess.ts';
import { board, expect, square, test } from '../fixtures/app.ts';

const AFTER_E4 = playUci(INITIAL_FEN, 'e2e4')!.fenAfter;

/** A point in a square, counted in squares from its middle: `up` 0.5 is its upper edge. */
async function point(page: Page, sq: string, up = 0): Promise<{ x: number; y: number }> {
  const box = (await square(page, sq).boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height * (0.5 - up) };
}

for (const [width, height] of [[390, 664], [320, 568]] as const) {
  test.describe(`on a phone at ${width}×${height}`, { tag: '@browsers' }, () => {
    test.use({ viewport: { width, height }, hasTouch: true, isMobile: true });
    test.skip(({ browserName }) => browserName === 'firefox', 'Playwright’s Firefox can’t act as a phone');

    test('a tap just beside a piece and just beside its square still plays the move', async ({ paired, app }) => {
      await paired.goto(`${app.url}/#/board`);
      const tap = async (sq: string, up?: number) => {
        const { x, y } = await point(paired, sq, up);
        await paired.touchscreen.tap(x, y);
      };
      const picked = square(paired, 'e2');
      // The lower part of e3 is still the pawn on e2. The middle of e3 is not.
      await tap('e3');
      await expect(picked).toHaveAttribute('aria-pressed', 'false');
      await tap('e3', -0.35);
      await expect(picked).toHaveAttribute('aria-pressed', 'true');

      // The middle of a square the pawn can’t reach puts it down.
      await tap('e5');
      await expect(picked).toHaveAttribute('aria-pressed', 'false');
      await expect(board(paired)).toHaveAttribute('data-fen', INITIAL_FEN);

      await tap('e2');
      await expect(picked).toHaveAttribute('aria-pressed', 'true');
      await tap('e5', -0.44);
      await expect(board(paired)).toHaveAttribute('data-fen', AFTER_E4);
    });

    test('a double tap just beside a piece picks it up and puts it down, and plays nothing', async ({ paired, app }) => {
      await paired.goto(`${app.url}/#/board`);
      const { x, y } = await point(paired, 'e3', -0.35);
      await paired.touchscreen.tap(x, y);
      await expect(square(paired, 'e2')).toHaveAttribute('aria-pressed', 'true');
      await paired.touchscreen.tap(x, y);
      await expect(square(paired, 'e2')).toHaveAttribute('aria-pressed', 'false');
      await expect(board(paired)).toHaveAttribute('data-fen', INITIAL_FEN);
    });

    test('a drag from just beside a piece to just beside its square plays the move', async ({ paired, app, browserName }) => {
      test.skip(browserName !== 'chromium', 'only Chromium can be sent a real touch drag');
      await paired.goto(`${app.url}/#/board`);
      const touch = await paired.context().newCDPSession(paired);
      const [from, to] = [await point(paired, 'e3', -0.35), await point(paired, 'e5', -0.44)];
      await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] });
      await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [to] });
      await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await expect(board(paired)).toHaveAttribute('data-fen', AFTER_E4);
    });

    test('a swipe back that begins on the board plays nothing, and a drag up the same file does', async ({ paired, app, browserName }) => {
      test.skip(browserName !== 'chromium', 'only Chromium can be sent a real touch drag');
      await paired.goto(`${app.url}/#/board`);
      const touch = await paired.context().newCDPSession(paired);
      const drag = async (from: { x: number; y: number }, to: { x: number; y: number }) => {
        await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] });
        await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [to] });
        await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      };
      // Safari moves the page along with the finger, so to the page the finger hardly leaves the edge.
      const { y } = await point(paired, 'a3', -0.35);
      await drag({ x: 1, y }, { x: 21, y });
      await expect(paired.locator('.ghost')).toHaveCount(0);
      await expect(board(paired)).toHaveAttribute('data-fen', INITIAL_FEN);

      await drag(await point(paired, 'a2'), await point(paired, 'a4'));
      await expect(board(paired)).toHaveAttribute('data-fen', playUci(INITIAL_FEN, 'a2a4')!.fenAfter);
    });
  });
}

test('a slow drag carries the piece too, and a press that slips on its square picks it up', async ({ paired, app }) => {
  await paired.goto(`${app.url}/#/board`);
  const [from, to] = [await point(paired, 'e2'), await point(paired, 'e4')];
  await paired.mouse.move(from.x, from.y);
  await paired.mouse.down();
  await paired.mouse.move(from.x + 10, from.y, { steps: 5 });
  await paired.mouse.up();
  await expect(square(paired, 'e2')).toHaveAttribute('aria-pressed', 'true');
  await paired.mouse.move(from.x, from.y);
  await paired.mouse.down();
  // Two pixels at a time.
  await paired.mouse.move(to.x, to.y, { steps: Math.ceil((from.y - to.y) / 2) });
  await paired.mouse.up();
  await expect(board(paired)).toHaveAttribute('data-fen', AFTER_E4);
});

test('a mouse gets exactly the square under it', async ({ paired, app }) => {
  await paired.goto(`${app.url}/#/board`);
  const click = async (sq: string, up: number) => {
    const { x, y } = await point(paired, sq, up);
    await paired.mouse.click(x, y);
  };
  await click('e3', -0.45);
  await expect(square(paired, 'e2')).toHaveAttribute('aria-pressed', 'false');
  await square(paired, 'e2').click();
  await click('e5', -0.45);
  await expect(square(paired, 'e2')).toHaveAttribute('aria-pressed', 'false');
  await expect(board(paired)).toHaveAttribute('data-fen', INITIAL_FEN);
});

test('dragging a piece that can’t be moved says why, as pressing it does', async ({ paired, app }) => {
  await paired.goto(`${app.url}/#/board`);
  await square(paired, 'e7').dragTo(square(paired, 'e5'));
  await expect(paired.getByText('It’s White’s move.', { exact: true })).toBeVisible();
  await expect(board(paired)).toHaveAttribute('data-fen', INITIAL_FEN);
  await square(paired, 'e2').dragTo(square(paired, 'e4'));
  await expect(board(paired)).toHaveAttribute('data-fen', AFTER_E4);
  await expect(paired.getByText('It’s White’s move.')).toHaveCount(0);
});
