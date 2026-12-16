import type { Page } from '@playwright/test';
import { importPgn } from '../../packages/backend/src/games.ts';
import { parseSinglePgn } from '@chess-coach/shared/pgn';
import { playLine } from '@chess-coach/shared/chess';
import { board, coachIdle, expect, fenOf, focusPracticeReturnOnOpen, play, square, storedOnDevice, reviewTest as test, type AppFixture } from '../fixtures/app.ts';

const key = 'reasoning-practice';
const nextGame = '[White "Lee"]\n[Black "River"]\n[Date "2026.11.10"]\n\n1. e4 e5 2. Bc4 Nf6 3. Bxf7+ Kxf7 4. d3 d5 0-1';
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' });
const why = (page: Page) => page.getByRole('textbox', { name: 'Your Why Question' });
const back = (page: Page) => button(page, 'Back to Review');
const choice = (page: Page) => page.getByRole('region', { name: 'Suggested practice' });

async function enter(page: Page, app: AppFixture, id = 1) {
  await page.goto(app.url + '/#/review/' + id + '?view=score');
  await button(page, 'Start the Review').click();
  await expect(button(page, 'Review options')).toBeVisible({ timeout: 90_000 });
}

async function keep(page: Page) {
  await button(page, 'For another day').click();
  await expect(page.getByText(/Open Practice from a Review/)).toBeVisible();
  await button(page, 'Save here').click();
  await expect(button(page, 'Forget this record')).toBeVisible();
}

test('keyboard returns distinguish Review options from a question below the fold', async ({ paired: page, app }) => {
  await page.setViewportSize({ width: 980, height: 600 });
  await enter(page, app);
  const start = await fenOf(page);
  const options = button(page, 'Review options');
  await why(page).fill('Which piece has to move?');
  await options.press('Enter');
  await page.getByRole('menuitem', { name: 'Test my reasoning' }).press('Enter');
  await back(page).press('Enter');
  await expect(options).toBeFocused();
  for (const phone of [false, true]) {
    if (phone) {
      await page.setViewportSize({ width: 393, height: 659 });
      await button(page, /Your knight is under attack/).press('Enter');
    }
    const ask = button(page, 'Test this check');
    await ask.press('Enter');
    await expect(button(page, 'The king had to move.')).toBeVisible();
    await page.goBack();
    await expect(ask).toBeFocused();
    await expect(ask).toBeInViewport({ ratio: 1 });
    await expect(board(page)).toBeInViewport({ ratio: 1 });
    await expect(board(page)).toHaveAttribute('data-fen', start);
    if (!phone) await expect(why(page)).toHaveValue('Which piece has to move?');
  }
});

test('a replay asks about the move on the scoresheet even when another capture was listed first', async ({ paired: page, app }) => {
  const pgn = '[White "Pilot"]\n[Black "Cedar"]\n\n1. e4 e5 2. Bc4 Nc6 3. Nf3 Bc5 4. c3 Nf6 5. d4 Nxe4 6. dxc5 Nxc5 1/2-1/2';
  const { game } = importPgn(app.app.db, app.clock, pgn, 'white');
  await enter(page, app, game.id);
  const source = parseSinglePgn(pgn);
  const moves = playLine(source.startFen, source.moves);
  const options = button(page, 'Review options');
  await button(page, /5\. d4/).click();
  await expect(board(page)).toHaveAttribute('data-fen', moves[7]!.fenAfter);
  await options.click();
  await page.getByRole('menuitem', { name: 'Auto reply · On' }).click();
  await play(page, 'd2d4');
  await play(page, 'f6e4');
  const position = moves[9]!.fenAfter;
  await expect(board(page)).toHaveAttribute('data-fen', position);
  await options.click();
  await page.getByRole('menuitem', { name: 'Test my reasoning' }).click();
  await button(page, 'I could take back at once.').click();
  await expect(board(page, 'Practice board')).toHaveAttribute('data-fen', position);
  await button(page, 'No such move').click();
  await expect(page.getByText('You ruled it out')).toBeVisible();
  await back(page).click();
  await expect(board(page)).toHaveAttribute('data-fen', position);
  expect(await storedOnDevice(page, key)).toBeNull();
});

test('a utility opened inside a question keeps the same Review one step away', async ({ paired: page, app }) => {
  await enter(page, app);
  await button(page, /5\. d4/).click();
  await button(page, 'Flip board').click();
  const position = await fenOf(page);
  await why(page).fill('Can I take back here?');
  const options = button(page, 'Review options');
  const calls = await app.rows('coach_calls');
  for (const name of ['Settings', 'Board', 'Player Profile']) {
    await options.press('Enter');
    await page.getByRole('menuitem', { name: 'Test my reasoning' }).press('Enter');
    await button(page, 'I could take back at once.').click();
    await button(page, 'Test my reasoning').click();
    await page.getByRole('dialog').getByRole('link', { name, exact: true }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(back(page)).toHaveCount(1);
    if (name === 'Board') await page.goBack();
    else await back(page).click();
    await expect(options).toBeFocused();
    await expect(board(page)).toHaveAttribute('data-fen', position);
    await expect(board(page)).toHaveAttribute('data-orientation', 'black');
    await expect(why(page)).toHaveValue('Can I take back here?');
  }
  expect(await storedOnDevice(page, key)).toBeNull();
  expect(await app.rows('coach_calls')).toEqual(calls);
});

test('a legal block can lose the queen even when the pawn can take the checker', async ({ paired: page, app }) => {
  const pgn = '[White "Ada"]\n[Black "Kai"]\n\n1. d4 d5 2. Nc3 e6 3. Bf4 Bb4 4. e3 Bxc3+ 5. Qd2 Bxd2+ 0-1';
  const { game } = importPgn(app.app.db, app.clock, pgn, 'black');
  const source = parseSinglePgn(pgn);
  const moves = playLine(source.startFen, source.moves);
  await enter(page, app);
  await button(page, 'Review options').click();
  await page.getByRole('menuitem', { name: 'Test my reasoning' }).click();
  await button(page, 'The king had to move.').click();
  await button(page, 'Show me').click();
  await keep(page);
  await back(page).click();
  await enter(page, app, game.id);
  const calls = await app.rows('coach_calls');
  const saved = await storedOnDevice(page, key);
  await page.getByRole('link', { name: 'Practice', exact: true }).click();
  await button(page, 'Play as White').click();
  await expect(board(page, 'Practice board')).toHaveAttribute('data-fen', moves[7]!.fenAfter);
  await expect(page.locator('.tr-study')).not.toContainText('bxc3');
  await button(page, 'No such move').click();
  await expect(page.getByText('You said none')).toBeVisible();
  await expect(page.getByText('The pawn on b2 can answer the check with bxc3.')).toBeVisible();
  await button(page, /^bxc3/).click();
  await expect(square(page, 'c3')).toHaveAccessibleName(/white pawn/);
  await expect(page.getByRole('heading', { name: 'bxc3 takes the bishop on c3.' })).toBeVisible();
  await button(page, /^Qd2/).click();
  await expect(page.getByText('If Black plays Bxd2+, Kxd2 trades the queen for the bishop.')).toBeVisible();
  await expect(board(page, 'Practice board')).toHaveAttribute('data-fen', moves[8]!.fenAfter);
  await button(page, /^Bxd2/).click();
  await expect(board(page, 'Practice board')).toHaveAttribute('data-fen', moves[9]!.fenAfter);
  await expect(page.getByRole('heading', { name: 'Bxd2+ takes the queen on d2.' })).toBeVisible();
  await expect(page.getByText('White is in check. Only the king can move.')).toBeVisible();
  await expect(page.locator('.tr-study')).not.toContainText('king can stay');
  await button(page, /^Start /).click();
  await expect(page.getByText('The pawn on b2 can answer the check with bxc3.')).toBeVisible();
  await back(page).click();
  expect(await storedOnDevice(page, key)).toEqual(saved);
  expect(await app.rows('coach_calls')).toEqual(calls);

  // Reverse the choice. If the game itself gives the example, don't put
  // the losing block ahead of it. A Player can still try that block.
  const took = pgn.replace('Qd2 Bxd2+ 0-1', 'bxc3 Nf6 1/2-1/2');
  const capture = importPgn(app.app.db, app.clock, took, 'black').game;
  await enter(page, app, capture.id);
  const callsAfterImport = await app.rows('coach_calls');
  await page.getByRole('link', { name: 'Practice', exact: true }).click();
  await button(page, 'Play as White').click();
  await button(page, 'Show me').click();
  await expect(page.getByText('The pawn on b2 can answer the check with bxc3.')).toBeVisible();
  await expect(button(page, /^Qd2/)).toHaveCount(0);
  await button(page, /^bxc3/).click();
  await expect(square(page, 'c3')).toHaveAccessibleName(/white pawn/);
  await button(page, /^Nf6/).click();
  await expect(square(page, 'f6')).toHaveAccessibleName(/black knight/);
  await back(page).click();
  await page.getByRole('link', { name: 'Practice', exact: true }).click();
  await button(page, 'Play as White').click();
  await play(page, 'd1d2', 'Practice board');
  await expect(page.getByText('You showed the move')).toBeVisible();
  await expect(page.getByText('If Black plays Bxd2+, Kxd2 trades the queen for the bishop.')).toBeVisible();
  await expect(button(page, /^Qd2/)).toBeVisible();
  await button(page, /After 5\. Qd2, position source/).click();
  await expect(page.getByRole('dialog')).toContainText('A possible line from your Review.');
  await button(page, 'Back to the board').click();
  await button(page, /^bxc3/).click();
  await button(page, /After 5\. bxc3, position source/).click();
  await expect(page.getByRole('dialog')).toContainText('This move was played in your game.');
  await button(page, 'Back to the board').click();
  expect(await storedOnDevice(page, key)).toEqual(saved);
  expect(await app.rows('coach_calls')).toEqual(callsAfterImport);
});

test('Practice offers no substitute while the saved question is loading', { tag: '@review-practice' }, async ({ paired: page, app }) => {
  await enter(page, app);
  await button(page, 'Review options').click();
  await page.getByRole('menuitem', { name: 'Test my reasoning' }).click();
  await button(page, 'The king had to move.').click();
  await button(page, 'Show me').click();
  await keep(page);
  await back(page).click();
  const { game } = importPgn(app.app.db, app.clock, nextGame, 'white');
  await enter(page, app, game.id);

  // Queue the app's real reads behind a writer, without sleeping or changing any data.
  const release = await page.evaluateHandle(() => new Promise<() => void>((resolve, reject) => {
    const open = indexedDB.open('ai-chess-coach', 1);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction('kv', 'readwrite');
      const store = tx.objectStore('kv');
      let held = true;
      const read = () => {
        if (held) store.get('reasoning-practice').onsuccess = read;
      };
      read();
      resolve(() => { held = false; db.close(); });
    };
  }));
  try {
    await page.getByRole('link', { name: 'Practice', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Practice', exact: true })).toBeVisible();
    expect(await button(page, 'Test a reply').isVisible()).toBe(false);
    expect(await choice(page).isVisible()).toBe(false);
  } finally {
    await release.evaluate((resume) => resume());
  }
  await expect(choice(page)).toContainText('Could the king stay put?');
  await button(page, 'Play as Black').click();
  await button(page, 'No such move').click();
  await expect(page.getByText('You ruled it out')).toBeVisible();
});

test('one saved question, opposite answers in two finished games and a separate return on a fresh board', async ({ paired: page, app }) => {
  await page.clock.setFixedTime(new Date(2026, 10, 9, 18));
  await enter(page, app);
  const before = await fenOf(page);
  await button(page, 'Flip board').click();
  await why(page).fill('Does Black have to move the king?');
  await button(page, 'Review options').press('Enter');
  await page.getByRole('menuitem', { name: 'Test my reasoning' }).press('Enter');
  await button(page, 'The king had to move.').press('Enter');
  await square(page, 'f8').press('Enter');
  await expect(board(page).locator('.dest, .highlight')).toHaveCount(0);
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Space');
  await expect(page.getByText('You showed the move')).toBeVisible();
  expect(await storedOnDevice(page, key)).toBeNull();
  await keep(page);
  const original = await storedOnDevice(page, key);
  expect(original).toEqual({ revision: expect.any(String), data: { question: 'stay', since: expect.any(Number), visits: [] } });
  await back(page).click();
  await expect(board(page)).toHaveAttribute('data-fen', before);
  await expect(board(page)).toHaveAttribute('data-orientation', 'black');
  await expect(why(page)).toHaveValue('Does Black have to move the king?');

  // The selected side in the new game gave an earlier check on f7. This
  // time the rook is on h8. The position, not the last answer, decides.
  const { game } = importPgn(app.app.db, app.clock, nextGame, 'white');
  const line = parseSinglePgn(nextGame);
  const check = playLine(line.startFen, line.moves)[4]!;
  await page.clock.setFixedTime(new Date(2026, 10, 10, 18));
  await enter(page, app, game.id);
  const prior = await fenOf(page);
  const calls = await app.rows('coach_calls');
  const review = await app.rows('reviews');
  const learn = page.getByRole('link', { name: 'Practice', exact: true });
  await learn.click();
  await expect(choice(page)).toContainText('Could the king stay put?');
  await expect(choice(page)).toContainText(/Black was in check after 3\.\s*Bxf7\+/);
  await expect(choice(page)).not.toContainText('Kxf7');
  await expect(page.getByRole('navigation', { name: 'Learn' }).getByRole('link')).toHaveCount(9);
  await button(page, 'Skip').click();
  await expect(choice(page)).toHaveCount(0);
  await back(page).click();
  await learn.click();
  await button(page, 'Play as Black').press('Enter');
  await expect(board(page, 'Practice board')).toHaveAttribute('data-fen', check.fenAfter);
  await expect(page.locator('.tr-study')).not.toContainText('Kxf7');
  await button(page, 'No such move').click();
  await expect(page.getByText('You ruled it out')).toBeVisible();
  await expect(page.locator('.tr-study')).toContainText('Kxf7');
  await expect(back(page)).toHaveCount(1);
  await back(page).click();
  await expect(board(page)).toHaveAttribute('data-fen', prior);
  expect(await storedOnDevice(page, key)).toEqual(original);
  expect(await app.rows('coach_calls')).toEqual(calls);
  expect(await app.rows('reviews')).toEqual(review);

  await page.goto(app.url + '/#/learn');
  await expect(choice(page)).toContainText('Could the king stay put?');
  await expect(choice(page)).not.toContainText('Bxf7');
  expect(await storedOnDevice(page, key)).toEqual(original);
  await focusPracticeReturnOnOpen(page);
  await button(page, 'Try a fresh board').press('Enter');
  await expect(board(page, 'Practice board')).toBeVisible();
  await expect(button(page, 'Learn')).toBeFocused();
  expect(await fenOf(page)).not.toBe(check.fenAfter);
  await button(page, 'Show me').click();
  await button(page, 'Record').click();
  await expect(page.getByText('Asked for help')).toBeVisible();
  expect(await storedOnDevice(page, key)).toMatchObject({ data: { question: 'stay', visits: [{ answer: 'help' }] } });
  expect(await app.rows('coach_calls')).toEqual(calls);
});

test('a saved question comes back after an unclaimed repetition in an imported game', async ({ paired: page, app }) => {
  await enter(page, app);
  await button(page, 'Review options').click();
  await page.getByRole('menuitem', { name: 'Test my reasoning' }).click();
  await button(page, 'The king had to move.').click();
  await button(page, 'Show me').click();
  await keep(page);
  await back(page).click();
  const saved = await storedOnDevice(page, key);

  // Both knights return home twice. The game continued and White's only
  // relevant check came five plies after a draw could have been claimed.
  const pgn = '[White "Lee"]\n[Black "River"]\n\n1. Nf3 Nf6 2. Ng1 Ng8 3. Nf3 Nf6 4. Ng1 Ng8 5. e4 e5 6. Bc4 Nf6 7. Bxf7+ Kxf7 8. d3 d5 0-1';
  const { game } = importPgn(app.app.db, app.clock, pgn, 'white');
  await enter(page, app, game.id);
  await page.getByRole('link', { name: 'Practice', exact: true }).click();
  await expect(choice(page)).toContainText(/Black was in check after 7\.\s*Bxf7\+/);
  await button(page, 'Play as Black').click();
  await button(page, 'No such move').click();
  await expect(page.getByText('You ruled it out')).toBeVisible();
  expect(await storedOnDevice(page, key)).toEqual(saved);
});

test('recovering after a second tab forgets a question keeps the live Review intact', async ({ paired: page, app }) => {
  await enter(page, app);
  await button(page, 'Review options').click();
  await page.getByRole('menuitem', { name: 'Test my reasoning' }).click();
  await button(page, 'The king had to move.').click();
  await button(page, 'Show me').click();
  await keep(page);
  await back(page).click();
  await button(page, 'Next move').click();
  await button(page, 'Flip board').click();
  const position = await fenOf(page);
  await why(page).fill('Do I have to trade my bishop?');
  await page.getByRole('link', { name: 'Practice', exact: true }).click();
  await button(page, 'Play as Black').click();
  await expect(button(page, 'No such move')).toBeVisible();

  const other = await page.context().newPage();
  await other.goto(app.url + '/#/test-my-reasoning');
  await button(other, 'Forget this record').click();
  await button(other, 'Yes, forget').click();
  await expect(other.getByText('Question and answers forgotten.')).toBeVisible();
  // Multi-window displays can leave both tabs visible without a focus event.
  if (await button(page, 'Show me').isVisible()) await button(page, 'Show me').click();
  await expect(page.getByRole('alert')).toContainText('This tab can’t save changes');
  await button(page, 'Reload record').click();
  await expect(page.getByRole('heading', { name: 'No question saved' })).toBeVisible();
  await back(page).click();
  await expect(board(page)).toHaveAttribute('data-fen', position);
  await expect(board(page)).toHaveAttribute('data-orientation', 'black');
  await expect(why(page)).toHaveValue('Do I have to trade my bishop?');
  expect(await storedOnDevice(page, key)).toEqual({ revision: expect.any(String) });
  await other.close();
});

test.describe('on a short phone', () => {
  test.use({ viewport: { width: 393, height: 659 }, isMobile: true, hasTouch: true });

  test('a replayed check keeps its own question before revealing a manual reply', async ({ paired: page, app }) => {
    await enter(page, app);
    const start = await fenOf(page);
    const check = playLine(start, ['c4f7'])[0]!.fenAfter;
    const options = button(page, 'Review options');
    const practice = page.getByRole('menuitem', { name: 'Practice' });
    const calls = await app.rows('coach_calls');
    await options.tap();
    await practice.tap();
    await expect(choice(page)).toContainText(/After 11\.\s*Bxf7\+/);
    await expect(choice(page)).not.toContainText('Rxf7');
    await button(page, 'Test a reply').tap();
    await expect(board(page, 'Practice board')).toHaveAttribute('data-fen', check);
    await back(page).tap();
    await expect(board(page)).toHaveAttribute('data-fen', start);

    await button(page, 'Try a move').tap();
    await expect(page.getByText('You · White', { exact: true })).toBeVisible();
    await page.getByRole('switch', { name: 'Auto reply' }).tap();
    await expect(page.getByText(/^You · /)).toHaveCount(0);
    await play(page, 'c4f7');
    await expect(board(page)).toHaveAttribute('data-fen', check);
    await expect(button(page, 'Show reply')).toBeInViewport({ ratio: 1 });
    await expect(page.locator('body')).not.toContainText('Rxf7');
    await options.tap();
    await expect(page.getByRole('menuitem', { name: 'Test my reasoning' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(options).toBeFocused();
    await expect(button(page, 'Test this check')).toBeInViewport({ ratio: 1 });
    await button(page, 'Test this check').tap();
    await button(page, 'The king had to move.').tap();
    await expect(board(page)).toHaveAttribute('data-fen', check);
    await expect(page.locator('body')).not.toContainText('Rxf7');
    await play(page, 'f8f7');
    await expect(page.getByText('You showed the move')).toBeVisible();
    await back(page).tap();
    await expect(board(page)).toHaveAttribute('data-fen', check);
    await button(page, 'Show reply').tap();
    await button(page, 'Play …Rxf7').tap();
    await options.tap();
    await practice.tap();
    await expect(choice(page)).toContainText(/After 11\.\s*Bxf7\+/);
    await button(page, 'Skip').tap();
    await expect(choice(page)).toHaveCount(0);
    await back(page).tap();
    await expect(board(page)).toHaveAttribute('data-fen', playLine(check, ['f8f7'])[0]!.fenAfter);
    await back(page).tap();
    await expect(board(page)).toHaveAttribute('data-fen', start);

    // A different move must not inherit this question just because it
    // branched from the same ply.
    await play(page, 'a3b4');
    await options.tap();
    await expect(page.getByRole('menuitem', { name: 'Test my reasoning' })).toHaveCount(0);
    await practice.tap();
    await expect(choice(page)).toHaveCount(0);
    expect(await storedOnDevice(page, key)).toBeNull();
    expect(await app.rows('coach_calls')).toEqual(calls);
  });

  test('the words in a manual line explain both the check and a missed reply', async ({ paired: page, app }) => {
    await enter(page, app);
    await button(page, 'Review options').tap();
    await page.getByRole('menuitem', { name: 'Auto reply · On' }).tap();
    await play(page, 'c4f7');
    await play(page, 'f8f7');
    await expect(page.getByText(/^You · /)).toHaveCount(0);
    await expect(button(page, /rook takes the checking bishop on f7/)).toBeVisible();
    await play(page, 'a3b4');
    const words = button(page, /knight on f3.*exf3|exf3.*knight on f3/i);
    await expect(words).toBeVisible();
    await words.tap();
    const detail = page.getByRole('region', { name: 'Your line in detail' });
    await expect(detail).toContainText(/axb4 · Mistake/);
    await expect(detail).not.toContainText('You control both sides');
    await expect(board(page)).toBeInViewport({ ratio: 1 });
    await button(page, 'Done').tap();
    await play(page, 'e4f3');
    await expect(button(page, /White’s king defends g2/)).toBeVisible();
  });

  test('one typed question, a choice, one step back to the same Scoresheet and draft', async ({ paired: page, app }) => {
    await enter(page, app);
    const prior = await fenOf(page);
    await button(page, 'Ask why').tap();
    await app.script({ kind: 'reply', reply: {
      text: 'The rook on f8 can take the bishop.', practiceQuestion: 'other',
    } });
    await why(page).fill('I thought only the king could take.');
    await button(page, 'Ask the Coach why').tap();
    await coachIdle(page);
    const offer = button(page, /Try it on the board/);
    await expect(offer).toBeInViewport({ ratio: 1 });
    await expect(offer).toContainText('Could another piece take?');
    const count = (await app.rows<{ job: string }>('coach_calls')).filter(c => c.job === 'why').length;
    expect(count).toBe(1);
    await why(page).fill('Is f3 still in danger?');
    await offer.tap();
    await expect(button(page, 'No such move')).toBeInViewport({ ratio: 1 });
    await expect(board(page)).toBeInViewport({ ratio: 1 });
    await square(page, 'f8').tap();
    await square(page, 'f7').tap();
    await expect(page.getByText('You showed the move')).toBeVisible();
    await button(page, 'Change question').tap();
    await button(page, 'The king had to move.').tap();
    await play(page, 'f8f7');
    await expect(page.getByText('You showed the move')).toBeVisible();
    await back(page).tap();
    await expect(button(page, 'Review options')).toBeVisible();
    await expect(board(page)).toHaveAttribute('data-fen', prior);
    await button(page, 'Ask why').tap();
    await expect(why(page)).toHaveValue('Is f3 still in danger?');
    await button(page, 'Skip').tap();
    await expect(offer).toHaveCount(0);
    await page.goBack();
    await expect(button(page, 'Review options')).toBeVisible();
    expect(await storedOnDevice(page, key)).toBeNull();
    expect((await app.rows<{ job: string }>('coach_calls')).filter(c => c.job === 'why')).toHaveLength(count);
  });
});
