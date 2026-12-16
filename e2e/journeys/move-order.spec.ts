// Move order: choose blind from Learn, then find one in the Player's own saved Review.
import type { Page } from '@playwright/test';
import { CoachClient } from '../../packages/backend/src/client.ts';
import { moveOrderExample } from '../../packages/shared/src/move-order.ts';
import { playLine, positionKey } from '../../packages/shared/src/chess.ts';
import { board, coachIdle, coachPanel, connection, expect, fenOf, play, square, test, type AppFixture } from '../fixtures/app.ts';

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true });
const ask = (page: Page) => page.getByRole('textbox', { name: 'Your Why Question' });
const bishop = moveOrderExample();
const clean = '1. e4 e5 2. Bc4 d6 3. Qh5 Qe7 4. d3 Nf6 0-1';
const lookalike = 'rnbqk1nr/pp3ppp/2pb4/3p4/3P4/2NB1N2/PPP2PPP/R1BQK2R b KQkq - 3 6';

async function saveReview(app: AppFixture, pgn: string) {
  const client = await CoachClient.connect(app.url, app.token);
  try {
    const { game } = await client.request('games.importPgn', { pgn, playerSide: 'black' });
    return await client.request('review.start', { gameId: game.id });
  } finally {
    await client.close();
  }
}

for (const viewport of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
  test(`Learn: interrupt the bishop, then play the same capture and see the defence at ${viewport.width}px`, async ({ paired: page, app }) => {
    await page.setViewportSize(viewport);
    const pick = (name: string | RegExp) => button(page, name).click();
    await page.goto(`${app.url}/#/learn`);
    await page.getByRole('link', { name: /^Move order/ }).click();
    const b = board(page, 'Move order board');
    await expect(b).toHaveAttribute('data-orientation', 'black');
    await expect(b).toHaveAttribute('data-fen', bishop.played[0].fenBefore);
    await expect(b).toBeInViewport({ ratio: 1 });
    await square(page, 'd8').click();
    await expect(page.getByText(/Choose an order/)).toBeVisible();
    await expect(button(page, /^Knight first.*Nf3.*Bg7.*Bg5/)).toBeInViewport({ ratio: 1 });
    await pick(/^Bishop first.*Bg5.*Bg7.*Nf3/);
    await page.keyboard.press('Home');
    await expect(b).toHaveAttribute('data-fen', bishop.played[0].fenBefore);
    await page.keyboard.press('End');
    await expect(b).toHaveAttribute('data-fen', bishop.reply.fenBefore);
    await expect(page.locator('body')).not.toContainText(/Qxg5|Nxg5|defended|take your queen/);
    await expect(page.locator('line[data-kind], .highlight, .wc-bar, .coach')).toHaveCount(0);
    // Cooperating keeps the plan alive. A fresh try is still blind.
    await play(page, 'f8g7');
    await expect(page.getByText(/lets White finish/)).toBeVisible();
    await pick('Try again');
    await expect(page.locator('body')).not.toContainText('Qxg5');

    await play(page, 'd8g5');
    await expect(b).toHaveAttribute('data-fen', bishop.reply.fenAfter);
    await expect(square(page, 'g1')).toHaveClass(/highlight/);
    await expect(page.getByText(/can’t take your queen/)).toBeVisible();
    await pick('Try Nf3 first');
    await expect(b).toHaveAttribute('data-fen', bishop.played[2].fenAfter);
    await expect(page.locator('body')).not.toContainText('Nxg5');
    await expect(coachPanel(page)).toHaveCount(0);
    await play(page, 'g8e7');
    await expect(page.getByText(/different reply this time/)).toBeVisible();
    await pick('Try again');
    await play(page, 'd8g5');
    await expect(page.getByText(/knight can take your queen on g5/)).toBeVisible();
    await expect(page.getByRole('img', { name: 'Possible reply: Nxg5' })).toBeVisible();
    await expect(b.locator('line').last()).toHaveAttribute('data-kind', 'played');
    await expect(page.getByRole('list', { name: 'Arrow colours' })).toContainText('reply');
    await expect(ask(page)).toBeInViewport({ ratio: 1 });
    await expect(ask(page)).toHaveAttribute('placeholder', /6… Qxg5/);
    await play(page, 'f3g5');
    await expect(square(page, 'g5')).toHaveAccessibleName('g5, white knight');
    await expect(ask(page)).toHaveAttribute('placeholder', /7\. Nxg5/);
    await pick('Compare both plans');
    const end = await fenOf(page);
    await pick('Bishop first');
    expect(positionKey(await fenOf(page))).toBe(positionKey(end));
    await pick('Show the interruption');
    await expect(b).toHaveAttribute('data-fen', bishop.reply.fenAfter);
    await pick('Flip board');
    await expect(b).toHaveAttribute('data-orientation', 'white');
    await page.keyboard.press('f');
    await expect(b).toHaveAttribute('data-orientation', 'black');
    await pick('Previous move');
    await play(page, 'f8e7');
    await expect(page.getByRole('list', { name: /Variation from/ })).toContainText('Be7');
    await pick('Back to replay');
    await expect(b).toHaveAttribute('data-fen', bishop.reply.fenBefore);
    await pick('Next move');
    expect(await app.rows('coach_calls')).toHaveLength(0);

    await ask(page).fill('What changed?');
    await expect(b).toBeInViewport({ ratio: 1 });
    await ask(page).press('Enter');
    await coachIdle(page);
    const calls = await app.rows<{ brief: string }>('coach_calls');
    expect(calls).toHaveLength(1);
    expect(JSON.parse(calls[0]!.brief)).toMatchObject({
      job: 'why', playerSide: 'black', fen: bishop.reply.fenBefore, move: { uci: 'd8g5' },
    });
    await expect(b).toBeInViewport({ ratio: 1 });
    await expect(ask(page)).toBeInViewport({ ratio: 1 });
    if (viewport.width === 390) await pick('Done');
    await pick('Try as White');
    await expect(b).toHaveAttribute('data-orientation', 'white');
    await expect(coachPanel(page)).toHaveCount(0);
    await expect(b).toHaveAttribute('data-fen', moveOrderExample('mate').played[0].fenBefore);
  });

  test(`a clean saved Review: a mate becomes a check, with no extra calls on reopening at ${viewport.width}px`, async ({ paired: page, app }) => {
    await page.setViewportSize(viewport);
    const review = await saveReview(app, clean);
    expect(review.moments).toHaveLength(0);
    expect(review.moves.filter(m => m.side === 'black').map(m => m.san)).toEqual(['e5', 'd6', 'Qe7', 'Nf6']);
    const saved = await app.rows('reviews');
    const games = await app.rows('games');
    const calls = await app.rows('coach_calls');
    const searches: string[] = [];
    const engine = app.app.context.desktopEngine;
    const analyse = engine.analyse.bind(engine);
    engine.analyse = async (fen) => {
      searches.push(fen);
      return analyse(fen);
    };

    await page.goto(`${app.url}/#/review/${review.gameId}`);
    const check = button(page, 'Check move order');
    await expect(check).toBeInViewport({ ratio: 1 });
    await button(page, 'Next move').click();
    await ask(page).fill('What about the centre?');
    const before = await fenOf(page);
    expect(searches).toHaveLength(0);
    await check.click();
    const b = board(page, 'Move order board');
    await expect(b).toHaveAttribute('data-orientation', 'white');
    await expect(b).toHaveAttribute('data-fen', review.moves[5]!.fenBefore);
    await expect(page.getByText(/Your game · Black’s move 3/)).toBeVisible();
    expect(searches).toHaveLength(2);
    await button(page, /^Knight first/).click();
    await expect(page.locator('body')).not.toContainText(/Qxf7|Checkmate|order you played/);
    await play(page, 'h5f7');
    await expect(page.getByText(/Checkmate!/)).toBeVisible();
    await button(page, 'Try Qe7 first').click();
    await expect(b).toHaveAttribute('data-fen', review.moves[7]!.fenAfter);
    await play(page, 'h5f7');
    await expect(page.getByText(/queen can take your queen on f7/)).toBeVisible();
    await expect(page.locator('body')).not.toContainText(/only reply|only move/);
    await expect(button(page, 'Compare both plans')).toBeInViewport({ ratio: 1 });
    await expect(ask(page)).toHaveAttribute('placeholder', /5\. Qxf7\+/);
    await button(page, 'Play the recapture').click();
    await expect(square(page, 'f7')).toHaveAccessibleName('f7, black queen');
    await expect(page.getByText('The order you played')).toBeVisible();
    await expect(ask(page)).toHaveAttribute('placeholder', /5… Qxf7/);
    await button(page, 'Back to Review').click();
    await expect(board(page, 'Review board')).toHaveAttribute('data-fen', before);
    await expect(ask(page)).toHaveValue('What about the centre?');
    await check.click();
    await expect(b).toHaveAttribute('data-fen', review.moves[5]!.fenBefore);
    expect(searches).toHaveLength(2);
    expect(await app.rows('coach_calls')).toEqual(calls);
    expect(await app.rows('reviews')).toEqual(saved);
    expect(await app.rows('games')).toEqual(games);
  });

  test(`same queen and knight, same ending, but no interruption at ${viewport.width}px`, async ({ paired: page, app }) => {
    await page.setViewportSize(viewport);
    const pgn = `[SetUp "1"]\n[FEN "${lookalike}"]\n\n6... Qe7+ 7. Be3 Nf6 0-1`;
    const review = await saveReview(app, pgn);
    const reversed = playLine(lookalike, ['g8f6', 'c1e3', 'd8e7']);
    expect(reversed[2]?.fenAfter).toBe(review.moves[2]!.fenAfter);
    expect(review.moves[0]?.candidates[0]?.san).toBe('Nf6');
    const calls = await app.rows('coach_calls');
    await page.goto(`${app.url}/#/review/${review.gameId}`);
    await button(page, 'Check move order').click();
    await expect(page.getByText(/No clear example found/)).toBeVisible();
    await expect(board(page, 'Review board')).toHaveAttribute('data-fen', lookalike);
    await button(page, 'Try an example from Learn').click();
    await expect(board(page, 'Move order board')).toHaveAttribute('data-fen', bishop.played[0].fenBefore);
    await expect(page.getByText(/Learn example/)).toBeVisible();
    await button(page, 'Back to Review').click();
    await expect(board(page)).toHaveAttribute('data-fen', lookalike);
    expect(await app.rows('coach_calls')).toEqual(calls);
  });
}

test.describe('a short phone with no games and the desktop offline', () => {
  test.use({ seed: 'empty', viewport: { width: 375, height: 635 }, hasTouch: true, isMobile: true });

  test('the better order first, a second try and a full comparison without the Coach', async ({ paired: page, app }) => {
    await page.goto(`${app.url}/#/learn`);
    await page.evaluate(() => navigator.serviceWorker.ready);
    await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
    await page.context().setOffline(true);
    await page.reload();
    await expect(connection(page)).toHaveText(/Desktop offline/);
    await page.getByRole('link', { name: /^Move order/ }).tap();
    const tap = async (uci: string) => {
      await square(page, uci.slice(0, 2)).tap();
      await square(page, uci.slice(2, 4)).tap();
    };
    for (const name of [/^Bishop first/, /^Knight first/]) await expect(button(page, name)).toBeInViewport({ ratio: 1 });
    await button(page, /^Knight first/).tap();
    await tap('f8g7');
    await expect(page.getByText(/The Engine likes this first move/)).toBeVisible();
    await button(page, 'Try Bg5 first').tap();
    await tap('f8e7');
    await button(page, 'Show a reply').tap();
    await expect(square(page, 'g5')).toHaveAccessibleName('g5, black queen');
    await button(page, 'Try Nf3 first').tap();
    await tap('d8g5');
    await expect(ask(page)).toBeDisabled();
    await expect(coachPanel(page)).toContainText('Coach unavailable');
    await tap('f3g5');
    await expect(square(page, 'g5')).toHaveAccessibleName('g5, white knight');
    await expect(board(page)).toBeInViewport({ ratio: 1 });
    expect(await app.rows('games')).toHaveLength(0);
    expect(await app.rows('coach_calls')).toHaveLength(0);
  });
});
