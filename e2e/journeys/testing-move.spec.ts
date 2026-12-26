// The one question a Review asks about a choice the Player got right.
import type { GradedMove } from '../../packages/shared/src/analysis.ts';
import { legalMoves, playLine, playUci } from '../../packages/shared/src/chess.ts';
import { soundMoves } from '../../packages/shared/src/testing-move.ts';
import { board, expect, finishedReview, openSummary, reviewMade, test, type AppFixture } from '../fixtures/app.ts';

/** A move that leaves the queen where a pawn or a piece can take it. */
const hangs = (fen: string) => legalMoves(fen).find((uci) => {
  const move = playUci(fen, uci)!;
  return move.san.startsWith('Q') && !move.san.includes('x') && legalMoves(move.fenAfter).some((r) => r.slice(2, 4) === uci.slice(2, 4));
});

/**
 * Stands in for Maia-3, which verify mode never loads: after one sound move the Player didn't play,
 * six in ten leave their queen where it can be taken. After any other everyone finds the Engine's reply.
 */
async function people(app: AppFixture): Promise<{ move: GradedMove; hard: string }> {
  await finishedReview(app);
  const moves = (await app.rows<{ data: string }>('graded_moves')).map((r) => JSON.parse(r.data) as GradedMove).sort((a, b) => a.ply - b.ply);
  const [move, hard] = moves.flatMap((m) => {
    const other = soundMoves(m, 'white')?.find((s) => s.uci !== m.uci && hangs(playUci(m.fenBefore, s.uci)!.fenAfter));
    return other ? [[m, other.uci] as const] : [];
  })[0]!;
  app.app.context.temptingMoves.suggestMaia = async ({ startFen, moves: line }) => {
    const before = moves[line.length - 1]!;
    if (before.side === 'black') return { moves: [], probabilities: new Map() };
    const best = before.candidates.find((c) => c.uci === line.at(-1))?.pv[1] ?? moves[line.length]!.candidates[0]!.uci;
    const wrong = line.length === move.ply && line.at(-1) === hard ? hangs(playLine(startFen, line).at(-1)!.fenAfter) : undefined;
    return { moves: [], probabilities: new Map(wrong ? [[wrong, 0.6], [best, 0.4]] : [[best, 1]]) };
  };
  return { move, hard };
}

for (const [size, width, height] of [['a desktop', 1280, 800], ['a phone', 390, 664]] as const) {
  test(`on ${size}, the Player picks the move that is hardest to answer, then sees how many go wrong after each`, { tag: '@browsers' }, async ({ paired: page, app }) => {
    await page.setViewportSize({ width, height });
    const { move, hard } = await people(app);
    await page.goto(`${app.url}/#/review/1`);
    await reviewMade(page);
    await expect.poll(async () => (await app.rows('testing_moves')).length, { timeout: 60_000 }).toBe(1);

    const summary = await openSummary(page);
    await summary.getByRole('button', { name: /Which move is hardest for Black to answer\?$/ }).click();
    // The board is where the choice was.
    await expect(board(page)).toHaveAttribute('data-fen', move.fenBefore);
    await expect(board(page)).toBeInViewport({ ratio: 1 });
    const question = page.getByRole('region', { name: 'Which move is hardest for Black to answer?' });
    await expect(question.getByRole('heading')).toBeInViewport({ ratio: 0.9 });
    await expect(question.getByRole('button').first()).toBeInViewport({ ratio: 0.9 });
    // Nothing gives the answer away before the Player has chosen.
    await expect(question).not.toContainText(/go wrong|in 10|Few/);
    // Nor does the page around it: no arrow, no best move and no comparison.
    await expect(board(page).locator('.arrows').getByRole('img')).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^Try [A-Za-z]/ }).filter({ hasNotText: 'position' })).toHaveCount(0);
    await expect(page.getByRole('region', { name: /^(Compare moves|Move comparison)$/ })).toHaveCount(0);
    const grade = page.locator('.state').filter({ hasText: move.grade });
    await expect(grade).toHaveCount(0);
    await question.getByRole('button', { name: move.san, exact: true }).click();
    if (width < 1000) await expect(grade).toHaveCount(1);

    const answer = playUci(move.fenBefore, hard)!;
    await expect(question).toContainText(`It’s ${answer.san}`);
    const under = (san: string) => question.getByRole('listitem').filter({ has: page.getByRole('button', { name: `Show ${san} on the board`, exact: true }) });
    await expect(under(answer.san)).toContainText('6 in 10');
    await expect(under(move.san)).toContainText(/Few\s*Your pick/);
    // Now the Review says the rest again.
    await expect(page.getByRole('region', { name: 'Compare moves' })).toBeAttached();
    // The usual wrong answer, and why it fails, from the Engine's line.
    const why = question.getByText(/Black’s usual mistake is Q\S+\. .*queen/);
    await expect(why).toBeInViewport();
    await question.getByRole('button', { name: 'Show it on the board' }).click();
    // The move, the usual mistake and what it loses, one step above the game.
    await expect(board(page)).not.toHaveAttribute('data-fen', move.fenBefore);
    await page.goBack();
    await expect(board(page)).toHaveAttribute('data-fen', move.fenBefore);
    // It isn't asked twice.
    await expect(under(answer.san)).toContainText('6 in 10');
  });
}

test('without Maia-3 the Review has no such question', async ({ paired: page, app }) => {
  await finishedReview(app);
  const asked = page.waitForEvent('websocket').then((ws) => ws.waitForEvent('framereceived', (f) => String(f.payload).includes('"testing":null')));
  await page.goto(`${app.url}/#/review/1`);
  await page.reload();
  await asked;
  const summary = await openSummary(page);
  await expect(summary.getByRole('heading', { name: 'Key moments' })).toBeVisible();
  await expect(summary).not.toContainText('hardest for');
});
