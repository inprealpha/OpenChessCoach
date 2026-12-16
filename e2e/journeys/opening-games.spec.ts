import { parseSinglePgn } from '@chess-coach/shared/pgn';
import { deleteGame, importPgn, importSample, importSiteGame } from '../../packages/backend/src/games.ts';
import { updateProfile } from '../../packages/backend/src/profile.ts';
import { board, expect, test, type AppFixture } from '../fixtures/app.ts';

test.use({ seed: 'empty' });

test.describe('The imported Italian Game', () => {
  test.use({ seed: 'default', viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('Compare asks about the suggested pawn move until the Player tries it', async ({ paired: page, app }) => {
    const button = (name: string | RegExp) => page.getByRole('button', { name, exact: true });
    await page.goto(app.url + '/#/opening-switch');
    await button('Use my games').tap();
    await button('Choose one finished game').tap();
    await button(/bijean vs ikatsca/).tap();
    await button('I played White').tap();
    await expect(page.getByText(/Try c3 after 3…Nf6 first/)).toBeVisible();
    await button('Compare').tap();
    await expect(button('3…Nf6')).toHaveAttribute('aria-pressed', 'true');
    await expect(button('4.c3')).toHaveAttribute('aria-pressed', 'false');
    const question = page.getByText('What if you play c3 after 3…Nf6?');
    await expect(question).toBeInViewport({ ratio: 1 });
    await button('What to look for').tap();
    await expect(page.locator('body')).not.toContainText(/jump|Nxe4|offer the e-pawn|Qxg5/);
    await expect(page.getByRole('img', { name: /Black can play/ })).toHaveCount(0);
    await button('3…Bc5').tap();
    await expect(page.getByText('What if you play c3 after 3…Bc5?')).toBeVisible();
    await button('Reset').tap();
    await expect(question).toBeVisible();
    await button('4.c3').tap();
    await expect(page.getByText(/offer the e-pawn/)).toBeVisible();
    await expect(page.getByRole('img', { name: 'Black can play Nxe4' })).toBeVisible();
    await button('Undo').tap();
    await expect(question).toBeVisible();
  });
});

// A second device can import, delete or switch accounts while this one is practising.
function add(app: AppFixture, day: string | null, moves: string, username = 'Elena', id = username + day) {
  const date = day ? `[UTCDate "2026.11.${day}"]\n` : '';
  const pgn = `[White "${username}"]\n[Black "PrivateOpponent"]\n${date}\n${moves} 1-0`;
  importSiteGame(app.app.db, app.clock, 'lichess', id, parseSinglePgn(pgn), username, pgn);
}

function link(app: AppFixture, username: string) {
  updateProfile(app.app.db, { rating: { site: 'lichess', username, rating: 1400 } });
}

test('linked choices, an actual reply, a later adjustment, deletion and an account switch', async ({ paired: page, app }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  add(app, '03', '1. e4 e5 2. Nf3 Nc6');
  add(app, '15', '1. e4 d5 2. Nf3 d4');
  link(app, 'Elena');
  const saved = await app.rows('games');
  const button = (name: string | RegExp) => page.getByRole('button', { name, exact: true });
  const heading = (name: RegExp) => page.getByRole('heading', { name });
  await page.goto(`${app.url}/#/opening-switch`);
  await button('Use my games').press('Enter');
  await expect(heading(/You played Nf3 after both replies/)).toBeVisible();
  await expect(page.locator('body')).not.toContainText(/Elena|PrivateOpponent/);
  await button(/15 Nov 2026.*1…d5.*2.Nf3/).press('Enter');
  await expect(page.getByText(/1\.\s*e4 d5 2\.\s*Nf3 d4/)).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open full game' })).toHaveAttribute('href', '#/review/2');
  await expect(page.locator('body')).not.toContainText('dxe4');
  await button('Set aside').click();
  await expect(heading(/Pairs set aside/)).toBeVisible();
  await button('Refresh').click();
  await expect(heading(/Pairs set aside/)).toBeVisible();
  expect(await app.rows('games')).toEqual(saved);

  add(app, '16', '1. e4 d5 2. exd5 Qxd5');
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(heading(/latest move here was exd5/)).toBeVisible();
  await expect(page.getByText(/plan the Engine checked/)).toBeVisible();
  await button('Compare').click();
  await expect(board(page, 'Opening board')).toHaveAttribute('data-orientation', 'white');
  deleteGame(app.app.db, 3);
  await button('Games').click();
  await expect(heading(/You played Nf3 after both replies/)).toBeVisible();
  deleteGame(app.app.db, 2);
  await button('Refresh').click();
  await expect(heading(/You played Nf3 after 1…e5/)).toBeVisible();
  await expect(button(/15 Nov/)).toHaveCount(0);

  link(app, 'Owen');
  await button('Refresh').click();
  await expect(heading(/No games to compare/)).toBeVisible();
  await expect(button(/03 Nov/)).toHaveCount(0);
  add(app, '18', '1. a3 h5 2. h3 a5', 'Owen');
  await button('Refresh').click();
  await expect(heading(/No pair to recommend for these games/)).toBeVisible();
  add(app, '19', '1. e4 d5 2. exd5 Qxd5', 'Nell');
  link(app, 'Nell');
  await button('Refresh').click();
  await expect(page.getByText(/Checked one game from your linked account/)).toBeVisible();
  await expect(heading(/No pair to recommend for these games/)).toBeVisible();
  await expect(page.locator('body')).not.toContainText(/don’t cover/);
  await button('Practise without my games').click();
  await expect(button('Try it')).toBeVisible();
  expect(await app.rows('coach_calls')).toEqual([]);
});

test('never turn a date split by the history limit into a latest answer', async ({ paired: page, app }) => {
  add(app, '15', '1. e4 d5 2. Nf3 d4');
  for (let i = 0; i < 148; i++) add(app, '15', '1. a4 b5 2. axb5 h5', 'Elena', 'filler' + i);
  add(app, '15', '1. e4 e5 2. Nf3 Nc6', 'Elena', 'usual');
  add(app, '15', '1. e4 d5 2. exd5 Qxd5', 'Elena', 'adjusted');
  link(app, 'Elena');
  await page.goto(`${app.url}/#/opening-switch`);
  await page.getByRole('button', { name: 'Use my games' }).click();
  await expect(page.getByText(/Tied or missing dates/)).toBeVisible();
  await expect(page.getByText(/stops at 150 games/)).toBeVisible();
  await expect(page.locator('body')).not.toContainText(/latest|after both replies/);
  deleteGame(app.app.db, 2);
  await page.getByRole('button', { name: 'Refresh' }).click();
  await expect(page.getByText(/dates leave the order unclear/)).toBeVisible();
  await expect(page.locator('body')).not.toContainText(/latest|stops at 150 games/);
});

test('distinguish otherwise identical site games and keep the confirmed day', async ({ paired: page, app }) => {
  const game = '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. Ng5 Qxg5';
  add(app, '29', game);
  add(app, '30', game);
  link(app, 'Elena');
  await page.goto(`${app.url}/#/opening-switch`);
  const button = (name: string | RegExp) => page.getByRole('button', { name, exact: true });
  await button('Use my games').click();
  await button('Choose one finished game').click();
  await expect(button(/Elena vs PrivateOpponent.*29 Nov 2026/)).toBeVisible();
  await button(/Elena vs PrivateOpponent.*30 Nov 2026/).click();
  await button('I played White').click();
  await expect(button(/30 Nov 2026.*4.Ng5/)).toBeVisible();
  await expect(page.getByText(/after 3…Bc5 first, then switch to 3…Nf6/)).toBeVisible();
  await button('Compare').click();
  await expect(button('3…Bc5')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('What if you play Ng5 after 3…Bc5?')).toBeVisible();
  await expect(page.locator('body')).not.toContainText(/Qxg5|queen can take/);
  await button('4.Ng5').click();
  await button('3…Nf6').click();
  await expect(button('4.Ng5')).toHaveAttribute('aria-pressed', 'true');
});

test('keep conflicting answers visible even when the dates are tied or missing', async ({ paired: page, app }) => {
  add(app, '10', '1. e4 d5 2. Nf3 d4');
  add(app, '10', '1. e4 d5 2. exd5 Qxd5', 'Elena', 'second');
  for (const day of ['11', '12', '13', '14', '15']) add(app, day, '1. e4 e5 2. Nf3 Nc6');
  link(app, 'Elena');
  await page.goto(`${app.url}/#/opening-switch`);
  const button = (name: string | RegExp) => page.getByRole('button', { name, exact: true });
  await button('Use my games').click();
  await expect(page.getByText(/dates leave the order unclear/)).toBeVisible();
  await expect(button(/10 Nov 2026/)).toHaveCount(2);
  await expect(button(/Nov 2026/)).toHaveCount(4);
  await button('Show all moves').click();
  await expect(button(/Nov 2026/)).toHaveCount(7);
  deleteGame(app.app.db, 2);
  add(app, null, '1. e4 d5 2. h4 d4');
  await button('Refresh').click();
  await button(/Date unknown.*2.h4/).click();
  await expect(page.getByText(/1\.\s*e4 d5 2\.\s*h4 d4/)).toBeVisible();
  await expect(page.locator('body')).not.toContainText(/latest|after both replies|exd5/);
});

test.describe('On a short phone', () => {
  test.use({ viewport: { width: 393, height: 659 }, hasTouch: true, isMobile: true });

  test('use one game as Black without guessing or saving a side, then lose that game', async ({ paired: page, app }) => {
    const { db } = app.app;
    importSample(db, app.clock);
    await page.goto(`${app.url}/#/opening-switch`);
    const button = (name: string | RegExp) => page.getByRole('button', { name, exact: true });
    await button('Use my games').tap();
    await expect(page.getByRole('heading', { name: 'No account linked' })).toBeVisible();
    await button('Choose one finished game').tap();
    await expect(page.getByText(/No finished games to choose/)).toBeVisible();
    const pgn = '[White "Bea"]\n[Black "Min"]\n[Date "2026.11.04"]\n\n1. e4 c5 2. d4 Nc6 3. d5 1-0';
    const { game } = importPgn(db, app.clock, pgn, 'white');
    const saved = await app.rows('games');
    await button('Refresh').tap();
    await button(/Bea vs Min/).tap();
    await expect(page.getByRole('heading', { name: 'Which side did you play?' })).toBeVisible();
    await expect(button('Compare')).toHaveCount(0);
    await button('I played Black').tap();
    await expect(page.getByRole('heading', { name: /You played Nc6 after 2.d4/ })).toBeVisible();
    await button(/04 Nov 2026.*2.d4.*2…Nc6/).tap();
    await expect(page.getByText(/1\.\s*e4 c5 2\.\s*d4 Nc6 3\.\s*d5/)).toBeVisible();
    await expect(button('Compare')).toBeInViewport({ ratio: 1 });
    await button('Compare').tap();
    await expect(board(page, 'Opening board')).toHaveAttribute('data-orientation', 'black');
    await expect(page.getByText('What if you play Nc6 after 2.d4?')).toBeVisible();
    await button('Sicilian, d-pawn').tap();
    await expect(page.getByRole('dialog').getByText('Black at bottom')).toBeVisible();
    await button('Flip board').tap();
    await expect(page.getByRole('grid', { name: 'White at the bottom' })).toBeVisible();
    await expect(page.getByText('White at bottom').filter({ visible: true })).toBeInViewport({ ratio: 1 });
    await button('Games').tap();
    await button('Compare').tap();
    await expect(board(page)).toHaveAttribute('data-orientation', 'black');
    await button('Games').tap();
    await expect(page.getByText(/From your chosen game/)).toBeVisible();
    expect(await app.rows('games')).toEqual(saved);
    expect(await app.rows('coach_calls')).toEqual([]);
    deleteGame(db, game.id);
    await button('Refresh').tap();
    await expect(page.getByText('That game is no longer in your game list.')).toBeVisible();
    await expect(button('Compare')).toHaveCount(0);
    await button('Practise without my games').tap();
    await button('Use my games').tap();
    await expect(page.getByRole('heading', { name: 'No account linked' })).toBeVisible();
  });

  test('check only on request, keep the actual move order and clear evidence until reconnection', async ({ paired: page, app }) => {
    add(app, '13', '1. d4 d5 2. e4 e6 3. e5');
    add(app, '14', '1. e4 e6 2. d4 d6 3. e5 dxe5');
    link(app, 'Elena');
    const reads: string[] = [];
    let disconnect!: () => Promise<void>;
    await page.routeWebSocket(/\/ws\b/, ws => {
      const server = ws.connectToServer();
      disconnect = () => ws.close();
      ws.onMessage(message => {
        const { type } = JSON.parse(String(message));
        if (type.startsWith('games.')) reads.push(type);
        server.send(message);
      });
    });
    await page.goto(`${app.url}/#/opening-switch`);
    await page.reload();
    const button = (name: string | RegExp) => page.getByRole('button', { name, exact: true });
    await expect(button('Try it')).toBeVisible();
    expect(reads).not.toContain('games.openingHistory');
    await button('Use my games').tap();
    await expect(page.getByRole('heading', { name: /in both positions/ })).toBeVisible();
    await button(/13 Nov 2026.*2…e6.*3.e5/).tap();
    await expect(page.getByText(/1\.\s*d4 d5 2\.\s*e4 e6 3\.\s*e5/)).toBeVisible();
    expect(reads).toContain('games.openingHistory');
    expect(reads).not.toContain('games.get');

    await page.route('**/api/session', route => route.abort());
    await disconnect();
    await expect(page.getByRole('heading', { name: 'Desktop offline' })).toBeVisible();
    await expect(button('Practise without my games')).toBeVisible();
    await expect(page.locator('body')).not.toContainText(/e5|Nov 2026/);
    deleteGame(app.app.db, 1);
    await page.unroute('**/api/session');
    await expect(page.getByRole('heading', { name: /You played e5 after 2…d6/ })).toBeVisible();
    await expect(button(/13 Nov/)).toHaveCount(0);
  });
});
