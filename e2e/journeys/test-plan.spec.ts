import { type Page } from '@playwright/test';
import { board, coachIdle, coachPanel, connection, engineGate, expect, fenOf, play, square, test } from '../fixtures/app.ts';
import { playLine } from '../../packages/shared/src/chess.ts';

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true });
const open = (page: Page) => button(page, 'Test a plan from here').click();
const show = (page: Page) => button(page, 'Show the Engine’s move');
const run = (page: Page) => button(page, 'Test the plan').click();

test('the example has one playable line between the steps, even on a short phone', async ({ paired: page, app }) => {
  await page.goto(`${app.url}/#/plan`);
  const idea = page.getByRole('group', { name: 'The idea' });
  const moves = idea.getByRole('button');
  await expect(moves).toHaveText(['Nxd5', 'Nxd5', 'Bxd8', 'Kxd8']);
  const positions = playLine(await fenOf(page), ['c3d5', 'f6d5', 'g5d8', 'e8d8']);
  for (const [width, height] of [[1280, 800], [393, 659], [375, 548], [773, 320], [320, 568]] as const) {
    await page.setViewportSize({ width, height });
    for (const control of [board(page), button(page, 'See the next move'), button(page, 'Test now'), idea]) {
      await expect(control).toBeInViewport({ ratio: 1 });
    }
    const targets = await page.locator('.thumb-bar button:visible').evaluateAll((buttons) =>
      buttons.map((b) => {
        const { left, right, width, height } = b.getBoundingClientRect();
        return { left, right, width, height };
      }),
    );
    expect(targets).toHaveLength(width > 820 ? 8 : 6);
    for (const [i, target] of targets.entries()) {
      expect(target.width).toBeGreaterThanOrEqual(44);
      expect(target.height).toBeGreaterThanOrEqual(44);
      if (i) expect(target.left).toBeGreaterThanOrEqual(targets[i - 1]!.right);
    }
  }
  for (const i of [1, 0, 2, 3]) {
    await moves.nth(i).click();
    expect(await fenOf(page)).toBe(positions[i]!.fenAfter);
    await expect(moves.nth(i)).toHaveAttribute('aria-current', 'step');
  }
  await button(page, 'Undo last move').click();
  await expect(idea).toHaveCount(0);
  await expect(page.getByRole('group', { name: 'Your plan' }).getByRole('button')).toHaveCount(3);
  expect(await app.rows('coach_calls')).toEqual([]);
});

for (const width of [1280, 390]) {
  test(`test a plan from Learn at ${width}px, try the second reply and replay both exchanges`, async ({ paired: page, app }) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 800 });
    await page.goto(`${app.url}/#/learn`);
    await page.getByRole('link', { name: /^Test a plan/ }).click();
    await expect(board(page)).toHaveAccessibleName('Plan board');
    const start = await fenOf(page);
    const line = playLine(start, ['c3d5', 'f6d5', 'g5d8', 'e8d8']);
    expect(line).toHaveLength(4);
    for (const m of line) {
      await button(page, 'See the next move').click();
      expect(await fenOf(page)).toBe(m.fenAfter);
    }
    await run(page);
    await expect(show(page)).toBeInViewport({ ratio: 1 });
    expect(await fenOf(page)).toBe(line[2]!.fenAfter);
    await expect(board(page)).toBeInViewport({ ratio: 1 });
    await expect(coachPanel(page)).toHaveCount(0);
    await expect(page.getByText(/Bb4|Blunder|Best/)).toHaveCount(0);
    await expect(board(page).locator('[data-grade]')).toHaveCount(0);
    await page.keyboard.press('ArrowLeft');
    await expect(button(page, 'Back to the decision')).toBeVisible();
    await button(page, 'Back to the decision').click();
    await play(page, 'f8b4');
    const engine = page.getByRole('group', { name: 'Engine', exact: true });
    await expect(engine.getByRole('button')).toHaveText(['Bb4+', 'Qd2', 'Bxd2+', 'Kxd2', 'Kxd8']);
    await expect(engine).toBeInViewport({ ratio: 1 });
    await expect(page.getByText(/only one legal reply/)).toBeVisible();
    await expect(page.getByText(/Your try as Black/)).toContainText('Best');
    await expect(page.getByRole('textbox', { name: 'Your Why Question' })).toBeInViewport();
    await expect(square(page, 'b4')).toHaveAccessibleName(/black bishop/);
    const afterCheck = await fenOf(page);

    await page.keyboard.press('End');
    await expect(button(page, 'Try the same check in another position')).toBeInViewport({ ratio: 1 });
    await expect(page.getByText(/take the queen on d2 and still take the bishop on d8/)).toBeVisible();
    await expect(square(page, 'd2')).toHaveAccessibleName(/white king/);
    await expect(square(page, 'd8')).toHaveAccessibleName(/black king/);
    await button(page, '7… Kxd8').click();
    expect(await fenOf(page)).toBe(line[3]!.fenAfter);
    await expect(square(page, 'd1')).toHaveAccessibleName(/white queen/);
    await expect(page.getByRole('img', { name: 'Blunder on d8' })).toBeVisible();
    await button(page, '7… Bb4+').click();
    expect(await fenOf(page)).toBe(afterCheck);
    await button(page, 'Try a new first move').click();
    expect(await fenOf(page)).toBe(start);
    await play(page, 'd1c2');
    await expect(square(page, 'c2')).toHaveAccessibleName(/white queen/);
    await button(page, 'Back to the plan').click();
    expect(await fenOf(page)).toBe(start);
    expect(await app.rows('coach_calls')).toEqual([]);

    await button(page, '7… Bb4+').click();
    await button(page, 'Ask the Coach why').click();
    await coachIdle(page);
    const [call] = await app.rows<{ brief: string }>('coach_calls');
    const brief = JSON.parse(call!.brief);
    expect(brief).toMatchObject({ job: 'why', fen: line[2]!.fenAfter, move: { uci: 'f8b4' } });
    expect(brief.question).toContain('Kxd8');
    expect(brief.candidates).toContainEqual(expect.objectContaining({ san: 'Kxd8', asked: true }));
    await expect(board(page)).toBeInViewport({ ratio: 1 });
    await page.keyboard.press('Escape');
    await button(page, '7… Kxd8').click();
    await expect(coachPanel(page).locator('.log > .entry')).toHaveCount(0);
    await button(page, 'Back to Learn').click();
    await expect(page.getByRole('heading', { name: 'Learn', exact: true })).toBeVisible();
  });
}

test('compose on a Board variation, safely change a move, look further and return to the variation', async ({ paired: page, app }) => {
  await page.goto(`${app.url}/#/board`);
  await page.getByRole('tab', { name: 'Moves' }).click();
  await play(page, 'e2e4');
  await play(page, 'c7c5');
  await page.keyboard.press('ArrowLeft');
  await play(page, 'e7e5');
  const position = await fenOf(page);
  await open(page);
  expect(await fenOf(page)).toBe(position);
  await play(page, 'g1f3');
  await play(page, 'b8c6');
  await play(page, 'f1b5');
  const end = await fenOf(page);
  await page.keyboard.press('ArrowLeft');
  await play(page, 'f1c4');
  await expect(page.getByRole('alertdialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.keyboard.press('End');
  expect(await fenOf(page)).toBe(end);
  await page.keyboard.press('ArrowLeft');
  await play(page, 'f1c4');
  await button(page, 'Change the plan').click();
  await expect(square(page, 'c4')).toHaveAccessibleName(/white bishop/);
  await expect(page.locator('.grade, .grade-symbols')).toHaveCount(0);
  const typed = await fenOf(page);
  await run(page);
  await expect(page.getByText(/Your plan stops here/)).toBeVisible();
  expect(await fenOf(page)).toBe(typed);
  await show(page).click();
  await expect(page.getByText('Look one move further.')).toBeVisible();
  await button(page, 'Back to Board').click();
  expect(await fenOf(page)).toBe(position);
  await button(page, 'Back to the main line').click();
  await page.keyboard.press('End');
  await expect(square(page, 'c5')).toHaveAccessibleName(/black pawn/);
  expect(await app.rows('coach_calls')).toEqual([]);
});

test('a plan starts at the displayed Review position, including when the reply comes after the end', async ({ paired: page, app }) => {
  await page.goto(`${app.url}/#/review/1`);
  await button(page, 'Start the Review').click();
  const moves = page.getByRole('tab', { name: 'Moves' });
  await expect(moves).toBeVisible({ timeout: 90_000 });
  await moves.click();
  await button(page, /^Move 11… Rxf7/).click();
  const original = await fenOf(page);
  const saved = await app.rows('reviews');
  const calls = await app.rows('coach_calls');
  await open(page);
  expect(await fenOf(page)).toBe(original);
  for (const uci of ['a3b4', 'e4f3', 'd1f3']) await play(page, uci);
  await run(page);
  await expect(page.getByText(/Your plan stops here/)).toBeVisible();
  await play(page, 'f7f3');
  await expect(square(page, 'f3')).toHaveAccessibleName(/black rook/);
  await expect(page.getByText(/Black takes the queen on f3/)).toBeVisible();
  await expect(page.getByText(/White’s first move/)).toContainText('Mistake');
  await button(page, 'Back to Review').click();
  expect(await fenOf(page)).toBe(original);
  await expect(moves).toHaveAttribute('aria-selected', 'true');
  expect(await app.rows('reviews')).toEqual(saved);
  expect(await app.rows('coach_calls')).toEqual(calls);
});

test('a good move that ends in defeat is never congratulated, and the plan remains editable', async ({ paired: page, app }) => {
  const fen = 'rn1q1rk1/4bpp1/b1p1pN1p/p7/1p1P4/2PQ4/PPB1NPPP/R4RK1 b - - 3 16';
  await page.goto(`${app.url}/#/board?fen=${encodeURIComponent(fen)}`);
  await page.getByRole('tab', { name: 'Moves' }).click();
  await open(page);
  await expect(board(page)).toHaveAttribute('data-orientation', 'black');
  await play(page, 'g7f6');
  await play(page, 'd3h7');
  await run(page);
  await expect(page.getByText(/Black’s first move/)).toContainText('Good');
  await expect(page.getByText('Checkmate. White wins.')).toBeVisible();
  await expect(page.getByText(/already saw a forced mate against Black/)).toBeVisible();
  await expect(show(page)).toHaveCount(0);
  await button(page, 'Edit the plan').click();
  expect(await fenOf(page)).toBe(fen);
  await expect(board(page).locator('[data-grade]')).toHaveCount(0);
});

test('an apparent Best never hides the mate found one search later', async ({ paired: page, app }) => {
  const fen = '4kb1r/p2B1ppp/4qn2/4p1B1/4P3/1Q6/PPP2PPP/2KR4 b k - 0 15';
  await page.goto(`${app.url}/#/board?fen=${encodeURIComponent(fen)}`);
  await open(page);
  await play(page, 'f6d7');
  await run(page);
  await show(page).click();
  await expect(page.getByText(/forced mate for White starting with Qb8\+/)).toBeVisible();
  await page.keyboard.press('End');
  await expect(page.getByText('Checkmate. White wins.')).toBeVisible();
});

test('a phone turned sideways still shows the king, the controls and both replies', async ({ paired: page, app }) => {
  await page.setViewportSize({ width: 812, height: 375 });
  await page.goto(`${app.url}/#/plan`);
  await button(page, 'Test now').click();
  await show(page).click();
  for (const [width, height] of [[812, 375], [844, 390], [667, 375], [915, 412], [855, 768]]) {
    await page.setViewportSize({ width: width!, height: height! });
    await expect(board(page)).toBeInViewport({ ratio: 1 });
    await expect(button(page, 'Ask the Coach why')).toBeInViewport({ ratio: 1 });
    await button(page, '7… Kxd8').click();
    await button(page, '7… Bb4+').click();
    await expect(square(page, 'e1')).toBeInViewport({ ratio: 1 });
  }
});

test('cancelling a test stops at the pending search and ignores its late result', async ({ paired: page, app }) => {
  await page.goto(`${app.url}/#/plan`);
  const gate = engineGate(app);
  gate.hold();
  try {
    await button(page, 'Test now').click();
    await expect(page.getByText(/checking position 1/)).toBeVisible();
    await expect(page.getByText(/Wait for the check to finish/)).toBeVisible();
    await square(page, 'e2').click();
    await expect(page.getByText(/try your move again/)).toBeVisible();
    await button(page, 'Cancel').click();
    await expect(button(page, 'Test the plan')).toBeVisible();
    await play(page, 'e2e3');
    await button(page, 'Change the plan').click();
  } finally {
    gate.release();
  }
  await run(page);
  await expect(page.getByText(/Your plan stops here/)).toBeVisible();
  await expect(square(page, 'e3')).toHaveAccessibleName(/white pawn/);
  await expect(button(page, /Bxd8/)).toHaveCount(0);
});

test('the cached app can challenge a plan with the desktop offline', async ({ paired: page, app }) => {
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await page.context().setOffline(true);
  await page.reload();
  await expect(connection(page)).toHaveText(/Desktop offline/);
  await page.goto(`${app.url}/#/plan`);
  await button(page, 'Test now').click();
  await expect(show(page)).toBeVisible();
  await show(page).click();
  await expect(button(page, '7… Bb4+')).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Your Why Question' })).toBeDisabled();
  expect(await app.rows('coach_calls')).toEqual([]);
});

test('a weaker try stays on the phone board until the Player asks to compare', async ({ paired: page, app }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${app.url}/#/plan`);
  for (const uci of ['d5f6', 'e8d8']) {
    await button(page, 'Test now').click();
    await expect(show(page)).toBeVisible();
    await play(page, uci);
    const verdict = page.getByRole('heading', { name: /Your try as Black/ });
    await expect(verdict).toBeInViewport({ ratio: 1 });
    await expect(verdict).toContainText('Blunder');
    await expect(square(page, uci.slice(2))).toHaveAccessibleName(uci === 'd5f6' ? /black knight/ : /black king/);
    await button(page, 'Compare with the Engine').click();
    await expect(square(page, 'b4')).toHaveAccessibleName(/black bishop/);
    await button(page, 'Where it changes').click();
    await play(page, uci);
    await expect(verdict).toBeVisible();
    await page.reload();
  }
});

test('selecting a move in an exploration keeps the branch and counts its lead-up', async ({ paired: page, app }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto(`${app.url}/#/plan`);
  await button(page, 'Test now').click();
  await show(page).click();
  await button(page, '8. Qd2').click();
  const start = await fenOf(page);
  await play(page, 'e8d8');
  const first = await fenOf(page);
  await play(page, 'd2b4');
  const last = await fenOf(page);
  await expect(page.getByText(/7 moves from the start/)).toBeVisible();
  await button(page, '8… Kxd8').click();
  await expect(button(page, 'Test this line')).toBeVisible();
  expect(await fenOf(page)).toBe(first);
  await button(page, '9. Qxb4').click();
  expect(await fenOf(page)).toBe(last);
  await button(page, 'Back to the plan').click();
  expect(await fenOf(page)).toBe(start);
});

test('replaying the exact threat after a new defence changes mate into the loss of a queen', async ({ paired: page, app }) => {
  await page.goto(`${app.url}/#/board`);
  for (const uci of ['e2e4', 'e7e5', 'f1c4', 'b8c6']) await play(page, uci);
  const start = await fenOf(page);
  await open(page);
  for (const uci of ['d1h5', 'g8f6', 'h5f7']) await play(page, uci);
  await run(page);
  await expect(show(page)).toBeVisible();
  await play(page, 'd8e7');
  await button(page, 'Try Qxf7+ from the plan').click();
  await expect(page.getByText(/In the plan Qxf7# was checkmate.*take the queen on f7/)).toBeVisible();
  const check = await fenOf(page);
  await button(page, 'Play Qxf7 as Black').click();
  await expect(square(page, 'f7')).toHaveAccessibleName(/black queen/);
  await button(page, '4. Qxf7+').click();
  expect(await fenOf(page)).toBe(check);
  await button(page, 'Back to the plan').click();
  // Leave Qe7 selected, but try a third defence on the board. Now the
  // knight can take that queen and the defending queen is still on d8.
  await button(page, 'Previous move').click();
  await play(page, 'g8h6');
  await play(page, 'h5f7');
  await expect(button(page, 'Play Qxf7 as Black')).toHaveCount(0);
  await button(page, 'Play Nxf7 as Black').click();
  await expect(square(page, 'f7')).toHaveAccessibleName(/black knight/);
  await expect(square(page, 'd8')).toHaveAccessibleName(/black queen/);
  await button(page, 'Back to the plan').click();
  await button(page, '4. Qxf7#').click();
  await expect(page.getByText('Checkmate. White wins.')).toBeVisible();
  await button(page, 'Back to Board').click();
  expect(await fenOf(page)).toBe(start);
  expect(await app.rows('coach_calls')).toEqual([]);
});

test('Why compares a quiet pawn push from the plan even outside the top five', async ({ paired: page, app }) => {
  await page.goto(`${app.url}/#/board`);
  for (const uci of ['e2e4', 'e7e5', 'f1c4', 'b8c6']) await play(page, uci);
  await open(page);
  for (const uci of ['d1h5', 'a7a6', 'h5f7']) await play(page, uci);
  await run(page);
  await show(page).click();
  await button(page, 'Ask the Coach why').click();
  await coachIdle(page);
  const [row] = await app.rows<{ brief: string }>('coach_calls');
  const brief = JSON.parse(row!.brief);
  expect(brief.question).toContain('a6');
  expect(brief.candidates).toContainEqual(expect.objectContaining({ san: 'a6', asked: true }));
});

test('a Board that has ended by repetition offers a plan again only after stepping back', async ({ paired: page, app }) => {
  await page.goto(`${app.url}/#/board`);
  await page.getByRole('tab', { name: 'Moves' }).click();
  const round = ['g1f3', 'g8f6', 'f3g1', 'f6g8'];
  for (const move of [...round, ...round]) await play(page, move);
  await expect(button(page, 'Test a plan from here')).toHaveCount(0);
  await page.keyboard.press('ArrowLeft');
  await open(page);
  await play(page, 'f6g8');
  await expect(page.getByText(/same position came up three times/)).toBeVisible();
});

test('browser Back preserves the Board and its question, Forward returns to the draft', async ({ paired: page, app }) => {
  await page.goto(`${app.url}/#/board`);
  await page.getByRole('tab', { name: 'Moves' }).click();
  await play(page, 'd2d4');
  await play(page, 'g8f6');
  const source = await fenOf(page);
  const question = page.getByRole('textbox', { name: 'Your Why Question' });
  await question.fill('Can I play c4 here?');
  await open(page);
  await play(page, 'c2c4');
  await play(page, 'g7g6');
  const draft = await fenOf(page);
  await page.goBack();
  await expect(button(page, 'Test a plan from here')).toBeVisible();
  expect(await fenOf(page)).toBe(source);
  await expect(question).toHaveValue('Can I play c4 here?');
  await page.goForward();
  await expect(button(page, 'Test the plan')).toBeVisible();
  expect(await fenOf(page)).toBe(draft);
  await button(page, 'Back to Board').click();
  await expect(question).toHaveValue('Can I play c4 here?');
  expect(await fenOf(page)).toBe(source);
});

test('a repair can become a new plan directly from exploration', async ({ paired: page, app }) => {
  await page.goto(`${app.url}/#/plan`);
  await button(page, 'Test now').click();
  await show(page).click();
  await button(page, 'Try a new first move').click();
  for (const uci of ['e2e3', 'c7c6', 'g1f3']) await play(page, uci);
  const position = await fenOf(page);
  await button(page, 'Test this line').click();
  await button(page, 'Keep exploring').click();
  expect(await fenOf(page)).toBe(position);
  await button(page, 'Test this line').click();
  await button(page, 'Replace and test').click();
  await expect(page.getByText(/Your plan stops here/)).toBeVisible();
  expect(await fenOf(page)).toBe(position);
  await expect(button(page, /Bxd8/)).toHaveCount(0);
  await show(page).click();
  await expect(page.getByText(/White’s first move/)).toContainText('e3');
  expect(await app.rows('coach_calls')).toEqual([]);
});

test('a later error is identified separately from the opening move', async ({ paired: page, app }) => {
  await page.goto(`${app.url}/#/board`);
  await page.getByRole('tab', { name: 'Moves' }).click();
  await open(page);
  for (const uci of ['f2f3', 'e7e5', 'g2g4']) await play(page, uci);
  await run(page);
  await show(page).click();
  await expect(page.getByText('Checkmate. Black wins.')).toBeVisible();
  await expect(page.getByText(/White’s second move, g4/)).toContainText('Blunder');
  await button(page, '2. g4').click();
  await expect(page.getByText(/forced mate for Black/)).toBeVisible();
});

for (const [move, grade] of [['d1d2', 'Blunder'], ['f3d2', 'Best']] as const) {
  test(`the same check has another answer, trying ${move} first`, async ({ paired: page, app }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${app.url}/#/plan`);
    await button(page, 'Test now').click();
    await show(page).click();
    await button(page, 'Try the same check in another position').click();
    await expect(page.getByText(/Can White keep the queen/)).toBeVisible();
    await expect(page.getByText(/Nd2|Blunder|Best/)).toHaveCount(0);
    await expect(board(page).locator('[data-grade]')).toHaveCount(0);
    await expect(square(page, 'f3')).toHaveAccessibleName(/white knight/);
    await play(page, move);
    await expect(page.getByRole('heading', { name: /Your try as White/ })).toContainText(grade);
    if (move === 'd1d2') {
      await expect(square(page, 'd2')).toHaveAccessibleName(/white queen/);
      await button(page, 'Compare with the Engine').click();
    }
    await expect(page.getByText(/the knight on f3 can block/)).toBeVisible();
    await expect(square(page, 'd1')).toHaveAccessibleName(/white queen/);
    await expect(square(page, 'd2')).toHaveAccessibleName(/white knight/);
    expect(await app.rows('coach_calls')).toEqual([]);
  });
}
