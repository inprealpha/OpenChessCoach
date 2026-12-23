import { CoachClient } from '../../packages/backend/src/client.ts';
import { expect, test } from '../fixtures/app.ts';

test('deleting asks again when a Review appeared on another device, including which notes to keep', async ({ paired: page, app }) => {
  const c = await CoachClient.connect(app.url, app.token);
  try {
    const { game } = await c.request('games.importPgn', { pgn: '[Black "Pat"]\n\n1. e4 e6 2. d4 d5 1-0', playerSide: 'white' });
    await page.goto(app.url + '/#/games');
    const row = page.getByRole('row').filter({ hasText: 'Pat (PGN)' });
    await row.getByRole('button', { name: /^More:/ }).click();
    await row.getByRole('button', { name: 'Delete game' }).click();
    const dialog = page.getByRole('alertdialog');
    await expect(dialog).toContainText('It leaves your game list.');
    await app.script({ kind: 'reply', reply: { note: 'French Defense: watch the centre.' } });
    await c.request('review.start', { gameId: game.id });
    await c.request('review.explain', { gameId: game.id });
    await dialog.getByRole('button', { name: 'Yes, delete it' }).click();
    await expect(dialog).toContainText('Its Review goes too');
    const note = dialog.getByRole('checkbox', { name: /Remove this Coach note.*French Defense/ });
    await expect(note).toBeChecked();
    expect(await app.rows('reviews')).toHaveLength(1);
    await note.uncheck();
    await dialog.getByRole('button', { name: 'Yes, delete it' }).click();
    await expect(row).toHaveCount(0);
    expect(await app.rows('reviews')).toHaveLength(0);
    expect(await app.rows('coach_notes')).toHaveLength(1);
    expect(await app.rows('review_notes')).toHaveLength(0);
  } finally {
    await c.close();
  }
});

test.describe('large libraries', () => {
  test.use({ seed: 'many-games' });

  test('a historical duplicate links to its Review and Show more reconciles two devices', async ({ paired: page, app }) => {
    await page.goto(app.url + '/#/games');
    const box = page.getByLabel('PGN', { exact: true });
    const submit = page.getByRole('button', { name: 'Import PGN' });
    const pgn = '[White "Anne"]\n[Black "Pat"]\n[Date "2011.01.01"]\n\n1. d4 d5 2. c4 e6 1-0';
    await box.fill(pgn);
    await submit.click();
    await page.getByRole('radio', { name: 'White' }).check();
    await submit.click();
    const receipt = page.getByRole('link', { name: 'Go to Review for Pat' });
    await expect(receipt).toHaveAttribute('href', '#/review/62?view=score');
    await expect(page.getByText('Showing 51 of 62 games.')).toBeVisible();
    await box.fill(pgn);
    await submit.click();
    await expect(page.getByText('You already imported that game.')).toBeVisible();
    await expect(receipt).toHaveAttribute('href', '#/review/62?view=score');
    await receipt.click();
    await expect(page.getByRole('heading', { name: 'Review' })).toBeVisible();
    await page.goBack();
    await expect(page.getByText('Showing 51 of 62 games.')).toBeVisible();

    // Another device changes the list, leaving the total unchanged.
    const c = await CoachClient.connect(app.url, app.token);
    try {
      await c.request('games.delete', { gameId: 61 });
      await c.request('games.importPgn', { pgn: '1. b4 e5 2. Bb2 1-0', playerSide: 'black' });
      const fresh = await c.request('games.list', { limit: 100 });
      await page.getByRole('button', { name: 'Show more' }).click();
      await expect(page.getByText('Showing all 62 games.')).toBeVisible();
      const visible = await page.locator('tr[data-game-id]').evaluateAll((rows) => rows.map((r) => Number(r.getAttribute('data-game-id'))));
      expect(visible).toEqual(fresh.games.map((g) => g.id));
    } finally {
      await c.close();
    }
  });
});

