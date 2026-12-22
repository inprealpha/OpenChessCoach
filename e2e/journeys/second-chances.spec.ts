// Feature map: Second chances, the Player's own mistakes again on later days (ADR 0016).
import { board, coachIdle, coachPanel, expect, fenOf, play, test, type AppFixture } from '../fixtures/app.ts';
import type { GradedMove } from '../../packages/shared/src/analysis.ts';

interface Row { ply: number; position: string; data: string }
const DAY = 86_400_000;

/** What the desktop knows about the position on the board, which the screen keeps to itself. */
async function answerTo(app: AppFixture, fen: string): Promise<GradedMove> {
  const row = (await app.rows<Row>('second_chances')).find((r) => fen.startsWith(r.position));
  return JSON.parse(row!.data) as GradedMove;
}

for (const width of [1280, 390, 320]) {
  test(`at ${width}px, the main menu offers a position from the Player's own game, and it comes back until it is found`, async ({ paired: page, app }) => {
    await page.setViewportSize({ width, height: width === 1280 ? 800 : width === 390 ? 844 : 568 });
    // The first visit starts the desktop on the Player's games; a position is there once it has one.
    await expect.poll(async () => (await app.rows('game_scans')).length).toBe(1);
    await page.goto(`${app.url}/#/settings`);
    await page.goto(`${app.url}/#/`);
    await page.getByRole('link', { name: 'Find a better move' }).click();
    await expect(board(page)).toHaveAccessibleName('Second chance board');
    const start = await fenOf(page);
    const mistake = await answerTo(app, start);

    // Nothing gives the answer, or the game's move, away.
    await expect(page.getByText(mistake.san, { exact: false })).toHaveCount(0);
    await expect(coachPanel(page)).toHaveCount(0);

    await play(page, mistake.uci);
    await expect(page.getByText('You played this in the game too.')).toBeInViewport();
    await expect(page.getByText(mistake.candidates[0]!.san)).toHaveCount(0);
    await expect(page.getByText(/White (went from|is still|was) /)).toBeInViewport();
    await expect(page.getByRole('button', { name: 'Try again' })).toBeInViewport({ ratio: 1 });
    // What the reply leads to is there to step through, and naming it doesn't name a better move.
    const next = page.getByRole('group', { name: 'What happens next' });
    const failed = await fenOf(page);
    await next.getByRole('button').nth(1).click();
    await expect.poll(() => fenOf(page)).not.toBe(failed);
    await next.getByRole('button').first().click();
    await expect.poll(() => fenOf(page)).toBe(failed);
    await next.getByRole('button').nth(1).click();
    await page.getByRole('button', { name: 'Try again' }).click();
    expect(await fenOf(page)).toBe(start);
    // Leaving after a wrong move doesn't lose the position.
    await page.reload();
    await expect.poll(() => fenOf(page)).toBe(start);

    await play(page, mistake.candidates[0]!.uci);
    await expect(page.getByText(`${mistake.candidates[0]!.san} works.`)).toBeInViewport();
    // Found only at the second try: tomorrow, not in three days.
    await expect(page.getByText('This one comes back tomorrow.')).toBeVisible();
    expect(await app.rows('chance_tries')).toMatchObject([{ first: 1, repeated: 1 }, { first: 0, repeated: 0, uci: mistake.candidates[0]!.uci }]);

    // The line goes on from the move that solved it, one step at a time.
    const solved = await fenOf(page);
    await page.getByRole('button', { name: 'Next move' }).click();
    await expect.poll(() => fenOf(page)).not.toBe(solved);
    await page.getByRole('button', { name: 'Previous move' }).click();
    await expect.poll(() => fenOf(page)).toBe(solved);

    // The board is free now, and the Coach answers for the move on it.
    await page.getByRole('button', { name: 'Ask the Coach why' }).click();
    await coachIdle(page);
    expect(await app.rows('coach_calls')).toHaveLength(1);

    await page.getByRole('button', { name: /^Next( position)?$/ }).click();
    await expect.poll(() => fenOf(page)).not.toBe(start);
    await page.getByRole('button', { name: 'Show me' }).click();
    await expect(page.getByText(/was the move\./)).toBeVisible();
    await page.getByRole('button', { name: /^Next( position)?$/ }).click();
    await expect(page.getByText('You found none of today’s 2 positions at the first try. Nothing left for today. The next one comes back tomorrow.')).toBeVisible();

    app.clock.advance(DAY);
    await page.reload();
    await expect(board(page)).toBeVisible();
    const back = await answerTo(app, await fenOf(page));
    await expect(page.getByText('You have tried this one before.')).toBeVisible();
    await play(page, back.candidates[0]!.uci);
    await expect(page.getByText('This one comes back in 3 days.')).toBeVisible();
  });
}

test('a game that changes while its position is on the board makes way for the next one', async ({ paired: page, app }) => {
  await page.goto(`${app.url}/#/second-chances`);
  await expect(board(page)).toBeVisible();
  const start = await fenOf(page);
  const { position } = (await app.rows<Row>('second_chances')).find((r) => start.startsWith(r.position))!;
  app.app.db.prepare('DELETE FROM second_chances WHERE position = ?').run(position);
  await page.getByRole('button', { name: 'Show me' }).click();
  await expect(page.getByText('That game has changed, so here is another position.')).toBeVisible();
  await expect.poll(() => fenOf(page)).not.toBe(start);
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('the desktop going away mid-position keeps the position, and offline the screen says why', async ({ paired: page, app }) => {
  await page.goto(`${app.url}/#/second-chances`);
  await expect(board(page)).toBeVisible();
  const start = await fenOf(page);
  const { uci } = await answerTo(app, start);
  await app.stop();
  await play(page, uci);
  await expect(page.getByRole('alert')).toBeVisible();
  expect(await fenOf(page)).toBe(start);
});

test.describe('with no games', () => {
  test.use({ seed: 'empty' });
  test('it asks for a game first', async ({ paired: page, app }) => {
    await page.goto(`${app.url}/#/second-chances`);
    await expect(page.getByRole('link', { name: 'Import your games' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Play a game' })).toBeVisible();
  });
});
