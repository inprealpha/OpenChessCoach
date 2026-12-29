// Feature map: how many players at the Player's level go wrong, next to a mistake in a Review or a second
// chance, and once in a Review next to the hardest move the Player got right.
import type { GradedMove } from '../../packages/shared/src/analysis.ts';
import { legalMoves, playLine, playUci } from '../../packages/shared/src/chess.ts';
import type { AppFixture } from '../fixtures/app.ts';
import { board, connection, expect, fenOf, finishedReview, openSummary, reviewMade, test } from '../fixtures/app.ts';
import { answerTo, tryMove } from '../fixtures/second-chances.ts';

/** Verify mode has no Maia-3: here, its estimate is that eight in ten make the game's own two mistakes and the
 * others the best move. Estimates that high run a little over real players, so the app says seven. */
async function mostGoWrong(app: AppFixture): Promise<void> {
  const { temptingMoves } = app.app.context;
  const game = (await app.rows<{ moves: string }>('games'))[0]!.moves.split(' ');
  const best: Record<number, string> = { 20: 'a3b4', 22: 'f3g5' };
  temptingMoves.status = () => ({ source: 'maia', model: 'ready', detail: '' });
  temptingMoves.suggestMaia = async ({ moves }) => {
    const other = best[moves.length];
    return !other ? undefined : { moves: [], probabilities: new Map([[game[moves.length]!, 0.8], [other, 0.2]]) };
  };
}

/** A move that leaves the queen where it can be taken. */
const hangs = (fen: string) => legalMoves(fen).find((uci) => {
  const move = playUci(fen, uci)!;
  return move.san.startsWith('Q') && !move.san.includes('x') && legalMoves(move.fenAfter).some((r) => r.slice(2, 4) === uci.slice(2, 4));
});

/** One of the Player's sound moves from the sixth on, where seven in ten are said to leave their queen instead. */
async function oneIsHard(app: AppFixture): Promise<{ move: GradedMove; trap: string }> {
  await finishedReview(app);
  const graded = (await app.rows<{ data: string }>('graded_moves')).map((r) => JSON.parse(r.data) as GradedMove);
  const move = graded.sort((a, b) => a.ply - b.ply).find((m) => m.ply >= 11 && m.side === 'white' && m.grade === 'Best' && hangs(m.fenBefore))!;
  const wrong = hangs(move.fenBefore)!;
  const { temptingMoves } = app.app.context;
  temptingMoves.status = () => ({ source: 'maia', model: 'ready', detail: '' });
  temptingMoves.suggestMaia = async ({ startFen, moves }) => {
    const right = graded[moves.length]?.uci;
    if (!right || playLine(startFen, moves).length !== moves.length) return undefined;
    return { moves: [], probabilities: new Map(moves.length === move.ply - 1 ? [[wrong, 0.7], [right, 0.3]] : [[right, 1]]) };
  };
  return { move, trap: playUci(move.fenBefore, wrong)!.san };
}

const SAID = 'About 7 in 10 players at your level go wrong here too.';

for (const width of [1280, 390]) {
  const height = width === 1280 ? 800 : 664;
  test(`at ${width}px, a Review says once that a mistake is common, where most make it`, async ({ page, app }) => {
    await page.setViewportSize({ width, height });
    await mostGoWrong(app);
    await page.goto(`${app.url}/#pair=${app.code}`);
    await expect(connection(page)).toHaveText(/Desktop connected/);
    await finishedReview(app);
    const calls = (await app.rows('coach_calls')).length;
    await page.goto(`${app.url}/#/review/1`);
    await reviewMade(page);
    // It opens on 12. Bg5, the costliest of the two.
    const said = page.getByText(SAID);
    // On a phone the reason opens from the line under the board.
    if (width === 390) await page.getByRole('button', { name: /^Bg5 was a mistake/ }).click();
    await expect(said).toBeInViewport({ ratio: 1 });
    // The next key moment is as common, and one line in a Review is enough.
    if (width === 390) await page.getByRole('button', { name: 'Done', exact: true }).click();
    await page.getByRole('button', { name: 'Next key moment' }).click();
    if (width === 390) await page.getByRole('button', { name: /^Bxf7\+ was a mistake/ }).click();
    await expect(page.getByRole('region', { name: 'Move comparison' })).toContainText('Bxf7+');
    await expect(page.getByText('at your level')).toHaveCount(0);
    // A sound move has nothing to say.
    await page.goto(`${app.url}/#/review/1?ply=1`);
    await page.reload();
    await reviewMade(page);
    await expect(page.getByText('at your level')).toHaveCount(0);
    expect((await app.rows('coach_calls')).length).toBe(calls);
  });

  test(`at ${width}px, a second chance says it only once the position is over`, async ({ page, app }) => {
    await page.setViewportSize({ width, height });
    await mostGoWrong(app);
    await page.goto(`${app.url}/#pair=${app.code}`);
    await expect.poll(async () => (await app.rows('game_scans')).length, { timeout: 30_000 }).toBe(1);
    await page.goto(`${app.url}/#/second-chances`);
    await expect(board(page)).toHaveAccessibleName('Second chance board');
    const mistake = await answerTo(app, await fenOf(page));
    await tryMove(page, mistake.uci);
    await expect(page.getByText('You played this in the game too.')).toBeInViewport();
    await expect(page.getByText('at your level')).toHaveCount(0);
    await page.getByRole('button', { name: 'Show me' }).click();
    const said = page.getByText(SAID);
    await expect(said).toBeVisible();
    await said.scrollIntoViewIfNeeded();
    await expect(said).toBeInViewport({ ratio: 1 });
    await expect(said).toContainText('That is an estimate from millions of games on Lichess.');
    expect(await app.rows('coach_calls')).toEqual([]);
  });

  test(`at ${width}px, a Review names the hardest move the Player got right, once, and Second chances leaves it for another day`, async ({ page, app }) => {
    await page.setViewportSize({ width, height });
    const { move, trap } = await oneIsHard(app);
    const calls = (await app.rows('coach_calls')).length;
    await page.goto(`${app.url}/#pair=${app.code}`);
    await expect(connection(page)).toHaveText(/Desktop connected/);
    await page.goto(`${app.url}/#/review/1`);
    await reviewMade(page);
    const summary = await openSummary(page);
    await expect(summary.getByRole('heading', { name: 'You got this right' })).toBeVisible({ timeout: 30_000 });
    const row = summary.getByRole('button', { name: /About half the players at your level go wrong here\.$/ });
    await expect(row).toHaveCount(1);
    await row.click();
    // The board is where it could go wrong, and the words are on the screen with it.
    await expect(board(page)).toHaveAttribute('data-fen', move.fenBefore);
    // The first is on the screen; the other is for a Player who hears it.
    const said = page.getByText(`About half the players at your level go wrong here, most often with ${trap}.`).first();
    await expect(said).toBeInViewport({ ratio: 1 });
    await expect(said).toContainText('You got this right.');
    if (width === 390) await said.click();
    await expect(page.getByRole('region', { name: 'Move comparison' }).getByText(/queen/).first()).toBeInViewport();
    // The Review opened on a mistake, which was read too.
    await expect.poll(async () => (await app.rows<{ held: number }>('chance_tries')).filter((t) => t.held)).toMatchObject([{ uci: null, first: 0 }]);
    // What catches the others is one press away, a step above the game.
    await page.getByRole('button', { name: 'Show it on the board' }).click();
    await expect(board(page)).not.toHaveAttribute('data-fen', move.fenBefore);
    await page.goBack();
    await expect(board(page)).toHaveAttribute('data-fen', move.fenBefore);
    // No other move says it.
    await page.goto(`${app.url}/#/review/1?ply=1`);
    await page.reload();
    await reviewMade(page);
    await expect(page.getByText('You got this right')).toHaveCount(0);
    expect((await app.rows('coach_calls')).length).toBe(calls);
  });
}
