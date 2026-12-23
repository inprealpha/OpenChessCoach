import type { Page } from '@playwright/test';
import { board, coachIdle, coachPanel, expect, fenOf, play, reviewMade, square, test } from '../fixtures/app.ts';

/** The opponent's side of the key moments, from the Review's options once it is made. */
async function switchSides(page: Page): Promise<void> {
  await reviewMade(page);
  await page.getByRole('button', { name: 'Review options' }).click();
  await page.getByRole('menuitem', { name: 'Switch sides', exact: true }).click();
  await expect(board(page, 'Switch sides board')).toBeVisible();
}

test.describe('Switch sides on a short phone', () => {
  test.use({ viewport: { width: 375, height: 635 }, hasTouch: true, isMobile: true });

  test('the replies scroll without moving the board, and playing on opens the line', async ({ paired, app }) => {
    await paired.goto(`${app.url}/#/review/1`);
    await paired.getByRole('button', { name: 'Start the Review' }).tap();
    await switchSides(paired);
    const practice = board(paired, 'Switch sides board');
    await expect(practice).toBeInViewport({ ratio: 1 });
    const position = await practice.boundingBox();
    expect(position!.width).toBeGreaterThanOrEqual(340);
    await square(paired, 'g8').tap();
    await square(paired, 'f7').tap();
    const retry = paired.getByRole('button', { name: 'Try again' });
    await retry.scrollIntoViewIfNeeded();
    expect(await paired.locator('.panel-body').evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
    expect(await practice.boundingBox()).toEqual(position);
    await retry.tap();
    await square(paired, 'f8').tap();
    await square(paired, 'f7').tap();
    await paired.getByRole('button', { name: 'Play on after Rxf7' }).tap();
    await expect(board(paired, 'Review board')).toBeInViewport({ ratio: 1 });
    await paired.getByRole('button', { name: 'Ask why' }).tap();
    await expect(paired.getByLabel('Your Why Question')).toHaveAttribute('placeholder', 'Why 11… Rxf7?');
  });
});

for (const [width, height] of [[1280, 800], [390, 844]] as const) {
  test(`switch sides without spoilers, then play on and ask why at ${width}px`, async ({ paired, app }) => {
    await paired.setViewportSize({ width, height });
    await paired.goto(`${app.url}/#/review/1`);
    await paired.getByRole('button', { name: 'Start the Review' }).click();
    await switchSides(paired);
    const practice = board(paired, 'Switch sides board');
    await expect(practice).toHaveAttribute('data-orientation', 'black');
    const saved = await app.rows('reviews');
    const game = await app.rows('games');
    const calls = await app.rows('coach_calls');
    const start = await fenOf(paired);
    expect(start).toBe('r1bq1rk1/ppp2Bpp/2n5/8/1b1Pp3/P4N2/1P3PPP/R1BQ1RK1 b - - 0 11');
    await expect(practice).toBeInViewport({ ratio: 1 });
    await expect(paired.locator('line[data-kind], .wc-bar, .graph, .moves, .coach, .stream')).toHaveCount(0);
    await play(paired, 'a7a6');
    await expect(paired.locator('body')).not.toContainText(/Rxf7|Kxf7|65%/);
    await expect(practice).toHaveAttribute('data-fen', start);

    await play(paired, 'g8f7');
    const best = paired.getByRole('button', { name: 'Play on after Rxf7' });
    await expect(best).toBeInViewport();
    await expect(paired.getByRole('listitem').filter({ hasText: 'Rxf7' })).toContainText(/Best.*65%/);
    await expect(paired.getByRole('listitem').filter({ hasText: 'Kxf7' })).toContainText(/52%.*Your reply/);
    await expect(paired.getByRole('listitem').nth(1)).toContainText('Engine’s second choice');
    await paired.getByRole('button', { name: 'Try again' }).click();
    await expect(best).toHaveCount(0);
    await play(paired, 'f8f7');
    await expect(paired.getByText('You found the Engine’s first choice.')).toBeVisible();
    await best.click();
    const review = board(paired, 'Review board');
    await expect(review).toHaveAttribute('data-orientation', 'white');
    await expect(paired.getByRole('button', { name: /^Your line, 11… Rxf7/ })).toHaveAttribute('aria-current', 'step');
    await expect(review).toHaveAttribute('data-fen', /r1bq2k1\/ppp2rpp.* w - - 0 12/);
    expect(await app.rows('coach_calls')).toEqual(calls);
    if (width < 600) await paired.getByRole('button', { name: 'Ask why' }).click();
    await coachPanel(paired).getByRole('button', { name: 'Ask the Coach why' }).click();
    await coachIdle(paired);
    const why = (await app.rows<{ job: string; brief: string }>('coach_calls')).at(-1);
    expect(why?.job).toBe('why');
    expect(JSON.parse(why!.brief).move.uci).toBe('f8f7');
    await expect(paired.getByLabel('Coach conversation')).toContainText('Kxf7 is graded Mistake');
    await expect(paired.getByRole('img', { name: 'Arrow g8 to f7 (went wrong)' })).toBeVisible();
    if (width < 600) await paired.getByRole('button', { name: 'Close question' }).click();
    // Back is the replies again, at the same moment, then the Review.
    await paired.getByRole('button', { name: 'Back to Review' }).click();
    await expect(practice).toHaveAttribute('data-fen', start);
    await paired.getByRole('button', { name: 'Back to Review' }).click();
    await expect(review).toBeVisible();

    await paired.reload();
    await switchSides(paired);
    await paired.getByRole('button', { name: 'Next moment' }).click();
    await expect(practice).not.toHaveAttribute('data-fen', start);
    await paired.getByRole('button', { name: 'Back to Review' }).click();
    await switchSides(paired);
    app.app.context.temptingMoves.suggestMaia = async () => ({ moves: ['f8f7', 'g8h8'] });
    await play(paired, 'f8f7');
    await expect(paired.getByRole('listitem').filter({ hasText: 'Kh8' })).toContainText('Maia’s second prediction');
    await paired.getByRole('button', { name: 'Try again' }).click();
    app.app.context.temptingMoves.suggestMaia = async () => ({ moves: ['g8f7', 'f8f7'] });
    await play(paired, 'g8f7');
    await expect(paired.getByRole('listitem').filter({ hasText: 'Kxf7' })).toContainText(/Mistake.*Maia’s prediction/);
    await paired.getByRole('button', { name: 'Play on after Kxf7' }).click();
    await expect(review).toHaveAttribute('data-fen', /r1bq1r2\/ppp2kpp.* w - - 0 12/);
    await play(paired, 'd4d5');
    await expect(paired.getByRole('button', { name: /^Your line, 12\. d5/ })).toBeVisible();
    expect(await app.rows('games')).toEqual(game);
    expect(await app.rows('reviews')).toEqual(saved);
  });
}

test('switch sides keeps a Review draft and folds a late answer behind Earlier when playing on', async ({ paired, app }) => {
  await paired.goto(`${app.url}/#/review/1`);
  await paired.getByRole('button', { name: 'Start the Review' }).click();
  await expect(paired.getByRole('region', { name: 'Move comparison' })).toBeVisible({ timeout: 90_000 });
  const draft = paired.getByRole('textbox', { name: 'Your Why Question' });
  const log = paired.getByLabel('Coach conversation');
  const ask = paired.getByRole('button', { name: 'Ask the Coach why' });
  const answer = app.coach.ask.bind(app.coach);
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  app.coach.ask = async (call, onText) => {
    await held;
    return answer(call, onText);
  };

  try {
    await ask.click();
    await expect(log.locator('[aria-busy="true"]')).toHaveCount(1);
    await draft.fill('Could I have waited?');
    await switchSides(paired);
    await paired.getByRole('button', { name: 'Back to Review' }).click();
    await expect(draft).toHaveValue('Could I have waited?');
    await expect(log.locator(':scope > .entry')).toContainText(['Bxf7+']);

    await switchSides(paired);
    await play(paired, 'g8f7');
    await paired.getByRole('button', { name: 'Play on after Rxf7' }).click();
    await expect(log.locator('details [aria-busy="true"]')).toHaveCount(1);
    await expect(log.locator(':scope > .entry')).toHaveCount(0);
  } finally {
    release();
  }
  await coachIdle(paired);
  await expect(log.locator('details .from-coach')).toContainText('Bxf7+');
  await expect(log.locator(':scope > .entry')).toHaveCount(0);
  await expect(paired.locator('line[data-kind="coach"]')).toHaveCount(0);
  await draft.clear();
  await ask.click();
  await coachIdle(paired);
  await expect(log.locator(':scope > .from-coach')).toContainText('Rxf7');
});
