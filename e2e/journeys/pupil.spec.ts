// The Player teaches a beginner what they go by, sees where it goes wrong, and puts it right.
import { readFileSync } from 'node:fs';
import type { PupilPosition } from '../../packages/backend/src/pupil-moves.ts';
import { expect, test } from '../fixtures/app.ts';

const pupilPositions = (JSON.parse(readFileSync(new URL('../../data/pupil.json', import.meta.url), 'utf8')) as { positions: PupilPosition[] }).positions;
test.use({ appOptions: { pupilPositions } });

test('what the Player teaches their pupil is tried out, put right and kept', async ({ paired: page, app }) => {
  // Their own game comes first, once the desktop has looked through it.
  await expect.poll(async () => (await app.rows('game_turns')).length, { timeout: 30_000 }).toBe(1);
  await page.goto(`${app.url}/#/lessons`);
  await page.getByRole('link', { name: /^Test a rule you play by/ }).click();
  const box = page.getByRole('textbox');
  await box.fill('Give check whenever you can');
  await page.getByRole('button', { name: 'Try it' }).click();
  await expect(page.getByRole('heading', { name: '“I do that whenever I can.”' })).toBeVisible({ timeout: 40_000 });
  await expect(page.getByText(/^In your game against ikatsca you played .* here\. By your rule it is .*[+#]\.$/)).toBeVisible();
  await expect(page.getByRole('link', { name: 'your game against ikatsca' })).toHaveAttribute('href', /^#\/review\/\d+\?view=score&ply=\d+$/);
  await expect(page.getByText(/^In 1,000 positions your rule saves it/)).toBeVisible();
  // The two moves are on the board, and its line can be played through.
  await expect(page.getByRole('img', { name: /^Arrow .*went wrong/ })).toHaveCount(1);
  await page.getByRole('button', { name: 'Next move' }).click();
  await expect(page.getByRole('group', { name: 'What happens' }).getByRole('button').first()).toHaveAttribute('aria-current', 'step');

  await box.fill('Not when you lose something');
  await page.getByRole('button', { name: 'Tell it' }).click();
  await expect(page.getByText(/ As you first said it: \d+ and \d+\.$/)).toBeVisible();
  await page.getByRole('button', { name: 'The last one again' }).click();
  await expect(page.getByText(/(it|It still) plays .* here/)).toBeVisible();

  // It is there after a reload, and can be left for something else.
  await page.reload();
  await expect(page.getByRole('heading', { name: '“I don’t do it when I lose a piece.”' })).toBeVisible();
  await page.getByRole('button', { name: 'Try another rule' }).click();
  await expect(page.getByRole('heading', { name: 'Test a rule you play by' })).toBeVisible();
});

test('without a Coach nobody is sent to a pupil that can’t understand them', async ({ paired: page, app }) => {
  await page.goto(`${app.url}/#/lessons`);
  await expect(page.getByRole('link', { name: /^Test a rule you play by/ })).toBeVisible();
  app.app.context.coach.setUnavailable('Not now.');
  await app.app.context.coach.announce();
  await expect(page.getByRole('heading', { name: 'Themes' })).toBeVisible();
  await expect(page.getByRole('link', { name: /^Test a rule you play by/ })).toHaveCount(0);
});

test('one tap tries a rule, what it can’t use is no rule, and at the Coach’s limit what it was taught is still there', async ({ paired: page, app }) => {
  // Without a game of their own, it is tried on other people's.
  app.app.db.prepare('DELETE FROM games').run();
  await page.setViewportSize({ width: 375, height: 553 });
  await page.goto(`${app.url}/#/pupil`);
  await page.getByRole('textbox').fill('Trust your instincts');
  await page.getByRole('button', { name: 'Try it' }).click();
  await expect(page.getByRole('alert')).toHaveText('I didn’t get that. Say which moves I should play.');
  await expect(page.getByRole('textbox')).toHaveValue('Trust your instincts');

  await page.getByRole('button', { name: 'Castle as soon as you can' }).click();
  await expect(page.getByRole('heading', { name: '“I do that whenever I can.”' })).toBeVisible();
  await expect(page.getByRole('textbox')).toHaveValue('');
  app.app.context.coach.setUnavailable('Not now.');
  await app.app.context.coach.announce();
  await expect(page.getByRole('textbox')).toHaveCount(0);
  await expect(page.getByText(/^Without your rule it plays/)).toBeVisible();
});
