// A trial plays against one colour. Stepping, comparing and leaving it
// must never give control of both colours to the browser.
import type { Page } from '@playwright/test';
import { playLine } from '../../packages/shared/src/chess.ts';
import { board, expect, fenOf, finishedReview, play, reviewMade, square, test, type AppFixture } from '../fixtures/app.ts';

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true });
const auto = (page: Page) => page.getByRole('switch', { name: 'Auto reply' });
const first = 'r1bq1rk1/ppp2ppp/2n5/8/1bBPp3/P4N2/1P3PPP/R1BQ1RK1 w - - 0 11';
const after = (...moves: string[]) => playLine(first, moves).at(-1)!.fenAfter;
const at = (page: Page, fen: string) => expect(board(page)).toHaveAttribute('data-fen', fen, { timeout: 18_000 });

async function start(page: Page, app: AppFixture) {
  await finishedReview(app);
  await page.goto(app.url + '/#/games');
  // Its first key moment, not the costliest it would open on.
  await page.goto(`${app.url}/#/review/1?ply=21`);
  await reviewMade(page);
  await at(page, first);
}

test('moving the actual bishop or a move outside the list both get a reply without editing the game', async ({ paired: p, app }) => {
  await start(p, app);
  const reviews = await app.rows('reviews');
  const calls = await app.rows('coach_calls');
  await play(p, 'c4f7');
  await expect(auto(p)).toBeChecked();
  const rookTakes = after('c4f7', 'f8f7');
  await at(p, rookTakes);
  const details = p.getByRole('region', { name: 'Your line in detail' });
  await expect(details).toContainText('Black’s king stays on g8.');
  await expect(details).not.toContainText('Ng5');
  await button(p, 'Reveal move').press('Enter');
  await expect(button(p, 'Play Ng5')).toBeFocused();
  await at(p, rookTakes);
  await button(p, 'Retry').click();
  await at(p, first);
  await expect(p.getByText('What would you play as White?')).toBeVisible();
  await button(p, 'Back to Review').click();
  await expect(auto(p)).toHaveCount(0);
  await button(p, 'Compare moves').click();
  const choices = p.getByRole('region', { name: 'Compare moves' });
  await expect(choices.getByRole('button', { name: /^Try h3/ })).toHaveCount(0);
  await play(p, 'h2h3');
  await expect(button(p, /^Your line, 11… /)).toHaveAttribute('aria-current', 'step', { timeout: 18_000 });
  await expect(square(p, 'h3')).toHaveAccessibleName(/white pawn/);
  await expect(p.getByText('White to play', { exact: true })).toBeVisible();
  await p.goBack();
  await expect(auto(p)).toHaveCount(0);
  await at(p, first);
  expect(await app.rows('reviews')).toEqual(reviews);
  expect(await app.rows('coach_calls')).toEqual(calls);
});

test('a suggested move branches before the selected move, a move by hand plays the side in view', async ({ paired: p, app }) => {
  await start(p, app);
  await button(p, 'After').click();
  const shown = after('c4f7');
  await at(p, shown);
  const draft = p.getByLabel('Your Why Question');
  await draft.fill('What is the rook doing?');
  await button(p, /^Try axb4, best move/).click();
  await at(p, after('a3b4', 'e4f3'));
  await button(p, 'Back to Review').click();
  await at(p, shown);
  await expect(draft).toHaveValue('What is the rook doing?');
  await play(p, 'g8f7');
  await expect(button(p, /^Your line, 12\. /)).toHaveAttribute('aria-current', 'step', { timeout: 18_000 });
  await expect(button(p, 'Your line, 11… Kxf7')).toBeVisible();
  await button(p, 'Retry').click();
  await at(p, shown);
  await button(p, 'Back to Review').click();
  await expect(draft).toHaveValue('What is the rook doing?');
});

test('the Game track is one keyboard stop and never rewrites the moves in Yours', async ({ paired: p, app }) => {
  await start(p, app);
  await play(p, 'a3b4');
  const trial = after('a3b4', 'e4f3');
  await at(p, trial);
  await p.getByLabel('Your Why Question').fill('What can take back?');
  await button(p, 'In the game, 11. Bxf7+').press('ArrowRight');
  await at(p, after('c4f7', 'f8f7'));
  const played = button(p, 'In the game, 11… Rxf7');
  await expect(played).toBeFocused();
  await played.press('ArrowLeft');
  await at(p, after('c4f7'));
  await p.keyboard.press('Escape');
  await at(p, trial);
  await expect(p.getByLabel('Your Why Question')).toHaveValue('What can take back?');
  await button(p, 'Previous move').click();
  await play(p, 'c6d4');
  const edited = after('a3b4', 'c6d4');
  await at(p, edited);
  await button(p, 'First position').click();
  await play(p, 'a3b4');
  await button(p, 'Next move').click();
  await at(p, edited);
  await expect(button(p, /^Your line, 12\./)).toHaveCount(0);
});

test('the grade names the decision and the mate count agrees with the board after the reply', async ({ paired: p, app }) => {
  await start(p, app);
  await button(p, 'First position').click();
  await button(p, 'Try this position').click();
  await auto(p).click();
  await play(p, 'f2f3');
  await play(p, 'e7e5');
  const before = await fenOf(p);
  await auto(p).click();
  await play(p, 'g2g4');
  const details = p.getByRole('region', { name: 'Your line in detail' });
  await expect(details).toContainText('Checkmate. Black wins.', { timeout: 18_000 });
  await expect(details).toContainText('2. g4 · Blunder');
  await expect(details).not.toContainText('Black M1');
  await expect(button(p, 'Get reply')).toHaveCount(0);
  await button(p, 'Retry').click();
  await at(p, before);
});

test('a recapture that loses to mate and a check the other side played', async ({ paired: p, app }) => {
  await start(p, app);
  const score = p.getByRole('region', { name: 'Game moves' });
  const pick = async (name: RegExp) => {
    await score.getByRole('button', { name }).click();
    await button(p, 'Before').click();
  };
  await pick(/^24\. Bxc5,/);
  await play(p, 'e3c5');
  const trap = p.getByText('If White takes back with Rxd1, Black has checkmate with Rxd1#.', { exact: true });
  await expect(trap).toBeVisible();
  await button(p, 'Reveal move').click();
  await expect(button(p, 'Play h3')).toBeVisible();
  await button(p, 'Retry').click();
  await auto(p).click();
  await expect(p.getByText(/^You · /)).toHaveCount(0);
  await play(p, 'e3c5');
  await play(p, 'd5d1');
  await expect(trap).toBeVisible();
  await button(p, 'Back to Review').click();
  await pick(/^6… Bb4\+,/);
  await play(p, 'c5b4');
  await expect(p.getByText('Find a way out of check.')).toBeVisible();
  await expect(p.locator('body')).not.toContainText('Nc3');
  await button(p, 'Show reply').press('Enter');
  await expect(button(p, 'In the game, 7. Nc3')).toBeVisible();
});

test.describe('phone trials', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 393, height: 659 } });

  test('Black replies to 14. gxf3 on both the Timing board and the Review board', async ({ paired: p, app }) => {
    await p.setViewportSize({ width: 390, height: 664 });
    await start(p, app);
    await button(p, 'Why axb4 first?').tap();
    await play(p, 'f7f3', 'Timing board');
    const before = await fenOf(p);
    await play(p, 'g2f3', 'Timing board');
    await expect(auto(p)).toBeChecked();
    await expect(button(p, 'Your line, 14. gxf3')).toBeVisible();
    const reply = button(p, /^Your line, 14… /);
    await expect(reply).toHaveAttribute('aria-current', 'step', { timeout: 18_000 });
    const answered = await fenOf(p);
    await button(p, 'Retry').tap();
    await at(p, before);
    await play(p, 'g2f3', 'Review board');
    await at(p, answered);
  });

  test('Play from here leaves the position alone and manual timing moves stay manual', async ({ paired: p, app }) => {
    await start(p, app);
    await button(p, 'Why axb4 first?').tap();
    const shown = await fenOf(p);
    await button(p, 'Play from here').tap();
    await expect(button(p, 'Get reply')).toBeVisible();
    await at(p, shown);
    await play(p, 'f7f3', 'Review board');
    await expect(button(p, 'Your line, 13… Rxf3')).toHaveAttribute('aria-current', 'step');
    await expect(p.getByText('White to play', { exact: true })).toBeVisible();
    await button(p, 'Back to Review').tap();
    await button(p, 'Review options').tap();
    await p.getByRole('menuitem', { name: 'Auto reply · On' }).tap();
    await button(p, 'Why axb4 first?').tap();
    await play(p, 'f7f3', 'Timing board');
    await play(p, 'g2f3', 'Timing board');
    await expect(auto(p)).not.toBeChecked();
    await expect(button(p, 'Your line, 14. gxf3')).toHaveAttribute('aria-current', 'step');
    await expect(p.getByText('Black to play', { exact: true })).toBeVisible();
    await expect(button(p, /^Your line, 14… /)).toHaveCount(0);
  });

  test('Try a move starts blind, answers, and lets the Player inspect, continue and retry one turn', async ({ paired: p, app, browserName }) => {
    test.skip(browserName === 'firefox', 'Playwright’s Firefox stops reporting a touch pointer once the app has loaded');
    await p.setViewportSize({ width: 375, height: 635 });
    await start(p, app);
    await button(p, 'Try a move').tap();
    await expect(auto(p)).toBeChecked();
    await expect(button(p, 'Hint')).toBeVisible();
    await expect(button(p, /^Your line,/)).toHaveCount(0);
    await square(p, 'a3').tap();
    await square(p, 'b4').tap();
    const trial = after('a3b4', 'e4f3');
    await at(p, trial);
    await button(p, 'In the game, 11… Rxf7').tap();
    await at(p, after('c4f7', 'f8f7'));
    await button(p, 'Back to your line').tap();
    await at(p, trial);
    await button(p, 'In the game, 11. Bxf7+').tap();
    await button(p, 'Your line, 11. axb4').tap();
    await at(p, after('a3b4'));
    await button(p, 'Your line, 11… exf3').tap();
    await at(p, trial);
    await button(p, /What can take the pawn on f3/).tap();
    const details = p.getByRole('region', { name: 'Your line in detail' });
    await expect(board(p)).toBeInViewport({ ratio: 1 });
    await expect(details).toContainText(/11\. axb4 · Best/);
    await expect(details).not.toContainText(/exf3 · Best/);
    await expect(details).not.toContainText('Qxf3');
    const reveal = button(p, 'Reveal move');
    expect((await reveal.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await reveal.tap();
    await at(p, trial);
    const recapture = button(p, 'Play Qxf3');
    expect((await recapture.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await recapture.tap();
    await expect(button(p, /^Your line, 12… /)).toHaveAttribute('aria-current', 'step', { timeout: 18_000 });
    await button(p, 'Retry').tap();
    await at(p, trial);
    await expect(button(p, /^Your line, 12\./)).toHaveCount(0);
    await expect(button(p, 'Reveal move')).toBeInViewport({ ratio: 1 });
    await expect(button(p, 'Play Qxf3')).toHaveCount(0);
    await button(p, 'Back to Review').tap();
    await at(p, first);
  });

  test('the manual switch survives a reload, resuming and interrupted Ask each allow one response', async ({ paired: p, app }) => {
    await start(p, app);
    await button(p, 'Review options').tap();
    await p.getByRole('menuitem', { name: 'Auto reply · On' }).tap();
    await p.reload();
    await at(p, first);
    await play(p, 'a3b4');
    await expect(auto(p)).not.toBeChecked();
    await expect(button(p, 'Play …exf3')).toBeVisible();
    await auto(p).tap();
    await at(p, after('a3b4', 'e4f3'));
    await button(p, 'Retry').tap();
    // Ask *before* the automatic move. A loaded browser can take more than
    // the reply delay just to deliver the two taps.
    await p.clock.install();
    await p.clock.pauseAt(new Date(Date.now() + 2000));
    await play(p, 'a3b4');
    await button(p, 'Ask why').tap();
    await p.clock.runFor(900);
    await p.clock.resume();
    await p.getByLabel('Your Why Question').fill('Can the knight escape?');
    await button(p, 'Close question').tap();
    await at(p, after('a3b4'));
    await button(p, 'Get reply').tap();
    await at(p, after('a3b4', 'e4f3'));
    await button(p, 'Your line, 11. axb4').tap();
    await button(p, 'Ask why').tap();
    await expect(p.getByLabel('Your Why Question')).toHaveValue('Can the knight escape?');
  });

  test('a fourth move played automatically keeps the comparison of the same choice available', async ({ paired: p, app }) => {
    await start(p, app);
    await button(p, 'Next key moment').tap();
    await button(p, 'Next key moment').tap();
    await button(p, /^Try Qe2, best/).tap();
    await button(p, 'Compare replies').tap();
    await button(p, /Qd6.*Coach’s check/).tap();
    await play(p, 'e2c4');
    await button(p, 'Compare Qc4').tap({ timeout: 18_000 });
    const alternate = await fenOf(p);
    await expect(square(p, 'c4')).toHaveAccessibleName(/white queen/);
    await button(p, /Try Qc4 after 18… Nxd4/).tap();
    await expect(square(p, 'd4')).toHaveAccessibleName(/black knight/);
    await button(p, /Try Qc4 after 18… Qd6/).tap();
    await at(p, alternate);
  });
});
