import { CoachClient } from '../../packages/backend/src/client.ts';
import { type AppFixture, board, expect, play, test } from '../fixtures/app.ts';

async function saveReview(app: AppFixture) {
  const c = await CoachClient.connect(app.url, app.token);
  try {
    return await c.request('review.start', { gameId: 1 });
  } finally {
    await c.close();
  }
}

test('the Player Profile links practice to the exact decision and a Lesson', async ({ paired, app }) => {
  await saveReview(app);
  await paired.goto(`${app.url}/#/profile`);
  const plan = paired.getByRole('region', { name: 'Your practice plan' });
  await expect(plan).toContainText('2 of 8');
  await plan.getByRole('link', { name: 'Review Bxf7+' }).click();
  await expect(paired.getByRole('button', { name: /Show moment: move .*Bxf7/ })).toHaveAttribute('aria-expanded', 'true');
  await paired.setViewportSize({ width: 390, height: 844 });
  await paired.goto(`${app.url}/#/profile`);
  await plan.getByRole('link', { name: 'Start Blunder check' }).click();
  await expect(paired).toHaveURL(/#\/lesson\/blunder-check/);
});

test('a second link into the same Review opens its own decision on a small phone', async ({ paired, app }) => {
  await paired.setViewportSize({ width: 320, height: 568 });
  await saveReview(app);
  const calls = await app.rows('coach_calls');
  await paired.goto(`${app.url}/#/review/1?ply=31`);
  await expect(paired.locator('.moves .current')).toHaveAttribute('data-ply', '31');
  await expect(paired.locator('.moves .current')).toBeInViewport();
  // Only the query changes. Reloading the app here would hide a stale selection.
  await paired.goto(`${app.url}/#/review/1?ply=23`);
  await expect(paired.locator('.moment.expanded')).toHaveAttribute('data-ply', '23');
  await expect(paired.getByRole('button', { name: 'Let the panel down' })).toHaveAttribute('aria-expanded', 'true');
  await expect(paired.getByRole('button', { name: /Show moment: move .*Bg5/ })).toHaveAttribute('aria-expanded', 'true');
  await paired.goBack();
  await expect(paired.locator('.moves .current')).toHaveAttribute('data-ply', '31');
  expect(await app.rows('coach_calls')).toEqual(calls);
});

test('Learn lets the Player try a saved decision before revealing its Review', async ({ paired, app }) => {
  const review = await saveReview(app);
  const calls = await app.rows('coach_calls');
  // Even with Show threat remembered, loading a hidden position must not start a search.
  const searches: string[] = [];
  paired.on('websocket', (ws) => ws.on('framesent', ({ payload }) => {
    if (typeof payload === 'string' && /"(engine\.\w+|review\.start)"/.test(payload)) searches.push(payload);
  }));
  await paired.goto(`${app.url}/#/review/1`);
  await paired.reload();
  await paired.getByRole('button', { name: 'Show threat' }).click();
  await expect.poll(() => searches.length).toBe(1);
  searches.length = 0;
  await paired.goto(`${app.url}/#/learn`);
  const plan = paired.getByRole('region', { name: 'Your practice plan' });
  await plan.getByRole('link', { name: 'Try this position' }).click();
  await expect(paired).toHaveURL(/#\/review\/1\?try=21$/);
  const question = paired.getByRole('heading', { name: 'Which move would you play?' });
  await expect(question).toBeVisible();
  const played = paired.getByRole('button', { name: 'Bxf7+', exact: true });
  await expect(played).toBeVisible();
  const choice = paired.getByRole('button', { name: 'axb4', exact: true });
  await expect(choice).toBeVisible();
  await expect(board(paired)).toHaveAttribute('data-fen', review.moves[20]!.fenBefore);
  await expect(paired.locator('body')).not.toContainText(/Rxf7|Kxf7|Mistake|Blunder|Best/);
  await expect(paired.locator('line[data-kind], .wc-bar, .graph, .moves, .coach, .stream')).toHaveCount(0);
  await paired.setViewportSize({ width: 390, height: 844 });
  await expect(board(paired)).toBeInViewport({ ratio: 1 });
  for (const option of [choice, played]) {
    await expect(option).toBeInViewport({ ratio: 1 });
    expect((await option.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
  // A different legal move has no saved comparison. Don't grade it or give away the answer.
  await play(paired, 'b2b3', 'Practice board');
  await expect(paired.getByText('b3 isn’t one of the two choices.', { exact: false })).toBeVisible();
  await expect(board(paired)).toHaveAttribute('data-fen', review.moves[20]!.fenBefore);
  await expect(paired.locator('body')).not.toContainText(/Rxf7|Mistake|Best/);
  await played.click();
  await expect(paired.getByRole('heading', { name: 'That’s the move you played.' })).toBeVisible();
  await expect(paired.getByText(/the Engine’s first reply/)).toContainText('Rxf7');
  await paired.getByRole('button', { name: 'Try again' }).click();
  await expect(question).toBeVisible();
  await expect(board(paired)).toHaveAttribute('data-fen', review.moves[20]!.fenBefore);
  await expect(paired.locator('body')).not.toContainText(/Rxf7|Mistake|Best/);
  await play(paired, 'a3b4', 'Practice board');
  await expect(paired.getByRole('heading', { name: 'You found the stronger move.' })).toBeVisible();
  expect(searches).toEqual([]);
  await paired.getByRole('link', { name: 'See the Review' }).click();
  await expect(paired.locator('.moment.expanded')).toHaveAttribute('data-ply', '21');
  await expect(paired.getByRole('button', { name: /Show moment: move .*Bxf7/ })).toHaveAttribute('aria-expanded', 'true');
  await expect.poll(() => searches.length).toBe(1);
  expect(searches[0]).toContain(review.moves[20]!.fenBefore);
  expect(await app.rows('coach_calls')).toEqual(calls);
});
