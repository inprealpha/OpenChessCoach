import { board, coachIdle, coachPanel, engineGate, expect, fenOf, play, square, test } from '../fixtures/app.ts';

test.describe('Switch sides on a short phone', () => {
  test.use({ viewport: { width: 375, height: 635 }, hasTouch: true, isMobile: true });

  test('starting blind leaves an open variation, then the replies scroll without moving the board', async ({ paired, app }) => {
    await paired.goto(`${app.url}/#/review/1`);
    await play(paired, 'd2d4');
    const back = paired.getByRole('button', { name: 'Back to the game' });
    await expect(back).toBeVisible();
    await paired.getByLabel('Switch sides first').check();
    await expect(back).toHaveCount(0);
    await expect(paired.locator('.moves, .coach, .wc-bar')).toHaveCount(0);
    await paired.getByRole('button', { name: 'Start the Review' }).tap();
    const practice = board(paired, 'Switch sides board');
    await expect(practice).toBeInViewport({ ratio: 1, timeout: 90_000 });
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
    await expect(paired.getByLabel('Your Why Question')).toHaveAttribute('placeholder', 'Why 11… Rxf7?');
  });
});

for (const [width, height] of [[1280, 800], [390, 844]] as const) {
  test(`switch sides stays blind while rejoining a running Review at ${width}px`, async ({ paired, app }) => {
    await paired.setViewportSize({ width, height });
    const engine = engineGate(app);
    await paired.goto(`${app.url}/#/review/1`);
    const ask = paired.getByRole('textbox', { name: 'Your Why Question' });
    await expect(ask).toBeDisabled();
    await expect(ask).toHaveAttribute('placeholder', 'Select a move');
    await paired.getByRole('checkbox', { name: 'Switch sides first', exact: true }).check();
    const skip = paired.getByRole('button', { name: 'Skip practice' });
    engine.hold();
    try {
      await paired.getByRole('button', { name: 'Start the Review' }).click();
      await expect(skip).toBeVisible();
      await paired.getByRole('link', { name: 'OpenChessCoach' }).click();
      await expect(paired.getByRole('navigation', { name: 'Main menu' })).toBeVisible();
      await paired.goBack();
      await expect(skip).toBeVisible();
      // The game has arrived, but we don't yet know whether its Review is still running.
      let releaseReview: (() => void) | undefined;
      await paired.routeWebSocket(/\/ws\b/, (ws) => {
        const server = ws.connectToServer();
        ws.onMessage((m) => {
          const msg = JSON.parse(String(m)) as { type: string };
          if (msg.type === 'review.get' && !releaseReview) releaseReview = () => server.send(m);
          else server.send(m);
        });
      });
      await paired.reload();
      await expect.poll(() => !!releaseReview).toBe(true);
      await expect(paired.locator('.moves, .coach, .wc-bar, .graph, .stream')).toHaveCount(0);
      await expect(paired.locator('body')).not.toContainText(/Rxf7|Bg5/);
      releaseReview!();
      await expect(skip).toBeVisible();
      await expect(paired.locator('.moves, .coach, .stream')).toHaveCount(0);
    } finally {
      engine.release();
    }
    await expect(board(paired, 'Switch sides board')).toBeVisible({ timeout: 90_000 });
    await paired.getByRole('button', { name: 'Back to Review' }).click();
    await paired.reload();
    await expect(paired.getByRole('button', { name: 'Switch sides', exact: true })).toBeVisible();
  });

  test(`switch sides without spoilers, then play on and ask why at ${width}px`, async ({ paired, app }) => {
    await paired.setViewportSize({ width, height });
    await paired.goto(`${app.url}/#/review/1`);
    await paired.getByLabel(/Switch sides first/).check();
    await expect(paired.locator('body')).not.toContainText(/Rxf7|Kxf7/);
    await expect(paired.locator('.moves, .coach, .wc-bar')).toHaveCount(0);
    await paired.getByRole('button', { name: 'Start the Review' }).click();
    const practice = board(paired, 'Switch sides board');
    await expect(practice).toHaveAttribute('data-orientation', 'black', { timeout: 90_000 });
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
    await expect(paired.locator('.moves [data-ply]')).toHaveCount(21);
    await expect(paired.locator('.moves .variation')).toContainText('Rxf7');
    await expect(paired.locator('.graph')).toHaveCount(0);
    await expect(review).toHaveAttribute('data-fen', /r1bq2k1\/ppp2rpp.* w - - 0 12/);
    expect(await app.rows('coach_calls')).toEqual(calls);
    await coachPanel(paired).getByRole('button', { name: 'Ask the Coach why' }).click();
    await coachIdle(paired);
    const why = (await app.rows<{ job: string; brief: string }>('coach_calls')).at(-1);
    expect(why?.job).toBe('why');
    expect(JSON.parse(why!.brief).move.uci).toBe('f8f7');
    await expect(paired.getByLabel('Coach conversation')).toContainText('Kxf7 is graded Mistake');
    await expect(paired.getByRole('img', { name: 'Arrow g8 to f7 (went wrong)' })).toBeVisible();
    await expect(paired.getByText('other good move', { exact: true })).toHaveCount(0);
    await paired.getByRole('button', { name: 'Back to the game' }).click();
    await expect(review).toHaveAttribute('data-fen', start);
    await paired.getByRole('tab', { name: 'Moves' }).click();
    await expect(paired.locator('.moves [data-ply="23"]')).toContainText('Bg5');

    await paired.reload();
    await paired.getByRole('button', { name: 'Switch sides', exact: true }).click();
    await paired.getByRole('button', { name: 'Next moment' }).click();
    await expect(practice).not.toHaveAttribute('data-fen', start);
    await paired.getByRole('button', { name: 'Back to Review' }).click();
    await paired.getByRole('button', { name: 'Switch sides', exact: true }).click();
    app.app.context.temptingMoves.suggestMaia = async () => ({ moves: ['f8f7', 'g8h8'] });
    await play(paired, 'f8f7');
    await expect(paired.getByRole('listitem').filter({ hasText: 'Kh8' })).toContainText('Maia’s second prediction');
    await paired.getByRole('button', { name: 'Try again' }).click();
    app.app.context.temptingMoves.suggestMaia = async () => ({ moves: ['g8f7', 'f8f7'] });
    await play(paired, 'g8f7');
    await expect(paired.getByRole('listitem').filter({ hasText: 'Kxf7' })).toContainText(/Mistake.*Maia’s prediction/);
    await paired.getByRole('button', { name: 'Play on after Kxf7' }).click();
    await expect(paired.locator('.moves [data-ply]')).toHaveCount(21);
    await expect(review).toHaveAttribute('data-fen', /r1bq1r2\/ppp2kpp.* w - - 0 12/);
    await play(paired, 'd4d5');
    await expect(paired.getByRole('list', { name: /Variation from move/ }).getByRole('button')).toHaveCount(2);
    expect(await app.rows('games')).toEqual(game);
    expect(await app.rows('reviews')).toEqual(saved);
  });
}

test('switch sides keeps a Review draft and folds a late answer behind Earlier when playing on', async ({ paired, app }) => {
  await paired.goto(`${app.url}/#/review/1`);
  await paired.getByRole('button', { name: 'Start the Review' }).click();
  const enter = paired.getByRole('button', { name: 'Switch sides', exact: true });
  await expect(enter).toBeVisible({ timeout: 90_000 });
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
    await enter.click();
    await paired.getByRole('button', { name: 'Back to Review' }).click();
    await expect(draft).toHaveValue('Could I have waited?');
    await expect(log.locator(':scope > .entry')).toContainText(['Bxf7+']);

    await enter.click();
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
