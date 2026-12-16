import { INITIAL_FEN, playLine } from '@chess-coach/shared/chess';
import { board, expect, play, square, test } from '../fixtures/app.ts';

test.use({ seed: 'empty' });

const italian = 'e2e4 e7e5 g1f3 b8c6 f1c4 ';
const fen = (moves: string) => playLine(INITIAL_FEN, moves.split(' ')).at(-1)!.fenAfter;

test('test the same knight jump against both replies, then follow the example or branch on the board', async ({ paired: page, app }) => {
  await page.goto(app.url + '/#/learn');
  await page.getByRole('link', { name: /Opening switch/ }).click();
  const button = (name: string | RegExp) => page.getByRole('button', { name, exact: true });
  await button('Try it').click();
  await expect(board(page)).toHaveAttribute('data-fen', fen(italian + 'f8c5'));
  await expect(page.getByText(/queen can take/)).toHaveCount(0);
  await square(page, 'f3').focus();
  for (const k of ['Enter', 'ArrowRight', 'ArrowUp', 'ArrowUp', 'Space']) await page.keyboard.press(k);
  await expect(board(page)).toHaveAttribute('data-fen', fen(italian + 'f8c5 f3g5'));
  await expect(button('4.Ng5')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('img', { name: 'Black can play Qxg5' })).toBeVisible();
  await button(/Play 4…Qxg5/).press('Enter');
  await expect(square(page, 'g5')).toHaveAccessibleName('g5, black queen');
  await button(/Black takes the knight/).press('Enter');
  await expect(page.getByText(/White can’t take the queen back/)).toBeVisible();
  await button('3…Nf6').press('Enter');
  await expect(board(page)).toHaveAttribute('data-fen', fen(italian + 'g8f6 f3g5'));
  await expect(page.getByText(/knight on f6 blocks/)).toBeVisible();
  await expect(page.getByRole('img', { name: 'Black can play Qxg5' })).toHaveCount(0);
  await expect(page.getByRole('img', { name: 'Highlight on f6' })).toBeVisible();
  await button(/Play 4…d5/).click();
  await expect(page.getByText(/cuts off your bishop/)).toBeVisible();
  await button('Undo').click();
  await play(page, 'f8c5');
  await expect(page.getByText(/Your line/)).toBeVisible();
  await expect(page.getByText(/cuts off your bishop/)).toHaveCount(0);
  await button('Reset').click();
  await play(page, 'h2h4');
  await expect(page.getByText(/outside the checked lines/)).toBeVisible();
  await button('3…Nf6').click();
  await expect(board(page)).toHaveAttribute('data-fen', fen(italian + 'g8f6 h2h4'));
  await button('4.d3').click();
  await expect(page.getByText(/d3 works after either reply/)).toBeVisible();
  await button(/Try 3…Bc5/).click();
  await expect(board(page)).toHaveAttribute('data-fen', fen(italian + 'f8c5 d2d3'));
  expect(await app.rows('games')).toEqual([]);
  expect(await app.rows('coach_calls')).toEqual([]);
});

test('the same pawn capture has different defenders after a switch', async ({ paired: page, app }) => {
  await page.goto(app.url + '/#/opening-switch');
  const button = (name: string | RegExp) => page.getByRole('button', { name, exact: true });
  await button(/Four Knights/).click();
  await button('4.d4').click();
  await expect(page.getByText(/only the knight on c6 guards d4/)).toBeVisible();
  await button('3…Bc5').click();
  await expect(button('4.d4')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText(/bishop on c5 and knight on c6 both guard d4/)).toBeVisible();
  await button(/Play 4…exd4/).click();
  await play(page, 'f3d4');
  await play(page, 'c5d4');
  await expect(square(page, 'd4')).toHaveAccessibleName('d4, black bishop');
});

test('a capture that disappears and a plan for Black', async ({ paired: page, app }) => {
  const button = (name: string | RegExp) => page.getByRole('button', { name, exact: true });
  await page.goto(app.url + '/#/opening-switch');
  await button(/Scandinavian/).click();
  await button('2.exd5').click();
  await button('1…e5').click();
  await expect(board(page)).toHaveAttribute('data-fen', fen('e2e4 e7e5'));
  await expect(page.getByText('exd5 isn’t legal after 1…e5.')).toBeVisible();
  await expect(button('2.exd5')).toBeDisabled();
  await button('Pairs').click();
  await button(/Sicilian, d-pawn/).click();
  await expect(board(page).getByRole('grid', { name: 'Black at the bottom' })).toBeVisible();
  await button('2…Nc6').click();
  await button(/Play 3.d5/).click();
  await expect(square(page, 'd5')).toHaveAccessibleName('d5, white pawn');
  await button('2.Nf3').click();
  await expect(button('2…cxd4')).toBeDisabled();
  await expect(board(page)).toHaveAttribute('data-fen', fen('e2e4 c7c5 g1f3 b8c6'));
  await button('Sicilian, d-pawn').press('Enter');
  await page.getByRole('dialog').getByRole('link', { name: 'Learn' }).click();
  await expect(page.getByRole('heading', { name: 'Learn', exact: true })).toBeVisible();
});

test.describe('a short phone, then landscape', () => {
  test.use({ viewport: { width: 393, height: 659 }, hasTouch: true, isMobile: true });

  test('the description opens beside the board, the comparison works offline and an offered pawn can be recovered', async ({ paired: page, app }) => {
    const button = (name: string | RegExp) => page.getByRole('button', { name, exact: true });
    await page.goto(app.url + '/#/opening-switch');
    await button('Try it').tap();
    await page.context().setOffline(true);
    await square(page, 'f3').tap();
    await square(page, 'g5').tap();
    const note = button(/The queen can take on g5/);
    await expect(board(page)).toBeInViewport({ ratio: 1 });
    const initial = await board(page).boundingBox();
    expect(initial!.width).toBeGreaterThanOrEqual(340);
    await note.tap();
    await expect(note).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByText(/One example/)).toBeVisible();
    await expect(board(page)).toBeInViewport({ ratio: 1 });
    expect((await board(page).boundingBox())!.width).toBeGreaterThanOrEqual(275);
    await note.tap();
    expect(await board(page).boundingBox()).toEqual(initial);
    await button('3…Nf6').tap();
    await button('4.c3').tap();
    await expect(page.getByText(/offer the e-pawn/)).toBeVisible();
    await page.setViewportSize({ width: 844, height: 390 });
    for (const move of ['4…Nxe4', '5.Bd5', '5…Nf6', '6.Bxc6', '6…dxc6', '7.Nxe5']) {
      const advance = button(new RegExp('^Play ' + move));
      await expect(advance).toBeInViewport({ ratio: 1 });
      await advance.tap();
    }
    await expect(board(page)).toBeInViewport({ ratio: 1 });
    await expect(page.getByText(/regained the pawn/)).toBeVisible();
    await page.setViewportSize({ width: 320, height: 568 });
    await button('Reset').tap();
    await button('4.Ng5').tap();
    await button(/The queen can take/).tap();
    await expect(button('4.d3')).toBeInViewport({ ratio: 1 });
    await expect(board(page)).toBeInViewport({ ratio: 1 });
    await page.context().setOffline(false);
  });
});
