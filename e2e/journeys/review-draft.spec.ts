import { coachIdle, expect, openReviewNotes, play, reviewTest as test } from '../fixtures/app.ts';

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

test('the scoresheet and notes share a question only for the same position', async ({ paired: page, app }) => {
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const draft = page.getByRole('textbox', { name: 'Your Why Question' });
  await page.goto(`${app.url}/#/review/1?view=score`);
  await button('Start the Review').click();
  await expect(button('Review options')).toBeVisible({ timeout: 90_000 });
  // The two sides of an ordinary move also have separate boards.
  await page.getByRole('region', { name: 'Game moves' }).getByRole('button', { name: /11… Rxf7,/ }).click();
  await draft.fill('Can the king take?');
  await openReviewNotes(page);
  await expect(draft).toHaveValue('Can the king take?');
  await expect(button('Try axb4 48%')).toHaveCount(0);
  await button('Back to Review').click();
  await button('After').click();
  await expect(draft).toHaveValue('');
  await button('Before').click();
  await expect(draft).toHaveValue('Can the king take?');
  await button('Ask the Coach why').click();
  await coachIdle(page);
  const log = page.getByLabel('Coach conversation');
  await expect(log.locator(':scope > .from-coach')).toContainText('Rxf7');
  await button('After').click();
  await expect(log.locator(':scope > .entry')).toHaveCount(0);
  await expect(log.locator('details .from-coach')).toContainText('Rxf7');
});

test.describe('Scoresheet on a phone', () => {
  test.use({ viewport: { width: 393, height: 659 }, isMobile: true, hasTouch: true });

  test('a question about the same move after different replies follows the whole line', async ({ paired: page, app }) => {
    const button = (name: string | RegExp) => page.getByRole('button', { name, exact: true });
    const draft = page.getByRole('textbox', { name: 'Your Why Question' });
    await page.goto(`${app.url}/#/review/1?view=score`);
    await button('Start the Review').tap();
    await button('Next key moment').tap({ timeout: 90_000 });
    await button('Next key moment').tap();
    await button('Review options').tap();
    await page.getByRole('menuitem', { name: 'Auto reply · On' }).tap();
    await button(/^Try Qe2, best/).tap();
    await page.getByRole('group', { name: 'Two replies' }).getByRole('button', { name: /Qd6/ }).tap();
    await play(page, 'e2c4');
    await button('Ask why').tap();
    await draft.fill('Why Qc4 after Qd6?');
    await button('Close question').tap();
    await button(/Try Qc4 after 18… Nxd4/).tap();
    await button('Ask why').tap();
    await expect(draft).toHaveValue('');
    await button('Close question').tap();
    await button(/Try Qc4 after 18… Qd6/).tap();
    await button('Ask why').tap();
    await expect(draft).toHaveValue('Why Qc4 after Qd6?');
    await button('Close question').tap();
    await button('Back to Review').tap();
    await button('Ask why').tap();
    await expect(draft).toHaveAttribute('placeholder', 'Why 18. d5?');
    await expect(draft).toHaveValue('');
  });
});
