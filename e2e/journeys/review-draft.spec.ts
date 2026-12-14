import { coachIdle, expect, play, test } from '../fixtures/app.ts';

test('Review notes keep separate drafts for the game and alternative moves at the same depth', async ({ paired: page, app }) => {
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const draft = page.getByRole('textbox', { name: 'Your Why Question' });
  const log = page.getByLabel('Coach conversation');
  await page.goto(`${app.url}/#/review/1`);
  await button('Start the Review').click();
  await expect(button('Try axb4 48%')).toBeVisible({ timeout: 90_000 });
  await draft.fill('Why offer the bishop?');
  await button('Try axb4 48%').click();
  await expect(draft).toHaveValue('');
  await draft.fill('Why take on b4?');
  await page.getByText('More moves', { exact: true }).click();
  await button('Try Ng5 44%').click();
  await expect(draft).toHaveValue('');
  await button('Try axb4 48%').click();
  await expect(draft).toHaveValue('Why take on b4?');
  await button('Ask the Coach why').click();
  await coachIdle(page);
  await expect(log.locator(':scope > .from-coach')).toContainText('axb4');
  const calls = (await app.rows<{ job: string; brief: string }>('coach_calls')).filter((c) => c.job === 'why');
  expect(calls).toHaveLength(1);
  expect(JSON.parse(calls[0]!.brief)).toMatchObject({ question: 'Why take on b4?', move: { san: 'axb4' } });
  await play(page, 'e4f3');
  await expect(log.locator(':scope > .entry')).toHaveCount(0);
  await expect(log.locator('details .from-coach')).toContainText('axb4');
  await button('Back to the game').click();
  await expect(draft).toHaveValue('Why offer the bishop?');
  await button('Next move').click();
  await expect(draft).toHaveValue('');
  await expect(button('Try axb4 48%')).toHaveCount(0);
});

test('a late failure in a Review restores the question at its original position', async ({ paired: page, app }) => {
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const draft = page.getByRole('textbox', { name: 'Your Why Question' });
  const log = page.getByLabel('Coach conversation');
  await page.goto(`${app.url}/#/review/1`);
  await button('Start the Review').click();
  await button('Try axb4 48%').click({ timeout: 90_000 });
  await draft.fill('Why take the bishop?');
  const answer = app.coach.ask.bind(app.coach);
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  app.coach.ask = async (call, onText) => {
    await held;
    return answer(call, onText);
  };
  await app.script({ kind: 'limit' });
  try {
    await button('Ask the Coach why').click();
    await expect(log.locator('[aria-busy="true"]')).toHaveCount(1);
    await play(page, 'e4f3');
    await expect(log.locator('details [aria-busy="true"]')).toHaveCount(1);
  } finally {
    release();
  }
  await coachIdle(page);
  await expect(log.locator(':scope > .entry')).toHaveCount(0);
  await expect(draft).toHaveValue('');
  await button('Previous move').click();
  await expect(draft).toHaveValue('Why take the bishop?');
});
