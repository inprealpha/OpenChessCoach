import { board, coachIdle, coachPanel, engineGate, expect, fenOf, play, square, test } from '../fixtures/app.ts';
import { cluePairs } from '../../packages/shared/src/content/change-one-clue.ts';

for (const viewport of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
  test(`Change one clue: two blind decisions, then replay, explore and ask at ${viewport.width}px`, async ({ paired: page, app }) => {
    await page.setViewportSize(viewport);
    await page.goto(`${app.url}/#/learn`);
    await page.getByRole('link', { name: /^Change one clue/ }).click();
    const button = (name: string | RegExp) => page.getByRole('button', { name, exact: true });
    const [danger, safe] = cluePairs.black;
    await expect(board(page)).toHaveAccessibleName('Board A');
    const first = await fenOf(page);
    await square(page, 'g8').click();
    await expect(page.getByText(/Decide on both boards first/)).toBeVisible();
    expect(await fenOf(page)).toBe(first);
    for (const letter of ['A', 'B']) {
      await expect(board(page)).toHaveAccessibleName('Board ' + letter);
      await expect(board(page)).toBeInViewport({ ratio: 1 });
      await expect(board(page).locator('.last, .highlight')).toHaveCount(0);
      await expect(page.getByText(/bishop|checkmate|Danger spotted/i)).toHaveCount(0);
      await expect(coachPanel(page)).toHaveCount(0);
      // On the phone reject both moves: spotting the danger must not earn credit for the safe one.
      await button(viewport.width === 390 || (await fenOf(page)) === danger.fen ? 'Fails' : 'Works').click();
      if (letter === 'A') await button('Next board').click();
    }
    expect(new Set([first, await fenOf(page)])).toEqual(new Set([danger.fen, safe.fen]));
    expect(await app.rows('coach_calls')).toEqual([]);
    await button('Compare answers').click();
    await expect(page.getByText(/Danger spotted:/)).toHaveText(`Danger spotted: Yes · Safe move recognised: ${viewport.width === 390 ? 'No' : 'Yes'}`);
    await expect(board(page)).toHaveAttribute('data-fen', danger.fen);
    await expect(square(page, 'c4')).toHaveClass(/highlight/);
    await expect(page.getByRole('textbox', { name: 'Your Why Question' })).toBeInViewport();
    await button('Next move').click();
    await expect(square(page, 'f6')).toHaveAccessibleName(/black knight/);
    await button('Qxf7#').click();
    await expect(square(page, 'f7')).toHaveAccessibleName(/white queen/);
    await button('Start').click();
    await play(page, 'g7g6');
    await expect(square(page, 'g6')).toHaveAccessibleName(/black pawn/);
    await button('Back to replay').click();
    await button('Try g6 instead').click();
    await expect(square(page, 'g6')).toHaveAccessibleName(/black pawn/);
    await button('Back to replay').click();
    await button('Ask the Coach why').click();
    await coachIdle(page);
    const [call] = await app.rows<{ brief: string }>('coach_calls');
    expect(JSON.parse(call!.brief)).toMatchObject({ job: 'why', fen: danger.fen, playerSide: 'black', move: { uci: 'g8f6' } });
    if (viewport.width === 390) await button('Done').click();
    await button('Try g6 instead').click();
    await button('Back to replay').click();
    const reply = coachPanel(page).locator('.from-coach');
    if (viewport.width === 390) await coachPanel(page).getByText(/^Earlier/).click();
    await expect(reply).toContainText('Nf6 is graded Blunder');
    await button('Next move').click();
    await expect(square(page, 'f6')).toHaveAccessibleName(/black knight/);
    await expect(reply).toContainText('Nf6 is graded Blunder');
    await button('Qxf7#').click();
    await expect(coachPanel(page).locator('.log > .entry')).toHaveCount(0);
    await button(first === safe.fen ? /^Board A/ : /^Board B/).click();
    await expect(coachPanel(page).locator('.entry')).toHaveCount(0);
    await expect(board(page)).toHaveAttribute('data-fen', safe.fen);
    await expect(page.getByText(/no longer guards/)).toBeVisible();
    await button('Kxf7').click();
    await expect(square(page, 'f7')).toHaveAccessibleName(/black king/);
    await expect(board(page)).toBeInViewport({ ratio: 1 });
    await button('Try as White').click();
    await expect(page.getByText(/from g1 to f3/)).toBeVisible();
    await expect(page.getByText(/Danger spotted/)).toHaveCount(0);
  });

  test(`Back to replay puts a late g6 reply under Earlier at ${viewport.width}px`, async ({ paired: page, app }) => {
    await page.setViewportSize(viewport);
    await page.goto(`${app.url}/#/change-one-clue`);
    const button = (name: string) => page.getByRole('button', { name, exact: true });
    for (const name of ['Fails', 'Next board', 'Works', 'Compare answers', 'Try g6 instead']) await button(name).click();
    const gate = engineGate(app);
    gate.hold();
    try {
      await button('Ask the Coach why').click();
      await expect(coachPanel(page).locator('[aria-busy="true"]')).toBeVisible();
      await button('Back to replay').click();
      await expect(board(page)).toHaveAttribute('data-fen', cluePairs.black[0].fen);
    } finally {
      gate.release();
    }
    await coachIdle(page);
    await expect(coachPanel(page).locator('.log > .entry')).toHaveCount(0);
    await expect(square(page, 'c4')).toHaveClass(/highlight/);
    await coachPanel(page).getByText(/^Earlier/).click();
    await expect(coachPanel(page).locator('.earlier .from-coach')).toContainText('g6 is graded Good');
  });
}

test('the first click on Try g6 survives leaving the Ask box at phone width', async ({ paired: page, app }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${app.url}/#/change-one-clue`);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  for (const name of ['Fails', 'Next board', 'Works', 'Compare answers', 'Ask the Coach why', 'Qxf7#', 'Ask the Coach why']) {
    await button(name).click();
    if (name === 'Ask the Coach why') {
      await coachIdle(page);
      await button('Done').click();
    }
  }
  await page.getByRole('textbox', { name: 'Your Why Question' }).focus();
  const defence = button('Try g6 instead');
  await expect(defence).toBeInViewport({ ratio: 1 });
  await defence.click();
  await expect(square(page, 'g6')).toHaveAccessibleName(/black pawn/);
  await button('Ask the Coach why').click();
  await coachIdle(page);
  const calls = await app.rows<{ brief: string }>('coach_calls');
  expect(JSON.parse(calls.at(-1)!.brief).move).toMatchObject({ uci: 'g7g6', grade: 'Good' });
  await button('Back to replay').click();
  await expect(board(page)).toHaveAttribute('data-fen', cluePairs.black[0].fen);
  await expect(coachPanel(page).locator('.entry:visible')).toHaveCount(0);
  await coachPanel(page).getByText(/^Earlier/).click();
  await expect(coachPanel(page).locator('.from-coach:visible').last()).toContainText('g6 is graded Good');
});

test('a return two days later changes sides; accepting both moves misses the danger', async ({ paired: page, app }) => {
  const start = Date.now();
  await page.clock.setFixedTime(start);
  await page.goto(`${app.url}/#/change-one-clue`);
  const acceptBoth = async () => {
    for (const name of ['Works', 'Next board', 'Works', 'Compare answers']) {
      await page.getByRole('button', { name, exact: true }).click();
    }
    await expect(page.getByText(/Danger spotted:/)).toHaveText('Danger spotted: No · Safe move recognised: Yes');
  };
  await acceptBoth();
  await page.reload();
  await expect(page.getByText(/from g8 to f6/)).toBeVisible();
  await page.clock.setFixedTime(start + 48 * 60 * 60 * 1000);
  await page.goto(`${app.url}/#/learn`);
  await page.getByRole('link', { name: /Time to try a new pair/ }).click();
  await expect(page.getByText(/from g1 to f3/)).toBeVisible();
  await acceptBoth();
  await page.getByRole('link', { name: 'Back to Learn' }).click();
  await expect(page.getByRole('link', { name: /^Change one clue/ })).not.toContainText('Time to try');
});
