// The Player teaches a beginner what they go by, sees where it goes wrong, and puts it right.
import { readFileSync } from 'node:fs';
import type { PupilPosition } from '../../packages/backend/src/pupil-moves.ts';
import { expect, test } from '../fixtures/app.ts';

const pupilPositions = (JSON.parse(readFileSync(new URL('../../data/pupil.json', import.meta.url), 'utf8')) as { positions: PupilPosition[] }).positions;
test.use({ appOptions: { pupilPositions } });

test('what the Player teaches their pupil is tried out, put right and kept', async ({ paired: page, app }) => {
  await page.goto(`${app.url}/#/lessons`);
  await page.getByRole('link', { name: /^Teach a beginner/ }).click();
  const box = page.getByRole('textbox');
  await box.fill('Give check whenever you can');
  await page.getByRole('button', { name: 'Teach', exact: true }).click();
  await expect(page.getByRole('heading', { name: '“I do that whenever I can.”' })).toBeVisible({ timeout: 40_000 });
  await expect(page.getByText(/^It used to play .* here\. Now it plays .*[+#]\.$/)).toBeVisible();
  await expect(page.getByText(/^In 1,000 positions from real games/)).toBeVisible();
  // The two moves are on the board, and its line can be played through.
  await expect(page.getByRole('img', { name: /^Arrow .*went wrong/ })).toHaveCount(1);
  await page.getByRole('button', { name: 'Next move' }).click();
  await expect(page.getByRole('group', { name: 'What happens' }).getByRole('button').first()).toHaveAttribute('aria-current', 'step');

  await box.fill('Not when you lose something');
  await page.getByRole('button', { name: 'Tell it' }).click();
  await expect(page.getByText(/At first it was \d+ and \d+\./)).toBeVisible();
  await page.getByRole('button', { name: 'The last one again' }).click();
  await expect(page.getByText(/(it|It still) plays .* here/)).toBeVisible();

  // It is there after a reload, and can be left for something else.
  await page.reload();
  await expect(page.getByRole('heading', { name: '“I don’t do it when I lose a piece.”' })).toBeVisible();
  await page.getByRole('button', { name: 'Teach it something else' }).click();
  await expect(page.getByRole('heading', { name: 'Teach a beginner' })).toBeVisible();
});

test('without a Coach nobody is sent to a pupil that can’t understand them', async ({ paired: page, app }) => {
  await page.goto(`${app.url}/#/lessons`);
  await expect(page.getByRole('link', { name: /^Teach a beginner/ })).toBeVisible();
  app.app.context.coach.setUnavailable('Not now.');
  await app.app.context.coach.announce();
  await expect(page.getByRole('heading', { name: 'Themes' })).toBeVisible();
  await expect(page.getByRole('link', { name: /^Teach a beginner/ })).toHaveCount(0);
});
