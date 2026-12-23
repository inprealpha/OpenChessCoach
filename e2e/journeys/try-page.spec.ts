// The page that needs no install (packages/web/src/try/): a Lichess username brings up one of the
// Player's own mistakes, from static files alone. Lichess is a stand-in: the real one is never asked.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Page } from '@playwright/test';
import { expect, play, test } from '../fixtures/app.ts';

const root = fileURLToPath(new URL('../../', import.meta.url));
const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2' };

let out: string;
let server: Server;
let url: string;

test.beforeAll(async () => {
  // A folder for each worker: they build at the same time.
  out = mkdtempSync(join(tmpdir(), 'try-page-'));
  execFileSync('npx', ['vite', 'build', '--config', 'vite.try.config.ts', '--outDir', out, '--logLevel', 'error'], { cwd: join(root, 'packages/web'), env: { ...process.env, NODE_ENV: 'production' } });
  // The plainest host there is: a folder of files, not at the top of its address, and no headers of ours.
  server = createServer((req, res) => {
    const path = new URL(req.url!, 'http://host').pathname.replace(/^\/a\/folder\//, '/');
    try {
      const body = readFileSync(join(out, path.endsWith('/') ? `${path}index.html` : path));
      res.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'text/html' }).end(body);
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/a/folder/`;
});
test.afterAll(() => {
  server.close();
  rmSync(out, { recursive: true, force: true });
});

const game = (id: string, white: string, black: string, result: string, moves: string) =>
  JSON.stringify({ id, status: 'mate', variant: 'standard', speed: 'blitz', pgn: `[White "${white}"]\n[Black "${black}"]\n[Result "${result}"]\n\n${moves} ${result}\n` });
/** 3… Nf6 allows mate, and 3. Qxe5+ gives the queen away. */
const GAMES = [game('a', 'Rival', 'Player_1', '1-0', '1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7#'), game('b', 'Player_1', 'Friend', '0-1', '1. e4 e5 2. Qh5 Nc6 3. Qxe5+ Nxe5')];

/** Opens the page with a stand-in for Lichess, and collects every address the page asks for anything. */
async function open(page: Page, status = 200, body = GAMES.join('\n')): Promise<string[]> {
  const asked: string[] = [];
  page.on('request', (r) => asked.push(r.url()));
  await page.route('https://lichess.org/**', (route) => route.fulfill({ status, body, headers: { 'access-control-allow-origin': '*' } }));
  await page.goto(url);
  return asked;
}
async function find(page: Page, name = 'player_1'): Promise<void> {
  await page.getByLabel('Your Lichess username').fill(name);
  await page.getByRole('button', { name: 'Find one' }).click();
}

for (const [size, viewport] of [['a desktop', { width: 1280, height: 800 }], ['a phone in Safari', { width: 390, height: 664 }], ['a small phone', { width: 320, height: 568 }]] as const) {
  test.describe(`on ${size}`, () => {
    test.use({ viewport });

    test('a Lichess username brings up one of the Player’s own mistakes, then the next @browsers', async ({ page }) => {
      const asked = await open(page);
      await find(page);
      // The lost game first: 3… Nf6 allowed mate, and the page keeps to itself what was played.
      await expect(page.getByText('Find a better move for Black.')).toBeInViewport();
      await expect(page.getByRole('group', { name: 'Second chance board' })).toBeInViewport({ ratio: 1 });
      await expect(page.getByText('Nf6')).toHaveCount(0);

      await play(page, 'g8f6');
      await expect(page.getByText('Now play White’s best answer.')).toBeInViewport();
      await play(page, 'h5f7');
      await expect(page.getByText('You found White’s best answer.')).toBeInViewport();
      await expect(page.getByText(/You played this in the game too/)).toBeVisible();
      await page.getByRole('button', { name: 'Try again' }).click();
      await play(page, 'g7g6');
      await play(page, 'h5f3');
      await expect(page.getByText('g6 works.')).toBeInViewport();
      await expect(page.getByRole('link', { name: 'OpenChessCoach on GitHub' })).toBeVisible();
      // No Coach here, so nothing offers to ask one.
      await expect(page.getByRole('textbox')).toHaveCount(0);

      await page.getByRole('button', { name: /^Next( position)?$/, exact: true }).click();
      await expect(page.getByText('Find a better move for White.')).toBeInViewport();
      await expect(page.getByText(/your game against Friend/)).toBeVisible();

      // Its own files and one request to Lichess: nothing else leaves the browser.
      const elsewhere = asked.filter((a) => !a.startsWith(url) && !a.startsWith('blob:') && !a.startsWith('data:'));
      expect(elsewhere).toHaveLength(1);
      expect(elsewhere[0]).toMatch(/^https:\/\/lichess\.org\/api\/games\/user\/player_1\?/);

      // The browser's own way back leads to the first screen, not off the page.
      await page.goBack();
      await expect(page.getByRole('heading', { name: 'Try one of your own mistakes again' })).toBeInViewport();
    });
  });
}

test('a name that leads nowhere says why, and the cursor is back in it', async ({ page }) => {
  await open(page, 404, '');
  await find(page, 'nobody_here');
  await expect(page.getByRole('alert')).toHaveText('Lichess has no player called “nobody_here”. Check the spelling.');
  await expect(page.getByLabel('Your Lichess username')).toBeFocused();
  await page.unrouteAll();
  await page.route('https://lichess.org/**', (route) => route.fulfill({ status: 429, body: '', headers: { 'access-control-allow-origin': '*' } }));
  await find(page);
  await expect(page.getByRole('alert')).toContainText('Wait a minute, then try again.');
});

test('games without a mistake end with that, not with a wait', async ({ page }) => {
  await open(page, 200, game('c', 'Player_1', 'Rival', '1-0', '1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7#'));
  await find(page);
  await expect(page.getByRole('heading', { name: 'Nothing to put right.' })).toBeVisible();
});

test('someone who plays on chess.com pastes a game, and nobody is asked for anything', async ({ page }) => {
  const asked = await open(page);
  await page.getByLabel('chess.com', { exact: true }).check();
  const pgn = page.getByLabel(/doesn’t look up chess\.com games by name/);
  await pgn.fill('1. e4 e5 2. Nf3 *');
  await page.getByRole('button', { name: 'Use this game' }).click();
  await expect(page.getByRole('alert')).toContainText('no result yet');
  await pgn.fill('[White "Rival"]\n[Black "Me"]\n[Result "1-0"]\n\n1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0');
  await page.getByRole('button', { name: 'Use this game' }).click();
  await page.getByRole('button', { name: 'Black: Me' }).click();
  await expect(page.getByText('Find a better move for Black.')).toBeInViewport();
  expect(asked.filter((a) => a.includes('lichess') || a.includes('chess.com'))).toEqual([]);
});
