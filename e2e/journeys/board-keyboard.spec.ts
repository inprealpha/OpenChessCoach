// The shared board is one stop between its tools and its panel. The keyboard can play a
// whole move there, even after a flip, without asking the step buttons to change position.
import { INITIAL_FEN, playUci } from '../../packages/shared/src/chess.ts';
import { board, expect, fenOf, play, square, storedOnDevice, test } from '../fixtures/app.ts';

test('F belongs to the board, leaving links and typing alone', async ({ paired, app }) => {
  await paired.goto(`${app.url}/#/board`);
  await paired.getByRole('link', { name: 'Player Profile' }).press('f');
  await expect(board(paired)).toHaveAttribute('data-orientation', 'white');
  const ask = paired.getByLabel('Your Why Question');
  await ask.press('f');
  await expect(ask).toHaveValue('f');
  await expect(board(paired)).toHaveAttribute('data-orientation', 'white');
  await square(paired, 'e2').press('f');
  await expect(board(paired)).toHaveAttribute('data-orientation', 'black');
});

test('in forced colours the squares, selection and legal destinations remain distinct', async ({ paired, app }) => {
  await paired.goto(`${app.url}/#/board`);
  await square(paired, 'e2').press('Enter');
  for (const colorScheme of ['dark', 'light'] as const) {
    await paired.emulateMedia({ forcedColors: 'active', colorScheme });
    const colour = (sq: string) => square(paired, sq).evaluate(el => getComputedStyle(el).backgroundColor);
    expect(await colour('e2')).not.toBe(await colour('e3'));
    await expect(square(paired, 'e2')).toHaveCSS('outline-style', 'dashed');
    const [shape, fill, edge] = await square(paired, 'e4').evaluate(el => {
      const marker = getComputedStyle(el, '::after');
      return [marker.borderTopStyle, marker.backgroundColor, marker.borderTopColor];
    });
    expect(shape).toBe('solid');
    expect(fill).not.toBe(edge);
  }
  await square(paired, 'e4').press('Enter');
  await expect(square(paired, 'e4')).toHaveAccessibleName('e4, white pawn');
});

test('all 64 squares keep their colours through a flip, including both shades of the last move', async ({ paired, app }) => {
  await paired.goto(`${app.url}/#/board`);
  const squares = board(paired).getByRole('button');
  await expect(squares).toHaveCount(64);
  async function check(side: 'white' | 'black', moved = false) {
    await expect(board(paired)).toHaveAttribute('data-orientation', side);
    // Read the colours in screen order, independent of the class names and DOM order.
    const painted = await squares.evaluateAll((buttons) =>
      buttons.map((b) => {
        const { x, y } = b.getBoundingClientRect();
        return { x, y, square: b.getAttribute('data-square'), colour: getComputedStyle(b).backgroundColor };
      }).sort((a, b) => a.y - b.y || a.x - b.x),
    );
    const files = side === 'white' ? 'abcdefgh' : 'hgfedcba';
    const ranks = side === 'white' ? '87654321' : '12345678';
    for (const [i, cell] of painted.entries()) {
      const row = Math.floor(i / 8);
      const col = i % 8;
      const sq = `${files[col]}${ranks[row]}`;
      expect(cell.square).toBe(sq);
      // From either side the lower-right square and the upper-left square are light.
      const last = moved && (sq === 'e2' || sq === 'e3');
      const light = last ? 'rgb(224, 182, 165)' : 'rgb(210, 209, 208)';
      const dark = last ? 'rgb(178, 135, 120)' : 'rgb(149, 151, 153)';
      expect(cell.colour, `${side} at the bottom, ${sq}`).toBe(row % 2 === col % 2 ? light : dark);
    }
  }
  await check('white');
  await paired.getByRole('button', { name: 'Flip board' }).click();
  await check('black');
  await square(paired, 'e2').dragTo(square(paired, 'e3'));
  await expect(square(paired, 'e3')).toHaveAccessibleName('e3, white pawn');
  await check('black', true);
  await paired.keyboard.press('f');
  await check('white', true);
  await paired.keyboard.press('ArrowLeft');
  await expect(board(paired)).toHaveAttribute('data-fen', INITIAL_FEN);
  await check('white');
});

test('Tab visits one square, the arrows explore the board and Enter and Space play a move', async ({ paired, app }) => {
  await paired.goto(`${app.url}/#/board`);
  const grid = board(paired).getByRole('grid', { name: 'White at the bottom' });
  const status = board(paired).locator('..').getByRole('status');
  const key = (k: string) => paired.keyboard.press(k);
  await expect(grid.getByRole('gridcell')).toHaveCount(64);
  await expect(grid).toHaveAccessibleDescription(/Arrow keys.*Enter.*Space.*Esc/);
  await paired.getByRole('button', { name: 'Flip board' }).press('Tab');
  await expect(square(paired, 'e2')).toBeFocused();
  await key('Enter');
  await expect(square(paired, 'e2')).toHaveAttribute('aria-pressed', 'true');
  await expect(status).toHaveText(/e2, white pawn selected.*e3, e4/);
  await expect(square(paired, 'e3')).toHaveAccessibleDescription('Legal destination from e2.');
  await expect(square(paired, 'd3')).toHaveAccessibleDescription('');
  await key('ArrowUp');
  await key('Escape');
  await expect(square(paired, 'e2')).toBeFocused();
  await expect(square(paired, 'e2')).toHaveAttribute('aria-pressed', 'false');
  await expect(square(paired, 'e3')).toHaveAccessibleDescription('');
  await key('ArrowDown');
  await key('Space');
  await expect(status).toHaveText(/e1, white king selected.*No legal moves/);

  // Picking up another piece changes the destinations. A move keeps focus and the keyboard.
  for (const k of ['ArrowUp', 'Enter', 'ArrowUp', 'ArrowUp']) await key(k);
  await expect(square(paired, 'e4')).toBeFocused();
  await expect(square(paired, 'e4')).toHaveAccessibleDescription('Legal destination from e2.');
  await key('Space');
  await expect(square(paired, 'e4')).toHaveAccessibleName('e4, white pawn');
  await expect(square(paired, 'e4')).toHaveAccessibleDescription('');
  await expect(square(paired, 'e4')).toBeFocused();
  for (const [k, sq] of [['Home', 'a4'], ['ArrowLeft', 'a4'], ['End', 'h4'], ['ArrowRight', 'h4'], ['ArrowDown', 'h3']] as const) {
    await key(k);
    await expect(square(paired, sq)).toBeFocused();
  }
  await expect(board(paired)).toHaveAttribute('data-fen', playUci(INITIAL_FEN, 'e2e4')!.fenAfter);
  await key('Tab');
  await expect(paired.getByRole('tab', { name: 'Moves' })).toBeFocused();
  await key('Shift+Tab');
  await expect(square(paired, 'h3')).toBeFocused();
  await key('Shift+Tab');
  await expect(paired.getByRole('button', { name: 'Flip board' })).toBeFocused();
  await key('ArrowLeft');
  await expect(board(paired)).toHaveAttribute('data-fen', INITIAL_FEN);
});

test('a click keeps the step keys, then a flip keeps the selected pawn and its capture in reach', async ({ paired, app }) => {
  await paired.goto(`${app.url}/#/board`);
  await play(paired, 'e2e4');
  const first = await fenOf(paired);
  await play(paired, 'd7d5');
  const second = await fenOf(paired);
  // F replaces the square just clicked. It must not change what the arrows do.
  await paired.keyboard.press('f');
  await expect(square(paired, 'd5')).toBeFocused();
  await paired.keyboard.press('ArrowLeft');
  await expect(board(paired)).toHaveAttribute('data-fen', first);
  for (const k of ['f', 'ArrowRight', 'Tab', 'Shift+Tab', 'ArrowDown', 'ArrowRight', 'Space', 'f']) await paired.keyboard.press(k);
  await expect(board(paired).getByRole('grid', { name: 'Black at the bottom' })).toBeVisible();
  await expect(square(paired, 'e4')).toBeFocused();
  await expect(square(paired, 'e4')).toHaveAttribute('aria-pressed', 'true');
  await paired.keyboard.press('ArrowDown');
  await paired.keyboard.press('ArrowRight');
  await expect(square(paired, 'd5')).toBeFocused();
  await expect(square(paired, 'd5')).toHaveAccessibleName('d5, black pawn');
  await expect(square(paired, 'd5')).toHaveAccessibleDescription('Legal destination from e4.');
  await paired.keyboard.press('Enter');
  await expect(board(paired)).toHaveAttribute('data-fen', playUci(second, 'e4d5')!.fenAfter);
});

test('promotion focuses the queen, Escape returns to the pawn and underpromotion returns to the new piece', async ({ paired, app }) => {
  const fen = '8/2P1k2p/8/8/8/8/8/6K1 w - - 0 1';
  await paired.goto(`${app.url}/#/board?fen=${encodeURIComponent(fen)}`);
  const dialog = paired.getByRole('dialog', { name: 'Choose a piece to promote to' });
  const key = (k: string) => paired.keyboard.press(k);
  await paired.getByRole('button', { name: 'Flip board' }).press('Tab');
  for (const k of ['ArrowLeft', 'ArrowLeft', 'ArrowUp', 'ArrowUp', 'ArrowUp', 'ArrowUp', 'ArrowUp']) await key(k);
  await expect(square(paired, 'c7')).toBeFocused();
  for (const k of ['Enter', 'ArrowUp', 'Enter']) await key(k);
  await expect(dialog.getByRole('button', { name: 'Promote to queen' })).toBeFocused();
  await key('f');
  await expect(board(paired)).toHaveAttribute('data-orientation', 'white');
  await key('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(board(paired)).toHaveAttribute('data-fen', fen);
  await expect(square(paired, 'c7')).toBeFocused();
  await expect(square(paired, 'c7')).toHaveAttribute('aria-pressed', 'false');
  for (const k of ['Space', 'ArrowUp', 'Space', 'Tab', 'Tab', 'Tab']) await key(k);
  await expect(dialog.getByRole('button', { name: 'Promote to knight' })).toBeFocused();
  await key('Enter');
  await expect(dialog).toHaveCount(0);
  await expect(square(paired, 'c8')).toBeFocused();
  await expect(square(paired, 'c8')).toHaveAccessibleName('c8, white knight');
  await expect(square(paired, 'e7')).toHaveAccessibleDescription('In check.');
  await key('ArrowUp');
  await expect(square(paired, 'c8')).toBeFocused();
  await key('ArrowLeft');
  await expect(square(paired, 'b8')).toBeFocused();
  await expect(board(paired)).toHaveAttribute('data-fen', playUci(fen, 'c7c8n')!.fenAfter);
});

test('from an Engine Game the keyboard can reach the move list, try a variation and return to the game', async ({ paired, app }) => {
  await paired.goto(`${app.url}/#/engine-game`);
  await paired.getByRole('radio', { name: 'White' }).check();
  await paired.getByRole('radio', { name: 'Beginner' }).check();
  await paired.getByRole('button', { name: 'Start the Engine Game' }).click();
  const key = (k: string) => paired.keyboard.press(k);
  const game = board(paired, 'Engine Game board');
  const moves = paired.getByRole('list', { name: 'Moves' });
  await paired.getByRole('button', { name: 'Game options' }).press('Tab');
  await expect(square(paired, 'e2')).toBeFocused();
  for (const k of ['Space', 'ArrowUp', 'ArrowUp', 'Enter']) await key(k);
  await expect(moves.getByRole('button')).toHaveCount(2);
  await expect(paired.getByRole('status', { name: 'Game status' })).toContainText('Your move');
  await expect(square(paired, 'e4')).toBeFocused();
  const live = await fenOf(paired);

  await key('Tab');
  await expect(paired.getByRole('checkbox', { name: 'Live Coaching in this game' })).toBeFocused();
  await key('Tab');
  await expect(moves.getByRole('button', { name: /^Move 1\. e4/ })).toBeFocused();
  await key('Home');
  await expect(game).toHaveAttribute('data-fen', INITIAL_FEN);
  await key('ArrowRight');
  const first = playUci(INITIAL_FEN, 'e2e4')!.fenAfter;
  await expect(game).toHaveAttribute('data-fen', first);
  // Back through the way out of the variation to the same square. Play 1… e5 instead of d5.
  await key('Shift+Tab');
  await expect(paired.getByRole('button', { name: 'Back to the game' })).toBeFocused();
  await key('Shift+Tab');
  await expect(square(paired, 'e4')).toBeFocused();
  for (const k of ['ArrowUp', 'ArrowUp', 'ArrowUp', 'Enter', 'ArrowDown', 'ArrowDown', 'Space']) await key(k);
  await expect(game).toHaveAttribute('data-fen', playUci(first, 'e7e5')!.fenAfter);
  await expect(moves.getByRole('button', { name: 'Variation move 1… e5' })).toBeVisible();
  await key('Tab');
  await expect(paired.getByRole('button', { name: 'Analyze' })).toBeFocused();
  await key('Tab');
  await expect(paired.getByRole('button', { name: 'Back to the game' })).toBeFocused();
  await key('Enter');
  await expect(game).toHaveAttribute('data-fen', live);
  await expect(moves.getByRole('button')).toHaveCount(2);
  expect(await storedOnDevice(paired, 'engineGame')).toMatchObject({ moves: ['e2e4', 'd7d5'] });
});

test('a Review that takes no moves still lets the keyboard inspect the board and hear why', async ({ paired, app }) => {
  await paired.setViewportSize({ width: 390, height: 844 });
  await paired.goto(`${app.url}/#/review/1`);
  await paired.getByLabel('Switch sides first').check();
  const review = board(paired, 'Review board');
  await paired.getByRole('button', { name: 'Flip board' }).press('Tab');
  await paired.keyboard.press('ArrowLeft');
  await expect(square(paired, 'd2')).toBeFocused();
  await paired.keyboard.press('Enter');
  await expect(review.locator('..').getByRole('status')).toHaveText('Start the Review to practise your opponent’s reply.');
  await expect(square(paired, 'd2')).toHaveAttribute('aria-pressed', 'false');
  await expect(square(paired, 'd4')).toHaveAccessibleDescription('');
  await expect(review).toHaveAttribute('data-fen', INITIAL_FEN);
});

test.describe('with a touch screen and keyboard', () => {
  test.use({ viewport: { width: 390, height: 664 }, isMobile: true, hasTouch: true });

  test('a touch drag leaves the arrows for history until Tab or Shift+Tab enters the squares', async ({ paired, app }) => {
    await paired.goto(`${app.url}/#/board`);
    // A real touch drag, unlike a tap or a mouse drag, needn't focus the pressed square.
    const touch = await paired.context().newCDPSession(paired);
    async function drag(from: string, to: string, cancel = false) {
      for (const [type, sq] of [['touchStart', from], ['touchMove', to]] as const) {
        const box = (await square(paired, sq).boundingBox())!;
        await touch.send('Input.dispatchTouchEvent', { type, touchPoints: [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }] });
      }
      await touch.send('Input.dispatchTouchEvent', { type: cancel ? 'touchCancel' : 'touchEnd', touchPoints: [] });
    }
    const key = (k: string) => paired.keyboard.press(k);
    const first = playUci(INITIAL_FEN, 'e2e4')!.fenAfter;
    const second = playUci(first, 'e7e5')!.fenAfter;
    const flip = paired.getByRole('button', { name: 'Flip board' });
    await flip.focus();
    await drag('e2', 'e4');
    await expect(board(paired)).toHaveAttribute('data-fen', first);
    await expect(flip).toBeFocused();
    await key('ArrowLeft');
    await expect(board(paired)).toHaveAttribute('data-fen', INITIAL_FEN);
    await key('ArrowRight');
    await expect(board(paired)).toHaveAttribute('data-fen', first);
    await key('Tab');
    await expect(square(paired, 'e2')).toBeFocused();
    await key('ArrowLeft');
    await expect(square(paired, 'd2')).toBeFocused();
    await expect(board(paired)).toHaveAttribute('data-fen', first);

    // Going back to touch while a square has focus hands the keys back to the move list.
    await drag('e7', 'e5');
    await expect(board(paired)).toHaveAttribute('data-fen', second);
    await key('ArrowLeft');
    await expect(board(paired)).toHaveAttribute('data-fen', first);
    await key('Tab');
    await expect(paired.getByRole('button', { name: 'Pull the panel up' })).toBeFocused();
    await key('Shift+Tab');
    await expect(square(paired, 'd2')).toBeFocused();
    await key('ArrowUp');
    await expect(square(paired, 'd3')).toBeFocused();
    await expect(board(paired)).toHaveAttribute('data-fen', first);

    // If the system cancels a gesture, put the piece back and leave the keyboard alone.
    await drag('e7', 'e5', true);
    await expect(square(paired, 'e7').locator('.piece')).toBeVisible();
    await key('ArrowLeft');
    await expect(square(paired, 'c3')).toBeFocused();
    await expect(board(paired)).toHaveAttribute('data-fen', first);
  });

  test('arrows step after a tap and move among squares again after Tab', async ({ paired, app }) => {
    await paired.goto(`${app.url}/#/board`);
    await square(paired, 'e2').tap();
    await square(paired, 'e4').tap();
    const after = playUci(INITIAL_FEN, 'e2e4')!.fenAfter;
    await expect(board(paired)).toHaveAttribute('data-fen', after);
    await paired.keyboard.press('ArrowLeft');
    await expect(board(paired)).toHaveAttribute('data-fen', INITIAL_FEN);
    await paired.keyboard.press('ArrowRight');
    // A Lesson can return focus to the board group before Tab enters the squares again.
    await board(paired).press('Tab');
    await expect(square(paired, 'e4')).toBeFocused();
    await paired.keyboard.press('ArrowUp');
    await expect(square(paired, 'e5')).toBeFocused();
    await expect(board(paired)).toHaveAttribute('data-fen', after);
    // With the panel up, entering the squares by keyboard brings the full-size board back.
    const boardSize = await board(paired).boundingBox();
    await paired.keyboard.press('Tab');
    await expect(paired.getByRole('button', { name: 'Pull the panel up' })).toBeFocused();
    await paired.keyboard.press('Enter');
    const strip = paired.getByRole('button', { name: 'Show the board full size' });
    await expect(strip).toBeVisible();
    await paired.keyboard.press('Shift+Tab');
    await expect(square(paired, 'e5')).toBeFocused();
    await expect(strip).toHaveCount(0);
    expect(await board(paired).boundingBox()).toEqual(boardSize);
    await expect(board(paired)).toBeInViewport({ ratio: 1 });
    const ask = paired.getByRole('textbox', { name: 'Your Why Question' });
    await expect(ask).toBeInViewport({ ratio: 1 });
    await paired.getByRole('button', { name: 'Previous move' }).press('Tab');
    await expect(ask).toBeFocused();
    await paired.keyboard.type('Why move forward?');
    await paired.keyboard.press('ArrowLeft');
    await expect(board(paired)).toHaveAttribute('data-fen', after);
    await expect(board(paired)).toHaveAttribute('data-orientation', 'white');
    await paired.keyboard.press('Enter');
    await expect(paired.getByLabel('Coach conversation')).toContainText('e4 is graded');
    await expect(ask).toBeInViewport({ ratio: 1 });
    await expect(board(paired)).toBeInViewport({ ratio: 1 });
  });
});

test.describe('touch selection', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 393, height: 659 } });

  test('tap the same piece to cancel a move without advancing the board', async ({ paired, app }) => {
    await paired.goto(`${app.url}/#/board`);
    const pawn = square(paired, 'e2');
    await pawn.tap();
    await expect(pawn).toHaveAttribute('aria-pressed', 'true');
    await expect(square(paired, 'e3')).toHaveAccessibleDescription('Legal destination from e2.');
    await pawn.tap();
    await expect(pawn).toHaveAttribute('aria-pressed', 'false');
    await expect(square(paired, 'e3')).toHaveAccessibleDescription('');
    await expect(board(paired)).toHaveAttribute('data-fen', INITIAL_FEN);
    await pawn.tap();
    await square(paired, 'e4').tap();
    await expect(square(paired, 'e4')).toHaveAccessibleName('e4, white pawn');
  });
});
