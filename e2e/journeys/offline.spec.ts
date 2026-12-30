// Feature map: Offline mode. With the desktop unreachable, the app still opens from its cache,
// an Engine Game can be played, and the finished game is saved once the desktop is back. A Lesson
// finished offline shows as complete in the Lessons, and its progress is sent when the desktop is back.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { saveEngineGame } from '../../packages/backend/src/games.ts';
import { startVerifyInstance, type VerifyInstance } from '../../packages/backend/src/verify/instance.ts';
import type { Page } from '@playwright/test';
import { suggestNext, type CatalogueItem } from '../../packages/shared/src/content/course.ts';
import { decisions, type LessonData } from '../../packages/shared/src/content/lessons.ts';
import { PACKED_NAME, packWeights } from '../../packages/shared/src/maia/weights.ts';
import { evenWeights } from '../../packages/shared/test/maia-weights.ts';
import { board, coachIdle, coachPanel, connection, engineGate, expect, fenOf, play, resign, storedOnDevice, test } from '../fixtures/app.ts';

/** Keeps the app's WebSockets within reach, so a journey can drop the connection as a Wi-Fi blip would. */
async function trackSockets(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const sockets: WebSocket[] = [];
    (window as unknown as { sockets: WebSocket[] }).sockets = sockets;
    window.WebSocket = class extends window.WebSocket {
      constructor(url: string | URL, protocols?: string | string[]) {
        super(url, protocols);
        sockets.push(this);
      }
    };
  });
}

/** A blip: the connection drops with the desktop still up, as when the heartbeat gives up on a silent one. */
async function blip(page: Page): Promise<void> {
  await page.evaluate(() => (window as unknown as { sockets: WebSocket[] }).sockets.at(-1)?.close());
}

test('an Engine Game played offline is saved when the desktop comes back', { tag: '@browsers' }, async ({ page }) => {
  const dataDir = mkdtempSync(join(tmpdir(), 'chess-coach-offline-'));
  let app: VerifyInstance = await startVerifyInstance({ dataDir });
  const port = app.app.port;
  try {
    await page.goto(`${app.url}/#pair=${app.code}`);
    await expect(connection(page)).toHaveText(/Desktop connected/);
    // Wait for the offline app shell to be cached and in control of the page.
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload();
    await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
    await expect(connection(page)).toHaveText(/Desktop connected/);

    await app.stop({ keepData: true });
    await page.reload();
    await expect(connection(page)).toHaveText(/Desktop offline/);
    await expect(page.getByRole('note')).toContainText('Your desktop can’t be reached');
    // The main menu says which of its choices work without the desktop.
    const choice = (name: string) => page.getByRole('navigation', { name: 'Main menu' }).getByRole('listitem').filter({ has: page.getByRole('heading', { name, exact: true }) });
    await expect(choice('Play a game')).toContainText('Works without your desktop');
    await expect(choice('Lessons')).toContainText('Works without your desktop');
    await expect(choice('Puzzles')).toContainText('Works without your desktop');
    await expect(choice('Your games')).toContainText('Needs your desktop');

    // Coach features are greyed out while the board keeps working.
    await page.goto(`${app.url}/#/board`);
    await expect(page.getByRole('region', { name: 'Coach' })).toContainText('Coach unavailable');
    await expect(page.getByRole('button', { name: 'Ask the Coach why' })).toBeDisabled();
    // The Winning Chances bar comes from the browser Engine, so it works with the desktop off.
    await expect(page.getByRole('meter', { name: /^Winning Chances bar/ })).toHaveAccessibleName('Winning Chances bar: White’s winning chances: 53%');

    await page.goto(`${app.url}/#/engine-game`);
    await expect(page.getByText('With your desktop connected, the opponent plays like a person.')).toBeVisible();
    await page.getByRole('button', { name: 'Start the Engine Game' }).click();
    await play(page, 'e2e4', 'Engine Game board');
    await expect(page.getByRole('list', { name: 'Moves' }).getByRole('button')).toHaveCount(2);
    await resign(page);
    await expect(page.getByRole('status', { name: 'Game status' })).toContainText('The Engine won by resignation.');
    await expect(page.getByText(/^Saved on this device\./)).toBeVisible();
    // No Review link while the game waits on this device: focus carries on from New game.
    await expect(page.getByRole('button', { name: 'New game' })).toBeFocused();

    app = await startVerifyInstance({ dataDir, port });
    await expect(connection(page)).toHaveText(/Desktop connected/, { timeout: 30_000 });
    await expect
      .poll(() => app.app.db.prepare("SELECT result, player_side FROM games WHERE kind = 'engine'").all(), { timeout: 15_000 })
      .toEqual([{ result: '0-1', player_side: 'white' }]);
  } finally {
    await app.stop({ keepData: true });
    rmSync(dataDir, { recursive: true, force: true });
  }
});

test('an answer cut off by a lost connection says so in words that stay true once the desktop is back', async ({ page, app }) => {
  const normal = app.coach.ask.bind(app.coach);
  app.coach.ask = (_call, show) => {
    show('It takes the centre. And th');
    return new Promise(() => undefined);
  };
  await trackSockets(page);
  await page.goto(`${app.url}/#pair=${app.code}`);
  await expect(connection(page)).toHaveText(/Desktop connected/);
  await page.goto(`${app.url}/#/board`);
  await play(page, 'e2e4');
  const question = page.getByRole('textbox', { name: 'Your Why Question' });
  const log = page.getByRole('log', { name: 'Coach conversation' });
  await question.fill('Why e4?');
  await question.press('Enter');
  await expect(log).toContainText('It takes the centre.');
  await expect(log.locator('.cursor')).toBeVisible();
  await blip(page);
  await expect(log).toContainText('so the answer broke off here');
  await expect(connection(page)).toHaveText(/Desktop connected/, { timeout: 30_000 });
  await expect(log).not.toContainText('can’t be reached');
  app.coach.ask = normal;
  await question.press('Enter');
  await expect(log).toContainText('e4 is graded');
});

test('games finished away from the desktop count towards the next opponent too', async ({ page }) => {
  const app: VerifyInstance = await startVerifyInstance();
  try {
    const at = '2026-01-01T10:00:00.000Z';
    saveEngineGame(app.app.db, app.app.context.clock, { clientId: 'lost-before', playerSide: 'white', strength: 1000, moves: ['e2e4'], result: '0-1', termination: 'resignation', startedAt: at, finishedAt: at });
    await page.goto(`${app.url}/#pair=${app.code}`);
    await expect(connection(page)).toHaveText(/Desktop connected/);
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.goto(`${app.url}/#/engine-game`);
    const strength = (name: string) => page.getByRole('radio', { name });
    await expect(strength('About 1000')).toBeChecked();
    await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);

    await app.stop();
    await page.reload();
    await expect(connection(page)).toHaveText(/Desktop offline/);
    await expect(strength('About 1000')).toBeChecked();
    await page.getByRole('button', { name: 'Start the Engine Game' }).click();
    await resign(page);
    await page.getByRole('button', { name: 'New game' }).click();
    await expect(strength('About 800')).toBeChecked();
    await expect(page.getByText('800 should be a more even game for you than 1000.')).toBeVisible();
  } finally {
    await app.stop();
  }
});

test('away from the desktop, a rated opponent plays like a person by the model this device keeps', { tag: '@browsers' }, async ({ page }) => {
  const app: VerifyInstance = await startVerifyInstance();
  // Stands in for Maia-3, which verify mode never downloads: every legal move is equally likely, so
  // verify mode plays the first one, a move no Engine setting would pick.
  app.app.context.temptingMoves.packedModel = () => packWeights(evenWeights());
  try {
    await page.goto(`${app.url}/#pair=${app.code}`);
    await expect(connection(page)).toHaveText(/Desktop connected/);
    await page.evaluate(() => navigator.serviceWorker.ready);
    await expect.poll(() => page.evaluate(() => caches.keys())).toContain(`maia-${PACKED_NAME}`);
    // This desktop has no model of its own for the game: the device plays.
    await page.goto(`${app.url}/#/engine-game`);
    await expect(page.getByText(/^Plays like a person rated about \d+ on Lichess/)).toBeVisible();
    await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);

    await app.stop();
    await page.reload();
    await expect(connection(page)).toHaveText(/Desktop offline/);
    await expect(page.getByText(/^Plays like a person rated about \d+ on Lichess/)).toBeVisible();
    await page.getByRole('radio', { name: 'Strong' }).check();
    await expect(page.getByText('The Engine at full strength.')).toBeVisible();
    await page.getByRole('radio', { name: 'About 1000' }).check();
    await page.getByRole('button', { name: 'Start the Engine Game' }).click();
    await play(page, 'e2e4', 'Engine Game board');
    await expect(page.getByRole('list', { name: 'Moves' }).getByRole('button')).toContainText(['e4', 'a5']);
    await play(page, 'd2d4', 'Engine Game board');
    await expect(page.getByRole('list', { name: 'Moves' }).getByRole('button')).toHaveCount(4);

    // Without its copy of the model, the game goes on against the Engine.
    await page.evaluate((name) => caches.delete(name), `maia-${PACKED_NAME}`);
    await page.reload();
    await play(page, 'g1f3', 'Engine Game board');
    await expect(page.getByRole('list', { name: 'Moves' }).getByRole('button')).toHaveCount(6);
  } finally {
    await app.stop();
  }
});

test('a Player practises forks: the opponent’s form offers it, nothing says so during the game, and the end does', async ({ page }) => {
  const app: VerifyInstance = await startVerifyInstance();
  app.app.context.temptingMoves.packedModel = () => packWeights(evenWeights());
  try {
    await page.goto(`${app.url}/#pair=${app.code}`);
    await expect(connection(page)).toHaveText(/Desktop connected/);
    await expect.poll(() => page.evaluate(() => caches.keys())).toContain(`maia-${PACKED_NAME}`);
    await page.goto(`${app.url}/#/engine-game`);
    const forks = page.getByRole('checkbox', { name: /^Practise forks/ });
    await page.getByRole('radio', { name: 'Strong' }).check();
    await expect(forks).toHaveCount(0);
    await page.getByRole('radio', { name: 'About 1000' }).check();
    await forks.check();
    await page.getByRole('button', { name: 'Start the Engine Game' }).click();

    // From here the desktop answers with moves that let White fork king and rook on c7, twice.
    const service = app.app.context.temptingMoves;
    const status = service.status.bind(service);
    service.status = () => ({ ...status(), source: 'maia' });
    service.packedModel = () => undefined;
    service.suggestMaia = async ({ moves }) => {
      const move = ['e7e5', 'd8g5', 'g5g6'][(moves.length - 1) / 2]!;
      return { moves: [move], probabilities: new Map([[move, 1]]) };
    };
    await page.evaluate((name) => caches.delete(name), `maia-${PACKED_NAME}`);
    await page.reload();
    const moves = page.getByRole('list', { name: 'Moves' }).getByRole('button');
    await play(page, 'b1c3', 'Engine Game board');
    await expect(moves).toHaveCount(2);
    await play(page, 'c3d5', 'Engine Game board');
    await expect(moves).toHaveCount(4);
    const kept = async () => ((await storedOnDevice(page, 'engineGame')) as { forks: unknown[] }).forks;
    await expect.poll(kept).toEqual([{ ply: 4, whose: 'yours', uci: 'd5c7' }]);
    await expect(page.getByText('fork', { exact: false })).toHaveCount(0);
    // Something else, and the fork is still there when the Player gives up.
    await play(page, 'h2h3', 'Engine Game board');
    await expect(moves).toHaveCount(6);
    await expect.poll(kept).toHaveLength(2);
    await expect.poll(async () => ((await storedOnDevice(page, 'engineGame')) as { grades: unknown[] }).grades[4]).toBeTruthy();
    await resign(page);
    const list = page.getByRole('heading', { name: 'Forks in this game' }).locator('..').getByRole('listitem');
    await expect(list).toHaveText([/Move 3\s+You had a fork, and you missed it\./, /Move 4\s+There was a fork on the board when the game ended\./]);
    await list.first().getByRole('button', { name: 'Move 3' }).click();
    await expect(board(page, 'Engine Game board').getByRole('button', { name: 'h2, white pawn' })).toBeVisible();
  } finally {
    await app.stop();
  }
});

test('the game list says the desktop can’t be reached rather than "No games yet"', async ({ page }) => {
  const dataDir = mkdtempSync(join(tmpdir(), 'chess-coach-offline-'));
  let app: VerifyInstance = await startVerifyInstance({ dataDir });
  const port = app.app.port;
  try {
    await page.goto(`${app.url}/#pair=${app.code}`);
    await expect(connection(page)).toHaveText(/Desktop connected/);
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload();
    await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);

    // Never opened while online, so this device has no copy of the list.
    await app.stop({ keepData: true });
    await page.goto(`${app.url}/#/games`);
    await expect(connection(page)).toHaveText(/Desktop offline/);
    await expect(page.getByRole('note')).toHaveText('Your games live on your desktop, which can’t be reached right now.');
    await expect(page.getByText('No games yet')).toHaveCount(0);

    // Opened once while online: the list from then is shown, and says where it came from.
    app = await startVerifyInstance({ dataDir, port });
    await expect(connection(page)).toHaveText(/Desktop connected/, { timeout: 30_000 });
    await expect(page.getByRole('table', { name: 'Game list' }).getByRole('row')).toHaveCount(2);
    await expect(page.getByRole('note')).toHaveCount(0);
    // The Player Profile is kept for offline use too.
    await expect.poll(() => storedOnDevice(page, 'profile')).toMatchObject({ onboarded: true });
    await app.stop({ keepData: true });
    await page.reload();
    await expect(connection(page)).toHaveText(/Desktop offline/);
    await expect(page.getByRole('note')).toHaveText(
      'Your games live on your desktop, which can’t be reached right now. This is the list from the last time it could.',
    );
    await expect(page.getByRole('table', { name: 'Game list' }).getByRole('row')).toHaveCount(2);

    // On the menu, importing needs the desktop too: Import games is greyed out, not a link to a dead end.
    await page.getByRole('link', { name: 'OpenChessCoach' }).click();
    const yourGames = page.getByRole('navigation', { name: 'Main menu' }).getByRole('listitem').filter({ hasText: 'Your games' });
    await expect(yourGames.getByRole('link', { name: 'Import games', disabled: true })).toBeVisible();
    await expect(yourGames.getByRole('link', { name: 'Import games' })).not.toHaveAttribute('href');
  } finally {
    await app.stop({ keepData: true });
    rmSync(dataDir, { recursive: true, force: true });
  }
});

test('offline, a Review says it needs the desktop, and opens once the desktop is back', async ({ page }) => {
  const dataDir = mkdtempSync(join(tmpdir(), 'chess-coach-offline-'));
  let app: VerifyInstance = await startVerifyInstance({ dataDir });
  const port = app.app.port;
  try {
    await page.goto(`${app.url}/#pair=${app.code}`);
    await expect(connection(page)).toHaveText(/Desktop connected/);
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload();
    await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
    // The game list is kept on this device once shown.
    await page.goto(`${app.url}/#/games`);
    await expect(page.getByRole('table', { name: 'Game list' }).getByRole('row')).toHaveCount(2);
    await expect.poll(() => storedOnDevice(page, 'games')).toMatchObject({ total: 1 });

    await app.stop({ keepData: true });
    await page.goto(`${app.url}/#/review/1?ply=21`);
    await expect(connection(page)).toHaveText(/Desktop offline/);
    await expect(page.getByRole('note')).toHaveText('Reviews live on your desktop, which can’t be reached right now. This one opens here once it is back.');
    // The game as this device kept it, so the Player knows which one it is.
    await expect(page.getByText('You had White · Lost 0-1 · vs ikatsca · Italian Game: Giuoco Piano, Greco\'s Attack · 5 Jan 2013')).toBeVisible();
    await expect(page.getByText('Loading the game…')).toHaveCount(0);

    app = await startVerifyInstance({ dataDir, port });
    await expect(page.getByRole('button', { name: 'Start the Review' })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole('note')).toHaveCount(0);
  } finally {
    await app.stop({ keepData: true });
    rmSync(dataDir, { recursive: true, force: true });
  }
});

test('a connection that drops and comes back leaves a Review where the Player was', async ({ page }) => {
  const dataDir = mkdtempSync(join(tmpdir(), 'chess-coach-offline-'));
  let app: VerifyInstance = await startVerifyInstance({ dataDir });
  const port = app.app.port;
  try {
    await page.goto(`${app.url}/#pair=${app.code}`);
    await expect(connection(page)).toHaveText(/Desktop connected/);
    await page.goto(`${app.url}/#/review/1?ply=21`);
    await page.getByRole('button', { name: 'Start the Review' }).click();
    await expect(page.getByRole('region', { name: 'Move comparison' })).toBeVisible({ timeout: 90_000 });
    // Studying the moment 12. Bg5: the position before it.
    await page.getByRole('button', { name: 'Next moment' }).click();
    const move = page.getByRole('region', { name: 'Game moves' }).getByRole('button', { name: /^12\. Bg5,/ });
    await expect(move).toHaveAttribute('aria-current', 'step');
    const fen = await fenOf(page, 'Review board');

    await app.stop({ keepData: true });
    const offline = page.getByText(/^Offline copy/).first();
    await expect(offline).toBeInViewport({ ratio: 1 });
    await page.setViewportSize({ width: 320, height: 568 });
    await expect(offline).toBeInViewport({ ratio: 1 });
    await page.setViewportSize({ width: 1200, height: 900 });
    app = await startVerifyInstance({ dataDir, port });
    await expect(offline).toHaveCount(0, { timeout: 30_000 });

    // Still the same moment, open on the same position.
    await expect(move).toHaveAttribute('aria-current', 'step');
    expect(await fenOf(page, 'Review board')).toBe(fen);
  } finally {
    await app.stop({ keepData: true });
    rmSync(dataDir, { recursive: true, force: true });
  }
});

test('a Review being made rides out a dropped connection and finishes when the desktop is back', async ({ page }) => {
  const dataDir = mkdtempSync(join(tmpdir(), 'chess-coach-offline-'));
  let app: VerifyInstance = await startVerifyInstance({ dataDir });
  const port = app.app.port;
  try {
    await page.goto(`${app.url}/#pair=${app.code}`);
    await expect(connection(page)).toHaveText(/Desktop connected/);
    await page.goto(`${app.url}/#/review/1?ply=21`);
    await page.getByRole('button', { name: 'Start the Review' }).click();
    await expect(page.getByRole('status').filter({ hasText: /Grading move/ })).toBeVisible();

    await app.stop({ keepData: true });
    await expect(page.getByRole('status').filter({ hasText: 'The connection to your desktop dropped. The Review goes on once it is back.' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Start the Review' })).toHaveCount(0);

    // Back: it finishes with no click, and opens its first key moment as a Review always does.
    app = await startVerifyInstance({ dataDir, port });
    await expect(page.getByRole('region', { name: 'Move comparison' })).toBeVisible({ timeout: 90_000 });
    await expect(page.getByRole('region', { name: 'Game moves' }).getByRole('button', { name: /^11\. Bxf7\+, Mistake/ })).toHaveAttribute('aria-current', 'step');
    await expect(page.getByRole('alert')).toHaveCount(0);
    expect(app.app.db.prepare('SELECT game_id FROM reviews').all()).toEqual([{ game_id: 1 }]);
  } finally {
    await app.stop({ keepData: true });
    rmSync(dataDir, { recursive: true, force: true });
  }
});

test('a Review being made rides out a blip with the desktop still up, and the desktop makes it once', async ({ page, app }) => {
  await trackSockets(page);
  // Progress the desktop reports on a connection opened after the blip.
  let sockets = 0;
  let blipAt = Infinity;
  let joined = 0;
  page.on('websocket', (ws) => {
    const n = ++sockets;
    ws.on('framereceived', (f) => {
      if (n > blipAt && typeof f.payload === 'string' && f.payload.includes('"type":"progress"')) joined++;
    });
  });
  const engine = engineGate(app);
  try {
    await page.goto(`${app.url}/#pair=${app.code}`);
    await expect(connection(page)).toHaveText(/Desktop connected/);
    await page.goto(`${app.url}/#/review/1?ply=21`);
    await page.getByRole('button', { name: 'Start the Review' }).click();
    await expect(page.getByRole('status').filter({ hasText: /Grading move [1-9]/ })).toBeVisible();

    // The Engine is mid-position when the connection drops, as it is at the desktop's own depth.
    engine.hold();
    blipAt = sockets;
    await blip(page);
    // Asked again on the new connection, the desktop goes on with the same Review and says how far it has got.
    await expect.poll(() => joined, { timeout: 30_000 }).toBeGreaterThan(0);
    await expect(page.getByRole('status').filter({ hasText: /Grading move [1-9]/ })).toBeVisible();
    engine.release();

    await expect(page.getByRole('region', { name: 'Move comparison' })).toBeVisible({ timeout: 90_000 });
    await expect(page.getByRole('region', { name: 'Game moves' }).getByRole('button', { name: /^11\. Bxf7\+, Mistake/ })).toHaveAttribute('aria-current', 'step');
    await expect(page.getByRole('alert')).toHaveCount(0);
    expect(await app.rows('reviews')).toHaveLength(1);
  } finally {
    engine.release();
  }
});

test('offline, a long game list shows the games this device was shown, with no Show more', async ({ page }) => {
  const dataDir = mkdtempSync(join(tmpdir(), 'chess-coach-offline-'));
  const app: VerifyInstance = await startVerifyInstance({ dataDir, seed: 'many-games' });
  try {
    await page.goto(`${app.url}/#pair=${app.code}`);
    await expect(connection(page)).toHaveText(/Desktop connected/);
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload();
    await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
    await page.goto(`${app.url}/#/games`);
    const table = page.getByRole('table', { name: 'Game list' });
    await expect(table.getByRole('row')).toHaveCount(51);
    await expect.poll(async () => ((await storedOnDevice(page, 'games')) as { games?: unknown[] } | null)?.games?.length).toBe(50);

    await app.stop({ keepData: true });
    await page.reload();
    await expect(connection(page)).toHaveText(/Desktop offline/);
    await expect(page.getByRole('note')).toHaveText(
      'Your games live on your desktop, which can’t be reached right now. This is the list from the last time it could.',
    );
    await expect(table.getByRole('row')).toHaveCount(51);
    await expect(page.getByText('Showing 50 of 61 games.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Show more' })).toHaveCount(0);
  } finally {
    await app.stop({ keepData: true });
    rmSync(dataDir, { recursive: true, force: true });
  }
});

test('the device keeps only the Engine it uses, and downloads it once', async ({ page, app }) => {
  const asked: string[] = [];
  page.context().on('request', (r) => {
    if (r.url().endsWith('.wasm') && r.url().startsWith('http')) asked.push(new URL(r.url()).pathname);
  });
  await page.goto(`${app.url}/#pair=${app.code}`);
  await expect(connection(page)).toHaveText(/Desktop connected/);
  // The Engine starts for the first move while the copy for playing offline is being made.
  await page.goto(`${app.url}/#/board`);
  await play(page, 'e2e4');
  await expect(page.getByRole('button', { name: /^Move 1\. e4, / })).toBeVisible();
  await page.evaluate(() => navigator.serviceWorker.ready);
  const kept = await page.evaluate(async () => {
    const names = (await caches.keys()).filter((k) => k.startsWith('chess-coach-engine-'));
    const files = await Promise.all((await caches.keys()).map(async (k) => (await (await caches.open(k)).keys()).map((r) => new URL(r.url).pathname)));
    return { caches: names.length, engine: files.flat().filter((f) => f.startsWith('/engine/')).sort() };
  });
  // Verify mode runs the Engine on one thread.
  expect(kept).toEqual({ caches: 1, engine: ['/engine/stockfish-18-lite-single.js', '/engine/stockfish-18-lite-single.wasm'] });
  expect(asked).toEqual(['/engine/stockfish-18-lite-single.wasm']);
});

test.describe('at the Engine settings Players get', () => {
  test.use({ appOptions: { engine: { depth: 14, multiPv: 5, singleThread: false } } });

  test('the multi-threaded Engine starts on a page the offline app shell controls', async ({ paired, browserName }) => {
    test.skip(browserName === 'webkit', 'this build crashes in WebKit, and the app falls back to the single-threaded one (board.spec.ts)');
    // The build's thread workers load the Engine script with a URL fragment that tells them they
    // are threads. A cached response must not lose it, or every thread starts a whole new Engine.
    await paired.evaluate(() => navigator.serviceWorker.ready);
    await paired.reload();
    await expect.poll(() => paired.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
    expect(await paired.evaluate(() => crossOriginIsolated)).toBe(true);

    const result = await paired.evaluate(
      () =>
        new Promise<string>((resolve) => {
          const worker = new Worker('/engine/stockfish-18-lite.js');
          const timer = setTimeout(() => {
            worker.terminate();
            resolve('no answer');
          }, 20_000);
          worker.onmessage = (e: MessageEvent) => {
            const line = String(e.data);
            if (line === 'uciok') worker.postMessage('setoption name Threads value 4');
            if (line === 'uciok') worker.postMessage('isready');
            if (line === 'readyok') worker.postMessage('go depth 8');
            if (line.startsWith('bestmove')) {
              clearTimeout(timer);
              worker.terminate();
              resolve(line.split(' ')[1] ?? '');
            }
          };
          worker.postMessage('uci');
        }),
    );
    expect(result).toMatch(/^[a-h][1-8][a-h][1-8]/);
  });
});

test.describe('a tab left open across an update', () => {
  // The service worker would serve the cached chunk; with it out of the way the test can take the
  // chunk away, as the update does for a tab still running the previous build.
  test.use({ serviceWorkers: 'block' });
  const lessonChunk = /\/assets\/italian-game-[^/]+\.json$/;
  const navigationType = (page: Page) => page.evaluate(() => (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming).type);

  test('reloads once to fetch the new app when the previous build’s chunk is gone', async ({ paired, app }) => {
    let asked = 0;
    await paired.route(lessonChunk, (route) => (asked++ === 0 ? route.fulfill({ status: 404, body: 'Not found' }) : route.continue()));
    await paired.goto(`${app.url}/#/lesson/italian-game`);
    await expect(paired.getByRole('heading', { name: 'Italian Game' })).toBeVisible();
    expect(asked).toBe(2);
    expect(await navigationType(paired)).toBe('reload');
  });

  test('reloads only once when the chunk stays out of reach', async ({ paired, app }) => {
    await paired.route(lessonChunk, (route) => route.fulfill({ status: 404, body: 'Not found' }));
    // Reloads, not requests for the chunk: the app also asks again when its connection comes back.
    let reloads = 0;
    paired.on('request', (r) => { if (r.isNavigationRequest()) reloads++; });
    const reloaded = paired.waitForEvent('load');
    await paired.goto(`${app.url}/#/lesson/italian-game`);
    await reloaded;
    // No reload loop: the page stays put.
    await paired.waitForTimeout(3000);
    expect(reloads).toBe(1);
    expect(await navigationType(paired)).toBe('reload');
  });

  test('stays in the app when a chunk fails because the desktop is out of reach', async ({ paired, app }) => {
    await paired.goto(`${app.url}/#/board`);
    await expect(connection(paired)).toHaveText(/Desktop connected/);
    const asked: string[] = [];
    await paired.route('**/*', (route) => {
      asked.push(new URL(route.request().url()).pathname);
      return route.abort('internetdisconnected');
    });
    await paired.evaluate(() => (location.hash = '#/lesson/italian-game'));
    // A failed fetch is retryable. Only a real 404 checks for an update.
    await expect.poll(() => asked.some((p) => lessonChunk.test(p))).toBe(true);
    await expect(paired.getByRole('button', { name: 'Retry', exact: true })).toBeVisible();
    await paired.waitForTimeout(2000);
    // No reload into the browser's error page: the Board still works on the browser's Engine.
    expect(paired.url()).toContain(app.url);
    expect(await navigationType(paired)).not.toBe('reload');
    await paired.evaluate(() => (location.hash = '#/board'));
    await expect(board(paired)).toBeVisible();
  });
});

test.describe('a desktop that goes silent', () => {
  // The desktop's HTTP is blocked below with page.route, which can't see requests a service worker handles.
  test.use({ serviceWorkers: 'block' });

  test('a desktop that goes silent without closing the connection is noticed, and the app reconnects', async ({ page, app }) => {
    // A desktop that goes to sleep or drops off the Wi-Fi leaves the connection open but silent,
    // and refuses new ones: relay the app's connection, then stop relaying without closing it.
    let silent = false;
    await page.routeWebSocket(/\/ws\b/, (ws) => {
      const server = ws.connectToServer();
      ws.onMessage((m) => {
        if (!silent) server.send(m);
      });
      server.onMessage((m) => {
        if (!silent) ws.send(m);
      });
    });
    await page.route(/\/api\//, (route) => (silent ? route.abort('connectionrefused') : route.continue()));
    await page.clock.install();
    await page.goto(`${app.url}/#pair=${app.code}`);
    await expect(connection(page)).toHaveText(/Desktop connected/);
    await page.goto(`${app.url}/#/board`);
    await play(page, 'e2e4');
    await expect(page.getByRole('button', { name: 'Ask the Coach why' })).toBeEnabled();

    const question = page.getByRole('textbox', { name: 'Your Why Question' });
    const conversation = page.getByLabel('Coach conversation');
    await question.fill('Why e4?');
    silent = true;
    await page.getByRole('button', { name: 'Ask the Coach why' }).click();
    // Within 20 seconds the app stops waiting: it says the desktop is offline and the question fails.
    await page.clock.runFor('00:20');
    await expect(connection(page)).toHaveText(/Desktop offline/);
    await expect(coachPanel(page)).toContainText('Your desktop can’t be reached');
    // The question shows with the error it got, and waits in the Ask box.
    await expect(conversation).toContainText('Why e4?');
    await expect(question).toHaveValue('Why e4?');

    // The desktop wakes up: the app reconnects by itself, and stops saying it can't be reached.
    silent = false;
    await page.clock.runFor('00:15');
    await expect(connection(page)).toHaveText(/Desktop connected/);
    await expect(page.getByRole('button', { name: 'Ask the Coach why' })).toBeEnabled();
    await expect(coachPanel(page)).not.toContainText('can’t be reached');
    await expect(conversation).not.toContainText('Why e4?');
    await expect(question).toHaveValue('Why e4?');
  });

  test('on a phone, a Player Profile save the silent desktop never answers says so beside Save, and the greyed-out buttons say why', { tag: '@browsers' }, async ({ page, app }) => {
    let silent = false;
    await page.routeWebSocket(/\/ws\b/, (ws) => {
      const server = ws.connectToServer();
      ws.onMessage((m) => {
        if (!silent) server.send(m);
      });
      server.onMessage((m) => {
        if (!silent) ws.send(m);
      });
    });
    await page.route(/\/api\//, (route) => (silent ? route.abort('connectionrefused') : route.continue()));
    // So high that the error first stands just above the bottom, and the note that comes in above it pushes it out.
    await page.setViewportSize({ width: 390, height: 760 });
    await page.clock.install();
    await page.goto(`${app.url}/#pair=${app.code}`);
    await expect(connection(page)).toHaveText(/Desktop connected/);
    await page.goto(`${app.url}/#/profile`);
    const card = page.getByRole('region', { name: 'Level and account' });
    await card.getByRole('button', { name: 'Link an account' }).click();
    await card.getByLabel('Site').selectOption('lichess');
    await card.getByLabel('Username').fill('CoachVerify');

    silent = true;
    await card.getByRole('button', { name: 'Save' }).click();
    await expect(card.getByRole('button', { name: 'Checking Lichess…' })).toBeDisabled();
    await page.clock.runFor('00:20');
    await expect(connection(page)).toHaveText(/Desktop offline/);
    const error = card.getByRole('alert');
    await expect(error).toHaveText('Not saved: your desktop can’t be reached right now. Save again once it’s back.');
    await expect(error).toBeInViewport();
    // What comes in above still later doesn't push it out either.
    await card.evaluate((c) => { c.style.marginTop = '200px'; });
    await expect(error).toBeInViewport({ ratio: 0.9 });
    await expect(page.getByRole('alert')).toHaveCount(1);
    // The form keeps what the Player typed.
    await expect(card.getByLabel('Username')).toHaveValue('CoachVerify');

    await card.getByRole('button', { name: 'Cancel' }).click();
    const note = page.getByRole('note');
    await expect(note).toHaveText('Your Player Profile lives on your desktop, which can’t be reached right now. You can change it once it’s back.');
    await expect(card.getByRole('button', { name: 'Link an account' })).toBeDisabled();
    await expect(card.getByRole('button', { name: 'Edit level and account' })).toBeDisabled();

    silent = false;
    await page.clock.runFor('00:15');
    await expect(connection(page)).toHaveText(/Desktop connected/);
    await expect(note).toHaveCount(0);
    await expect(card.getByRole('button', { name: 'Edit level and account' })).toBeEnabled();
    await expect(card).toContainText('Account: not linked');
    expect((await app.rows<{ rating: number | null }>('profile'))[0]?.rating).toBeNull();
  });
});

test('a browser without AbortSignal.timeout (Safari 15) still connects to the desktop', async ({ page, app }) => {
  // iOS 15 phones have no AbortSignal.timeout; calling it would throw and keep the app offline.
  await page.addInitScript(() => {
    delete (AbortSignal as unknown as { timeout?: unknown }).timeout;
  });
  await page.goto(`${app.url}/#pair=${app.code}`);
  await expect(connection(page)).toHaveText(/Desktop connected/);
});

test('a Lesson finished offline shows as complete in the Lessons, and its progress reaches the desktop once it is back', async ({ page }) => {
  const index = JSON.parse(readFileSync(new URL('../../data/lessons/index.json', import.meta.url), 'utf8')) as CatalogueItem[];
  // The seed's Player is at casual level, with no rating linked.
  const first = suggestNext(index, [], 'casual')!.lesson;
  const then = suggestNext(index, [{ lessonId: first.id, step: first.decisions, completed: true, updatedAt: '' }], 'casual')!.lesson;
  const steps = decisions(JSON.parse(readFileSync(new URL(`../../data/lessons/${first.id}.json`, import.meta.url), 'utf8')) as LessonData);
  const dataDir = mkdtempSync(join(tmpdir(), 'chess-coach-offline-'));
  let app: VerifyInstance = await startVerifyInstance({ dataDir });
  const port = app.app.port;
  const completed = () => app.app.db.prepare('SELECT completed FROM lesson_progress WHERE lesson_id = ?').get(first.id) as { completed: number } | undefined;
  try {
    await page.goto(`${app.url}/#pair=${app.code}`);
    await expect(connection(page)).toHaveText(/Desktop connected/);
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload();
    await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);

    // One decision from the end, then the desktop goes away while the Lesson is open.
    app.app.db
      .prepare('INSERT INTO lesson_progress (lesson_id, step, completed, updated_at) VALUES (?, ?, 0, ?)')
      .run(first.id, steps.length - 1, '2026-10-01T10:00:00.000Z');
    await page.goto(`${app.url}/#/lessons`);
    await expect(page.getByRole('link', { name: `${first.name}: ${steps.length - 1} of ${first.decisions} decisions` })).toBeVisible();
    await page.goto(`${app.url}/#/lesson/${first.id}`);
    await expect(page.getByRole('button', { name: 'Resume the Lesson' })).toBeVisible();
    await app.stop({ keepData: true });
    await expect(connection(page)).toHaveText(/Desktop offline/);
    await page.getByRole('button', { name: 'Resume the Lesson' }).click();
    await play(page, steps[steps.length - 1]!.node.main, `${first.name} Lesson board`);
    await page.getByRole('button', { name: /^Continue/ }).click();
    await expect(page.getByRole('region', { name: 'Lesson complete' })).toBeVisible();

    // The Lessons count it complete and move the next Lesson on, though the desktop hasn't heard.
    await page.goto(`${app.url}/#/lessons`);
    await expect(connection(page)).toHaveText(/Desktop offline/);
    await expect(page.getByRole('link', { name: `${first.name}: Complete` })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Your next Lesson' }).getByRole('heading', { name: then.name })).toBeVisible();

    // Back: the progress is sent with no Lesson opened.
    app = await startVerifyInstance({ dataDir, port });
    await expect(connection(page)).toHaveText(/Desktop connected/, { timeout: 30_000 });
    await expect.poll(() => completed()?.completed).toBe(1);
    await expect.poll(() => storedOnDevice(page, 'lessonProgressUnsent')).toEqual([]);
    await expect(page.getByRole('link', { name: `${first.name}: Complete` })).toBeVisible();
  } finally {
    await app.stop({ keepData: true });
    rmSync(dataDir, { recursive: true, force: true });
  }
});

test('a sync of progress kept on this device never moves a Lesson back after the Player has moved on', async ({ paired, app }) => {
  const lesson = JSON.parse(readFileSync(new URL('../../data/lessons/italian-game.json', import.meta.url), 'utf8')) as LessonData;
  const steps = decisions(lesson);
  const boardName = `${lesson.name} Lesson board`;
  // The desktop refuses saves at first, so they are kept on this device. Later, its answer to the
  // sync's save of another Lesson is held back until the Player has moved on in this one.
  let refuse = true;
  let holdOther = false;
  let heldId: string | undefined;
  let release: (() => void) | undefined;
  let asked = 0;
  let close: (() => Promise<void>) | undefined;
  await paired.routeWebSocket(/\/ws\b/, (ws) => {
    const server = ws.connectToServer();
    close = () => ws.close();
    ws.onMessage((m) => {
      const msg = JSON.parse(String(m)) as { v: number; id: string; type: string; lessonId?: string };
      if (msg.type === 'lessons.update' && refuse) {
        ws.send(JSON.stringify({ v: msg.v, id: msg.id, type: 'error', ok: false, code: 'internal', message: 'Not now.' }));
        return;
      }
      if (msg.type === 'lessons.update' && msg.lessonId === 'caro-kann' && holdOther) heldId = msg.id;
      if (msg.type === 'lessons.progress') asked++;
      server.send(m);
    });
    server.onMessage((m) => {
      const msg = JSON.parse(String(m)) as { id?: string };
      if (msg.id !== undefined && msg.id === heldId) release = () => ws.send(m);
      else ws.send(m);
    });
  });
  await paired.goto(`${app.url}/#/lesson/${lesson.id}`);
  // Another Lesson's progress, kept on this device first.
  await paired.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('ai-chess-coach', 1);
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const tx = open.result.transaction('kv', 'readwrite');
          tx.objectStore('kv').put([{ lessonId: 'caro-kann', step: 1, completed: false, updatedAt: '2026-10-01T10:00:00.000Z' }], 'lessonProgressUnsent');
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        };
      }),
  );
  await paired.reload();
  await expect(connection(paired)).toHaveText(/Desktop connected/);
  await paired.getByRole('button', { name: 'Start the Lesson' }).click();
  await play(paired, steps[0]!.node.main, boardName);
  await coachIdle(paired);
  await paired.getByRole('button', { name: /^Continue/ }).click();
  await expect(paired.getByText(`Decision 2 of ${steps.length}`)).toBeVisible();
  await expect
    .poll(() => storedOnDevice(paired, 'lessonProgressUnsent'))
    .toMatchObject([
      { lessonId: 'caro-kann', step: 1 },
      { lessonId: lesson.id, step: 1 },
    ]);

  // A blip: once the app is back, the sync sends the other Lesson first and waits on the desktop.
  refuse = false;
  holdOther = true;
  await close!();
  await expect.poll(() => release !== undefined, { timeout: 30_000 }).toBe(true);
  // Meanwhile the Player moves on to step 2, which reaches the desktop.
  await play(paired, steps[1]!.node.main, boardName);
  await coachIdle(paired);
  await paired.getByRole('button', { name: /^Continue/ }).click();
  await expect(paired.getByText(`Decision 3 of ${steps.length}`)).toBeVisible();
  const step = async () => (await app.rows<{ lesson_id: string; step: number }>('lesson_progress')).find((r) => r.lesson_id === lesson.id)?.step;
  await expect.poll(step).toBe(2);

  // The sync carries on, but its step 1, older than the save since, is not sent. The Lesson asks
  // for the progress again once the sync is over, after anything the sync sent.
  asked = 0;
  release!();
  await expect.poll(() => asked).toBeGreaterThan(0);
  expect(await step()).toBe(2);
  await expect.poll(() => storedOnDevice(paired, 'lessonProgressUnsent')).toEqual([]);
});

test('another tab asleep in the middle of a write doesn’t keep the app from opening', { tag: '@browsers' }, async ({ paired, app }) => {
  // Sooner, a busy desktop has none yet, and the card offers a Lesson instead.
  await expect.poll(async () => (await app.rows('game_scans')).length).toBe(1);
  await paired.reload();
  await expect(paired.getByRole('link', { name: 'Choose your move' })).toBeVisible();
  // iOS puts a tab in the background to sleep where it is. Its transaction then never ends.
  await paired.evaluate(() => new Promise<void>((held) => {
    const opening = indexedDB.open('ai-chess-coach', 1);
    opening.onsuccess = () => {
      const kv = opening.result.transaction('kv', 'readwrite').objectStore('kv');
      const again = () => {
        kv.get('held').onsuccess = again;
        held();
      };
      again();
    };
  }));

  const second = await paired.context().newPage();
  await second.goto(`${app.url}/#/`);
  await expect(second.getByRole('link', { name: 'Choose your move' })).toBeVisible({ timeout: 10_000 });
  await second.getByRole('main').getByRole('link', { name: /Puzzles/ }).click();
  await expect(second.getByText('Find the best move', { exact: false })).toBeVisible({ timeout: 10_000 });
});
