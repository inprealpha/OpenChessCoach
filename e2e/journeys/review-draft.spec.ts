import type { Page } from '@playwright/test';
import { coachIdle, expect, openSummary, play, reviewMade, test } from '../fixtures/app.ts';

/** With the replies off, the Player moves for both sides. */
async function autoReplyOff(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Review options' }).click();
  await page.getByRole('menuitem', { name: 'Auto reply · On' }).click();
}

test('a Review keeps separate drafts for the game and alternative moves at the same depth', async ({ paired: page, app }) => {
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const draft = page.getByRole('textbox', { name: 'Your Why Question' });
  const log = page.getByLabel('Coach conversation');
  await page.goto(`${app.url}/#/review/1`);
  await button('Start the Review').click();
  const choices = page.getByRole('region', { name: 'Compare moves' });
  const axb4 = choices.getByRole('button', { name: /^Try 11\. axb4/ });
  await expect(axb4).toBeVisible({ timeout: 90_000 });
  await autoReplyOff(page);
  await draft.fill('Why offer the bishop?');
  await axb4.click();
  await expect(draft).toHaveValue('');
  await draft.fill('Why take on b4?');
  await button('Back to Review').click();
  await choices.getByRole('button', { name: /^Try 11\. Ng5/ }).click();
  await expect(draft).toHaveValue('');
  await button('Back to Review').click();
  await axb4.click();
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
  await button('Back to Review').click();
  await expect(draft).toHaveValue('Why offer the bishop?');
  await button('Next move').click();
  await expect(draft).toHaveValue('');
});

test('a late failure in a Review restores the question at its original position', async ({ paired: page, app }) => {
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const draft = page.getByRole('textbox', { name: 'Your Why Question' });
  const log = page.getByLabel('Coach conversation');
  await page.goto(`${app.url}/#/review/1`);
  await button('Start the Review').click();
  await expect(page.getByRole('region', { name: 'Compare moves' })).toBeVisible({ timeout: 90_000 });
  await autoReplyOff(page);
  await page.getByRole('region', { name: 'Compare moves' }).getByRole('button', { name: /^Try 11\. axb4/ }).click();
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

test('a question stays with its position, through the summary and on each side of a move', async ({ paired: page, app }) => {
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const draft = page.getByRole('textbox', { name: 'Your Why Question' });
  await page.goto(`${app.url}/#/review/1?view=score`);
  await button('Start the Review').click();
  await reviewMade(page);
  // The two sides of an ordinary move also have separate boards.
  await page.getByRole('region', { name: 'Game moves' }).getByRole('button', { name: /11… Rxf7,/ }).click();
  await draft.fill('Can the king take?');
  await openSummary(page);
  await expect(draft).toHaveValue('Can the king take?');
  await button('Back to 11… Rxf7').click();
  await expect(draft).toHaveValue('Can the king take?');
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
