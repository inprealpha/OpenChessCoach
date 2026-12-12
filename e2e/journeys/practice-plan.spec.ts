import { CoachClient } from '../../packages/backend/src/client.ts';
import { expect, test } from '../fixtures/app.ts';

test('the Player Profile links practice to the exact decision and a Lesson', async ({ paired, app }) => {
  const c = await CoachClient.connect(app.url, app.token);
  try {
    await c.request('review.start', { gameId: 1 });
  } finally {
    await c.close();
  }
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
