// Start on the decision, try the other side and repair the plan on the exact board.
import { type Page } from '@playwright/test';
import { playLine } from '../../packages/shared/src/chess.ts';
import { counterplayExample } from '../../packages/shared/src/counterplay.ts';
import { board, connection, expect, fenOf, play, square, test } from '../fixtures/app.ts';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const castle = counterplayExample('castle');
const after = (...moves: string[]) => playLine(castle.fen, moves).at(-1)!.fenAfter;
const move = (page: Page, uci: string) => play(page, uci, 'Chess board');

test('the player can refute a plan and replace it, all by keyboard', async ({ paired: page, app }) => {
  const games = await app.rows('games');
  const workers: string[] = [];
  page.on('worker', worker => workers.push(worker.url()));
  await expect(board(page)).toHaveAttribute('data-fen', castle.fen);
  const ledger = page.getByRole('table', { name: 'The game and this line' });
  await expect(ledger).toContainText('9… d6');
  await expect(ledger).not.toContainText('dxc4');
  await square(page, 'd7').press('Enter');
  for (const key of ['ArrowDown', 'ArrowDown', 'Space']) await page.keyboard.press(key);
  await expect(board(page)).toHaveAttribute('data-fen', after('d7d5', 'e1g1'));
  await expect(ledger).toContainText('9… d5');
  await square(page, 'd5').press('Enter');
  for (const key of ['ArrowLeft', 'ArrowDown', 'Space']) await page.keyboard.press(key);
  await expect(button(page, 'Play White')).toBeFocused();
  await expect(board(page)).toHaveAttribute('data-fen', after('d7d5', 'e1g1', 'd5c4'));
  await page.keyboard.press('Enter');
  await expect(board(page)).toHaveAttribute('data-fen', after('d7d5'));
  // A different sound repair from the one in the example.
  await square(page, 'c4').press('Enter');
  for (const key of ['ArrowLeft', 'ArrowDown', 'Space']) await page.keyboard.press(key);
  await expect(board(page)).toHaveAttribute('data-fen', after('d7d5', 'c4b3'));
  await expect(page.getByRole('table', { name: 'Compare the plans' })).toContainText('Bb3');
  await button(page, 'Compare').press('Enter');
  await expect(page.getByRole('rowheader', { name: 'Plan' })).toHaveAttribute('aria-current', 'true');
  await expect(board(page)).toHaveAttribute('data-fen', after('d7d5', 'e1g1'));
  await button(page, 'Show 10… dxc4').press('Enter');
  await expect(board(page)).toHaveAttribute('data-fen', after('d7d5', 'e1g1', 'd5c4'));
  await button(page, 'Show 10. Bb3').press('Enter');
  await expect(page.getByRole('rowheader', { name: 'Your line' })).toHaveAttribute('aria-current', 'true');
  await expect(board(page)).toHaveAttribute('data-fen', after('d7d5', 'c4b3'));
  expect(workers).toEqual([]);
  expect(await app.rows('games')).toEqual(games);
  expect(await app.rows('coach_calls')).toEqual([]);
});

test('checking the king, repeating the game and trying an example leave a way back', async ({ paired: page }) => {
  await move(page, 'b4c3');
  await expect(page.getByText(/That move prevents the plan/).filter({ visible: true })).toBeVisible();
  await expect(page.getByRole('row', { name: /Your line/ })).not.toContainText('O-O');
  await button(page, 'Try again').click();
  await expect(board(page)).toHaveAttribute('data-fen', castle.fen);
  await move(page, 'd7d6');
  await move(page, 'd6d5');
  await expect(page.getByText(/You found the game continuation/).filter({ visible: true })).toBeVisible();
  await button(page, 'Try a reply').click();
  await expect(board(page)).toHaveAttribute('data-fen', after('d7d6', 'e1g1'));
  await button(page, 'Use example').click();
  await expect(board(page)).toHaveAttribute('data-fen', after('d7d5', 'e1g1'));
  await expect(page.getByRole('rowheader', { name: 'Example' })).toBeVisible();
  await button(page, 'Show a move').click();
  await button(page, 'Play White').click();
  await move(page, 'e1g1');
  await expect(page.getByText(/still gives up too much/).filter({ visible: true })).toBeVisible();
  await button(page, 'Try again').click();
  await expect(board(page)).toHaveAttribute('data-fen', after('d7d5'));
  await button(page, 'Undo').click();
  await button(page, 'Try again').click();
  await expect(page.getByRole('rowheader', { name: 'Your line' })).toBeVisible();
});

test('the setup can change and Compare returns from an exchange to the original plan', async ({ paired: page, app }) => {
  await page.goto(`${app.url}/#/book/guard`);
  const guard = counterplayExample('guard');
  await move(page, 'c1e3');
  await move(page, 'e3c5');
  await button(page, 'Play Black').click();
  await move(page, 'd7d6');
  await button(page, 'If Bxc5').click();
  await button(page, 'Play dxc5').click();
  const line = playLine(guard.fen, ['c1e3', 'd7d6', 'e3c5', 'd6c5']);
  await expect(board(page)).toHaveAttribute('data-fen', line[3]!.fenAfter);
  await expect(button(page, 'Show 8… dxc5')).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('link', { name: 'Explore this position' }).click();
  await expect(board(page)).toHaveAttribute('data-fen', line[3]!.fenAfter);
  await page.goBack();
  await expect(button(page, 'Show 8… dxc5')).toHaveAttribute('aria-pressed', 'true');
  await expect(board(page)).toHaveAttribute('data-fen', line[3]!.fenAfter);
  await button(page, 'Compare').click();
  await expect(board(page)).toHaveAttribute('data-fen', playLine(guard.fen, ['c1e3', guard.plan])[1]!.fenAfter);
  await button(page, 'Compare').click();
  expect(await fenOf(page)).toBe(line[1]!.fenAfter);
});

test('the game can contain the solution and the move is withheld until the player finds it', async ({ paired: page, app }) => {
  await page.goto(`${app.url}/#/book/bishop`);
  const ledger = page.getByRole('table', { name: 'The game and this line' });
  await expect(ledger).toBeVisible();
  await expect(ledger).not.toContainText('Bg4');
  await expect(page.getByRole('main')).not.toContainText('Bxc8');
  await move(page, 'h5g4');
  await expect(ledger.getByRole('row').first()).not.toContainText('Bg4');
  await move(page, 'g4c8');
  await expect(ledger.getByRole('row').first()).toContainText('Bg4');
  await expect(ledger.getByRole('row').first()).toContainText('Kb3');
});

test.describe('an upright phone with the browser controls open', () => {
  test.use({ viewport: { width: 393, height: 659 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
  test('the cover explains the castling rule and keeps Games and Flip in reach', async ({ paired: page }) => {
    const games = page.getByRole('navigation', { name: 'Main menu' }).getByRole('link', { name: 'Games', exact: true });
    const flip = button(page, 'Flip board');
    for (const [width, height] of [[393, 659], [375, 600], [390, 844]] as const) {
      await page.setViewportSize({ width, height });
      await expect(games).toBeInViewport({ ratio: 1 });
      await expect(flip).toBeInViewport({ ratio: 1 });
      const rule = page.getByText(height === 844 ? /Keep castling legal/ : /Keep O-O legal\.\sI’ll play it/).filter({ visible: true });
      // WebKit rounds the far edge of the full-width paragraph to a device pixel.
      await expect(rule).toBeInViewport({ ratio: height === 844 ? 0.999 : 1 });
      if (height !== 844) {
        const clue = (await rule.boundingBox())!;
        const control = (await flip.boundingBox())!;
        expect(Math.abs(clue.y + clue.height / 2 - control.y - control.height / 2)).toBeLessThan(1);
      }
      await expect(board(page)).toHaveAttribute('data-orientation', 'white');
      await flip.tap();
      await expect(board(page)).toHaveAttribute('data-orientation', 'black');
      await expect(board(page)).toHaveAttribute('data-fen', castle.fen);
      await flip.tap();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    }
    await games.tap();
    await expect(page).toHaveURL(/#\/games$/);
  });

  test('the board stays in view through the note, a smaller window and a separate line', async ({ paired: page }) => {
    const description = button(page, 'What can Black play to make castling a mistake?');
    for (const [width, height, minimum] of [[393, 659, 330], [375, 548, 290], [320, 490, 225]] as const) {
      await page.setViewportSize({ width, height });
      await expect(board(page)).toBeInViewport({ ratio: 1 });
      if (height < 576) await expect(page.getByRole('heading', { name: 'Keep castling legal.' })).toBeInViewport({ ratio: 1 });
      await expect.poll(async () => (await board(page).boundingBox())!.width).toBeGreaterThanOrEqual(minimum);
      expect(await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.scrollHeight])).toEqual([width, height]);
      await description.tap();
      await expect(description).toHaveAttribute('aria-expanded', 'true');
      await expect(page.getByText(/In the game, Black played d6/)).toBeVisible();
      await expect(board(page)).toBeInViewport({ ratio: 1 });
      expect((await board(page).boundingBox())!.width).toBeGreaterThanOrEqual(minimum - 53);
      await expect(button(page, 'Show a move')).toBeInViewport({ ratio: 1 });
      await description.tap();
    }
    await page.setViewportSize({ width: 390, height: 664 });
    await button(page, 'Hint').tap();
    await expect(button(page, 'Try the piece on d7.')).toBeVisible();
    for (const sq of ['d7', 'd5', 'd5', 'c4']) await square(page, sq).tap();
    await button(page, 'Play White').tap();
    for (const sq of ['c4', 'd3']) await square(page, sq).tap();
    await button(page, 'After O-O, dxc4 takes your bishop. After Bd3, no move takes it.').tap();
    await expect(board(page)).toHaveAttribute('data-fen', after('d7d5', 'c4d3'));
    await expect(board(page)).toBeInViewport({ ratio: 1 });
    await button(page, 'Compare').tap();
    await expect(board(page)).toHaveAttribute('data-fen', after('d7d5', 'e1g1'));
    await page.getByRole('link', { name: 'Next example' }).last().tap();
    await expect(page.getByRole('heading', { name: /Black wants/ })).toBeVisible();
  });
});

test('examples work after disconnect and a saved game still needs a Review', async ({ paired: page, app }) => {
  await page.goto(`${app.url}/#/book/1`);
  await expect(page.getByRole('heading', { name: 'Review this game first.' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open Review' })).toHaveAttribute('href', '#/review/1');
  expect(await app.rows('reviews')).toEqual([]);
  await page.getByRole('link', { name: 'Play an example' }).click();
  await page.context().setOffline(true);
  try {
    await expect(connection(page)).toHaveText('Desktop offline');
    await button(page, 'Show a move').click();
    await button(page, 'Show a move').click();
    await button(page, 'Play White').click();
    await button(page, 'Show a move').click();
    await expect(board(page)).toHaveAttribute('data-fen', after('d7d5', 'c4d3'));
    await page.getByRole('link', { name: 'Next example' }).last().click();
    await expect(page.getByRole('heading', { name: /Black wants/ })).toBeVisible();
  } finally {
    await page.context().setOffline(false);
  }
});

test('a saved decision can be cancelled, found, played and returned to with the game intact', async ({ paired: page, app }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${app.url}/#/review/1`);
  await button(page, 'Start the Review').click();
  await expect(page.getByRole('region', { name: 'Key moments' })).toBeVisible({ timeout: 90_000 });
  const original = await app.rows('reviews');
  const games = await app.rows('games');
  await page.getByRole('link', { name: 'OpenChessCoach' }).click();
  await expect(page.getByRole('link', { name: 'Find a decision' })).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole('link', { name: 'Second look' })).toBeInViewport({ ratio: 1 });
  await page.getByRole('link', { name: 'Find a decision' }).click();
  await button(page, 'Cancel search').click();
  await expect(page.getByRole('heading', { name: 'Search cancelled.' })).toBeVisible();
  await button(page, 'Try again').click();
  await expect(page.getByRole('heading', { name: /White wants/ })).toBeVisible({ timeout: 90_000 });
  await button(page, 'Show a move').click();
  await button(page, 'Show a move').click();
  await button(page, 'Play White').click();
  await button(page, 'Show a move').click();
  const back = page.getByRole('link', { name: 'Back to game' });
  const at = Number((await back.getAttribute('href'))!.split('at=')[1]);
  expect(at).toBeGreaterThan(0);
  await back.click();
  await expect(page).toHaveURL(/#\/review\/1$/);
  const real = games[0]!;
  await expect(board(page, 'Review board')).toHaveAttribute('data-fen', playLine(String(real.start_fen), String(real.moves).split(' '))[at - 1]!.fenAfter);
  expect(await app.rows('reviews')).toEqual(original);
  expect(await app.rows('games')).toEqual(games);
});

test('a trap that fails against another move can be compared with the exact reply', async ({ paired: page }) => {
  await move(page, 'b7b5');
  await move(page, 'b5c4');
  await expect(page.getByRole('heading', { name: 'The pawn had no guard.' })).toBeVisible();
  await expect(page.getByText('Bxb5 takes it. Can a protected pawn attack the bishop?').filter({ visible: true })).toBeVisible();
  await expect(page.getByText(/Black can’t take the bishop back/)).toBeVisible();
  await expect(page.getByText('Which pawn can the knight on f6 protect?')).toBeVisible();
  await expect(page.getByRole('rowheader', { name: 'Instead' })).toHaveAttribute('aria-current', 'true');
  await expect(page.getByRole('main')).not.toContainText('d5');
  await expect(board(page)).toHaveAttribute('data-fen', after('b7b5', 'c4b5'));
  await button(page, 'Your line').click();
  await expect(page.getByRole('rowheader', { name: 'Your line' })).toHaveAttribute('aria-current', 'true');
  await expect(page.getByText('After O-O, your pawn takes the bishop on c4.').filter({ visible: true })).toBeVisible();
  await expect(board(page)).toHaveAttribute('data-fen', after('b7b5', 'e1g1', 'b5c4'));
  await button(page, 'See Bxb5').click();
  await expect(board(page)).toHaveAttribute('data-fen', after('b7b5', 'c4b5'));
  await button(page, 'Change b5').click();
  await move(page, 'b4c5');
  await move(page, 'd7d5');
  await expect(page.getByText(/The first move gives up too much/).filter({ visible: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: /White has a choice/ })).toHaveCount(0);
});

test('a repair the Engine calls an Inaccuracy is a chance to try again', async ({ paired: page, app }) => {
  await page.goto(`${app.url}/#/book/knight`);
  await move(page, 'c6d4');
  await move(page, 'd8g5');
  await button(page, 'Play White').click();
  await move(page, 'c4d3');
  await expect(page.getByText(/rates that move an Inaccuracy/).filter({ visible: true })).toBeVisible();
  await expect(board(page)).toHaveAttribute('data-fen', playLine(counterplayExample('knight').fen, ['c6d4', 'c4d3'])[1]!.fenAfter);
  await button(page, 'Try again').click();
  await expect(board(page)).toHaveAttribute('data-fen', playLine(counterplayExample('knight').fen, ['c6d4'])[0]!.fenAfter);
});
