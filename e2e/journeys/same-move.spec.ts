// Would you still play it? Real Stockfish, fresh empty library, no Coach calls.
import type { Page } from '@playwright/test';
import { CoachClient } from '../../packages/backend/src/client.ts';
import { playLine, type Side } from '../../packages/shared/src/chess.ts';
import { sameMoveExample, sameMoveTests } from '../../packages/shared/src/same-move.ts';
import { board, engineGate, expect, fenOf, play, square, test, type AppFixture } from '../fixtures/app.ts';

test.use({ seed: 'empty' });

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const search = (page: Page) => button(page, 'Would you still play it?');

async function blind(page: Page) {
  await page.keyboard.press('End');
  await expect(page.locator('.grade, .coach, .wc-bar, .overlay line, .overlay circle')).toHaveCount(0);
  await expect(page.locator('main')).not.toContainText(/Engine prefers|Game|Nxe4|Kxf2/);
  await expect(board(page)).toBeInViewport({ ratio: 1 });
}

async function reviewed(app: AppFixture, page: Page, playerSide: Side, fen: string, text: string) {
  const client = await CoachClient.connect(app.url, app.token);
  try {
    const pgn = `[SetUp "1"]\n[FEN "${fen}"]\n\n${text} 1/2-1/2`;
    const { game } = await client.request('games.importPgn', { pgn, playerSide });
    await client.request('review.start', { gameId: game.id });
    await page.goto(`${app.url}/#/review/${game.id}`);
    await expect(search(page)).toBeVisible();
  } finally {
    await client.close();
  }
}

async function saved(app: AppFixture) {
  return Promise.all(['games', 'reviews', 'graded_moves', 'coach_calls'].map(table => app.rows(table)));
}

function countSearches(app: AppFixture) {
  const engine = app.app.context.desktopEngine;
  const analyse = engine.analyse.bind(engine);
  const calls: string[] = [];
  engine.analyse = async (fen) => {
    calls.push(fen);
    return analyse(fen);
  };
  return calls;
}

// A different game, White to play. After …Bc5 Black has …Bxd4. After …Bb4 that capture isn't legal.
const beforeBb4 = 'r1bq1rk1/ppp1bppp/4p3/8/3n1B2/1BNPQ2P/PPP2PP1/R4RK1 b - - 5 14';

for (const [width, height] of [[1280, 800], [390, 844]] as const) {
  test.describe(`Would you still play it? at ${width}px`, () => {
    test.use({ viewport: { width, height }, ...(width < 800 ? { isMobile: true, hasTouch: true } : {}) });

    test('choose twice, find the fork and the defence, then test the idea against a refusal', async ({ app, paired: p }) => {
      const click = (name: string) => button(p, name).click();
      await p.goto(`${app.url}/#/learn`);
      await p.getByRole('link', { name: /^Would you still play it/ }).click();
      const example = sameMoveExample();
      await expect(board(p)).toHaveAttribute('data-fen', example.actual.opponent.fenAfter);
      await blind(p);
      await expect(button(p, 'Bxf2+ Take on f2')).toBeInViewport({ ratio: 1 });
      await click('h6 Pawn to h6');
      await click('Change move');
      await click('Bxf2+ Take on f2');
      await click('Next board');
      await blind(p);
      await expect(board(p)).toHaveAttribute('data-fen', example.alternative.opponent.fenAfter);
      await play(p, 'h7h6');
      await blind(p);
      await click('Compare choices');
      await expect(p.getByText('Same', { exact: true })).toHaveCount(2);
      await expect(p.getByText(/Other moves may work too/)).toBeVisible();

      await click('Play the line');
      await p.keyboard.press('End');
      await expect(p.locator('main')).not.toContainText('Nxe4');
      await click('Hint');
      await play(p, 'f6e4');
      await expect(square(p, 'g5')).toHaveClass(/highlight/);
      await click('Try Kg1');
      await play(p, 'e4g5');
      await click('Play after Nbd2');
      await expect(board(p)).toHaveAttribute('data-orientation', 'white');
      await play(p, 'd2e4');
      await click('Explain the difference');
      const note = 'Now the knight on d2 can take the checking knight.';
      await p.getByRole('textbox').fill(note);
      await click('See the difference');
      await expect(p.getByText(note)).toBeAttached();
      // An alternative branches earlier than this position. Returning should
      // restore the exact step that showed the fork, on both layouts.
      const fork = await fenOf(p);
      await click('Try h6 instead');
      await expect(p.getByRole('button', { name: /^Variation move 10… h6/ })).toBeVisible();
      await click('Back to replay');
      expect(await fenOf(p)).toEqual(fork);
      await click('After 10. Nbd2');
      await expect(p.getByRole('img', { name: 'Possible reply: Nxe4' })).toBeVisible();
      if (width < 800) await click('Pull the panel up');
      await expect(p.getByRole('group', { name: 'Compare positions' }).locator('.diagram:visible')).toHaveCount(2);
      if (width < 800) await click('Show the board full size');
      const before = await fenOf(p);
      await play(p, 'f2g1');
      await click('Back to replay');
      expect(await fenOf(p)).toEqual(before);

      await click('Try two new boards');
      // A different, sound move. No grading or feedback until both choices are in.
      await play(p, 'd8e7');
      await click('Previous move');
      await expect(p.getByText('Your move Qe7', { exact: true })).toBeInViewport();
      await expect(p.locator('.grade')).toHaveCount(0);
      await click('Next board');
      await blind(p);
      await play(p, 'a7f2');
      await click('Compare choices');
      await expect(p.getByText(/The Engine likes your move too/)).toBeVisible();
      await click('Play the line');
      await play(p, 'e2e4');
      await click('Play after a3');
      await play(p, 'e4g5');
      await click('See the difference');
      await click('Try one more position');
      await play(p, 'a7f2');
      await click('Compare choices');
      await click('Play the line');
      await play(p, 'e1f2');
      await expect(p.getByText(/You took the bishop/)).toBeVisible();
      await click('Try again');
      await play(p, width < 800 ? 'e1e2' : 'e1f1');
      await click('Try Bg3');
      await play(p, 'b5c6');
      await expect(p.getByText('The knight on c6')).toBeVisible();
      await click('See the difference');
      const replies = p.getByRole('group', { name: 'White’s replies' });
      await replies.getByRole('button', { name: 'Kxf2' }).click();
      const b5 = sameMoveTests()[2]!;
      expect(await fenOf(p)).toBe(playLine(b5.opponent.fenAfter, [...example.witness!.shared, 'f2g1', 'e4g5']).at(-1)!.fenAfter);
      await expect(p.getByRole('img', { name: 'Possible reply: bxc6' })).toBeVisible();
      await replies.getByRole('button', { name: 'Ke2' }).click();
      await expect(p.getByRole('img', { name: 'Possible reply: bxc6' })).toBeVisible();
      await click('After 10. a4');
      await expect(p.getByRole('img', { name: 'Possible reply: bxc6' })).toHaveCount(0);
      await p.getByRole('combobox').selectOption('0');
      await expect(p.getByText(note)).toBeAttached();
      await click('Start again');
      await blind(p);
      expect(await app.rows('games')).toEqual([]);
      expect(await app.rows('coach_calls')).toEqual([]);
    });

    test('find a comparison on demand and restore the same Review, orientation, steps and draft', async ({ app, paired: p }) => {
      await reviewed(app, p, 'white', beforeBb4, '14... Bb4 15. Qg3 g6');
      const calls = countSearches(app);
      const original = await saved(app);
      const click = (name: string) => button(p, name).click();
      const moment = p.getByRole('button', { name: /^Show moment: move 15\. Qg3/ });
      await moment.click();
      // Focusing a square intentionally expands the board. Flip in the
      // toolbar so this exercise also checks restoring the raised panel.
      await button(p, 'Flip board').press('f');
      await expect(board(p)).toHaveAttribute('data-orientation', 'black');
      const position = await fenOf(p);
      const draft = p.getByRole('textbox', { name: 'Your Why Question' });
      await draft.fill('Where can the bishop go?');
      expect(calls).toHaveLength(0);
      await search(p).click();
      await expect(board(p, 'Comparison board')).toHaveAttribute('data-orientation', 'white');
      expect(calls.length).toBeGreaterThanOrEqual(4);
      expect(calls.length).toBeLessThanOrEqual(9);
      await blind(p);
      await play(p, 'f4c7');
      await click('Next board');
      await play(p, 'e3g3');
      await click('Compare choices');
      await expect(p.getByText('Same', { exact: true })).toHaveCount(2);
      await click('Play the line');
      await play(p, 'e3d4');
      await click('Play after Bc5');
      await expect(board(p)).toHaveAttribute('data-orientation', 'black');
      await play(p, 'c5d4');
      await click('Explain the difference');
      await click('See the difference');
      await click('After 14… Bc5');
      await expect(p.getByRole('img', { name: 'Possible reply: Bxd4' })).toBeVisible();
      await click('Back to Review');
      await expect(draft).toHaveValue('Where can the bishop go?');
      await expect(moment).toHaveAttribute('aria-pressed', 'true');
      if (width < 800) await expect(button(p, 'Let the panel down')).toBeVisible();
      await expect(board(p)).toHaveAttribute('data-orientation', 'black');
      expect(await fenOf(p)).toBe(position);
      await click('Next move');
      expect(await fenOf(p)).toBe(playLine(position, ['e3g3'])[0]!.fenAfter);
      expect(await saved(app)).toEqual(original);
    });
  });
}

test('a repetition in replay is graded as the draw on that board, even after replacing a move', async ({ app, paired: p }) => {
  const click = (name: string) => button(p, name).click();
  await p.goto(`${app.url}/#/same-move`);
  await click('Bxf2+ Take on f2');
  await click('Next board');
  await click('h6 Pawn to h6');
  await click('Compare choices');
  await click('Play the line');
  for (const next of ['Try Kg1', 'Play after Nbd2', 'Explain the difference']) {
    await click('Hint');
    await click('Show one move');
    await click(next);
  }
  await click('See the difference');
  await click('Last position');
  const start = await fenOf(p);
  const cycle = ['a1a2', 'c6a7', 'a2a1', 'a7c6'];
  for (const uci of [...cycle, ...cycle]) await play(p, uci);
  const end = p.getByText('Game over', { exact: true });
  await expect(end).toBeVisible();
  // In isolation the Engine likes Nc6. Here it gives away a win by repeating for the third time.
  const repeat = p.getByRole('button', { name: /^Variation move 16… Nc6,/ });
  await expect(repeat).toBeVisible({ timeout: 45_000 });
  await expect(repeat).toHaveAccessibleName('Variation move 16… Nc6, Blunder');
  await click('Previous move');
  await play(p, 'a7b5');
  await expect(end).toHaveCount(0);
  await expect(repeat).toHaveCount(0);
  await click('Previous move');
  await play(p, 'a7c6');
  await expect(end).toBeVisible();
  await expect(repeat).toHaveAccessibleName('Variation move 16… Nc6, Blunder');
  await click('Back to replay');
  expect(await fenOf(p)).toBe(start);
  await click('After 10. Nbd2');
  await expect(end).toHaveCount(0);
  // On this board the first occurrence is BEFORE the variation starts.
  await click('10. Nbd2');
  for (const uci of ['f6g8', 'd2b1', 'g8f6', 'b1d2', 'f6g8', 'd2b1', 'g8f6']) await play(p, uci);
  await expect(end).toBeVisible();
  await expect(button(p, 'Variation move 13… Nf6, Inaccuracy')).toBeVisible({ timeout: 45_000 });
});

test('a late search cannot open the comparison after stepping away', async ({ app, paired: p }) => {
  await reviewed(app, p, 'white', beforeBb4, '14... Bb4 15. Qg3 g6');
  const gate = engineGate(app);
  const calls = countSearches(app);
  gate.hold();
  try {
    await search(p).click();
    await expect(button(p, 'Stop checking')).toBeVisible();
    await expect.poll(() => calls.length).toBe(1);
    await button(p, 'Next move').click();
  } finally {
    gate.release();
  }
  await expect(search(p)).toBeVisible();
  await search(p).click();
  await expect(board(p, 'Comparison board')).toBeVisible();
  expect(calls.length).toBeLessThanOrEqual(10);
});

test('weak leads are declined, with the Learn example kept separate', async ({ app, paired: p }) => {
  await reviewed(app, p, 'black', 'r4rk1/ppp2ppp/n2p1b2/1N2p3/4P3/3P4/PPP2PPP/R3K1NR w KQ - 4 12', '12. Ne2 c6 13. Nxd6');
  const original = await saved(app);
  const calls = countSearches(app);
  await search(p).click();
  await expect(p.getByText(/No clear comparison found/)).toBeVisible();
  expect(calls.length).toBeGreaterThan(0);
  expect(calls.length).toBeLessThanOrEqual(9);
  await button(p, 'Try the Learn example').click();
  await expect(board(p)).toHaveAttribute('data-fen', sameMoveExample().actual.opponent.fenAfter);
  await button(p, 'Back to Review').click();
  await expect(search(p)).toBeVisible();
  expect(await saved(app)).toEqual(original);
});
